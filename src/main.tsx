import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { appliquerReglages, lireReglages } from './lib/reglages'
import { poserTraducteurErreurs } from './lib/erreurBase'
import { langueDuPoste, refusTraduit } from './lib/mots'
import { demarrerVeille } from './lib/miseAJourSite'
import AvisMiseAJour from './components/AvisMiseAJour'
import '@fontsource-variable/inter'
import './index.css'
import { reposerLook } from './lib/look'
import App from './App'
import BureauObsolete from './components/BureauObsolete'
import { etatBureau, type FenetreBureau } from './lib/versionBureau'

// Nouvelle version en ligne : la saisie est gardée, puis la fenêtre
// « Mise à jour obligatoire » s'affiche au milieu (23 déc. 2026, voir
// lib/miseAJourSite.ts).
demarrerVeille()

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
    {/* Seules les 1.0.0 et 1.0.1, qui ne savent pas se mettre à jour,
        sont encore arrêtées. Depuis le 22 décembre, aucune version 1.0.2
        ou plus n'est plus bloquée par ici : depuis le 23 décembre, les
        nouveautés du site lui arrivent par la mise à jour obligatoire. */}
    {bureau === 'obsolete'
      ? <BureauObsolete etat={bureau} />
      : <><App /><AvisMiseAJour /></>}
  </StrictMode>,
)
