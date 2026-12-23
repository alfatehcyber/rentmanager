import { tx } from './i18n'

export const ROLE_LABELS = {
  super_admin: 'Super Admin', admin: 'Landlord', manager: 'Manager', staff: 'Staff', user: 'User'
}

export const roleLabel = role => ROLE_LABELS[role] || ROLE_LABELS.user
// The kinds of business the app is sold to. The rights are the same; only the label differs.
export const ACCOUNT_TYPES = { owner: 'Property owner', agent: 'Agent', manager: 'Property manager' }

export const accountLabel = profile => (profile?.role === 'super_admin' ? tx('Admin') : tx(ACCOUNT_TYPES[profile?.account_type] || roleLabel(profile?.role)))
export const isAdmin = profile => profile?.role === 'super_admin'
