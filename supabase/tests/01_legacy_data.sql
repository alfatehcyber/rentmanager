-- v1-shaped rows, inserted before the upgrade, including the problems it repairs.
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-00000000000a', 'a@test.dev'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.dev'),
  ('00000000-0000-0000-0000-00000000000c', 'root@test.dev');
UPDATE users SET role = 'super_admin' WHERE email = 'root@test.dev';
INSERT INTO buildings (id, name, address, city, user_id) VALUES
  ('10000000-0000-0000-0000-000000000001', 'Legacy', 'x', 'JB', '00000000-0000-0000-0000-00000000000a'),
  ('10000000-0000-0000-0000-000000000002', 'No owner', 'x', 'JB', NULL);
INSERT INTO apartments (id, building_id, apartment_number, user_id) VALUES
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'L1', '00000000-0000-0000-0000-00000000000a'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'N1', NULL);
INSERT INTO rooms (id, apartment_id, room_number, room_type, user_id) VALUES
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'L1-1', 'small', '00000000-0000-0000-0000-00000000000a');
INSERT INTO tenants (id, full_name, phone, email, user_id) VALUES
  ('40000000-0000-0000-0000-000000000001', 'Legacy Tenant', '1', '', '00000000-0000-0000-0000-00000000000a');
INSERT INTO contracts (id, tenant_id, room_id, start_date, end_date, monthly_rent, user_id) VALUES
  ('50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
   '2026-01-01', '2026-12-31', 500, '00000000-0000-0000-0000-00000000000a');
-- What a browser in Malaysia (UTC+8) actually stored for January, February and March.
INSERT INTO payments (contract_id, tenant_id, room_id, amount, payment_month, status, notes, user_id)
SELECT '50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
  500, d, s, n, '00000000-0000-0000-0000-00000000000a'
FROM (VALUES ('2025-12-31'::DATE, 'paid', 'Auto-generated for January 2026'), ('2026-01-31', 'pending', 'Auto-generated for February 2026'),
             ('2026-02-28', 'pending', 'Auto-generated for March 2026')) v(d, s, n);
UPDATE contracts SET status = 'terminated' WHERE id = '50000000-0000-0000-0000-000000000001';

-- Helpers found on a live v1 database that are in no migration file.
CREATE FUNCTION admin_delete_user(target_user_id UUID) RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER AS $$ SELECT TRUE $$;
CREATE FUNCTION admin_get_table_data(table_name TEXT) RETURNS SETOF JSONB LANGUAGE sql SECURITY DEFINER AS $$ SELECT '{}'::JSONB $$;
CREATE FUNCTION admin_update_user_role(target_user_id UUID, new_role TEXT) RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER AS $$ SELECT TRUE $$;
CREATE FUNCTION get_all_users_for_admin() RETURNS SETOF users LANGUAGE sql SECURITY DEFINER AS $$ SELECT * FROM users $$;
