import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { applySavedTheme } from './lib/theme'
import { fillScreen, handleBackButton } from './lib/native'
import App from './App.jsx'

applySavedTheme()
handleBackButton()
fillScreen()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)

// Lets the website open without internet. The phone apps carry their own copy of the pages.
if (import.meta.env.MODE === 'production' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(err => console.error('Service worker failed', err))
}
