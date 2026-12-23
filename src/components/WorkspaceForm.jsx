import { useState } from 'react'
import { Check, LayoutDashboard, Smile } from 'lucide-react'
import { useWorkspace } from '../contexts/WorkspaceContext'
import { useSync } from '../hooks/useSync'
import { tx } from '../lib/i18n'
import { sizeFor, suggestedMode } from '../lib/workspace'
import { Button } from './ui'

const SIZE_LABELS = { small: ['1 to 5', 'Small'], medium: ['6 to 20', 'Medium'], large: ['More than 20', 'Large'] }

const VERSIONS = {
  simple: ['Simple version', Smile, 'Few buttons and large text: who has to pay, your rooms and your tenants.'],
  advanced: ['Advanced version', LayoutDashboard, 'Everything: buildings, contracts, invoices, deposits, bills, reports and charts.']
}

const choiceClass = chosen => `rounded-xl border-2 text-start transition-colors ${chosen ? 'border-blue-600 bg-blue-50' : 'border-gray-200 bg-white hover:bg-gray-50'}`

// Asks how many units there are, suggests a version from that, and lets the user take the other one.
export default function WorkspaceForm({ submitLabel, onDone }) {
  const { workspace, choose } = useWorkspace()
  const { tables } = useSync()
  const units = tables.rooms.filter(r => !r.deleted_at).length
  const [pickedSize, setSize] = useState(workspace?.size)
  const [pickedMode, setMode] = useState(workspace?.mode)
  const size = pickedSize ?? (units ? sizeFor(units) : undefined)
  const mode = pickedMode ?? (size && suggestedMode(size))

  function pickSize(next) {
    setSize(next)
    setMode(suggestedMode(next))
  }

  return (
    <form className="space-y-6" onSubmit={e => { e.preventDefault(); choose({ mode, size }); onDone?.() }}>
      <fieldset>
        <legend className="font-semibold text-gray-800 mb-3">{tx('How many rooms or apartments do you rent out?')}</legend>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {Object.entries(SIZE_LABELS).map(([value, [range, label]]) => (
            <button key={value} type="button" aria-pressed={size === value} onClick={() => pickSize(value)} className={`p-3 ${choiceClass(size === value)}`}>
              <span className="block font-bold text-gray-800">{tx(range)}</span>
              <span className="block text-sm text-gray-500">{tx(label)}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {size && (
        <fieldset>
          <legend className="font-semibold text-gray-800 mb-3">{tx('Choose your version')}</legend>
          <div className="grid sm:grid-cols-2 gap-3">
            {Object.entries(VERSIONS).map(([value, [label, Icon, description]]) => (
              <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)} className={`p-4 flex flex-col gap-2 ${choiceClass(mode === value)}`}>
                <span className="flex items-center gap-2 w-full">
                  <Icon className="h-6 w-6 text-blue-600 shrink-0" />
                  <span className="font-bold text-gray-800 flex-1">{tx(label)}</span>
                  {mode === value && <Check className="h-5 w-5 text-blue-600 shrink-0" />}
                </span>
                <span className="text-sm text-gray-600">{tx(description)}</span>
                {value === 'simple' && size !== 'small' && <span className="text-sm text-gray-600">{tx('For your size it also has bills and reports.')}</span>}
                {suggestedMode(size) === value && <span className="self-start text-xs font-semibold text-green-700 bg-green-100 rounded-full px-2.5 py-1">{tx('Suggested for you')}</span>}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <Button type="submit" disabled={!mode}>{submitLabel}</Button>
      <p className="text-sm text-gray-500">{tx('Your data is the same in both. You can change this at any time in Settings.')}</p>
    </form>
  )
}
