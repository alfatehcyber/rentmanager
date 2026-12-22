-- =====================================================================
-- RentManager v2 upgrade: security, data integrity, transactional workflows
--
-- Run AFTER schema, business_logic, integration_migration, pro_upgrade and
-- multi_tenant_migration. Safe to run more than once, and safe to run on a
-- database where RLS had been disabled. Everything runs in one transaction:
-- if any step fails, nothing changes.
-- =====================================================================
BEGIN;

-- ---------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['buildings','apartments','rooms','tenants','contracts','payments',
    'utility_bills','utility_distributions','deposits','invoices','tenant_activities'] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.users(id) ON DELETE CASCADE', tbl);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(user_id)', 'idx_' || tbl || '_user_id', tbl);
  END LOOP;
END $$;

ALTER TABLE payments ADD COLUMN IF NOT EXISTS amount_paid DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS is_advance BOOLEAN NOT NULL DEFAULT FALSE;

-- The old generated column ignored paid_amount, so a paid invoice still showed the full balance.
ALTER TABLE invoices DROP COLUMN IF EXISTS remaining_balance;
ALTER TABLE invoices ADD COLUMN remaining_balance DECIMAL(10,2) GENERATED ALWAYS AS (
  monthly_rent + electricity + water + internet + gas + maintenance + other_charges
  - discount + late_fees + previous_balance - paid_amount
) STORED;

CREATE INDEX IF NOT EXISTS idx_payments_contract_id ON payments(contract_id);
CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_deposits_contract_id ON deposits(contract_id);
CREATE INDEX IF NOT EXISTS idx_deposits_tenant_id ON deposits(tenant_id);
CREATE INDEX IF NOT EXISTS idx_invoices_contract_id ON invoices(contract_id);

-- ---------------------------------------------------------------------
-- 2. Role helpers
-- ---------------------------------------------------------------------
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('super_admin', 'admin', 'manager', 'staff', 'user'));

CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'super_admin');
$$;

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO users (id, full_name, email, role)
  VALUES (NEW.id, COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), NEW.email), NEW.email, 'admin')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- Without this, any signed-in user could make themselves super_admin with one API call.
-- auth.uid() is NULL in the SQL editor, so the first super admin can still be set there.
CREATE OR REPLACE FUNCTION guard_user_privileges()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR is_super_admin() THEN RETURN NEW; END IF;
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Only a super admin can change roles' USING ERRCODE = '42501';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'Account id and email cannot be changed here' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trigger_guard_user_privileges ON users;
CREATE TRIGGER trigger_guard_user_privileges BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION guard_user_privileges();

-- ---------------------------------------------------------------------
-- 3. Repair existing data (row triggers off, so old rules cannot block it)
-- ---------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
  only_super UUID;
  tables TEXT[] := ARRAY['buildings','apartments','rooms','tenants','contracts','payments',
    'utility_bills','utility_distributions','deposits','invoices','tenant_activities'];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE public.%I DISABLE TRIGGER USER', tbl);
  END LOOP;

  -- Rows created before user_id existed have no owner and would vanish once RLS is on.
  -- They go to the super admin when there is exactly one; children follow their parent.
  IF (SELECT COUNT(*) FROM users WHERE role = 'super_admin') = 1 THEN
    SELECT id INTO only_super FROM users WHERE role = 'super_admin';
    UPDATE buildings SET user_id = only_super WHERE user_id IS NULL;
  END IF;
  UPDATE apartments a SET user_id = b.user_id FROM buildings b WHERE a.user_id IS NULL AND b.id = a.building_id;
  UPDATE rooms r SET user_id = a.user_id FROM apartments a WHERE r.user_id IS NULL AND a.id = r.apartment_id;
  UPDATE contracts c SET user_id = r.user_id FROM rooms r WHERE c.user_id IS NULL AND r.id = c.room_id;
  UPDATE tenants t SET user_id = c.user_id FROM contracts c WHERE t.user_id IS NULL AND c.tenant_id = t.id;
  IF only_super IS NOT NULL THEN
    UPDATE tenants SET user_id = only_super WHERE user_id IS NULL;
  END IF;
  UPDATE payments p SET user_id = c.user_id FROM contracts c WHERE p.user_id IS NULL AND c.id = p.contract_id;
  UPDATE deposits d SET user_id = c.user_id FROM contracts c WHERE d.user_id IS NULL AND c.id = d.contract_id;
  UPDATE invoices i SET user_id = c.user_id FROM contracts c WHERE i.user_id IS NULL AND c.id = i.contract_id;
  UPDATE utility_bills u SET user_id = a.user_id FROM apartments a WHERE u.user_id IS NULL AND a.id = u.apartment_id;
  UPDATE utility_distributions d SET user_id = u.user_id FROM utility_bills u WHERE d.user_id IS NULL AND u.id = d.utility_bill_id;
  UPDATE tenant_activities x SET user_id = t.user_id FROM tenants t WHERE x.user_id IS NULL AND t.id = x.tenant_id;

  -- v1 converted local midnight to UTC, so east of Greenwich (Malaysia is UTC+8) every
  -- generated rent was stored on the last day of the PREVIOUS month. Move those forward.
  UPDATE payments SET payment_month = payment_month + 1
  WHERE notes LIKE 'Auto-generated for %'
    AND payment_month = (DATE_TRUNC('month', payment_month) + INTERVAL '1 month - 1 day')::DATE;
  UPDATE payments SET payment_month = DATE_TRUNC('month', payment_month)::DATE
  WHERE payment_month <> DATE_TRUNC('month', payment_month)::DATE;

  UPDATE payments SET amount_paid = amount WHERE status IN ('paid', 'partially_paid') AND amount_paid = 0;
  UPDATE tenants SET email = NULL WHERE TRIM(email) = '';

  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER USER', tbl);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 4. Uniqueness: per landlord, and ignoring deleted rows
-- ---------------------------------------------------------------------
-- Global phone/email uniqueness let one landlord block (and detect) another's tenants.
ALTER TABLE tenants DROP CONSTRAINT IF EXISTS unique_tenant_phone;
ALTER TABLE tenants DROP CONSTRAINT IF EXISTS unique_tenant_email;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tenants_owner_phone ON tenants(user_id, phone) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tenants_owner_email ON tenants(user_id, LOWER(email)) WHERE deleted_at IS NULL AND email IS NOT NULL;

-- A deleted apartment or room must not reserve its number forever.
ALTER TABLE apartments DROP CONSTRAINT IF EXISTS apartments_building_id_apartment_number_key;
ALTER TABLE rooms DROP CONSTRAINT IF EXISTS rooms_apartment_id_room_number_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_apartments_number ON apartments(building_id, apartment_number) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_rooms_number ON rooms(apartment_id, room_number) WHERE deleted_at IS NULL;

-- Several differently named custom bills are allowed in one month.
ALTER TABLE utility_bills DROP CONSTRAINT IF EXISTS utility_bills_apartment_id_utility_type_billing_month_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_utility_bills_period
  ON utility_bills(apartment_id, utility_type, billing_month, COALESCE(LOWER(custom_name), '')) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------
-- 5. Validation triggers
-- ---------------------------------------------------------------------
-- v1 ran the "contract must be active" rule on UPDATE too, so overdue rent could never be
-- collected, or cancelled, once a contract ended.
CREATE OR REPLACE FUNCTION validate_payment()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  contract_status TEXT;
BEGIN
  IF NEW.amount <= 0 THEN RAISE EXCEPTION 'Payment amount must be greater than zero'; END IF;
  NEW.payment_month := DATE_TRUNC('month', NEW.payment_month)::DATE;

  IF TG_OP = 'INSERT' THEN
    SELECT status INTO contract_status FROM contracts WHERE id = NEW.contract_id;
    IF contract_status IS NULL THEN RAISE EXCEPTION 'Contract not found'; END IF;
    IF contract_status <> 'active' THEN
      RAISE EXCEPTION 'Payments can only be recorded for active contracts. This contract is: %', contract_status;
    END IF;
  END IF;

  -- One rent record per contract and month. Other types may repeat.
  IF NEW.payment_type = 'rent' AND NEW.status NOT IN ('cancelled', 'refunded') AND NEW.deleted_at IS NULL
     AND (TG_OP = 'INSERT' OR NEW.payment_month <> OLD.payment_month OR NEW.contract_id <> OLD.contract_id
          OR NEW.payment_type IS DISTINCT FROM OLD.payment_type OR OLD.status IN ('cancelled', 'refunded'))
     AND EXISTS (
       SELECT 1 FROM payments p
       WHERE p.contract_id = NEW.contract_id AND p.payment_month = NEW.payment_month
         AND p.payment_type = 'rent' AND p.status NOT IN ('cancelled', 'refunded')
         AND p.deleted_at IS NULL AND p.id <> NEW.id
     ) THEN
    RAISE EXCEPTION 'A payment for this billing period already exists';
  END IF;

  -- Keep status and the money received consistent.
  IF NEW.status = 'partially_paid' AND NEW.amount_paid >= NEW.amount THEN NEW.status := 'paid'; END IF;
  IF NEW.status = 'paid' THEN
    NEW.amount_paid := NEW.amount;
    NEW.payment_date := COALESCE(NEW.payment_date, CURRENT_DATE);
  ELSIF NEW.status = 'partially_paid' THEN
    IF NEW.amount_paid <= 0 THEN RAISE EXCEPTION 'A partial payment needs the amount received'; END IF;
    NEW.payment_date := COALESCE(NEW.payment_date, CURRENT_DATE);
  ELSIF NEW.status IN ('pending', 'late') THEN
    NEW.amount_paid := 0;
    NEW.payment_date := NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION validate_contract()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.end_date <= NEW.start_date THEN RAISE EXCEPTION 'End date must be after start date'; END IF;
  IF NEW.status = 'active' AND NEW.deleted_at IS NULL AND EXISTS (
    SELECT 1 FROM contracts c
    WHERE c.room_id = NEW.room_id AND c.status = 'active' AND c.deleted_at IS NULL AND c.id <> NEW.id
      AND c.start_date <= NEW.end_date AND c.end_date >= NEW.start_date
  ) THEN
    RAISE EXCEPTION 'This room already has an active contract for this period';
  END IF;
  RETURN NEW;
END $$;

-- v1 marked the room occupied for any new contract, and freed rooms under maintenance.
CREATE OR REPLACE FUNCTION sync_room_status_on_contract()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_setting('app.hard_delete', TRUE) = 'on' THEN RETURN NULL; END IF;
  IF TG_OP <> 'DELETE' AND NEW.status = 'active' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active' THEN
      UPDATE rooms SET status = 'occupied' WHERE id = NEW.room_id;
    END IF;
  ELSIF TG_OP <> 'INSERT' AND OLD.status = 'active' THEN
    UPDATE rooms SET status = 'available'
    WHERE id = OLD.room_id AND status = 'occupied'
      AND NOT EXISTS (SELECT 1 FROM contracts c WHERE c.room_id = OLD.room_id AND c.status = 'active' AND c.id <> OLD.id);
  END IF;
  RETURN NULL;
END $$;

-- The app treats "occupied" as "has an active contract", so bring older rows in line.
UPDATE rooms r SET status = 'occupied'
WHERE status <> 'occupied' AND EXISTS (SELECT 1 FROM contracts c WHERE c.room_id = r.id AND c.status = 'active' AND c.deleted_at IS NULL);
UPDATE rooms r SET status = 'available'
WHERE status = 'occupied' AND NOT EXISTS (SELECT 1 FROM contracts c WHERE c.room_id = r.id AND c.status = 'active' AND c.deleted_at IS NULL);

-- ---------------------------------------------------------------------
-- 6. Soft delete (financial history is never cascaded away)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION soft_delete_row()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- Only admin_delete_user() sets this, to really remove an account.
  IF current_setting('app.hard_delete', TRUE) = 'on' THEN RETURN OLD; END IF;

  IF TG_TABLE_NAME = 'buildings' AND EXISTS (SELECT 1 FROM apartments WHERE building_id = OLD.id AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Cannot delete building: it still contains apartments.';
  ELSIF TG_TABLE_NAME = 'apartments' AND EXISTS (SELECT 1 FROM rooms WHERE apartment_id = OLD.id AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Cannot delete apartment: it still contains rooms.';
  ELSIF TG_TABLE_NAME = 'rooms' AND EXISTS (SELECT 1 FROM contracts WHERE room_id = OLD.id AND status = 'active') THEN
    RAISE EXCEPTION 'Cannot delete room: it has an active contract.';
  ELSIF TG_TABLE_NAME = 'tenants' AND EXISTS (SELECT 1 FROM contracts WHERE tenant_id = OLD.id AND status = 'active') THEN
    RAISE EXCEPTION 'Cannot delete tenant: they have an active contract.';
  ELSIF TG_TABLE_NAME = 'contracts' AND to_jsonb(OLD)->>'status' = 'active' THEN
    RAISE EXCEPTION 'Cannot delete an active contract. Terminate it first.';
  END IF;

  EXECUTE format('UPDATE public.%I SET deleted_at = NOW() WHERE id = $1', TG_TABLE_NAME) USING OLD.id;
  RETURN NULL;
END $$;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['buildings','apartments','rooms','tenants','contracts','payments','invoices'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'trigger_soft_delete_' || tbl, tbl);
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION soft_delete_row()',
      'trigger_soft_delete_' || tbl, tbl);
  END LOOP;
END $$;
DROP TRIGGER IF EXISTS trigger_prevent_building_delete ON buildings;
DROP TRIGGER IF EXISTS trigger_prevent_apartment_delete ON apartments;
DROP TRIGGER IF EXISTS trigger_prevent_room_delete ON rooms;
DROP TRIGGER IF EXISTS trigger_prevent_tenant_delete ON tenants;

-- ---------------------------------------------------------------------
-- 7. Invoice balances follow their payments
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION recalculate_invoice(p_invoice_id UUID)
RETURNS void LANGUAGE sql SET search_path = public AS $$
  UPDATE invoices i SET
    paid_amount = s.received,
    status = CASE
      WHEN i.status = 'cancelled' THEN 'cancelled'
      WHEN s.received >= i.total_due AND s.received > 0 THEN 'paid'
      WHEN s.received > 0 THEN 'partial'
      WHEN i.status IN ('paid', 'partial') THEN 'sent'
      ELSE i.status END,
    updated_at = NOW()
  FROM (SELECT COALESCE(SUM(amount_paid), 0) AS received FROM payments
        WHERE invoice_id = p_invoice_id AND status IN ('paid', 'partially_paid') AND deleted_at IS NULL) s
  WHERE i.id = p_invoice_id;
$$;

CREATE OR REPLACE FUNCTION update_invoice_on_payment()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.invoice_id IS NOT NULL THEN PERFORM recalculate_invoice(NEW.invoice_id); END IF;
  IF TG_OP = 'UPDATE' AND OLD.invoice_id IS NOT NULL AND OLD.invoice_id IS DISTINCT FROM NEW.invoice_id THEN
    PERFORM recalculate_invoice(OLD.invoice_id);
  END IF;
  RETURN NULL;
END $$;

-- ---------------------------------------------------------------------
-- 8. Transactional workflows (all steps succeed, or none do)
-- These run as the caller, so RLS still applies.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION rent_period_count(p_start DATE, p_end DATE)
RETURNS INTEGER LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  -- Months started before the end date: 1 Jan - 31 Dec = 12, 15 Jan - 15 Jul = 6.
  SELECT COUNT(*)::INTEGER FROM generate_series(0, 1200) n
  WHERE (p_start + make_interval(months => n))::DATE < p_end;
$$;

CREATE OR REPLACE FUNCTION log_audit(p_action TEXT, p_type TEXT, p_id UUID, p_old JSONB, p_new JSONB, p_notes TEXT)
RETURNS void LANGUAGE sql SET search_path = public AS $$
  INSERT INTO audit_logs (user_id, action, entity_type, entity_id, previous_value, new_value, notes)
  VALUES (auth.uid(), p_action, p_type, p_id, p_old, p_new, p_notes);
$$;

CREATE OR REPLACE FUNCTION create_contract(
  p_tenant_id UUID, p_room_id UUID, p_start_date DATE, p_end_date DATE,
  p_monthly_rent NUMERIC, p_deposit_amount NUMERIC DEFAULT 0, p_notes TEXT DEFAULT NULL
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

  INSERT INTO contracts (tenant_id, room_id, start_date, end_date, monthly_rent, deposit_amount, notes, status, user_id)
  VALUES (p_tenant_id, p_room_id, p_start_date, p_end_date, p_monthly_rent, COALESCE(p_deposit_amount, 0),
          NULLIF(p_notes, ''), 'active', auth.uid())
  RETURNING * INTO c;

  periods := rent_period_count(p_start_date, p_end_date);
  INSERT INTO payments (contract_id, tenant_id, room_id, user_id, amount, payment_month, status, payment_type)
  SELECT c.id, c.tenant_id, c.room_id, c.user_id, c.monthly_rent,
         (DATE_TRUNC('month', p_start_date) + make_interval(months => n))::DATE, 'pending', 'rent'
  FROM generate_series(0, periods - 1) n;

  INSERT INTO tenant_activities (tenant_id, user_id, activity_type, title, description, entity_type, entity_id, amount)
  VALUES (c.tenant_id, c.user_id, 'contract_signed', 'Contract Signed', 'Room ' || room.room_number, 'contract', c.id, c.monthly_rent);

  IF c.deposit_amount > 0 THEN
    INSERT INTO deposits (tenant_id, contract_id, user_id, amount, status)
    VALUES (c.tenant_id, c.id, c.user_id, c.deposit_amount, 'held');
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

-- Edits rent, deposit and notes. A new rent applies to unpaid future months only.
CREATE OR REPLACE FUNCTION update_contract_terms(
  p_contract_id UUID, p_monthly_rent NUMERIC, p_deposit_amount NUMERIC, p_notes TEXT, p_today DATE DEFAULT CURRENT_DATE
) RETURNS contracts LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  before contracts;
  c contracts;
BEGIN
  SELECT * INTO before FROM contracts WHERE id = p_contract_id AND deleted_at IS NULL FOR UPDATE;
  IF before.id IS NULL THEN RAISE EXCEPTION 'Contract not found'; END IF;
  IF COALESCE(p_monthly_rent, 0) <= 0 THEN RAISE EXCEPTION 'Monthly rent must be greater than zero.'; END IF;

  IF COALESCE(p_deposit_amount, 0) <> COALESCE(before.deposit_amount, 0) THEN
    IF EXISTS (SELECT 1 FROM deposits WHERE contract_id = before.id AND status <> 'held') THEN
      RAISE EXCEPTION 'This deposit has already been settled and cannot be changed';
    END IF;
    IF COALESCE(p_deposit_amount, 0) = 0 THEN
      DELETE FROM deposits WHERE contract_id = before.id;
    ELSE
      UPDATE deposits SET amount = p_deposit_amount, updated_at = NOW() WHERE contract_id = before.id;
      IF NOT FOUND THEN
        INSERT INTO deposits (tenant_id, contract_id, user_id, amount, status)
        VALUES (before.tenant_id, before.id, before.user_id, p_deposit_amount, 'held');
      END IF;
    END IF;
  END IF;

  UPDATE contracts SET monthly_rent = p_monthly_rent, deposit_amount = COALESCE(p_deposit_amount, 0), notes = NULLIF(p_notes, '')
  WHERE id = before.id RETURNING * INTO c;

  IF c.monthly_rent <> before.monthly_rent THEN
    UPDATE payments SET amount = c.monthly_rent
    WHERE contract_id = c.id AND payment_type = 'rent' AND status = 'pending' AND deleted_at IS NULL
      AND payment_month > DATE_TRUNC('month', p_today);
  END IF;
  PERFORM log_audit('CONTRACT_UPDATED', 'contract', c.id, to_jsonb(before), to_jsonb(c), NULL);
  RETURN c;
END $$;

-- Shared by termination and expiry. Only months that have not started are cancelled:
-- v1 cancelled everything pending, which erased rent the tenant still owed.
CREATE OR REPLACE FUNCTION close_contract(p_contract_id UUID, p_status TEXT, p_reason TEXT, p_today DATE)
RETURNS contracts LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  before contracts;
  c contracts;
  who TEXT;
  room_no TEXT;
BEGIN
  IF p_status NOT IN ('terminated', 'expired') THEN RAISE EXCEPTION 'Invalid status'; END IF;
  SELECT * INTO before FROM contracts WHERE id = p_contract_id AND deleted_at IS NULL FOR UPDATE;
  IF before.id IS NULL THEN RAISE EXCEPTION 'Contract not found'; END IF;
  IF before.status <> 'active' THEN RAISE EXCEPTION 'Only an active contract can be closed'; END IF;

  UPDATE contracts SET status = p_status, notes = CONCAT_WS(E'\n', NULLIF(notes, ''), NULLIF(p_reason, ''))
  WHERE id = before.id RETURNING * INTO c;
  UPDATE payments SET status = 'cancelled'
  WHERE contract_id = c.id AND status = 'pending' AND deleted_at IS NULL
    AND payment_month > DATE_TRUNC('month', p_today);

  SELECT full_name INTO who FROM tenants WHERE id = c.tenant_id;
  SELECT room_number INTO room_no FROM rooms WHERE id = c.room_id;
  INSERT INTO tenant_activities (tenant_id, user_id, activity_type, title, description, entity_type, entity_id)
  VALUES (c.tenant_id, c.user_id, 'contract_' || p_status, 'Contract ' || INITCAP(p_status),
          CONCAT_WS('. ', 'Room ' || room_no, NULLIF(p_reason, '')), 'contract', c.id);
  PERFORM log_audit('CONTRACT_' || UPPER(p_status), 'contract', c.id, to_jsonb(before), to_jsonb(c), p_reason);
  INSERT INTO notifications (user_id, title, message, type, link, entity_type, entity_id)
  VALUES (COALESCE(c.user_id, auth.uid()), 'Contract ' || INITCAP(p_status), format('%s - %s', who, room_no),
          CASE p_status WHEN 'expired' THEN 'danger' ELSE 'warning' END, '/contracts', 'contract', c.id);
  RETURN c;
END $$;

CREATE OR REPLACE FUNCTION terminate_contract(p_contract_id UUID, p_reason TEXT DEFAULT NULL, p_today DATE DEFAULT CURRENT_DATE)
RETURNS contracts LANGUAGE sql SET search_path = public AS $$
  SELECT close_contract(p_contract_id, 'terminated', p_reason, p_today);
$$;

-- Adds money received to an existing payment record; the amount due is never overwritten.
CREATE OR REPLACE FUNCTION receive_payment(p_payment_id UUID, p_amount NUMERIC, p_date DATE DEFAULT CURRENT_DATE)
RETURNS payments LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  before payments;
  p payments;
BEGIN
  SELECT * INTO before FROM payments WHERE id = p_payment_id AND deleted_at IS NULL FOR UPDATE;
  IF before.id IS NULL THEN RAISE EXCEPTION 'Payment not found'; END IF;
  IF before.status NOT IN ('pending', 'late', 'partially_paid') THEN RAISE EXCEPTION 'This payment is already settled'; END IF;
  IF COALESCE(p_amount, 0) <= 0 THEN RAISE EXCEPTION 'Enter a valid amount'; END IF;
  IF p_amount > before.amount - before.amount_paid THEN RAISE EXCEPTION 'Amount exceeds the balance due'; END IF;

  UPDATE payments SET
    amount_paid = before.amount_paid + p_amount,
    status = CASE WHEN before.amount_paid + p_amount >= before.amount THEN 'paid' ELSE 'partially_paid' END,
    payment_date = p_date
  WHERE id = before.id RETURNING * INTO p;

  INSERT INTO tenant_activities (tenant_id, user_id, activity_type, title, description, entity_type, entity_id, amount)
  VALUES (p.tenant_id, p.user_id, 'payment_made', 'Payment Received', p.reference_number, 'payment', p.id, p_amount);
  PERFORM log_audit('PAYMENT_RECEIVED', 'payment', p.id, to_jsonb(before), to_jsonb(p), NULL);
  RETURN p;
END $$;

CREATE OR REPLACE FUNCTION settle_deposit(p_deposit_id UUID, p_refund NUMERIC, p_notes TEXT DEFAULT NULL, p_date DATE DEFAULT CURRENT_DATE)
RETURNS deposits LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  before deposits;
  d deposits;
BEGIN
  SELECT * INTO before FROM deposits WHERE id = p_deposit_id FOR UPDATE;
  IF before.id IS NULL THEN RAISE EXCEPTION 'Deposit not found'; END IF;
  IF before.status <> 'held' THEN RAISE EXCEPTION 'This deposit has already been settled'; END IF;
  IF p_refund IS NULL OR p_refund < 0 OR p_refund > before.amount THEN
    RAISE EXCEPTION 'The refund must be between zero and the deposit amount';
  END IF;
  UPDATE deposits SET refund_amount = p_refund, refund_date = p_date, refund_notes = NULLIF(p_notes, ''), updated_at = NOW(),
    status = CASE WHEN p_refund = 0 THEN 'forfeited' WHEN p_refund < amount THEN 'partially_refunded' ELSE 'refunded' END
  WHERE id = before.id RETURNING * INTO d;
  INSERT INTO tenant_activities (tenant_id, user_id, activity_type, title, description, entity_type, entity_id, amount)
  VALUES (d.tenant_id, d.user_id, CASE WHEN p_refund = 0 THEN 'deposit_forfeited' ELSE 'deposit_refunded' END,
          CASE WHEN p_refund = 0 THEN 'Deposit Forfeited' ELSE 'Deposit Refunded' END, d.refund_notes, 'deposit', d.id, p_refund);
  PERFORM log_audit('DEPOSIT_SETTLED', 'deposit', d.id, to_jsonb(before), to_jsonb(d), NULL);
  RETURN d;
END $$;

-- Saves a bill with its room shares in one step. v1 deleted the shares first and re-inserted them,
-- which lost them if the second request failed, and reset who had already paid.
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
    INSERT INTO utility_bills (apartment_id, utility_type, custom_name, billing_month, total_amount, distribution_method, occupied_only, notes, user_id)
    VALUES (b.apartment_id, b.utility_type, b.custom_name, DATE_TRUNC('month', b.billing_month), b.total_amount, b.distribution_method, b.occupied_only, b.notes, auth.uid())
    RETURNING * INTO b;
  ELSE
    UPDATE utility_bills SET apartment_id = b.apartment_id, utility_type = b.utility_type, custom_name = b.custom_name,
      billing_month = DATE_TRUNC('month', b.billing_month), total_amount = b.total_amount,
      distribution_method = b.distribution_method, occupied_only = b.occupied_only, notes = b.notes, updated_at = NOW()
    WHERE id = p_id RETURNING * INTO b;
    IF b.id IS NULL THEN RAISE EXCEPTION 'Bill not found'; END IF;
  END IF;

  DELETE FROM utility_distributions WHERE utility_bill_id = b.id;
  INSERT INTO utility_distributions (utility_bill_id, room_id, amount, percentage, is_paid, paid_amount, user_id)
  SELECT b.id, r.id, x.amount, x.percentage, r.id = ANY (paid), CASE WHEN r.id = ANY (paid) THEN x.amount ELSE 0 END, b.user_id
  FROM jsonb_to_recordset(p_shares) AS x(room_id UUID, amount NUMERIC, percentage NUMERIC)
  JOIN rooms r ON r.id = x.room_id AND r.apartment_id = b.apartment_id;
  IF (SELECT SUM(amount) FROM utility_distributions WHERE utility_bill_id = b.id) IS DISTINCT FROM b.total_amount THEN
    RAISE EXCEPTION 'The rooms must belong to the apartment of the bill';
  END IF;
  RETURN b;
END $$;

-- v1 omitted user_id, gas, maintenance and custom charges, and never linked the rent payment.
DROP FUNCTION IF EXISTS generate_monthly_invoice(UUID, DATE);
CREATE FUNCTION generate_monthly_invoice(p_contract_id UUID, p_billing_month DATE)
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

  INSERT INTO invoices (tenant_id, room_id, contract_id, user_id, invoice_number, billing_month, monthly_rent,
                        electricity, water, internet, gas, maintenance, other_charges, status)
  SELECT c.tenant_id, c.room_id, c.id, c.user_id, '', m,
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

-- Called when the app opens: marks overdue rent, expires finished contracts, warns 30 days ahead.
-- v1 had the overdue function but nothing ever called it.
CREATE OR REPLACE FUNCTION sync_rental_status(p_today DATE DEFAULT CURRENT_DATE)
RETURNS JSONB LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  today DATE := GREATEST(CURRENT_DATE - 1, LEAST(CURRENT_DATE + 1, p_today)); -- time zones only
  overdue INTEGER;
  expired INTEGER := 0;
  r RECORD;
BEGIN
  UPDATE payments SET status = 'late'
  WHERE user_id = auth.uid() AND status = 'pending' AND deleted_at IS NULL AND payment_month < DATE_TRUNC('month', today);
  GET DIAGNOSTICS overdue = ROW_COUNT;

  FOR r IN SELECT id FROM contracts WHERE user_id = auth.uid() AND status = 'active' AND deleted_at IS NULL AND end_date < today LOOP
    PERFORM close_contract(r.id, 'expired', NULL, today);
    expired := expired + 1;
  END LOOP;

  INSERT INTO notifications (user_id, title, message, type, link, entity_type, entity_id, priority)
  SELECT c.user_id, 'Contract Expiring Soon', format('%s - %s (%s)', t.full_name, rm.room_number, c.end_date),
         'warning', '/contracts', 'contract', c.id, 1
  FROM contracts c JOIN tenants t ON t.id = c.tenant_id JOIN rooms rm ON rm.id = c.room_id
  WHERE c.user_id = auth.uid() AND c.status = 'active' AND c.deleted_at IS NULL AND c.end_date BETWEEN today AND today + 30
    AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.entity_id = c.id AND n.title = 'Contract Expiring Soon');

  RETURN jsonb_build_object('overdue', overdue, 'expired', expired);
END $$;

DROP FUNCTION IF EXISTS update_overdue_payments();
DROP FUNCTION IF EXISTS expire_past_contracts();
DROP FUNCTION IF EXISTS distribute_utility_bill(UUID, TEXT, BOOLEAN);

-- Some v1 databases have these helpers, added by hand. get_all_users_for_admin gave every
-- account's name and email to anyone, signed in or not. The app now reads tables through RLS.
DROP FUNCTION IF EXISTS get_all_users_for_admin();
DROP FUNCTION IF EXISTS admin_get_table_data(TEXT);
DROP FUNCTION IF EXISTS admin_update_user_role(UUID, TEXT);

-- The browser cannot call auth.admin.*, so "Delete User" never worked in v1.
-- Dropped first: an older version has another return type, which CREATE OR REPLACE rejects.
DROP FUNCTION IF EXISTS admin_delete_user(UUID);
CREATE OR REPLACE FUNCTION admin_delete_user(p_user_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_super_admin() THEN RAISE EXCEPTION 'Only super admins can delete users' USING ERRCODE = '42501'; END IF;
  IF p_user_id = auth.uid() THEN RAISE EXCEPTION 'You cannot delete your own account'; END IF;
  PERFORM set_config('app.hard_delete', 'on', TRUE);
  UPDATE payments SET invoice_id = NULL WHERE user_id = p_user_id AND invoice_id IS NOT NULL;
  DELETE FROM auth.users WHERE id = p_user_id;
  PERFORM set_config('app.hard_delete', 'off', TRUE);
END $$;

-- ---------------------------------------------------------------------
-- 9. Row Level Security
-- ---------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
  pol RECORD;
  parent_check TEXT;
  owned TEXT[] := ARRAY['buildings','apartments','rooms','tenants','contracts','payments',
    'utility_bills','utility_distributions','deposits','invoices','tenant_activities','audit_logs','notifications'];
BEGIN
  -- Start clean: any leftover permissive policy would be OR-ed with the new ones.
  FOR pol IN SELECT tablename, policyname FROM pg_policies
             WHERE schemaname = 'public' AND tablename = ANY (owned || ARRAY['users']) LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', pol.policyname, pol.tablename);
  END LOOP;

  FOREACH tbl IN ARRAY owned || ARRAY['users'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
  END LOOP;

  FOREACH tbl IN ARRAY owned LOOP
    -- A new row must hang off a parent with the same owner.
    parent_check := CASE tbl
      WHEN 'apartments' THEN 'EXISTS (SELECT 1 FROM buildings x WHERE x.id = building_id AND x.user_id = apartments.user_id)'
      WHEN 'rooms' THEN 'EXISTS (SELECT 1 FROM apartments x WHERE x.id = apartment_id AND x.user_id = rooms.user_id)'
      WHEN 'utility_bills' THEN 'EXISTS (SELECT 1 FROM apartments x WHERE x.id = apartment_id AND x.user_id = utility_bills.user_id)'
      WHEN 'utility_distributions' THEN 'EXISTS (SELECT 1 FROM utility_bills x WHERE x.id = utility_bill_id AND x.user_id = utility_distributions.user_id)'
      WHEN 'contracts' THEN 'EXISTS (SELECT 1 FROM rooms x WHERE x.id = room_id AND x.user_id = contracts.user_id)
                             AND EXISTS (SELECT 1 FROM tenants x WHERE x.id = tenant_id AND x.user_id = contracts.user_id)'
      WHEN 'payments' THEN 'EXISTS (SELECT 1 FROM contracts x WHERE x.id = contract_id AND x.user_id = payments.user_id)'
      WHEN 'deposits' THEN 'EXISTS (SELECT 1 FROM contracts x WHERE x.id = contract_id AND x.user_id = deposits.user_id)'
      WHEN 'invoices' THEN 'EXISTS (SELECT 1 FROM contracts x WHERE x.id = contract_id AND x.user_id = invoices.user_id)'
      WHEN 'tenant_activities' THEN 'EXISTS (SELECT 1 FROM tenants x WHERE x.id = tenant_id AND x.user_id = tenant_activities.user_id)'
      ELSE 'TRUE' END;
    EXECUTE format('CREATE POLICY owner_select ON public.%I FOR SELECT TO authenticated
      USING (user_id = (SELECT auth.uid()) OR (SELECT is_super_admin()))', tbl);
    EXECUTE format('CREATE POLICY owner_insert ON public.%I FOR INSERT TO authenticated
      WITH CHECK ((user_id = (SELECT auth.uid()) OR (SELECT is_super_admin())) AND %s)', tbl, parent_check);
    -- The audit trail is append-only.
    IF tbl <> 'audit_logs' THEN
      EXECUTE format('CREATE POLICY owner_update ON public.%I FOR UPDATE TO authenticated
        USING (user_id = (SELECT auth.uid()) OR (SELECT is_super_admin()))
        WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT is_super_admin()))', tbl);
      EXECUTE format('CREATE POLICY owner_delete ON public.%I FOR DELETE TO authenticated
        USING (user_id = (SELECT auth.uid()) OR (SELECT is_super_admin()))', tbl);
    END IF;
  END LOOP;

  CREATE POLICY users_select ON users FOR SELECT TO authenticated
    USING (id = (SELECT auth.uid()) OR (SELECT is_super_admin()));
  CREATE POLICY users_insert_self ON users FOR INSERT TO authenticated
    WITH CHECK (id = (SELECT auth.uid()) AND role = 'admin');
  CREATE POLICY users_update ON users FOR UPDATE TO authenticated
    USING (id = (SELECT auth.uid()) OR (SELECT is_super_admin()))
    WITH CHECK (id = (SELECT auth.uid()) OR (SELECT is_super_admin()));
END $$;

-- Uploads: each user only reaches files under a folder named after their id.
DROP POLICY IF EXISTS "Authenticated users can upload" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can view" ON storage.objects;
DROP POLICY IF EXISTS "Users can view uploads" ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete files" ON storage.objects;
DROP POLICY IF EXISTS "Super admin can delete files" ON storage.objects;
DROP POLICY IF EXISTS rentmanager_uploads ON storage.objects;
CREATE POLICY rentmanager_uploads ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'uploads' AND ((storage.foldername(name))[1] = auth.uid()::TEXT OR public.is_super_admin()))
  WITH CHECK (bucket_id = 'uploads' AND (storage.foldername(name))[1] = auth.uid()::TEXT);

-- ---------------------------------------------------------------------
-- 10. Views (security_invoker: v1 views bypassed RLS and exposed every landlord's figures)
-- ---------------------------------------------------------------------
DROP VIEW IF EXISTS apartment_stats;       -- unused by the app
DROP VIEW IF EXISTS building_financials;
DROP VIEW IF EXISTS apartment_financials;

-- v1 joined one row per contract, so an apartment with three tenants appeared up to nine times.
CREATE VIEW apartment_financials WITH (security_invoker = on) AS
SELECT a.id AS apartment_id, a.apartment_number, a.building_id, a.user_id,
  COALESCE(rm.total_rooms, 0) AS total_rooms,
  COALESCE(rm.occupied_rooms, 0) AS occupied_rooms,
  COALESCE(rm.available_rooms, 0) AS available_rooms,
  CASE WHEN rm.total_rooms > 0 THEN ROUND(rm.occupied_rooms * 100.0 / rm.total_rooms, 1) ELSE 0 END AS occupancy_rate,
  COALESCE(rent.total, 0) AS monthly_rental_income,
  COALESCE(due.total, 0) AS outstanding_rent,
  COALESCE(util.electricity, 0) AS electricity_cost,
  COALESCE(util.water, 0) AS water_cost,
  COALESCE(util.internet, 0) AS internet_cost,
  COALESCE(util.total, 0) AS utility_cost,
  COALESCE(rent.total, 0) - COALESCE(util.total, 0) AS net_income
FROM apartments a
LEFT JOIN LATERAL (
  SELECT COUNT(*) AS total_rooms, COUNT(*) FILTER (WHERE r.status = 'occupied') AS occupied_rooms,
         COUNT(*) FILTER (WHERE r.status = 'available') AS available_rooms
  FROM rooms r WHERE r.apartment_id = a.id AND r.deleted_at IS NULL
) rm ON TRUE
LEFT JOIN LATERAL (
  SELECT SUM(c.monthly_rent) AS total FROM contracts c JOIN rooms r ON r.id = c.room_id
  WHERE r.apartment_id = a.id AND c.status = 'active' AND c.deleted_at IS NULL
) rent ON TRUE
LEFT JOIN LATERAL (
  -- Only what is due by now; future scheduled months are not debt.
  SELECT SUM(p.amount - p.amount_paid) AS total FROM payments p JOIN rooms r ON r.id = p.room_id
  WHERE r.apartment_id = a.id AND p.deleted_at IS NULL AND p.payment_month <= CURRENT_DATE
    AND p.status IN ('pending', 'late', 'partially_paid')
) due ON TRUE
LEFT JOIN LATERAL (
  SELECT SUM(u.total_amount) AS total,
    SUM(u.total_amount) FILTER (WHERE u.utility_type = 'electricity') AS electricity,
    SUM(u.total_amount) FILTER (WHERE u.utility_type = 'water') AS water,
    SUM(u.total_amount) FILTER (WHERE u.utility_type = 'internet') AS internet
  FROM utility_bills u
  WHERE u.apartment_id = a.id AND u.deleted_at IS NULL AND u.billing_month = DATE_TRUNC('month', CURRENT_DATE)::DATE
) util ON TRUE
WHERE a.deleted_at IS NULL;

CREATE VIEW building_financials WITH (security_invoker = on) AS
SELECT b.id AS building_id, b.name AS building_name, b.user_id,
  COUNT(f.apartment_id) AS total_apartments,
  COALESCE(SUM(f.total_rooms), 0) AS total_rooms,
  COALESCE(SUM(f.occupied_rooms), 0) AS occupied_rooms,
  COALESCE(SUM(f.available_rooms), 0) AS available_rooms,
  CASE WHEN SUM(f.total_rooms) > 0 THEN ROUND(SUM(f.occupied_rooms) * 100.0 / SUM(f.total_rooms), 1) ELSE 0 END AS occupancy_rate,
  COALESCE(SUM(f.monthly_rental_income), 0) AS monthly_revenue,
  COALESCE(SUM(f.outstanding_rent), 0) AS outstanding_payments,
  COALESCE(SUM(f.net_income), 0) AS net_income
FROM buildings b LEFT JOIN apartment_financials f ON f.building_id = b.id
WHERE b.deleted_at IS NULL
GROUP BY b.id;

REVOKE ALL ON apartment_financials, building_financials FROM anon;
GRANT SELECT ON apartment_financials, building_financials TO authenticated;

-- ---------------------------------------------------------------------
-- 11. Function privileges
-- ---------------------------------------------------------------------
DO $$
DECLARE f RECORD;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, p.prorettype = 'trigger'::regtype AS is_trigger
           FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (
             'is_super_admin','create_contract','update_contract_terms','close_contract','terminate_contract','receive_payment',
             'settle_deposit','save_utility_bill','generate_monthly_invoice','sync_rental_status','admin_delete_user','recalculate_invoice',
             'rent_period_count','log_audit','handle_new_user','guard_user_privileges') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f.sig);
    IF NOT f.is_trigger THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig); END IF;
  END LOOP;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- First time only: make yourself the super admin (use your own email).
-- UPDATE users SET role = 'super_admin' WHERE email = 'you@example.com';
