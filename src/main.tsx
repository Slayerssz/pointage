import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { appliquerReglages, lireReglages } from './lib/reglages'
import { poserTraducteurErreurs } from './lib/erreurBase'
import { langueDuPoste, refusTraduit } from './lib/mots'
import { registerSW } from 'virtual:pwa-register'
import '@fontsource-variable/inter'
import './index.css'
import { reposerLook } from './lib/look'
import App from './App'
import BureauObsolete from './components/BureauObsolete'
import { etatBureau, type FenetreBureau } from './lib/versionBureau'

registerSW({ immediate: true })

// Les réglages du poste AVANT le premier rendu : sans cela l'écran
// s'ouvre en clair puis bascule, et l'on voit le saut.
appliquerReglages(lireReglages())
reposerLook()

/* LES REFUS DE LA BASE SE TRADUISENT. « erreurBase » ne peut rien
   importer — son essai le charge tel quel, sans empaqueteur — alors
   c'est l'application qui lui pose son traducteur en démarrant. */
poserTraducteurErreurs((m) => refusTraduit(m, langueDuPoste()))

/* L'APPLICATION DE BUREAU TROP ANCIENNE EST BLOQUÉE (voir
   lib/versionBureau.ts) : le navigateur et le téléphone passent toujours. */
const bureau = etatBureau(
  window as unknown as FenetreBureau, undefined, navigator.userAgent,
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {bureau === 'obsolete' || bureau === 'obsolete-maj-auto'
      ? <BureauObsolete etat={bureau} />
      : <App />}
  </StrictMode>,
)
