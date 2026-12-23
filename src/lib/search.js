import { byId } from './labels'

const LIMIT = 10

const matcher = text => {
  const needle = text.trim().toLowerCase()
  return (row, fields) => fields.some(f => String(row[f] ?? '').toLowerCase().includes(needle))
}

// Searches the data on the device. Contracts, payments and invoices are also found through their
// tenant or room, and every result carries the related records its description needs.
export function searchAll(tables, text, limit = LIMIT) {
  const matches = matcher(text)
  const live = table => tables[table].filter(r => !r.deleted_at)
  const find = (table, fields) => live(table).filter(r => matches(r, fields)).slice(0, limit)
  const [tenantOf, roomOf, apartmentOf, buildingOf] = ['tenants', 'rooms', 'apartments', 'buildings'].map(t => byId(tables[t]))

  const linked = (table, field, date) => live(table)
    .map(r => ({ ...r, tenant: tenantOf[r.tenant_id], room: roomOf[r.room_id] }))
    .filter(r => matches(r, [field]) || matches(r.tenant ?? {}, ['full_name', 'phone', 'email', 'id_number']) || matches(r.room ?? {}, ['room_number']))
    .sort((a, b) => b[date].localeCompare(a[date])).slice(0, limit)

  return {
    tenants: find('tenants', ['full_name', 'phone', 'email', 'id_number']),
    rooms: find('rooms', ['room_number']).map(r => ({ ...r, apartment: apartmentOf[r.apartment_id] })),
    buildings: find('buildings', ['name', 'address', 'city']),
    apartments: find('apartments', ['apartment_number']).map(r => ({ ...r, building: buildingOf[r.building_id] })),
    contracts: linked('contracts', 'notes', 'start_date'),
    payments: linked('payments', 'reference_number', 'payment_month'),
    invoices: linked('invoices', 'invoice_number', 'billing_month')
  }
}
