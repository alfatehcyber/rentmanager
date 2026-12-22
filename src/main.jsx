import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { applySavedTheme } from './lib/theme'
import App from './App.jsx'

applySavedTheme()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)
