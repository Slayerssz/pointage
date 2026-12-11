import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { appliquerReglages, lireReglages } from './lib/reglages'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App'

registerSW({ immediate: true })

// Les réglages du poste AVANT le premier rendu : sans cela l'écran
// s'ouvre en clair puis bascule, et l'on voit le saut.
appliquerReglages(lireReglages())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
