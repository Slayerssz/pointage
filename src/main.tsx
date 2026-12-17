import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { appliquerReglages, lireReglages } from './lib/reglages'
import { poserTraducteurErreurs } from './lib/erreurBase'
import { langueDuPoste, refusTraduit } from './lib/mots'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App'

registerSW({ immediate: true })

// Les réglages du poste AVANT le premier rendu : sans cela l'écran
// s'ouvre en clair puis bascule, et l'on voit le saut.
appliquerReglages(lireReglages())

/* LES REFUS DE LA BASE SE TRADUISENT. « erreurBase » ne peut rien
   importer — son essai le charge tel quel, sans empaqueteur — alors
   c'est l'application qui lui pose son traducteur en démarrant. */
poserTraducteurErreurs((m) => refusTraduit(m, langueDuPoste()))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
