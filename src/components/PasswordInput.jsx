import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { tx } from '../lib/i18n'

export default function PasswordInput(props) {
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye
  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} dir="ltr"
        className="w-full px-4 py-2.5 pr-11 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
      <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? tx('Hide password') : tx('Show password')}
        className="absolute right-1 top-1/2 -translate-y-1/2 p-2 text-gray-500 hover:text-gray-700">
        <Icon className="h-4 w-4" />
      </button>
    </div>
  )
}
