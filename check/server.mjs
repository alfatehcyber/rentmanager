// Fake backend with made-up data for the simulator check; also takes the screenshots.
import http from 'http'; import { execFileSync } from 'child_process'
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date().toISOString(), month = now.slice(0, 7) + '-01'
const u = { id: id(1), aud: 'authenticated', role: 'authenticated', email: 'ahmed@example.com', user_metadata: { full_name: 'أحمد سالم' }, app_metadata: {} }
const b = o => Buffer.from(JSON.stringify(o)).toString('base64url'), exp = Math.floor(Date.now() / 1000) + 604800
const jwt = `${b({ alg: 'HS256', typ: 'JWT' })}.${b({ sub: u.id, exp, role: 'authenticated' })}.eA`
const base = { user_id: u.id, created_at: now, updated_at: now, deleted_at: null, notes: null }
const names = ['سالم أحمد', 'خالد عمر', 'يوسف علي', 'مريم حسن', 'ناصر سعيد', 'هدى محمود']
const db = {
  users: [{ id: u.id, email: u.email, full_name: 'أحمد سالم', phone: '012-000 0000', role: 'admin', created_at: now }],
  buildings: [{ ...base, id: id(10), name: 'عمارة النخيل', address: 'شارع الورد 12', city: 'جوهور بارو' }],
  apartments: [{ ...base, id: id(20), building_id: id(10), apartment_number: '101', floor_number: 1, num_rooms: 6, num_bathrooms: 2 }],
  rooms: names.map((_, i) => ({ ...base, id: id(30 + i), apartment_id: id(20), room_number: `101-${i + 1}`, room_type: 'medium', monthly_rent: 600, status: 'occupied' })),
  tenants: names.map((n, i) => ({ ...base, id: id(40 + i), full_name: n, phone: `012-000 000${i}`, nationality: 'يمني', email: null, balance: 0 })),
  contracts: names.map((_, i) => ({ ...base, id: id(50 + i), tenant_id: id(40 + i), room_id: id(30 + i), start_date: month, end_date: '2027-11-30', monthly_rent: 600, deposit_amount: 600, status: 'active' })),
  payments: names.map((_, i) => ({ ...base, id: id(60 + i), contract_id: id(50 + i), tenant_id: id(40 + i), room_id: id(30 + i), amount: 600, received_amount: i % 2 ? 600 : 0, amount_paid: i % 2 ? 600 : 0, payment_month: month, payment_date: i % 2 ? month : null, payment_type: 'rent', status: i % 2 ? 'paid' : 'pending' })),
  notifications: [{ ...base, id: id(70), title: 'Rent overdue', message: 'سالم أحمد', type: 'warning', is_read: false, link: null }]
}
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type, prefer, x-client-info, accept-profile, content-profile, range, x-supabase-api-version, x-retry-count', 'access-control-allow-methods': '*' }
http.createServer((q, s) => {
  const json = o => { s.writeHead(200, { ...cors, 'content-type': 'application/json' }); s.end(JSON.stringify(o)) }
  if (q.method === 'OPTIONS') { s.writeHead(200, cors); return s.end() }
  const url = new URL(q.url, 'http://x'), [, a, , c] = url.pathname.split('/')
  if (a === 'shot') { execFileSync('xcrun', ['simctl', 'io', 'booted', 'screenshot', `out/${url.searchParams.get('n')}.png`]); return json('ok') }
  if (a === 'log') { console.log(url.searchParams.get('m')); return json('ok') }
  if (a === 'auth') return json(c === 'token' ? { access_token: jwt, token_type: 'bearer', expires_in: 604800, expires_at: exp, refresh_token: 'r', user: u } : u)
  if (c === 'rpc') return json(null)
  const rows = db[c] ?? []
  json(q.headers.accept?.includes('pgrst.object') ? rows[0] ?? null : rows)
}).listen(3010, () => console.log('up'))
