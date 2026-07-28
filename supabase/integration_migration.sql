-- =====================================================
-- SYSTEM INTEGRATION & WORKFLOW AUTOMATION MIGRATION
-- Run this SQL in Supabase SQL Editor AFTER business_logic.sql
-- =====================================================

-- =====================================================
-- 1. AUDIT LOGS TABLE
-- =====================================================
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  previous_value JSONB,
  new_value JSONB,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can manage audit_logs" ON audit_logs FOR ALL USING (auth.role() = 'authenticated');

-- =====================================================
-- 2. EXPAND PAYMENT STATUSES
-- =====================================================
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE payments ADD CONSTRAINT payments_status_check CHECK (status IN ('paid', 'pending', 'late', 'partially_paid', 'cancelled', 'refunded'));

-- =====================================================
-- 3. UPDATE NOTIFICATIONS RLS (allow authenticated insert)
-- =====================================================
DROP POLICY IF EXISTS "System can insert notifications" ON notifications;
CREATE POLICY "Authenticated users can insert notifications" ON notifications FOR INSERT WITH CHECK (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Users can view their notifications" ON notifications;
CREATE POLICY "Authenticated users can view notifications" ON notifications FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can update notifications" ON notifications FOR UPDATE USING (auth.role() = 'authenticated');

-- =====================================================
-- 4. AUTO-UPDATE OVERDUE PAYMENTS (run periodically or on login)
-- =====================================================
CREATE OR REPLACE FUNCTION update_overdue_payments()
RETURNS void AS $$
BEGIN
  UPDATE payments
  SET status = 'late', updated_at = NOW()
  WHERE status = 'pending'
    AND payment_month < DATE_TRUNC('month', CURRENT_DATE);
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- 5. AUTO-EXPIRE CONTRACTS
-- =====================================================
CREATE OR REPLACE FUNCTION expire_past_contracts()
RETURNS void AS $$
BEGIN
  UPDATE contracts
  SET status = 'expired', updated_at = NOW()
  WHERE status = 'active'
    AND end_date < CURRENT_DATE;
END;
$$ LANGUAGE plpgsql;
