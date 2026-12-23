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
