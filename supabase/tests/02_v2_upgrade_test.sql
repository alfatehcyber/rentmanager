-- Each check raises on failure, so psql -v ON_ERROR_STOP=1 exits non-zero.
\set QUIET on
CREATE FUNCTION pg_temp.ok(cond BOOLEAN, msg TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', msg; END IF; RAISE NOTICE 'ok - %', msg; END $$;
CREATE FUNCTION pg_temp.fails(q TEXT, pattern TEXT, msg TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE q; EXCEPTION WHEN OTHERS THEN
    IF SQLERRM ~* pattern THEN RAISE NOTICE 'ok - % (%)', msg, SQLERRM; RETURN; END IF;
    RAISE EXCEPTION 'FAILED: % - unexpected error: %', msg, SQLERRM;
  END;
  RAISE EXCEPTION 'FAILED: % - statement succeeded', msg;
END $$;
CREATE FUNCTION pg_temp.login(who TEXT) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (SELECT id FROM auth.users WHERE email = who))::TEXT, FALSE)
$$;
GRANT SELECT ON auth.users TO authenticated;
\o /dev/null

-- Data repair ----------------------------------------------------------
SELECT pg_temp.ok((SELECT array_agg(payment_month ORDER BY payment_month) FROM payments) = ARRAY['2026-01-01','2026-02-01','2026-03-01']::DATE[], 'shifted rent months are repaired, once');
SELECT pg_temp.ok((SELECT SUM(amount_paid) FROM payments) = 500, 'amount_paid is backfilled');
SELECT pg_temp.ok((SELECT email IS NULL FROM tenants), 'blank email becomes NULL');
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM buildings WHERE user_id IS NULL) AND NOT EXISTS (SELECT 1 FROM apartments WHERE user_id IS NULL), 'ownerless rows get an owner');

SELECT pg_temp.login('a@test.dev');
SET ROLE authenticated;

-- Privileges -----------------------------------------------------------
SELECT pg_temp.fails($$UPDATE users SET role = 'super_admin' WHERE id = auth.uid()$$, 'super admin', 'a landlord cannot promote themselves');
UPDATE users SET full_name = 'Landlord A', phone = '012' WHERE id = auth.uid();
SELECT pg_temp.ok((SELECT COUNT(*) FROM users) = 1, 'a landlord sees only their own profile');
SELECT pg_temp.fails($$SELECT admin_delete_user('00000000-0000-0000-0000-00000000000b')$$, 'super admins', 'a landlord cannot delete users');

-- Setup ----------------------------------------------------------------
INSERT INTO buildings (id, name, address, city, user_id) VALUES ('10000000-0000-0000-0000-0000000000a1', 'A', 'x', 'JB', auth.uid());
INSERT INTO apartments (id, building_id, apartment_number, num_rooms, user_id) VALUES ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', '101', 3, auth.uid());
INSERT INTO rooms (id, apartment_id, room_number, room_type, monthly_rent, user_id)
SELECT ('30000000-0000-0000-0000-0000000000a' || n)::UUID, '20000000-0000-0000-0000-0000000000a1', 'R' || n, 'small', 500, auth.uid() FROM generate_series(1, 3) n;
INSERT INTO tenants (id, full_name, phone, user_id)
SELECT ('40000000-0000-0000-0000-0000000000a' || n)::UUID, 'Tenant ' || n, '01' || n, auth.uid() FROM generate_series(1, 3) n;

-- Contracts ------------------------------------------------------------
SELECT pg_temp.ok(rent_period_count('2026-01-01', '2026-12-31') = 12, '1 Jan - 31 Dec is 12 periods');
SELECT pg_temp.ok(rent_period_count('2026-01-15', '2026-07-15') = 6, '15 Jan - 15 Jul is 6 periods');
SELECT pg_temp.ok(rent_period_count('2026-01-31', '2026-04-30') = 3, '31 Jan start does not skip February');

SELECT create_contract('40000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1',
  (DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '2 months')::DATE, (DATE_TRUNC('month', CURRENT_DATE) + INTERVAL '10 months - 1 day')::DATE, 500, 1000, NULL);
SELECT pg_temp.ok((SELECT COUNT(*) = 12 AND SUM(amount) = 6000 FROM payments WHERE tenant_id = '40000000-0000-0000-0000-0000000000a1'), 'a 12 month contract schedules 12 payments');
SELECT pg_temp.ok((SELECT status = 'occupied' FROM rooms WHERE id = '30000000-0000-0000-0000-0000000000a1'), 'the room becomes occupied');
SELECT pg_temp.ok((SELECT status = 'held' AND amount = 1000 FROM deposits), 'the deposit is held');
SELECT pg_temp.fails($$SELECT create_contract('40000000-0000-0000-0000-0000000000a2', '30000000-0000-0000-0000-0000000000a1', CURRENT_DATE, CURRENT_DATE + 90, 500)$$, 'already has an active contract', 'a room cannot be double booked');
SELECT pg_temp.ok((SELECT COUNT(*) FROM contracts WHERE tenant_id = '40000000-0000-0000-0000-0000000000a2') = 0, 'a failed contract leaves nothing behind');
SELECT pg_temp.fails($$SELECT create_contract('40000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a2', CURRENT_DATE, CURRENT_DATE + 90, 500)$$, 'tenant already', 'one active contract per tenant');

-- Money ----------------------------------------------------------------
SELECT pg_temp.ok((sync_rental_status()->>'overdue')::INT = 4, 'past months become overdue (2 new, 2 legacy)');
SELECT receive_payment((SELECT id FROM payments WHERE tenant_id = '40000000-0000-0000-0000-0000000000a1' ORDER BY payment_month LIMIT 1), 200);
SELECT pg_temp.ok((SELECT status = 'partially_paid' AND amount = 500 AND amount_paid = 200 FROM payments WHERE tenant_id = '40000000-0000-0000-0000-0000000000a1' ORDER BY payment_month LIMIT 1), 'a partial payment keeps the amount due');
SELECT pg_temp.fails($$SELECT receive_payment((SELECT id FROM payments WHERE status = 'partially_paid'), 301)$$, 'exceeds', 'overpayment is rejected');
SELECT receive_payment((SELECT id FROM payments WHERE status = 'partially_paid'), 300);
SELECT pg_temp.ok((SELECT COUNT(*) FROM payments WHERE status = 'paid' AND tenant_id = '40000000-0000-0000-0000-0000000000a1') = 1, 'the remainder settles it');
SELECT pg_temp.ok((SELECT outstanding_rent = 1000 AND monthly_rental_income = 500 AND total_rooms = 3 FROM apartment_financials WHERE apartment_number = '101'), 'financials: one row, only rent due by now');
SELECT pg_temp.fails($$INSERT INTO payments (contract_id, tenant_id, room_id, user_id, amount, payment_month) SELECT contract_id, tenant_id, room_id, user_id, 500, CURRENT_DATE FROM payments WHERE status = 'pending' LIMIT 1$$, 'already exists', 'duplicate rent for a month is rejected');
INSERT INTO payments (contract_id, tenant_id, room_id, user_id, amount, payment_month, payment_type) SELECT contract_id, tenant_id, room_id, user_id, 50, CURRENT_DATE, 'late_fee' FROM payments WHERE status = 'pending' LIMIT 1;

-- Invoices -------------------------------------------------------------
CREATE FUNCTION pg_temp.bill(p_id UUID, p_total NUMERIC, p_shares JSONB) RETURNS utility_bills LANGUAGE sql AS $$
  SELECT save_utility_bill(p_id, jsonb_build_object('apartment_id', '20000000-0000-0000-0000-0000000000a1', 'utility_type', 'gas',
    'billing_month', CURRENT_DATE, 'total_amount', p_total, 'distribution_method', 'manual', 'occupied_only', false), p_shares) $$;
SELECT pg_temp.bill(NULL, 40, '[{"room_id":"30000000-0000-0000-0000-0000000000a1","amount":40,"percentage":100}]');
UPDATE utility_distributions SET is_paid = TRUE, paid_amount = 40;
SELECT pg_temp.fails($$SELECT pg_temp.bill(id, 31, '[{"room_id":"30000000-0000-0000-0000-0000000000a1","amount":30,"percentage":100}]') FROM utility_bills$$, 'add up', 'room shares must equal the bill');
SELECT pg_temp.bill(id, 30, '[{"room_id":"30000000-0000-0000-0000-0000000000a1","amount":30,"percentage":100}]') FROM utility_bills;
SELECT pg_temp.ok((SELECT COUNT(*) = 1 AND bool_and(is_paid AND paid_amount = 30) FROM utility_distributions), 'editing a bill keeps who has paid');
SELECT generate_monthly_invoice((SELECT id FROM contracts WHERE status = 'active'), CURRENT_DATE);
SELECT pg_temp.ok((SELECT total_due = 530 AND remaining_balance = 530 AND invoice_number LIKE 'INV-%' FROM invoices), 'an invoice includes rent and gas');
SELECT pg_temp.fails($$SELECT generate_monthly_invoice((SELECT id FROM contracts WHERE status = 'active'), CURRENT_DATE)$$, 'already exists', 'one invoice per month');
SELECT receive_payment((SELECT id FROM payments WHERE invoice_id IS NOT NULL AND payment_type = 'rent'), 500);
SELECT pg_temp.ok((SELECT remaining_balance = 30 AND status = 'partial' FROM invoices), 'paying rent reduces the invoice balance');

-- Terms and termination ------------------------------------------------
SELECT update_contract_terms((SELECT id FROM contracts WHERE status = 'active'), 600, 1200, 'n');
SELECT pg_temp.ok((SELECT COUNT(*) FROM payments WHERE amount = 600 AND status = 'pending') = 9, 'a new rent applies to future months only');
SELECT pg_temp.ok((SELECT amount FROM deposits) = 1200, 'the held deposit follows the contract');
SELECT pg_temp.fails($$DELETE FROM contracts WHERE status = 'active'$$, 'Terminate it first', 'active contracts cannot be deleted');
SELECT terminate_contract((SELECT id FROM contracts WHERE status = 'active'), 'moved');
SELECT pg_temp.ok((SELECT COUNT(*) FROM payments WHERE status = 'cancelled') = 9 AND (SELECT COUNT(*) FROM payments WHERE status = 'late' AND tenant_id = '40000000-0000-0000-0000-0000000000a1') = 1, 'termination cancels future rent and keeps the debt');
SELECT pg_temp.ok((SELECT status = 'available' FROM rooms WHERE id = '30000000-0000-0000-0000-0000000000a1'), 'the room is freed');
SELECT receive_payment((SELECT id FROM payments WHERE status = 'late' AND tenant_id = '40000000-0000-0000-0000-0000000000a1'), 500);
SELECT pg_temp.ok(TRUE, 'old debt can be collected after the contract ends');
SELECT settle_deposit((SELECT id FROM deposits), 1000, 'cleaning');
SELECT pg_temp.ok((SELECT status = 'partially_refunded' FROM deposits), 'deposits can be partly refunded');
DELETE FROM contracts WHERE tenant_id = '40000000-0000-0000-0000-0000000000a1';
SELECT pg_temp.ok((SELECT COUNT(*) FROM payments WHERE tenant_id = '40000000-0000-0000-0000-0000000000a1') = 13, 'deleting a contract keeps its payments');

-- Deleted numbers can be reused; several tenants may have no email -----
DELETE FROM rooms WHERE id = '30000000-0000-0000-0000-0000000000a3';
INSERT INTO rooms (apartment_id, room_number, room_type, user_id) VALUES ('20000000-0000-0000-0000-0000000000a1', 'R3', 'small', auth.uid());

-- Isolation ------------------------------------------------------------
SELECT pg_temp.login('b@test.dev');
SELECT pg_temp.ok((SELECT (SELECT COUNT(*) FROM buildings) + (SELECT COUNT(*) FROM tenants) + (SELECT COUNT(*) FROM payments) + (SELECT COUNT(*) FROM audit_logs)
  + (SELECT COUNT(*) FROM building_financials) + (SELECT COUNT(*) FROM apartment_financials) + (SELECT COUNT(*) FROM notifications)) = 0, 'landlord B sees nothing of A, views included');
SELECT pg_temp.fails($$INSERT INTO rooms (apartment_id, room_number, room_type, user_id) VALUES ('20000000-0000-0000-0000-0000000000a1', 'X', 'small', auth.uid())$$, 'row-level security', 'B cannot add rooms to A''s apartment');
SELECT pg_temp.fails($$INSERT INTO notifications (user_id, title, message) VALUES ('00000000-0000-0000-0000-00000000000a', 'x', 'x')$$, 'row-level security', 'B cannot notify A');
SELECT pg_temp.fails($$SELECT create_contract('40000000-0000-0000-0000-0000000000a2', '30000000-0000-0000-0000-0000000000a2', CURRENT_DATE, CURRENT_DATE + 90, 1)$$, 'Room not found', 'B cannot contract A''s room');
INSERT INTO tenants (full_name, phone, user_id) VALUES ('Same phone', '012', auth.uid());

RESET ROLE; SET ROLE anon; SELECT set_config('request.jwt.claims', '{"role":"anon"}', FALSE);
SELECT pg_temp.fails('SELECT 1 FROM tenants', 'permission denied', 'anonymous visitors cannot read tenants');
SELECT pg_temp.fails('SELECT 1 FROM building_financials', 'permission denied', 'anonymous visitors cannot read financials');

-- Super admin ----------------------------------------------------------
RESET ROLE; SELECT pg_temp.login('root@test.dev'); SET ROLE authenticated;
SELECT pg_temp.ok((SELECT COUNT(*) FROM users) = 3, 'the super admin sees all users');
UPDATE users SET role = 'manager' WHERE email = 'b@test.dev';
SELECT admin_delete_user('00000000-0000-0000-0000-00000000000a');
SELECT pg_temp.ok((SELECT COUNT(*) FROM buildings WHERE name IN ('A', 'Legacy')) + (SELECT COUNT(*) FROM payments) + (SELECT COUNT(*) FROM contracts) = 0 AND (SELECT COUNT(*) FROM users) = 2, 'deleting a user removes all their data');
RESET ROLE;
\o
\echo All database checks passed
