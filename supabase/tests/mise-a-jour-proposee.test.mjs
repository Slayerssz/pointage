/**
 * LA MISE À JOUR OBLIGATOIRE (23 décembre 2026, remplace la règle
 * « proposée, jamais imposée » du 22).
 *
 * Nouvelle version du site : la saisie est gardée (événement
 * « pointage-avant-maj », écouté par le brouillon de la fiche), PUIS une
 * fenêtre au milieu, impossible à fermer, annonce « Mise à jour
 * obligatoire » avec un seul bouton « Mettre à jour ». L'enveloppe de
 * bureau garde son propre avis ; seules les 1.0.0 / 1.0.1 restent arrêtées.
 * (Le nom du fichier est resté.)
 *
 *   node supabase/tests/mise-a-jour-proposee.test.mjs
 */
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

let ok = 0, ko = 0
function egal(nom, recu, attendu) {
  if (recu === attendu) { ok++; return }
  ko++; console.error(`✗ ${nom}\n   reçu    : ${JSON.stringify(recu)}\n   attendu : ${JSON.stringify(attendu)}`)
}
function vrai(nom, cond) { egal(nom, !!cond, true) }
const lire = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8')

// --- Le site -------------------------------------------------------------
const vite = lire('vite.config.ts')
vrai('service worker en « prompt »', /registerType:\s*'prompt'/.test(vite))
vrai('plus de rechargement automatique', !/registerType:\s*'autoUpdate'/.test(vite))
const main = lire('src/main.tsx')
vrai('main.tsx lance la veille', main.includes('demarrerVeille()'))
vrai('main.tsx n\'appelle plus registerSW lui-même', !main.includes('registerSW('))
vrai('l\'avis est posé à côté de l\'application', main.includes('<AvisMiseAJour />'))
vrai('seules les 1.0.0 / 1.0.1 sont arrêtées', main.includes("bureau === 'obsolete'\n") && !main.includes("'obsolete-maj-auto'"))
const veille = lire('src/lib/miseAJourSite.ts')
vrai('l\'avis vient de onNeedRefresh (vraie nouvelle version)', /onNeedRefresh\(\)\s*{\s*signalerDisponible\(\)/.test(veille))
vrai('vérification régulière', veille.includes('enregistrement.update()') && veille.includes('setInterval'))
vrai('vérification au retour sur la fenêtre', veille.includes('visibilitychange'))
vrai('plus de « Plus tard »', !/plusTard|DELAI_PLUS_TARD|revoirApresPlusTard/.test(veille))
const signaler = veille.slice(veille.indexOf('export function signalerDisponible'))
vrai('le travail est gardé AVANT la fenêtre',
  signaler.indexOf('dispatchEvent(new Event(EVENEMENT_AVANT_MAJ))') > 0
  && signaler.indexOf('dispatchEvent(new Event(EVENEMENT_AVANT_MAJ))') < signaler.indexOf("etat = 'disponible'"))
vrai('événement « pointage-avant-maj »', veille.includes("EVENEMENT_AVANT_MAJ = 'pointage-avant-maj'"))
vrai('essai à l\'écran en développement seulement', /if \(import\.meta\.env\.DEV\)[\s\S]*__essaiMiseAJour/.test(veille))
const avis = lire('src/components/AvisMiseAJour.tsx')
vrai('fenêtre au milieu, plein écran', avis.includes('fixed inset-0') && avis.includes('items-center justify-center'))
vrai('au-dessus de tout', /z-\[2147483\d+\]/.test(avis))
vrai('plus en bas à gauche', !avis.includes('left-4') && !avis.includes('bottom-20'))
vrai('fenêtre bloquante', avis.includes('role="alertdialog"') && avis.includes('aria-modal="true"'))
vrai('rien sans nouvelle version', avis.includes("if (etat === 'rien') return null"))
vrai('titre « Mise à jour obligatoire »', avis.includes('Mise à jour obligatoire'))
vrai('dit que le travail est enregistré', avis.includes('Votre travail a été enregistré'))
vrai('bouton « Mettre à jour »', avis.includes('Mettre à jour') && avis.includes('mettreAJour()'))
vrai('« Mise à jour en cours… » après le clic', avis.includes('Mise à jour en cours…'))
vrai('pas de « Plus tard »', !avis.includes('Plus tard') && !avis.includes('plusTard'))
const brouillon = lire('src/lib/brouillon.ts')
vrai('le brouillon écoute l\'événement', brouillon.includes('addEventListener(EVENEMENT_AVANT_MAJ'))
vrai('gardé même option éteinte, marqué « maj »', brouillon.includes('maj: true'))
vrai('rendu même option éteinte', brouillon.includes('if (!actif && !garde?.maj) return'))
const arabe = lire('src/lib/arabe.ts')
vrai('titre traduit en arabe', arabe.includes('"Mise à jour obligatoire":'))
vrai('texte traduit en arabe', arabe.includes('"Une nouvelle version de Pointage est en ligne. Votre travail a été enregistré.'))

// --- L'enveloppe de bureau (bandeau.js, dans une page factice) -----------
const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' })
dom.window.requestAnimationFrame = (f) => f()
dom.window.eval(lire('src-tauri/src/bandeau.js'))
const w = dom.window
const boite = () => w.document.getElementById('pointage-maj')
w.__pointageMaj({ etat: 'telechargement', version: '1.0.4', pct: 40 })
egal('téléchargement : rien à l\'écran', boite(), null)
w.__pointageMaj({ etat: 'pret', version: '1.0.4', pct: 100 })
vrai('prête : l\'avis apparaît', boite())
egal('à gauche', boite().style.left, '20px')
egal('pas à droite', boite().style.right, '')
vrai('titre', boite().textContent.includes('Une mise à jour est disponible'))
const boutons = [...boite().querySelectorAll('button')].map((b) => b.textContent)
egal('boutons', boutons.join(' | '), 'Plus tard | Mettre à jour')
w.__pointageMaj({ etat: 'rien' })
egal('rien : l\'avis disparaît', boite(), null)
// Les deux avis en même temps : celui de l'enveloppe monte au-dessus.
const site = w.document.createElement('div'); site.id = 'pointage-maj-site'
Object.defineProperty(site, 'offsetHeight', { value: 130 })
w.document.body.appendChild(site)
w.__pointageMaj({ etat: 'pret', version: '1.0.4', pct: 100 })
egal('au-dessus de l\'avis du site', boite().style.bottom, '162px')

console.log(`mise-a-jour-proposee : ${ok} vérifications réussies${ko ? `, ${ko} échecs` : ''}`)
if (ko) process.exit(1)
