import { Printer } from 'lucide-react'
import Modal from './Modal'
import { Button } from './ui'
import { useAuth } from '../contexts/AuthContext'
import { formatDate, todayISO } from '../lib/dates'
import { printPage } from '../lib/native'
import { tx } from '../lib/i18n'

// A receipt or invoice. While it is open, the browser's print command prints only this sheet
// (see the print rules in index.css), which is also how it is saved as a PDF.
export default function PrintSheet({ title, number, lines, total, footer, onClose }) {
  const { profile } = useAuth()
  return (
    <Modal isOpen onClose={onClose} title={title}>
      <div className="print-sheet text-gray-800">
        <div className="flex justify-between gap-4 border-b border-gray-200 pb-4 mb-4">
          <div>
            <p className="text-lg font-bold">{title}</p>
            <p className="text-sm text-gray-500" dir="ltr">{number}</p>
          </div>
          <div className="text-sm text-end">
            <p className="font-medium">{profile?.business_name || profile?.full_name}</p>
            <p className="text-gray-500" dir="ltr">{profile?.phone}</p>
            <p className="text-gray-500">{formatDate(todayISO())}</p>
          </div>
        </div>
        <dl className="divide-y divide-gray-100 text-sm">
          {lines.filter(Boolean).map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2">
              <dt className="text-gray-500">{label}</dt>
              <dd className="font-medium text-end">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex justify-between gap-4 border-t-2 border-gray-300 mt-2 pt-3 text-lg font-bold">
          <span>{total[0]}</span><span>{total[1]}</span>
        </div>
        {footer && <p className="text-center text-xs text-gray-500 mt-6">{footer}</p>}
      </div>
      <div className="flex justify-end gap-3 mt-6 no-print">
        <Button variant="secondary" onClick={onClose}>{tx('Close')}</Button>
        <Button icon={Printer} onClick={() => printPage()}>{tx('Print or save as PDF')}</Button>
      </div>
    </Modal>
  )
}
