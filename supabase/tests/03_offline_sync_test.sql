-- Checks for offline_sync.sql. Each check raises on failure, like 02_v2_upgrade_test.sql.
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
CREATE FUNCTION pg_temp.apply(name TEXT, params JSONB) RETURNS BOOLEAN LANGUAGE sql AS $$ SELECT apply_operation(gen_random_uuid(), name, params) $$;
GRANT SELECT ON auth.users TO authenticated;
\o /dev/null

INSERT INTO auth.users (email, raw_user_meta_data) VALUES
  ('c@test.dev', '{"full_name":"C","business_name":" Palm Homes ","account_type":"agent"}'),
  ('d@test.dev', '{"full_name":"D","account_type":"super_admin"}');
SELECT pg_temp.ok((SELECT business_name = 'Palm Homes' AND account_type = 'agent' AND role = 'admin' FROM users WHERE email = 'c@test.dev'), 'signup stores the kind of business');
SELECT pg_temp.ok((SELECT account_type IS NULL AND role = 'admin' FROM users WHERE email = 'd@test.dev'), 'an invalid kind of business is ignored');

SELECT pg_temp.login('c@test.dev');
SET ROLE authenticated;

-- A whole offline session, replayed in order ----------------------------
SELECT apply_operation('90000000-0000-0000-0000-000000000001', 'insert', '{"table":"buildings","row":{"id":"11000000-0000-0000-0000-000000000001","name":"C1","address":"x","city":"JB","user_id":"00000000-0000-0000-0000-00000000000b"}}');
SELECT pg_temp.ok((SELECT user_id = auth.uid() FROM buildings WHERE id = '11000000-0000-0000-0000-000000000001'), 'a change always belongs to the signed-in account');
SELECT pg_temp.apply('insert', '{"table":"apartments","row":{"id":"12000000-0000-0000-0000-000000000001","building_id":"11000000-0000-0000-0000-000000000001","apartment_number":"1"}}');
SELECT pg_temp.apply('insert', '{"table":"rooms","row":{"id":"13000000-0000-0000-0000-000000000001","apartment_id":"12000000-0000-0000-0000-000000000001","room_number":"A","room_type":"small","monthly_rent":500}}');
SELECT pg_temp.apply('insert', '{"table":"tenants","row":{"id":"14000000-0000-0000-0000-000000000001","full_name":"T","phone":"1"}}');
SELECT pg_temp.apply('create_contract', jsonb_build_object('tenant_id', '14000000-0000-0000-0000-000000000001', 'room_id', '13000000-0000-0000-0000-000000000001',
  'start_date', DATE_TRUNC('month', CURRENT_DATE)::DATE, 'end_date', (DATE_TRUNC('month', CURRENT_DATE) + INTERVAL '3 months - 1 day')::DATE, 'monthly_rent', 500, 'deposit_amount', 300, 'notes', NULL,
  'ids', '{"contract":"15000000-0000-0000-0000-000000000001","deposit":"16000000-0000-0000-0000-000000000001","payments":["17000000-0000-0000-0000-000000000001","17000000-0000-0000-0000-000000000002"]}'::JSONB));
SELECT pg_temp.ok((SELECT COUNT(*) = 3 AND bool_or(id = '17000000-0000-0000-0000-000000000001' AND payment_month = DATE_TRUNC('month', CURRENT_DATE)) FROM payments), 'a contract uses the ids of the device, missing ones are created');

SELECT pg_temp.ok(apply_operation('90000000-0000-0000-0000-000000000002', 'receive_payment', '{"id":"17000000-0000-0000-0000-000000000001","amount":200,"date":"2026-12-01"}'), 'a payment is recorded');
SELECT pg_temp.ok(NOT apply_operation('90000000-0000-0000-0000-000000000002', 'receive_payment', '{"id":"17000000-0000-0000-0000-000000000001","amount":200,"date":"2026-12-01"}'), 'sending it again reports that it is known');
SELECT pg_temp.ok((SELECT amount_paid = 200 FROM payments WHERE id = '17000000-0000-0000-0000-000000000001'), 'and it is counted once');
SELECT pg_temp.fails($$SELECT apply_operation('90000000-0000-0000-0000-000000000003', 'receive_payment', '{"id":"17000000-0000-0000-0000-000000000001","amount":400,"date":"2026-12-01"}')$$, 'exceeds', 'a change that breaks a rule is refused');
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM sync_operations WHERE id = '90000000-0000-0000-0000-000000000003'), 'a refused change can be sent again later');

SELECT pg_temp.fails($$SELECT pg_temp.apply('update', '{"table":"payments","id":"17000000-0000-0000-0000-000000000001","row":{"status":"pending"},"expect":{"amount_paid":0}}')$$, 'another device', 'an edit based on old money figures is refused');
SELECT pg_temp.apply('update', '{"table":"payments","id":"17000000-0000-0000-0000-000000000001","row":{"notes":"n","user_id":"00000000-0000-0000-0000-00000000000b"},"expect":{"amount_paid":200}}');
SELECT pg_temp.ok((SELECT notes = 'n' AND user_id = auth.uid() AND amount_paid = 200 FROM payments WHERE id = '17000000-0000-0000-0000-000000000001'), 'an edit changes only its own fields, never the owner');

SELECT pg_temp.apply('save_utility_bill', jsonb_build_object('id', NULL, 'bill', jsonb_build_object('id', '18000000-0000-0000-0000-000000000001', 'apartment_id', '12000000-0000-0000-0000-000000000001',
  'utility_type', 'water', 'billing_month', CURRENT_DATE, 'total_amount', 40, 'distribution_method', 'equal', 'occupied_only', TRUE),
  'shares', '[{"id":"19000000-0000-0000-0000-000000000001","room_id":"13000000-0000-0000-0000-000000000001","amount":40,"percentage":100}]'::JSONB));
SELECT pg_temp.apply('update', '{"table":"utility_distributions","id":"19000000-0000-0000-0000-000000000001","row":{"is_paid":true,"paid_amount":40}}');
SELECT pg_temp.apply('generate_invoice', jsonb_build_object('invoice_id', '1a000000-0000-0000-0000-000000000001', 'contract_id', '15000000-0000-0000-0000-000000000001', 'month', CURRENT_DATE));
SELECT pg_temp.ok((SELECT total_due = 540 AND paid_amount = 200 AND invoice_number LIKE 'INV-%' FROM invoices WHERE id = '1a000000-0000-0000-0000-000000000001'), 'an invoice made offline gets its number from the server');
SELECT pg_temp.apply('settle_deposit', '{"id":"16000000-0000-0000-0000-000000000001","refund":300,"notes":null,"date":"2026-12-02"}');
SELECT pg_temp.apply('terminate_contract', jsonb_build_object('id', '15000000-0000-0000-0000-000000000001', 'reason', 'x', 'today', CURRENT_DATE));
SELECT pg_temp.apply('delete', '{"table":"contracts","id":"15000000-0000-0000-0000-000000000001"}');
SELECT pg_temp.ok(pg_temp.apply('delete', '{"table":"contracts","id":"15000000-0000-0000-0000-000000000001"}'), 'deleting twice is fine');
SELECT pg_temp.fails($$SELECT pg_temp.apply('update', '{"table":"contracts","id":"15000000-0000-0000-0000-000000000001","row":{"status":"active"}}')$$, 'Invalid change', 'contracts change only through their own actions');
SELECT pg_temp.fails($$SELECT pg_temp.apply('update', jsonb_build_object('table', 'users', 'id', auth.uid(), 'row', '{"role":"super_admin"}'::JSONB))$$, 'Invalid change', 'accounts cannot be changed this way');

-- Isolation ------------------------------------------------------------
RESET ROLE; SELECT pg_temp.login('d@test.dev'); SET ROLE authenticated;
SELECT pg_temp.fails($$SELECT pg_temp.apply('update', '{"table":"buildings","id":"11000000-0000-0000-0000-000000000001","row":{"name":"hacked"}}')$$, 'no longer exists', 'D cannot edit a building of C');
SELECT pg_temp.apply('delete', '{"table":"tenants","id":"14000000-0000-0000-0000-000000000001"}');
SELECT pg_temp.apply('insert', '{"table":"buildings","row":{"id":"11000000-0000-0000-0000-000000000002","name":"D1","address":"x","city":"JB"}}');
SELECT pg_temp.apply('insert', '{"table":"apartments","row":{"id":"12000000-0000-0000-0000-000000000002","building_id":"11000000-0000-0000-0000-000000000002","apartment_number":"1"}}');
SELECT pg_temp.fails($$UPDATE apartments SET building_id = '11000000-0000-0000-0000-000000000001' WHERE id = '12000000-0000-0000-0000-000000000002'$$, 'row-level security', 'D cannot move an apartment into a building of C');
SELECT pg_temp.fails($$SELECT pg_temp.apply('insert', '{"table":"rooms","row":{"id":"13000000-0000-0000-0000-000000000009","apartment_id":"12000000-0000-0000-0000-000000000001","room_number":"Z","room_type":"small"}}')$$, 'row-level security', 'D cannot add a room to C');
SELECT pg_temp.ok((SELECT COUNT(*) FROM sync_operations WHERE user_id <> auth.uid()) = 0, 'D does not see the changes of C');
SELECT pg_temp.fails('SELECT * FROM admin_account_overview()', 'super admins', 'the overview is for the super admin');

RESET ROLE; SET ROLE anon; SELECT set_config('request.jwt.claims', '{"role":"anon"}', FALSE);
SELECT pg_temp.fails($$SELECT apply_operation(gen_random_uuid(), 'insert', '{}')$$, 'permission denied', 'visitors cannot change anything');

RESET ROLE; SELECT pg_temp.login('root@test.dev'); SET ROLE authenticated;
SELECT pg_temp.ok((SELECT tenants = 1 FROM admin_account_overview() o JOIN users u ON u.id = o.user_id WHERE email = 'c@test.dev'), 'D could not delete the tenant of C');
SELECT pg_temp.ok((SELECT buildings = 1 AND rooms = 1 AND received_total = 200 AND due_now = 300 FROM admin_account_overview() o JOIN users u ON u.id = o.user_id WHERE email = 'c@test.dev'), 'the super admin sees how each account is doing');
SELECT pg_temp.fails($$UPDATE users SET role = 'super_admin' WHERE email = 'd@test.dev'$$, 'uq_single_super_admin', 'there can be only one super admin');
SELECT admin_delete_user((SELECT id FROM users WHERE email = 'c@test.dev'));
SELECT pg_temp.ok((SELECT COUNT(*) FROM sync_operations s JOIN users u ON u.id = s.user_id WHERE email = 'c@test.dev') = 0, 'deleting an account still works');
RESET ROLE;
\o
\echo All offline sync checks passed
