-- =====================================================
-- PROFESSIONAL UPGRADE MIGRATION
-- Run AFTER all previous migrations
-- =====================================================

-- =====================================================
-- 1. SOFT DELETE SUPPORT (add deleted_at to all tables)
-- =====================================================
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE apartments ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- =====================================================
-- 2. TENANT DEPOSITS TABLE
-- =====================================================
CREATE TABLE IF NOT EXISTS deposits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'refunded', 'partially_refunded', 'forfeited')),
  refund_amount DECIMAL(10,2) DEFAULT 0,
  refund_date DATE,
  refund_notes TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- 3. REDESIGNED UTILITY BILLS SYSTEM
-- =====================================================
-- Drop old tables
DROP TABLE IF EXISTS utility_distribution;
DROP TABLE IF EXISTS utilities;

-- Utility bill types enum
CREATE TYPE utility_type AS ENUM ('electricity', 'water', 'internet', 'gas', 'maintenance', 'custom');
CREATE TYPE distribution_method AS ENUM ('equal', 'manual', 'percentage');

-- Main utility bills (per apartment per month per type)
CREATE TABLE IF NOT EXISTS utility_bills (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  apartment_id UUID NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
  utility_type utility_type NOT NULL,
  custom_name TEXT,
  billing_month DATE NOT NULL,
  total_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  distribution_method distribution_method NOT NULL DEFAULT 'equal',
  occupied_only BOOLEAN DEFAULT TRUE,
  is_paid BOOLEAN DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  UNIQUE(apartment_id, utility_type, billing_month)
);

-- Distribution details per room
CREATE TABLE IF NOT EXISTS utility_distributions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  utility_bill_id UUID NOT NULL REFERENCES utility_bills(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  percentage DECIMAL(5,2),
  is_paid BOOLEAN DEFAULT FALSE,
  paid_amount DECIMAL(10,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_utility_bills_apartment ON utility_bills(apartment_id);
CREATE INDEX idx_utility_bills_month ON utility_bills(billing_month);
CREATE INDEX idx_utility_bills_type ON utility_bills(utility_type);
CREATE INDEX idx_utility_distributions_bill ON utility_distributions(utility_bill_id);
CREATE INDEX idx_utility_distributions_room ON utility_distributions(room_id);

-- =====================================================
-- 4. INVOICES & INVOICE ITEMS
-- =====================================================
CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL UNIQUE,
  billing_month DATE NOT NULL,
  monthly_rent DECIMAL(10,2) NOT NULL DEFAULT 0,
  electricity DECIMAL(10,2) DEFAULT 0,
  water DECIMAL(10,2) DEFAULT 0,
  internet DECIMAL(10,2) DEFAULT 0,
  gas DECIMAL(10,2) DEFAULT 0,
  maintenance DECIMAL(10,2) DEFAULT 0,
  other_charges DECIMAL(10,2) DEFAULT 0,
  total_charges DECIMAL(10,2) GENERATED ALWAYS AS (
    monthly_rent + electricity + water + internet + gas + maintenance + other_charges
  ) STORED,
  discount DECIMAL(10,2) DEFAULT 0,
  late_fees DECIMAL(10,2) DEFAULT 0,
  previous_balance DECIMAL(10,2) DEFAULT 0,
  total_due DECIMAL(10,2) GENERATED ALWAYS AS (
    monthly_rent + electricity + water + internet + gas + maintenance + other_charges - discount + late_fees + previous_balance
  ) STORED,
  paid_amount DECIMAL(10,2) DEFAULT 0,
  remaining_balance DECIMAL(10,2) GENERATED ALWAYS AS (
    monthly_rent + electricity + water + internet + gas + maintenance + other_charges - discount + late_fees + previous_balance
  ) STORED,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'partial', 'paid', 'overdue', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_invoices_tenant ON invoices(tenant_id);
CREATE INDEX idx_invoices_room ON invoices(room_id);
CREATE INDEX idx_invoices_month ON invoices(billing_month);
CREATE INDEX idx_invoices_status ON invoices(status);
CREATE INDEX idx_invoices_number ON invoices(invoice_number);

-- =====================================================
-- 5. ENHANCE PAYMENTS TABLE
-- =====================================================
ALTER TABLE payments ADD COLUMN IF NOT EXISTS invoice_id UUID REFERENCES invoices(id);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS payment_type TEXT DEFAULT 'rent' CHECK (payment_type IN ('rent', 'deposit', 'utility', 'late_fee', 'other'));
ALTER TABLE payments ADD COLUMN IF NOT EXISTS reference_number TEXT;

-- =====================================================
-- 6. TENANT TIMELINE / ACTIVITY LOG
-- =====================================================
CREATE TABLE IF NOT EXISTS tenant_activities (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  activity_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  entity_type TEXT,
  entity_id UUID,
  amount DECIMAL(10,2),
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_tenant_activities_tenant ON tenant_activities(tenant_id);
CREATE INDEX idx_tenant_activities_type ON tenant_activities(activity_type);

-- =====================================================
-- 7. ENHANCE AUDIT LOGS
-- =====================================================
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ip_address TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS session_id TEXT;

-- =====================================================
-- 8. ENHANCE NOTIFICATIONS
-- =====================================================
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS entity_type TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS entity_id UUID;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS priority INTEGER DEFAULT 0;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS action_url TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

-- =====================================================
-- 9. AUTO-GENERATE INVOICE NUMBERS
-- =====================================================
CREATE SEQUENCE IF NOT EXISTS invoice_number_seq START 1001;

CREATE OR REPLACE FUNCTION generate_invoice_number()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.invoice_number IS NULL OR NEW.invoice_number = '' THEN
    NEW.invoice_number := 'INV-' || TO_CHAR(NOW(), 'YYYYMM') || '-' || LPAD(NEXTVAL('invoice_number_seq')::TEXT, 4, '0');
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_generate_invoice_number ON invoices;
CREATE TRIGGER trigger_generate_invoice_number
  BEFORE INSERT ON invoices
  FOR EACH ROW EXECUTE FUNCTION generate_invoice_number();

-- =====================================================
-- 10. AUTO-GENERATE REFERENCE NUMBERS FOR PAYMENTS
-- =====================================================
CREATE SEQUENCE IF NOT EXISTS payment_ref_seq START 10001;

CREATE OR REPLACE FUNCTION generate_payment_reference()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.reference_number IS NULL OR NEW.reference_number = '' THEN
    NEW.reference_number := 'PAY-' || TO_CHAR(NOW(), 'YYYYMM') || '-' || LPAD(NEXTVAL('payment_ref_seq')::TEXT, 5, '0');
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_generate_payment_reference ON payments;
CREATE TRIGGER trigger_generate_payment_reference
  BEFORE INSERT ON payments
  FOR EACH ROW EXECUTE FUNCTION generate_payment_reference();

-- =====================================================
-- 11. AUTO-UPDATE INVOICE BALANCE ON PAYMENT
-- =====================================================
CREATE OR REPLACE FUNCTION update_invoice_on_payment()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.invoice_id IS NOT NULL THEN
    UPDATE invoices SET
      paid_amount = (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE invoice_id = NEW.invoice_id AND status = 'paid'),
      status = CASE
        WHEN (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE invoice_id = NEW.invoice_id AND status = 'paid') >= total_due THEN 'paid'
        WHEN (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE invoice_id = NEW.invoice_id AND status = 'paid') > 0 THEN 'partial'
        ELSE status
      END,
      updated_at = NOW()
    WHERE id = NEW.invoice_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_invoice_on_payment ON payments;
CREATE TRIGGER trigger_update_invoice_on_payment
  AFTER INSERT OR UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION update_invoice_on_payment();

-- =====================================================
-- 12. APARTMENT FINANCIAL VIEW
-- =====================================================
CREATE OR REPLACE VIEW apartment_financials AS
SELECT
  a.id AS apartment_id,
  a.apartment_number,
  a.building_id,
  COALESCE(rm.total_rooms, 0) AS total_rooms,
  COALESCE(rm.occupied, 0) AS occupied_rooms,
  COALESCE(rm.available, 0) AS available_rooms,
  CASE WHEN COALESCE(rm.total_rooms, 0) > 0
    THEN ROUND((COALESCE(rm.occupied, 0)::DECIMAL / rm.total_rooms) * 100, 1)
    ELSE 0
  END AS occupancy_rate,
  COALESCE(rent.monthly_rent, 0) AS monthly_rental_income,
  COALESCE(outstanding.outstanding, 0) AS outstanding_rent,
  COALESCE(util.electricity, 0) AS electricity_cost,
  COALESCE(util.water, 0) AS water_cost,
  COALESCE(util.internet, 0) AS internet_cost,
  COALESCE(rent.monthly_rent, 0) - COALESCE(outstanding.outstanding, 0) AS net_income
FROM apartments a
LEFT JOIN (
  SELECT apartment_id, COUNT(*) AS total_rooms,
    COUNT(*) FILTER (WHERE status = 'occupied') AS occupied,
    COUNT(*) FILTER (WHERE status = 'available') AS available
  FROM rooms GROUP BY apartment_id
) rm ON rm.apartment_id = a.id
LEFT JOIN (
  SELECT c.room_id, r.apartment_id, c.monthly_rent
  FROM contracts c JOIN rooms r ON r.id = c.room_id WHERE c.status = 'active'
) rent ON rent.apartment_id = a.id
LEFT JOIN (
  SELECT p.room_id, r.apartment_id, SUM(p.amount) AS outstanding
  FROM payments p JOIN rooms r ON r.id = p.room_id WHERE p.status IN ('pending', 'late')
  GROUP BY p.room_id, r.apartment_id
) outstanding ON outstanding.apartment_id = a.id
LEFT JOIN (
  SELECT ub.apartment_id,
    SUM(CASE WHEN ub.utility_type = 'electricity' THEN ub.total_amount ELSE 0 END) AS electricity,
    SUM(CASE WHEN ub.utility_type = 'water' THEN ub.total_amount ELSE 0 END) AS water,
    SUM(CASE WHEN ub.utility_type = 'internet' THEN ub.total_amount ELSE 0 END) AS internet
  FROM utility_bills ub WHERE ub.billing_month = DATE_TRUNC('month', CURRENT_DATE)
  GROUP BY ub.apartment_id
) util ON util.apartment_id = a.id;

-- =====================================================
-- 13. BUILDING FINANCIAL VIEW
-- =====================================================
CREATE OR REPLACE VIEW building_financials AS
SELECT
  b.id AS building_id,
  b.name AS building_name,
  (SELECT COUNT(*) FROM apartments WHERE building_id = b.id AND deleted_at IS NULL) AS total_apartments,
  COALESCE(rm.total_rooms, 0) AS total_rooms,
  COALESCE(rm.occupied, 0) AS occupied_rooms,
  COALESCE(rm.available, 0) AS available_rooms,
  CASE WHEN COALESCE(rm.total_rooms, 0) > 0
    THEN ROUND((COALESCE(rm.occupied, 0)::DECIMAL / rm.total_rooms) * 100, 1)
    ELSE 0
  END AS occupancy_rate,
  COALESCE(rev.monthly_revenue, 0) AS monthly_revenue,
  COALESCE(out.outstanding, 0) AS outstanding_payments,
  COALESCE(rev.monthly_revenue, 0) - COALESCE(out.outstanding, 0) AS net_income
FROM buildings b
LEFT JOIN (
  SELECT a.building_id,
    COUNT(r.id) AS total_rooms,
    COUNT(r.id) FILTER (WHERE r.status = 'occupied') AS occupied,
    COUNT(r.id) FILTER (WHERE r.status = 'available') AS available
  FROM apartments a JOIN rooms r ON r.apartment_id = a.id
  WHERE a.deleted_at IS NULL AND r.deleted_at IS NULL
  GROUP BY a.building_id
) rm ON rm.building_id = b.id
LEFT JOIN (
  SELECT a.building_id, SUM(c.monthly_rent) AS monthly_revenue
  FROM contracts c JOIN rooms r ON r.id = c.room_id JOIN apartments a ON a.id = r.apartment_id
  WHERE c.status = 'active' AND a.deleted_at IS NULL
  GROUP BY a.building_id
) rev ON rev.building_id = b.id
LEFT JOIN (
  SELECT a.building_id, SUM(p.amount) AS outstanding
  FROM payments p JOIN rooms r ON r.id = p.room_id JOIN apartments a ON a.id = r.apartment_id
  WHERE p.status IN ('pending', 'late') AND a.deleted_at IS NULL
  GROUP BY a.building_id
) out ON out.building_id = b.id;

-- =====================================================
-- 14. RLS FOR NEW TABLES
-- =====================================================
ALTER TABLE deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE utility_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE utility_distributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_activities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can manage deposits" ON deposits FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can manage utility_bills" ON utility_bills FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can manage utility_distributions" ON utility_distributions FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can manage invoices" ON invoices FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can manage tenant_activities" ON tenant_activities FOR ALL USING (auth.role() = 'authenticated');

-- =====================================================
-- 15. SOFT DELETE FUNCTIONS (override remove operations)
-- =====================================================
CREATE OR REPLACE FUNCTION soft_delete_buildings()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM apartments WHERE building_id = OLD.id AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Cannot delete building: it still contains apartments.';
  END IF;
  UPDATE buildings SET deleted_at = NOW() WHERE id = OLD.id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION soft_delete_apartments()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM rooms WHERE apartment_id = OLD.id AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Cannot delete apartment: it still contains rooms.';
  END IF;
  UPDATE apartments SET deleted_at = NOW() WHERE id = OLD.id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION soft_delete_rooms()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM contracts WHERE room_id = OLD.id AND status = 'active') THEN
    RAISE EXCEPTION 'Cannot delete room: it has an active contract.';
  END IF;
  UPDATE rooms SET deleted_at = NOW() WHERE id = OLD.id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION soft_delete_tenants()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM contracts WHERE tenant_id = OLD.id AND status = 'active') THEN
    RAISE EXCEPTION 'Cannot delete tenant: they have an active contract.';
  END IF;
  UPDATE tenants SET deleted_at = NOW() WHERE id = OLD.id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Replace old delete triggers with soft delete
DROP TRIGGER IF EXISTS trigger_prevent_building_delete ON buildings;
DROP TRIGGER IF EXISTS trigger_prevent_apartment_delete ON apartments;
DROP TRIGGER IF EXISTS trigger_prevent_room_delete ON rooms;
DROP TRIGGER IF EXISTS trigger_prevent_tenant_delete ON tenants;

CREATE TRIGGER trigger_soft_delete_buildings BEFORE DELETE ON buildings FOR EACH ROW EXECUTE FUNCTION soft_delete_buildings();
CREATE TRIGGER trigger_soft_delete_apartments BEFORE DELETE ON apartments FOR EACH ROW EXECUTE FUNCTION soft_delete_apartments();
CREATE TRIGGER trigger_soft_delete_rooms BEFORE DELETE ON rooms FOR EACH ROW EXECUTE FUNCTION soft_delete_rooms();
CREATE TRIGGER trigger_soft_delete_tenants BEFORE DELETE ON tenants FOR EACH ROW EXECUTE FUNCTION soft_delete_tenants();

-- =====================================================
-- 16. UTILITY BILL DISTRIBUTION FUNCTION
-- =====================================================
CREATE OR REPLACE FUNCTION distribute_utility_bill(
  p_utility_bill_id UUID,
  p_method TEXT DEFAULT 'equal',
  p_occupied_only BOOLEAN DEFAULT TRUE
)
RETURNS void AS $$
DECLARE
  bill_record RECORD;
  room_record RECORD;
  room_count INTEGER;
  equal_amount DECIMAL(10,2);
  total_amount DECIMAL(10,2);
BEGIN
  SELECT * INTO bill_record FROM utility_bills WHERE id = p_utility_bill_id;
  total_amount := bill_record.total_amount;

  DELETE FROM utility_distributions WHERE utility_bill_id = p_utility_bill_id;

  IF p_occupied_only THEN
    SELECT COUNT(*) INTO room_count FROM rooms r
    WHERE r.apartment_id = bill_record.apartment_id
    AND r.status = 'occupied'
    AND r.deleted_at IS NULL;
  ELSE
    SELECT COUNT(*) INTO room_count FROM rooms r
    WHERE r.apartment_id = bill_record.apartment_id
    AND r.deleted_at IS NULL;
  END IF;

  IF room_count = 0 THEN RETURN; END IF;

  equal_amount := ROUND(total_amount / room_count, 2);

  FOR room_record IN
    SELECT r.id, r.room_number FROM rooms r
    WHERE r.apartment_id = bill_record.apartment_id
    AND r.deleted_at IS NULL
    AND (NOT p_occupied_only OR r.status = 'occupied')
  LOOP
    INSERT INTO utility_distributions (utility_bill_id, room_id, amount, percentage)
    VALUES (p_utility_bill_id, room_record.id, equal_amount, ROUND(100.0 / room_count, 2));
  END LOOP;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- 17. AUTO-GENERATE INVOICE FROM CONTRACT
-- =====================================================
CREATE OR REPLACE FUNCTION generate_monthly_invoice(
  p_contract_id UUID,
  p_billing_month DATE
)
RETURNS UUID AS $$
DECLARE
  contract_record RECORD;
  invoice_id UUID;
  utility_rec RECORD;
  total_utility DECIMAL(10,2) := 0;
  elec_cost DECIMAL(10,2) := 0;
  water_cost DECIMAL(10,2) := 0;
  internet_cost DECIMAL(10,2) := 0;
BEGIN
  SELECT c.*, r.apartment_id INTO contract_record
  FROM contracts c JOIN rooms r ON r.id = c.room_id
  WHERE c.id = p_contract_id;

  IF contract_record IS NULL THEN RETURN NULL; END IF;

  SELECT COALESCE(SUM(ud.amount), 0) INTO elec_cost
  FROM utility_distributions ud
  JOIN utility_bills ub ON ub.id = ud.utility_bill_id
  WHERE ub.apartment_id = contract_record.apartment_id
  AND ub.utility_type = 'electricity'
  AND ub.billing_month = p_billing_month
  AND ud.room_id = contract_record.room_id;

  SELECT COALESCE(SUM(ud.amount), 0) INTO water_cost
  FROM utility_distributions ud
  JOIN utility_bills ub ON ub.id = ud.utility_bill_id
  WHERE ub.apartment_id = contract_record.apartment_id
  AND ub.utility_type = 'water'
  AND ub.billing_month = p_billing_month
  AND ud.room_id = contract_record.room_id;

  SELECT COALESCE(SUM(ud.amount), 0) INTO internet_cost
  FROM utility_distributions ud
  JOIN utility_bills ub ON ub.id = ud.utility_bill_id
  WHERE ub.apartment_id = contract_record.apartment_id
  AND ub.utility_type = 'internet'
  AND ub.billing_month = p_billing_month
  AND ud.room_id = contract_record.room_id;

  INSERT INTO invoices (
    tenant_id, room_id, contract_id, billing_month,
    monthly_rent, electricity, water, internet,
    status
  ) VALUES (
    contract_record.tenant_id, contract_record.room_id, p_contract_id, p_billing_month,
    contract_record.monthly_rent, elec_cost, water_cost, internet_cost,
    'draft'
  ) RETURNING id INTO invoice_id;

  RETURN invoice_id;
END;
$$ LANGUAGE plpgsql;
