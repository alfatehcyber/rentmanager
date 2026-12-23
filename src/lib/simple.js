import { newId } from './ids'
import { tx } from './i18n'
import { getState, run } from './sync'

// The simple version has rooms only. The database keeps every room in an apartment of a building,
// so these are made when the first room is added, and the advanced version finds complete records.
// Each step looks at what exists, so trying again after an error does not make a second one.

const live = table => getState().tables[table].filter(r => !r.deleted_at)

async function findOrCreateApartment() {
  const [apartment] = live('apartments')
  if (apartment) return apartment.id
  let building = live('buildings')[0]?.id
  if (!building) {
    building = newId()
    await run('insert', { table: 'buildings', row: { id: building, name: tx('My property'), address: '-', city: '-' } })
  }
  const id = newId()
  await run('insert', { table: 'apartments', row: { id, building_id: building, apartment_number: '1', num_rooms: 1 } })
  return id
}

export async function addRoom({ apartment_id, room_number, monthly_rent }) {
  const apartment = apartment_id || await findOrCreateApartment()
  const count = live('rooms').filter(r => r.apartment_id === apartment).length
  const { num_rooms } = live('apartments').find(a => a.id === apartment)
  await run('insert', { table: 'rooms', row: { id: newId(), apartment_id: apartment, room_number, monthly_rent, room_type: 'medium', status: 'available' } })
  if (count >= num_rooms) await run('update', { table: 'apartments', id: apartment, row: { num_rooms: count + 1 }, expect: {} })
}

// The contract that matters now: the running one, or the next to start.
export function currentContracts(contracts) {
  const active = contracts.filter(c => c.status === 'active').sort((a, b) => b.start_date.localeCompare(a.start_date))
  return Object.fromEntries(active.map(c => [c.room_id, c]))
}
