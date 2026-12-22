import { tx } from '../lib/i18n'

export default function Spinner({ className = 'py-12' }) {
  return (
    <div role="status" className={`flex justify-center ${className}`}>
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      <span className="sr-only">{tx('Loading...')}</span>
    </div>
  )
}
