-- =====================================================================
-- RentManager 2.1: offline work, stricter isolation, admin overview.
-- Run after v2_upgrade.sql. Safe to run more than once. It only adds:
-- version 2.0 of the site and the apps keeps working with it.
-- =====================================================================
BEGIN;

-- ---------------------------------------------------------------------
-- 1. Accounts: what kind of business it is, and a single super admin
-- ---------------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS business_name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_type TEXT;
DO $$ BEGIN
  ALTER TABLE users ADD CONSTRAINT users_account_type_check CHECK (account_type IN ('owner', 'agent', 'manager'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_single_super_admin ON users (role) WHERE role = 'super_admin';

CREATE OR REPLACE FUNCTION handle_new_user() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE kind TEXT := NEW.raw_user_meta_data->>'account_type';
BEGIN
  INSERT INTO users (id, full_name, email, role, business_name, account_type)
  VALUES (NEW.id, COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), NEW.email), NEW.email, 'admin',
          NULLIF(TRIM(NEW.raw_user_meta_data->>'business_name'), ''),
          CASE WHEN kind IN ('owner', 'agent', 'manager') THEN kind END)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------
-- 2. Isolation: an edit cannot attach a record to another customer's
--    records either. Until now only new records were checked.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  link RECORD;
  checks JSONB := '{}';
  tbl TEXT;
BEGIN
  FOR link IN SELECT * FROM (VALUES
    ('apartments', 'building_id', 'buildings'), ('rooms', 'apartment_id', 'apartments'),
    ('contracts', 'room_id', 'rooms'), ('contracts', 'tenant_id', 'tenants'),
    ('payments', 'contract_id', 'contracts'), ('payments', 'tenant_id', 'tenants'), ('payments', 'room_id', 'rooms'),
    ('payments', 'invoice_id', 'invoices'),
    ('deposits', 'contract_id', 'contracts'), ('deposits', 'tenant_id', 'tenants'),
    ('invoices', 'contract_id', 'contracts'), ('invoices', 'tenant_id', 'tenants'), ('invoices', 'room_id', 'rooms'),
    ('utility_bills', 'apartment_id', 'apartments'),
    ('utility_distributions', 'utility_bill_id', 'utility_bills'), ('utility_distributions', 'room_id', 'rooms'),
    ('tenant_activities', 'tenant_id', 'tenants')
  ) AS l(child, col, parent) LOOP
    checks := jsonb_set(checks, ARRAY[link.child], to_jsonb(COALESCE(checks->>link.child, '') || format(
      ' AND (%1$I.%2$I IS NULL OR EXISTS (SELECT 1 FROM public.%3$I x WHERE x.id = %1$I.%2$I AND x.user_id = %1$I.user_id))',
      link.child, link.col, link.parent)));
  END LOOP;

  FOR tbl IN SELECT jsonb_object_keys(checks) LOOP
    EXECUTE format('DROP POLICY IF EXISTS owner_insert ON public.%I', tbl);
    EXECUTE format('CREATE POLICY owner_insert ON public.%I FOR INSERT TO authenticated
      WITH CHECK ((user_id = (SELECT auth.uid()) OR (SELECT is_super_admin())) %s)', tbl, checks->>tbl);
    EXECUTE format('DROP POLICY IF EXISTS owner_update ON public.%I', tbl);
    EXECUTE format('CREATE POLICY owner_update ON public.%I FOR UPDATE TO authenticated
      USING (user_id = (SELECT auth.uid()) OR (SELECT is_super_admin()))
      WITH CHECK ((user_id = (SELECT auth.uid()) OR (SELECT is_super_admin())) %s)', tbl, checks->>tbl);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 3. Actions that accept ids chosen by the device, so that work done
--    offline can refer to records the server has not seen yet
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION create_contract_with_ids(
  p_ids JSONB, p_tenant_id UUID, p_room_id UUID, p_start_date DATE, p_end_date DATE,
  p_monthly_rent NUMERIC, p_deposit_amount NUMERIC, p_notes TEXT
) RETURNS contracts LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  c contracts;
  room rooms;
  tenant tenants;
  periods INTEGER;
BEGIN
  SELECT * INTO room FROM rooms WHERE id = p_room_id AND deleted_at IS NULL FOR UPDATE;
  IF room.id IS NULL THEN RAISE EXCEPTION 'Room not found'; END IF;
  SELECT * INTO tenant FROM tenants WHERE id = p_tenant_id AND deleted_at IS NULL FOR UPDATE;
  IF tenant.id IS NULL THEN RAISE EXCEPTION 'Tenant not found'; END IF;
  IF room.status = 'maintenance' THEN RAISE EXCEPTION 'This room is not available.'; END IF;
  IF COALESCE(p_monthly_rent, 0) <= 0 THEN RAISE EXCEPTION 'Monthly rent must be greater than zero.'; END IF;
  IF EXISTS (SELECT 1 FROM contracts WHERE tenant_id = p_tenant_id AND status = 'active' AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'This tenant already has an active contract.';
  END IF;

  INSERT INTO contracts (id, tenant_id, room_id, start_date, end_date, monthly_rent, deposit_amount, notes, status, user_id)
  VALUES (COALESCE((p_ids->>'contract')::UUID, gen_random_uuid()), p_tenant_id, p_room_id, p_start_date, p_end_date,
          p_monthly_rent, COALESCE(p_deposit_amount, 0), NULLIF(p_notes, ''), 'active', auth.uid())
  RETURNING * INTO c;

  periods := rent_period_count(p_start_date, p_end_date);
  INSERT INTO payments (id, contract_id, tenant_id, room_id, user_id, amount, payment_month, status, payment_type)
  SELECT COALESCE((p_ids->'payments'->>n)::UUID, gen_random_uuid()), c.id, c.tenant_id, c.room_id, c.user_id, c.monthly_rent,
         (DATE_TRUNC('month', p_start_date) + make_interval(months => n))::DATE, 'pending', 'rent'
  FROM generate_series(0, periods - 1) n;

  INSERT INTO tenant_activities (tenant_id, user_id, activity_type, title, description, entity_type, entity_id, amount)
  VALUES (c.tenant_id, c.user_id, 'contract_signed', 'Contract Signed', 'Room ' || room.room_number, 'contract', c.id, c.monthly_rent);

  IF c.deposit_amount > 0 THEN
    INSERT INTO deposits (id, tenant_id, contract_id, user_id, amount, status)
    VALUES (COALESCE((p_ids->>'deposit')::UUID, gen_random_uuid()), c.tenant_id, c.id, c.user_id, c.deposit_amount, 'held');
    INSERT INTO tenant_activities (tenant_id, user_id, activity_type, title, description, entity_type, entity_id, amount)
    VALUES (c.tenant_id, c.user_id, 'deposit_paid', 'Deposit Paid', 'Room ' || room.room_number, 'contract', c.id, c.deposit_amount);
  END IF;

  PERFORM log_audit('CONTRACT_CREATED', 'contract', c.id, NULL, to_jsonb(c),
    format('%s, room %s, %s payment(s)', tenant.full_name, room.room_number, periods));
  INSERT INTO notifications (user_id, title, message, type, link, entity_type, entity_id)
  VALUES (c.user_id, 'New Contract Created', format('%s - %s', tenant.full_name, room.room_number),
          'success', '/contracts', 'contract', c.id);
  RETURN c;
END $$;

CREATE OR REPLACE FUNCTION create_contract(
  p_tenant_id UUID, p_room_id UUID, p_start_date DATE, p_end_date DATE,
  p_monthly_rent NUMERIC, p_deposit_amount NUMERIC DEFAULT 0, p_notes TEXT DEFAULT NULL
) RETURNS contracts LANGUAGE sql SET search_path = public AS $$
  SELECT create_contract_with_ids('{}', p_tenant_id, p_room_id, p_start_date, p_end_date, p_monthly_rent, p_deposit_amount, p_notes);
$$;

CREATE OR REPLACE FUNCTION generate_monthly_invoice_with_id(p_id UUID, p_contract_id UUID, p_billing_month DATE)
RETURNS invoices LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  c contracts;
  i invoices;
  m DATE := DATE_TRUNC('month', p_billing_month)::DATE;
BEGIN
  SELECT * INTO c FROM contracts WHERE id = p_contract_id AND deleted_at IS NULL FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Contract not found'; END IF;
  IF EXISTS (SELECT 1 FROM invoices WHERE contract_id = c.id AND billing_month = m AND status <> 'cancelled' AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'An invoice for this month already exists';
  END IF;
  IF m < DATE_TRUNC('month', c.start_date) OR m > c.end_date THEN
    RAISE EXCEPTION 'This month is outside the contract period';
  END IF;

  INSERT INTO invoices (id, tenant_id, room_id, contract_id, user_id, invoice_number, billing_month, monthly_rent,
                        electricity, water, internet, gas, maintenance, other_charges, status)
  SELECT COALESCE(p_id, gen_random_uuid()), c.tenant_id, c.room_id, c.id, c.user_id, '', m,
    COALESCE((SELECT p.amount FROM payments p WHERE p.contract_id = c.id AND p.payment_month = m AND p.payment_type = 'rent'
              AND p.status NOT IN ('cancelled', 'refunded') AND p.deleted_at IS NULL LIMIT 1), 0),
    COALESCE(SUM(d.amount) FILTER (WHERE b.utility_type = 'electricity'), 0),
    COALESCE(SUM(d.amount) FILTER (WHERE b.utility_type = 'water'), 0),
    COALESCE(SUM(d.amount) FILTER (WHERE b.utility_type = 'internet'), 0),
    COALESCE(SUM(d.amount) FILTER (WHERE b.utility_type = 'gas'), 0),
    COALESCE(SUM(d.amount) FILTER (WHERE b.utility_type = 'maintenance'), 0),
    COALESCE(SUM(d.amount) FILTER (WHERE b.utility_type = 'custom'), 0),
    'sent'
  FROM utility_distributions d
  JOIN utility_bills b ON b.id = d.utility_bill_id AND b.billing_month = m AND b.deleted_at IS NULL
  WHERE d.room_id = c.room_id
  RETURNING * INTO i;

  IF i.total_due <= 0 THEN RAISE EXCEPTION 'There is nothing to invoice for this month'; END IF;
  UPDATE payments SET invoice_id = i.id
  WHERE contract_id = c.id AND payment_month = m AND payment_type IN ('rent', 'utility', 'late_fee')
    AND status NOT IN ('cancelled', 'refunded') AND deleted_at IS NULL AND invoice_id IS NULL;
  SELECT * INTO i FROM invoices WHERE id = i.id;
  RETURN i;
END $$;

CREATE OR REPLACE FUNCTION generate_monthly_invoice(p_contract_id UUID, p_billing_month DATE)
RETURNS invoices LANGUAGE sql SET search_path = public AS $$
  SELECT generate_monthly_invoice_with_id(NULL, p_contract_id, p_billing_month);
$$;

-- As in v2, but a new bill may bring its id and every share may bring its own.
CREATE OR REPLACE FUNCTION save_utility_bill(p_id UUID, p_bill JSONB, p_shares JSONB)
RETURNS utility_bills LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  b utility_bills;
  paid UUID[] := ARRAY(SELECT room_id FROM utility_distributions WHERE utility_bill_id = p_id AND is_paid);
  shared NUMERIC;
BEGIN
  SELECT * INTO b FROM jsonb_populate_record(NULL::utility_bills, p_bill);
  SELECT COALESCE(SUM((x->>'amount')::NUMERIC), 0) INTO shared FROM jsonb_array_elements(p_shares) x;
  IF COALESCE(b.total_amount, 0) <= 0 THEN RAISE EXCEPTION 'Enter a valid amount'; END IF;
  IF shared <> b.total_amount THEN RAISE EXCEPTION 'The room shares must add up to the total'; END IF;

  IF p_id IS NULL THEN
    INSERT INTO utility_bills (id, apartment_id, utility_type, custom_name, billing_month, total_amount, distribution_method, occupied_only, notes, user_id)
    VALUES (COALESCE(b.id, gen_random_uuid()), b.apartment_id, b.utility_type, b.custom_name, DATE_TRUNC('month', b.billing_month), b.total_amount, b.distribution_method, b.occupied_only, b.notes, auth.uid())
    RETURNING * INTO b;
  ELSE
    UPDATE utility_bills SET apartment_id = b.apartment_id, utility_type = b.utility_type, custom_name = b.custom_name,
      billing_month = DATE_TRUNC('month', b.billing_month), total_amount = b.total_amount,
      distribution_method = b.distribution_method, occupied_only = b.occupied_only, notes = b.notes, updated_at = NOW()
    WHERE id = p_id RETURNING * INTO b;
    IF b.id IS NULL THEN RAISE EXCEPTION 'Bill not found'; END IF;
  END IF;

  DELETE FROM utility_distributions WHERE utility_bill_id = b.id;
  INSERT INTO utility_distributions (id, utility_bill_id, room_id, amount, percentage, is_paid, paid_amount, user_id)
  SELECT COALESCE(x.id, gen_random_uuid()), b.id, r.id, x.amount, x.percentage, r.id = ANY (paid), CASE WHEN r.id = ANY (paid) THEN x.amount ELSE 0 END, b.user_id
  FROM jsonb_to_recordset(p_shares) AS x(id UUID, room_id UUID, amount NUMERIC, percentage NUMERIC)
  JOIN rooms r ON r.id = x.room_id AND r.apartment_id = b.apartment_id;
  IF (SELECT SUM(amount) FROM utility_distributions WHERE utility_bill_id = b.id) IS DISTINCT FROM b.total_amount THEN
    RAISE EXCEPTION 'The rooms must belong to the apartment of the bill';
  END IF;
  RETURN b;
END $$;

-- ---------------------------------------------------------------------
-- 4. One entry point for every change a device makes, online or offline.
--    The id of each change is stored in the same transaction as its
--    effect, so sending it again (lost answer, two tabs) does nothing.
--    It runs with the caller's rights: row level security still applies.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sync_operations (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES users(id) ON DELETE CASCADE,
  id UUID NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, id)
);
ALTER TABLE sync_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sync_operations FROM anon, authenticated;
GRANT SELECT, INSERT ON sync_operations TO authenticated;
DROP POLICY IF EXISTS owner_select ON sync_operations;
CREATE POLICY owner_select ON sync_operations FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT is_super_admin()));
DROP POLICY IF EXISTS owner_insert ON sync_operations;
CREATE POLICY owner_insert ON sync_operations FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));

-- Returns false when this change was already applied.
CREATE OR REPLACE FUNCTION apply_operation(p_id UUID, p_name TEXT, p_params JSONB) RETURNS BOOLEAN
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  tbl TEXT := p_params->>'table';
  target UUID := (p_params->>'id')::UUID;
  allowed TEXT[] := CASE p_name
    WHEN 'insert' THEN ARRAY['buildings','apartments','rooms','tenants','payments']
    WHEN 'update' THEN ARRAY['buildings','apartments','rooms','tenants','payments','invoices','utility_bills','utility_distributions','notifications']
    WHEN 'delete' THEN ARRAY['buildings','apartments','rooms','tenants','payments','contracts','utility_bills'] END;
  fields TEXT[];
  current_row JSONB;
  had_deposit BOOLEAN;
BEGIN
  -- A second copy waits here for the first one to finish, then sees it.
  INSERT INTO sync_operations (id, name) VALUES (p_id, p_name) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN FALSE; END IF;

  IF allowed IS NOT NULL THEN
    IF tbl IS NULL OR tbl <> ALL (allowed) THEN RAISE EXCEPTION 'Invalid change'; END IF;
    SELECT array_agg(quote_ident(attname)) INTO fields FROM pg_attribute
    WHERE attrelid = format('public.%I', tbl)::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''
      AND attname NOT IN ('user_id', 'created_at', 'updated_at', 'deleted_at')
      AND (p_name = 'insert' OR attname <> 'id') AND (p_params->'row') ? attname;

    IF p_name = 'insert' THEN
      EXECUTE format('INSERT INTO public.%1$I (%2$s, user_id) SELECT %2$s, auth.uid() FROM jsonb_populate_record(NULL::public.%1$I, $1)',
        tbl, array_to_string(fields, ', ')) USING p_params->'row';
      RETURN TRUE;
    END IF;

    EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE id = $1 AND user_id = auth.uid() FOR UPDATE', tbl)
      INTO current_row USING target;
    IF p_name = 'delete' THEN
      -- Deleted on another device already: nothing left to do.
      IF current_row IS NOT NULL AND current_row->>'deleted_at' IS NULL THEN
        EXECUTE format('DELETE FROM public.%I WHERE id = $1', tbl) USING target;
      END IF;
      RETURN TRUE;
    END IF;

    IF current_row IS NULL OR current_row->>'deleted_at' IS NOT NULL THEN RAISE EXCEPTION 'This record no longer exists'; END IF;
    IF NOT current_row @> COALESCE(p_params->'expect', '{}') THEN
      RAISE EXCEPTION 'This record was changed on another device. Check it and make the change again.';
    END IF;
    IF fields IS NOT NULL THEN
      EXECUTE format('UPDATE public.%1$I t SET (%2$s) = (SELECT %2$s FROM jsonb_populate_record(t, $1)) WHERE id = $2',
        tbl, array_to_string(fields, ', ')) USING p_params->'row', target;
    END IF;
    RETURN TRUE;
  END IF;

  CASE p_name
    WHEN 'create_contract' THEN
      PERFORM create_contract_with_ids(p_params->'ids', (p_params->>'tenant_id')::UUID, (p_params->>'room_id')::UUID,
        (p_params->>'start_date')::DATE, (p_params->>'end_date')::DATE, (p_params->>'monthly_rent')::NUMERIC,
        (p_params->>'deposit_amount')::NUMERIC, p_params->>'notes');
    WHEN 'update_contract_terms' THEN
      had_deposit := EXISTS (SELECT 1 FROM deposits WHERE contract_id = target);
      PERFORM update_contract_terms(target, (p_params->>'monthly_rent')::NUMERIC, (p_params->>'deposit_amount')::NUMERIC,
        p_params->>'notes', (p_params->>'today')::DATE);
      IF NOT had_deposit THEN
        UPDATE deposits SET id = (p_params->>'deposit_id')::UUID WHERE contract_id = target AND p_params->>'deposit_id' IS NOT NULL;
      END IF;
    WHEN 'terminate_contract' THEN
      PERFORM terminate_contract(target, p_params->>'reason', (p_params->>'today')::DATE);
    WHEN 'receive_payment' THEN
      PERFORM receive_payment(target, (p_params->>'amount')::NUMERIC, (p_params->>'date')::DATE);
    WHEN 'settle_deposit' THEN
      PERFORM settle_deposit(target, (p_params->>'refund')::NUMERIC, p_params->>'notes', (p_params->>'date')::DATE);
    WHEN 'generate_invoice' THEN
      PERFORM generate_monthly_invoice_with_id((p_params->>'invoice_id')::UUID, (p_params->>'contract_id')::UUID, (p_params->>'month')::DATE);
    WHEN 'save_utility_bill' THEN
      PERFORM save_utility_bill(target, p_params->'bill', p_params->'shares');
    ELSE RAISE EXCEPTION 'Invalid change';
  END CASE;
  RETURN TRUE;
END $$;

-- ---------------------------------------------------------------------
-- 5. How every account is doing, for the super admin only
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION admin_account_overview(p_today DATE DEFAULT CURRENT_DATE)
RETURNS TABLE (
  user_id UUID, last_sign_in_at TIMESTAMPTZ, last_change_at TIMESTAMPTZ, buildings BIGINT, rooms BIGINT, occupied_rooms BIGINT,
  tenants BIGINT, active_contracts BIGINT, received_this_month NUMERIC, received_total NUMERIC, due_now NUMERIC
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_super_admin() THEN RAISE EXCEPTION 'Only super admins can open this page.' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT u.id, a.last_sign_in_at,
    GREATEST((SELECT MAX(s.created_at) FROM sync_operations s WHERE s.user_id = u.id),
             (SELECT MAX(l.created_at) FROM audit_logs l WHERE l.user_id = u.id),
             (SELECT MAX(b.updated_at) FROM buildings b WHERE b.user_id = u.id)),
    (SELECT COUNT(*) FROM buildings b WHERE b.user_id = u.id AND b.deleted_at IS NULL),
    r.total, r.occupied,
    (SELECT COUNT(*) FROM tenants t WHERE t.user_id = u.id AND t.deleted_at IS NULL),
    (SELECT COUNT(*) FROM contracts c WHERE c.user_id = u.id AND c.deleted_at IS NULL AND c.status = 'active'),
    p.month_total, p.all_total, p.due
  FROM users u
  LEFT JOIN auth.users a ON a.id = u.id
  CROSS JOIN LATERAL (
    SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE x.status = 'occupied') AS occupied
    FROM rooms x WHERE x.user_id = u.id AND x.deleted_at IS NULL
  ) r
  CROSS JOIN LATERAL (
    SELECT
      COALESCE(SUM(x.amount_paid) FILTER (WHERE x.status IN ('paid', 'partially_paid')
        AND DATE_TRUNC('month', x.payment_date) = DATE_TRUNC('month', p_today)), 0) AS month_total,
      COALESCE(SUM(x.amount_paid) FILTER (WHERE x.status IN ('paid', 'partially_paid')), 0) AS all_total,
      COALESCE(SUM(x.amount - x.amount_paid) FILTER (WHERE x.status IN ('pending', 'late', 'partially_paid')
        AND x.payment_month <= p_today), 0) AS due
    FROM payments x WHERE x.user_id = u.id AND x.deleted_at IS NULL
  ) p;
END $$;

-- ---------------------------------------------------------------------
-- 6. Function privileges
-- ---------------------------------------------------------------------
DO $$
DECLARE f RECORD;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, p.prorettype = 'trigger'::regtype AS is_trigger
           FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (
             'create_contract', 'create_contract_with_ids', 'generate_monthly_invoice', 'generate_monthly_invoice_with_id',
             'save_utility_bill', 'apply_operation', 'admin_account_overview', 'handle_new_user') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f.sig);
    IF NOT f.is_trigger THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig); END IF;
  END LOOP;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
