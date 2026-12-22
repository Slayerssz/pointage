/**
 * LA MISE À JOUR PROPOSÉE, JAMAIS IMPOSÉE (22 décembre 2026).
 *
 * Le site ne se recharge plus tout seul (service worker en « prompt »),
 * un avis en bas à gauche propose « Mettre à jour » ; l'application de
 * bureau fait de même pour son enveloppe ; seules les 1.0.0 / 1.0.1 restent
 * arrêtées.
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
vrai('« Plus tard » revient au bout de 30 min', veille.includes('30 * 60 * 1000'))
const avis = lire('src/components/AvisMiseAJour.tsx')
vrai('avis en bas à gauche', avis.includes('left-4') && !/\bright-\d/.test(avis))
vrai('rien sans nouvelle version', avis.includes("if (etat === 'rien') return null"))
vrai('bouton « Mettre à jour »', avis.includes('Mettre à jour'))
vrai('bouton « Plus tard »', avis.includes('Plus tard'))
const arabe = lire('src/lib/arabe.ts')
vrai('titre traduit en arabe', arabe.includes('"Une mise à jour est disponible":'))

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
