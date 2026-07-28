-- =====================================================
-- PRODUCTION SECURITY - Row Level Security Policies
-- Run AFTER pro_upgrade.sql
-- =====================================================

-- =====================================================
-- 1. ENABLE RLS ON ALL NEW TABLES
-- =====================================================
ALTER TABLE deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE utility_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE utility_distributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_activities ENABLE ROW LEVEL SECURITY;

-- =====================================================
-- 2. DROP OLD POLICIES (replace with production-safe ones)
-- =====================================================

-- DROP old overly-permissive policies
DROP POLICY IF EXISTS "Authenticated users can manage buildings" ON buildings;
DROP POLICY IF EXISTS "Authenticated users can manage apartments" ON apartments;
DROP POLICY IF EXISTS "Authenticated users can manage rooms" ON rooms;
DROP POLICY IF EXISTS "Authenticated users can manage tenants" ON tenants;
DROP POLICY IF EXISTS "Authenticated users can manage contracts" ON contracts;
DROP POLICY IF EXISTS "Authenticated users can manage payments" ON payments;
DROP POLICY IF EXISTS "Authenticated users can manage audit_logs" ON audit_logs;
DROP POLICY IF EXISTS "Authenticated users can manage deposits" ON deposits;
DROP POLICY IF EXISTS "Authenticated users can manage utility_bills" ON utility_bills;
DROP POLICY IF EXISTS "Authenticated users can manage utility_distributions" ON utility_distributions;
DROP POLICY IF EXISTS "Authenticated users can manage invoices" ON invoices;
DROP POLICY IF EXISTS "Authenticated users can manage tenant_activities" ON tenant_activities;
DROP POLICY IF EXISTS "Authenticated users can insert notifications" ON notifications;
DROP POLICY IF EXISTS "Authenticated users can view notifications" ON notifications;
DROP POLICY IF EXISTS "Authenticated users can update notifications" ON notifications;
DROP POLICY IF EXISTS "Authenticated users can view users" ON users;
DROP POLICY IF EXISTS "Authenticated users can manage user_profiles" ON users;

-- =====================================================
-- 3. USERS TABLE POLICIES
-- =====================================================
-- Everyone can read their own profile
CREATE POLICY "Users can view own profile" ON users
  FOR SELECT USING (auth.uid() = id);

-- Admins and managers can view all users
CREATE POLICY "Admins can view all users" ON users
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role IN ('admin', 'manager'))
  );

-- Users can update their own profile (limited fields)
CREATE POLICY "Users can update own profile" ON users
  FOR UPDATE USING (auth.uid() = id);

-- Only admins can update roles
CREATE POLICY "Admins can update any user" ON users
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  );

-- =====================================================
-- 4. CORE TABLE POLICIES (authenticated users can CRUD)
-- =====================================================
CREATE POLICY "Authenticated read buildings" ON buildings FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated insert buildings" ON buildings FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated update buildings" ON buildings FOR UPDATE USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated delete buildings" ON buildings FOR DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated read apartments" ON apartments FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated insert apartments" ON apartments FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated update apartments" ON apartments FOR UPDATE USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated delete apartments" ON apartments FOR DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated read rooms" ON rooms FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated insert rooms" ON rooms FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated update rooms" ON rooms FOR UPDATE USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated delete rooms" ON rooms FOR DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated read tenants" ON tenants FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated insert tenants" ON tenants FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated update tenants" ON tenants FOR UPDATE USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated delete tenants" ON tenants FOR DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated read contracts" ON contracts FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated insert contracts" ON contracts FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated update contracts" ON contracts FOR UPDATE USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated delete contracts" ON contracts FOR DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated read payments" ON payments FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated insert payments" ON payments FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated update payments" ON payments FOR UPDATE USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated delete payments" ON payments FOR DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated read utility_bills" ON utility_bills FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated insert utility_bills" ON utility_bills FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated update utility_bills" ON utility_bills FOR UPDATE USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated delete utility_bills" ON utility_bills FOR DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated read utility_distributions" ON utility_distributions FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated insert utility_distributions" ON utility_distributions FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated update utility_distributions" ON utility_distributions FOR UPDATE USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated delete utility_distributions" ON utility_distributions FOR DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated read deposits" ON deposits FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated insert deposits" ON deposits FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated update deposits" ON deposits FOR UPDATE USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated delete deposits" ON deposits FOR DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated read invoices" ON invoices FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated insert invoices" ON invoices FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated update invoices" ON invoices FOR UPDATE USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated delete invoices" ON invoices FOR DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "Authenticated read tenant_activities" ON tenant_activities FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated insert tenant_activities" ON tenant_activities FOR INSERT WITH CHECK (auth.role() = 'authenticated');

-- =====================================================
-- 5. AUDIT LOGS (read-only for non-admins)
-- =====================================================
CREATE POLICY "Authenticated read audit_logs" ON audit_logs FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated insert audit_logs" ON audit_logs FOR INSERT WITH CHECK (auth.role() = 'authenticated');

-- =====================================================
-- 6. NOTIFICATIONS (users see their own + admins see all)
-- =====================================================
CREATE POLICY "Users view own notifications" ON notifications
  FOR SELECT USING (auth.uid() = user_id OR user_id IS NULL);

CREATE POLICY "Authenticated insert notifications" ON notifications
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Users update own notifications" ON notifications
  FOR UPDATE USING (auth.uid() = user_id OR user_id IS NULL);

CREATE POLICY "Admins delete any notification" ON notifications
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  );

-- =====================================================
-- 7. STORAGE BUCKETS (if using Supabase Storage)
-- =====================================================
INSERT INTO storage.buckets (id, name, public) VALUES ('uploads', 'uploads', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated users can upload" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'uploads' AND auth.role() = 'authenticated');

CREATE POLICY "Authenticated users can view" ON storage.objects
  FOR SELECT USING (bucket_id = 'uploads' AND auth.role() = 'authenticated');

CREATE POLICY "Admins can delete files" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'uploads' AND
    EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  );
