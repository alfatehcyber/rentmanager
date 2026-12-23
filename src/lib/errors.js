import { tx } from './i18n'

const FRIENDLY = [
  [/uq_tenants_owner_phone/, 'A tenant with this phone number already exists.'],
  [/uq_tenants_owner_email/, 'A tenant with this email already exists.'],
  [/uq_apartments_number/, 'This apartment number already exists in this building.'],
  [/uq_rooms_number/, 'This room number already exists in this apartment.'],
  [/uq_utility_bills_period/, 'A bill of this type already exists for this apartment and month.'],
  [/only be recorded for active contracts/, 'Payments can only be recorded for active contracts.'],
  [/row-level security|permission denied/i, 'You do not have permission to do this.'],
  [/failed to fetch|networkerror|load failed/i, 'No connection to the server. Check your internet and try again.'],
  [/invalid login credentials/i, 'Incorrect email or password.'],
  [/email not confirmed/i, 'Please confirm your email first. Check your inbox.'],
  [/user already registered/i, 'This email is already registered.'],
  [/rate limit|too many requests/i, 'Too many attempts. Please wait a little and try again.']
]

export function errorMessage(err) {
  const message = err?.message || ''
  const match = FRIENDLY.find(([pattern]) => pattern.test(message))
  return tx(match ? match[1] : message || 'Something went wrong. Please try again.')
}
