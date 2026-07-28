-- =====================================================
-- MULTI-TENANT SaaS MIGRATION
-- Adds user_id to all data tables for data isolation
-- Super Admin sees everything, Landlords see only their own
-- Run AFTER all previous migrations
-- =====================================================

-- =====================================================
-- 1. HELPER FUNCTIONS FOR RBAC
-- =====================================================
CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'super_admin');
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION get_current_user_role()
RETURNS TEXT AS $$
  SELECT COALESCE((SELECT role FROM users WHERE id = auth.uid()), 'user');
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- =====================================================
-- 2. ADD user_id TO ALL DATA TABLES
-- =====================================================
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE apartments ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE utility_bills ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE utility_distributions ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE deposits ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE tenant_activities ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL;

-- =====================================================
-- 3. INDEXES ON user_id
-- =====================================================
CREATE INDEX IF NOT EXISTS idx_buildings_user_id ON buildings(user_id);
CREATE INDEX IF NOT EXISTS idx_apartments_user_id ON apartments(user_id);
CREATE INDEX IF NOT EXISTS idx_rooms_user_id ON rooms(user_id);
CREATE INDEX IF NOT EXISTS idx_tenants_user_id ON tenants(user_id);
CREATE INDEX IF NOT EXISTS idx_contracts_user_id ON contracts(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(user_id);
CREATE INDEX IF NOT EXISTS idx_utility_bills_user_id ON utility_bills(user_id);
CREATE INDEX IF NOT EXISTS idx_utility_distributions_user_id ON utility_distributions(user_id);
CREATE INDEX IF NOT EXISTS idx_deposits_user_id ON deposits(user_id);
CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_tenant_activities_user_id ON tenant_activities(user_id);

-- =====================================================
-- 4. UPDATE users TABLE ROLES
-- =====================================================
-- Add 'super_admin' to allowed roles
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('super_admin', 'admin', 'manager', 'staff', 'user'));

-- =====================================================
-- 5. UPDATE AUTO-CREATE USER TRIGGER
-- =====================================================
-- New signups become 'admin' (landlord) by default, not 'super_admin'
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, full_name, email, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    NEW.email,
    'admin'
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- =====================================================
-- 6. DROP ALL OLD RLS POLICIES
-- =====================================================

-- Users table
DROP POLICY IF EXISTS "Users can view own profile" ON users;
DROP POLICY IF EXISTS "Admins can view all users" ON users;
DROP POLICY IF EXISTS "Users can update own profile" ON users;
DROP POLICY IF EXISTS "Admins can update any user" ON users;
DROP POLICY IF EXISTS "Authenticated users can view users" ON users;
DROP POLICY IF EXISTS "Authenticated users can manage user_profiles" ON users;

-- Buildings
DROP POLICY IF EXISTS "Authenticated read buildings" ON buildings;
DROP POLICY IF EXISTS "Authenticated insert buildings" ON buildings;
DROP POLICY IF EXISTS "Authenticated update buildings" ON buildings;
DROP POLICY IF EXISTS "Authenticated delete buildings" ON buildings;
DROP POLICY IF EXISTS "Authenticated users can manage buildings" ON buildings;

-- Apartments
DROP POLICY IF EXISTS "Authenticated read apartments" ON apartments;
DROP POLICY IF EXISTS "Authenticated insert apartments" ON apartments;
DROP POLICY IF EXISTS "Authenticated update apartments" ON apartments;
DROP POLICY IF EXISTS "Authenticated delete apartments" ON apartments;
DROP POLICY IF EXISTS "Authenticated users can manage apartments" ON apartments;

-- Rooms
DROP POLICY IF EXISTS "Authenticated read rooms" ON rooms;
DROP POLICY IF EXISTS "Authenticated insert rooms" ON rooms;
DROP POLICY IF EXISTS "Authenticated update rooms" ON rooms;
DROP POLICY IF EXISTS "Authenticated delete rooms" ON rooms;
DROP POLICY IF EXISTS "Authenticated users can manage rooms" ON rooms;

-- Tenants
DROP POLICY IF EXISTS "Authenticated read tenants" ON tenants;
DROP POLICY IF EXISTS "Authenticated insert tenants" ON tenants;
DROP POLICY IF EXISTS "Authenticated update tenants" ON tenants;
DROP POLICY IF EXISTS "Authenticated delete tenants" ON tenants;
DROP POLICY IF EXISTS "Authenticated users can manage tenants" ON tenants;

-- Contracts
DROP POLICY IF EXISTS "Authenticated read contracts" ON contracts;
DROP POLICY IF EXISTS "Authenticated insert contracts" ON contracts;
DROP POLICY IF EXISTS "Authenticated update contracts" ON contracts;
DROP POLICY IF EXISTS "Authenticated delete contracts" ON contracts;
DROP POLICY IF EXISTS "Authenticated users can manage contracts" ON contracts;

-- Payments
DROP POLICY IF EXISTS "Authenticated read payments" ON payments;
DROP POLICY IF EXISTS "Authenticated insert payments" ON payments;
DROP POLICY IF EXISTS "Authenticated update payments" ON payments;
DROP POLICY IF EXISTS "Authenticated delete payments" ON payments;
DROP POLICY IF EXISTS "Authenticated users can manage payments" ON payments;

-- Utility bills
DROP POLICY IF EXISTS "Authenticated read utility_bills" ON utility_bills;
DROP POLICY IF EXISTS "Authenticated insert utility_bills" ON utility_bills;
DROP POLICY IF EXISTS "Authenticated update utility_bills" ON utility_bills;
DROP POLICY IF EXISTS "Authenticated delete utility_bills" ON utility_bills;
DROP POLICY IF EXISTS "Authenticated users can manage utility_bills" ON utility_bills;

-- Utility distributions
DROP POLICY IF EXISTS "Authenticated read utility_distributions" ON utility_distributions;
DROP POLICY IF EXISTS "Authenticated insert utility_distributions" ON utility_distributions;
DROP POLICY IF EXISTS "Authenticated update utility_distributions" ON utility_distributions;
DROP POLICY IF EXISTS "Authenticated delete utility_distributions" ON utility_distributions;
DROP POLICY IF EXISTS "Authenticated users can manage utility_distributions" ON utility_distributions;

-- Deposits
DROP POLICY IF EXISTS "Authenticated read deposits" ON deposits;
DROP POLICY IF EXISTS "Authenticated insert deposits" ON deposits;
DROP POLICY IF EXISTS "Authenticated update deposits" ON deposits;
DROP POLICY IF EXISTS "Authenticated delete deposits" ON deposits;
DROP POLICY IF EXISTS "Authenticated users can manage deposits" ON deposits;

-- Invoices
DROP POLICY IF EXISTS "Authenticated read invoices" ON invoices;
DROP POLICY IF EXISTS "Authenticated insert invoices" ON invoices;
DROP POLICY IF EXISTS "Authenticated update invoices" ON invoices;
DROP POLICY IF EXISTS "Authenticated delete invoices" ON invoices;
DROP POLICY IF EXISTS "Authenticated users can manage invoices" ON invoices;

-- Tenant activities
DROP POLICY IF EXISTS "Authenticated read tenant_activities" ON tenant_activities;
DROP POLICY IF EXISTS "Authenticated insert tenant_activities" ON tenant_activities;
DROP POLICY IF EXISTS "Authenticated users can manage tenant_activities" ON tenant_activities;

-- Audit logs
DROP POLICY IF EXISTS "Authenticated read audit_logs" ON audit_logs;
DROP POLICY IF EXISTS "Authenticated insert audit_logs" ON audit_logs;
DROP POLICY IF EXISTS "Authenticated users can manage audit_logs" ON audit_logs;

-- Notifications
DROP POLICY IF EXISTS "Users view own notifications" ON notifications;
DROP POLICY IF EXISTS "Authenticated insert notifications" ON notifications;
DROP POLICY IF EXISTS "Users update own notifications" ON notifications;
DROP POLICY IF EXISTS "Admins delete any notification" ON notifications;
DROP POLICY IF EXISTS "System can insert notifications" ON notifications;
DROP POLICY IF EXISTS "Authenticated users can insert notifications" ON notifications;
DROP POLICY IF EXISTS "Authenticated users can view notifications" ON notifications;
DROP POLICY IF EXISTS "Authenticated users can update notifications" ON notifications;

-- Storage
DROP POLICY IF EXISTS "Authenticated users can upload" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can view" ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete files" ON storage.objects;

-- =====================================================
-- 7. NEW RLS POLICIES — MULTI-TENANT
-- =====================================================

-- USERS TABLE
CREATE POLICY "Users view own profile" ON users
  FOR SELECT USING (auth.uid() = id OR is_super_admin());

CREATE POLICY "Users update own profile" ON users
  FOR UPDATE USING (auth.uid() = id OR is_super_admin());

CREATE POLICY "Super admin can delete users" ON users
  FOR DELETE USING (is_super_admin());

CREATE POLICY "Super admin can insert users" ON users
  FOR INSERT WITH CHECK (is_super_admin() OR auth.uid() = id);

-- BUILDINGS
CREATE POLICY "Users read own buildings" ON buildings
  FOR SELECT USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users insert own buildings" ON buildings
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users update own buildings" ON buildings
  FOR UPDATE USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users delete own buildings" ON buildings
  FOR DELETE USING (user_id = auth.uid() OR is_super_admin());

-- APARTMENTS
CREATE POLICY "Users read own apartments" ON apartments
  FOR SELECT USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users insert own apartments" ON apartments
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users update own apartments" ON apartments
  FOR UPDATE USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users delete own apartments" ON apartments
  FOR DELETE USING (user_id = auth.uid() OR is_super_admin());

-- ROOMS
CREATE POLICY "Users read own rooms" ON rooms
  FOR SELECT USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users insert own rooms" ON rooms
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users update own rooms" ON rooms
  FOR UPDATE USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users delete own rooms" ON rooms
  FOR DELETE USING (user_id = auth.uid() OR is_super_admin());

-- TENANTS
CREATE POLICY "Users read own tenants" ON tenants
  FOR SELECT USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users insert own tenants" ON tenants
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users update own tenants" ON tenants
  FOR UPDATE USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users delete own tenants" ON tenants
  FOR DELETE USING (user_id = auth.uid() OR is_super_admin());

-- CONTRACTS
CREATE POLICY "Users read own contracts" ON contracts
  FOR SELECT USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users insert own contracts" ON contracts
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users update own contracts" ON contracts
  FOR UPDATE USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users delete own contracts" ON contracts
  FOR DELETE USING (user_id = auth.uid() OR is_super_admin());

-- PAYMENTS
CREATE POLICY "Users read own payments" ON payments
  FOR SELECT USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users insert own payments" ON payments
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users update own payments" ON payments
  FOR UPDATE USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users delete own payments" ON payments
  FOR DELETE USING (user_id = auth.uid() OR is_super_admin());

-- UTILITY BILLS
CREATE POLICY "Users read own utility_bills" ON utility_bills
  FOR SELECT USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users insert own utility_bills" ON utility_bills
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users update own utility_bills" ON utility_bills
  FOR UPDATE USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users delete own utility_bills" ON utility_bills
  FOR DELETE USING (user_id = auth.uid() OR is_super_admin());

-- UTILITY DISTRIBUTIONS
CREATE POLICY "Users read own utility_distributions" ON utility_distributions
  FOR SELECT USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users insert own utility_distributions" ON utility_distributions
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users update own utility_distributions" ON utility_distributions
  FOR UPDATE USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users delete own utility_distributions" ON utility_distributions
  FOR DELETE USING (user_id = auth.uid() OR is_super_admin());

-- DEPOSITS
CREATE POLICY "Users read own deposits" ON deposits
  FOR SELECT USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users insert own deposits" ON deposits
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users update own deposits" ON deposits
  FOR UPDATE USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users delete own deposits" ON deposits
  FOR DELETE USING (user_id = auth.uid() OR is_super_admin());

-- INVOICES
CREATE POLICY "Users read own invoices" ON invoices
  FOR SELECT USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users insert own invoices" ON invoices
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users update own invoices" ON invoices
  FOR UPDATE USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users delete own invoices" ON invoices
  FOR DELETE USING (user_id = auth.uid() OR is_super_admin());

-- TENANT ACTIVITIES
CREATE POLICY "Users read own tenant_activities" ON tenant_activities
  FOR SELECT USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users insert own tenant_activities" ON tenant_activities
  FOR INSERT WITH CHECK (user_id = auth.uid());

-- AUDIT LOGS
CREATE POLICY "Users read own audit_logs" ON audit_logs
  FOR SELECT USING (user_id = auth.uid() OR is_super_admin());
CREATE POLICY "Users insert own audit_logs" ON audit_logs
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

-- NOTIFICATIONS
CREATE POLICY "Users read own notifications" ON notifications
  FOR SELECT USING (user_id = auth.uid() OR user_id IS NULL OR is_super_admin());
CREATE POLICY "Users insert notifications" ON notifications
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Users update own notifications" ON notifications
  FOR UPDATE USING (user_id = auth.uid() OR user_id IS NULL OR is_super_admin());
CREATE POLICY "Super admin can delete notifications" ON notifications
  FOR DELETE USING (is_super_admin());

-- STORAGE
CREATE POLICY "Authenticated users can upload" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'uploads' AND auth.role() = 'authenticated');
CREATE POLICY "Users can view uploads" ON storage.objects
  FOR SELECT USING (bucket_id = 'uploads');
CREATE POLICY "Super admin can delete files" ON storage.objects
  FOR DELETE USING (bucket_id = 'uploads' AND is_super_admin());

-- =====================================================
-- 8. DROP AND RECREATE VIEWS TO INCLUDE user_id
-- =====================================================
DROP VIEW IF EXISTS apartment_financials;
DROP VIEW IF EXISTS building_financials;

CREATE OR REPLACE VIEW apartment_financials AS
SELECT
  a.id AS apartment_id,
  a.apartment_number,
  a.building_id,
  a.user_id,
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
  FROM rooms WHERE deleted_at IS NULL GROUP BY apartment_id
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

DROP VIEW IF EXISTS building_financials;
CREATE OR REPLACE VIEW building_financials AS
SELECT
  b.id AS building_id,
  b.name AS building_name,
  b.user_id,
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
-- 9. MAKE YOURSELF SUPER ADMIN
-- =====================================================
-- Run this manually after migration:
-- UPDATE users SET role = 'super_admin' WHERE email = 'khaled.abdullah@graduate.utm.my';
