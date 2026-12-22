export const ROLE_LABELS = {
  super_admin: 'Super Admin', admin: 'Landlord', manager: 'Manager', staff: 'Staff', user: 'User'
}

export const roleLabel = role => ROLE_LABELS[role] || ROLE_LABELS.user
export const isAdmin = profile => profile?.role === 'super_admin'
