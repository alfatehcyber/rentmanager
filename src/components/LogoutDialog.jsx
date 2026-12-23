import { useAuth } from '../contexts/AuthContext'
import { useSync } from '../hooks/useSync'
import { tx } from '../lib/i18n'
import Modal from './Modal'
import { Form, Notice } from './ui'

// Shown only when changes on this device have not reached the server.
export default function LogoutDialog({ isOpen, onClose }) {
  const { logout } = useAuth()
  const { pending, failed } = useSync()
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={tx('Sign out?')} size="sm">
      <Form variant="danger" submitLabel={tx('Sign out')} onCancel={onClose} onSubmit={logout}>
        <Notice tone="yellow">
          {tx('{count} changes are not uploaded yet. They stay on this device and upload when you sign in here again. You need internet to sign in.', { count: pending.length + failed.length })}
        </Notice>
      </Form>
    </Modal>
  )
}
