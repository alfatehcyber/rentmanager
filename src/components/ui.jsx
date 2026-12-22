import { useState } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle } from 'lucide-react'
import Modal from './Modal'
import { errorMessage } from '../lib/errors'
import { tx } from '../lib/i18n'

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{title}</h1>
        {subtitle && <p className="text-gray-500 text-xs sm:text-sm">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}

const buttonStyles = {
  primary: 'bg-blue-600 text-white hover:bg-blue-700',
  success: 'bg-green-700 text-white hover:bg-green-800',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  secondary: 'border border-gray-300 text-gray-700 hover:bg-gray-50'
}

export function Button({ variant = 'primary', icon: Icon, children, ...props }) {
  return (
    <button type="button" {...props}
      className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${buttonStyles[variant]}`}>
      {Icon && <Icon className="h-4 w-4 shrink-0" />}{children}
    </button>
  )
}

const iconStyles = {
  blue: 'text-blue-600 hover:bg-blue-50', green: 'text-green-600 hover:bg-green-50',
  orange: 'text-orange-600 hover:bg-orange-50', red: 'text-red-600 hover:bg-red-50', gray: 'text-gray-600 hover:bg-gray-100'
}

export function IconButton({ icon: Icon, label, color = 'gray', onClick, disabled }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled}
      onClick={e => { e.stopPropagation(); onClick() }}
      className={`p-2 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed ${iconStyles[color]}`}>
      <Icon className="h-4 w-4" />
    </button>
  )
}

// The label wraps its control, so clicking it focuses the field and screen readers announce it.
export function Field({ label, required, hint, children }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 mb-1">{label}{required && ' *'}</span>
      {children}
      {hint && <span className="block text-xs text-gray-500 mt-1">{hint}</span>}
    </label>
  )
}

const controlClass = 'border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm disabled:opacity-60'
export const Input = props => <input {...props} className={`w-full px-4 py-2.5 ${controlClass}`} />
export const Textarea = props => <textarea rows={3} {...props} className={`w-full px-4 py-2.5 ${controlClass}`} />
export const Select = props => <select {...props} className={`w-full px-3 py-2.5 ${controlClass}`} />
export const FilterSelect = ({ label, ...props }) => <select aria-label={label} {...props} className={`px-3 py-2 ${controlClass}`} />

export function Notice({ tone = 'red', children }) {
  const tones = {
    red: 'bg-red-50 border-red-200 text-red-700', yellow: 'bg-yellow-50 border-yellow-200 text-yellow-800',
    blue: 'bg-blue-50 border-blue-200 text-blue-700'
  }
  return (
    <div role={tone === 'red' ? 'alert' : undefined} className={`p-3 border rounded-lg text-sm flex items-start gap-2 ${tones[tone]}`}>
      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

// Runs an async action once at a time and keeps its error message for the form.
// eslint-disable-next-line react/only-export-components
export function useSubmit(action) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e) {
    e?.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(errorMessage(err))
    }
    setBusy(false)
  }
  return { busy, error, submit }
}

export function Form({ onSubmit, onCancel, submitLabel, disabled, variant, children }) {
  const { busy, error, submit } = useSubmit(onSubmit)
  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <Notice>{error}</Notice>}
      {children}
      <div className="flex justify-end gap-3 pt-2">
        <Button variant="secondary" onClick={onCancel}>{tx('Cancel')}</Button>
        <Button type="submit" variant={variant} disabled={busy || disabled}>{busy ? tx('Saving...') : submitLabel}</Button>
      </div>
    </form>
  )
}

export function DeleteDialog({ item, title, message, onDelete, onClose }) {
  return (
    <Modal isOpen={Boolean(item)} onClose={onClose} title={title} size="sm">
      <Form variant="danger" submitLabel={tx('Delete')} onCancel={onClose}
        onSubmit={async () => { await onDelete(item); toast.success(tx('Deleted')); onClose() }}>
        <p className="text-sm text-gray-700">{message}</p>
      </Form>
    </Modal>
  )
}

export function DetailList({ items }) {
  return (
    <dl className="bg-gray-50 rounded-xl px-4 divide-y divide-gray-200">
      {items.filter(Boolean).map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-2.5 text-sm">
          <dt className="text-gray-500 shrink-0">{label}</dt>
          <dd className="font-medium text-gray-800 text-end whitespace-pre-line break-words min-w-0">{value ?? '-'}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Pills({ options, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2 no-print">
      {options.map(([key, label, count]) => (
        <button key={key} type="button" onClick={() => onChange(key)} aria-pressed={value === key}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${value === key ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
          {label}{count !== undefined && <span className="opacity-75"> ({count})</span>}
        </button>
      ))}
    </div>
  )
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="flex border-b border-gray-200 overflow-x-auto no-print">
      {tabs.map(([key, label, Icon]) => (
        <button key={key} type="button" onClick={() => onChange(key)} aria-pressed={value === key}
          className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${value === key ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
          {Icon && <Icon className="h-4 w-4" />} {label}
        </button>
      ))}
    </div>
  )
}
