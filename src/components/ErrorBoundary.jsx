import { Component } from 'react'
import { tx } from '../lib/i18n'

export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() { return { failed: true } }

  componentDidCatch(error, info) { console.error(error, info.componentStack) }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="min-h-[60vh] flex flex-col items-center justify-center text-center p-6">
        <h1 className="text-xl font-bold text-gray-800">{tx('This page could not be displayed')}</h1>
        <p className="text-gray-500 text-sm mt-2">{tx('Your data is safe. Reload to try again.')}</p>
        <button onClick={() => window.location.reload()} className="mt-4 px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium">
          {tx('Reload')}
        </button>
      </div>
    )
  }
}
