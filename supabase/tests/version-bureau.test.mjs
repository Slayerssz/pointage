/**
 * L'APPLICATION DE BUREAU TROP ANCIENNE EST BLOQUÉE (21 décembre 2026).
 *
 * Seule l'enveloppe de bureau sous la version minimale est bloquée ; le
 * navigateur, le téléphone et la PWA passent toujours.
 *
 *   node --experimental-strip-types supabase/tests/version-bureau.test.mjs
 */
import { readFileSync } from 'node:fs'

const {
  etatBureau, comparerVersions, lienInstallation,
  VERSION_BUREAU_MINIMALE, LIEN_WINDOWS, LIEN_MAC,
} = await import('../../src/lib/versionBureau.ts')

let ok = 0, ko = 0
function egal(nom, recu, attendu) {
  if (recu === attendu) { ok++; return }
  ko++; console.error(`✗ ${nom}\n   reçu    : ${JSON.stringify(recu)}\n   attendu : ${JSON.stringify(attendu)}`)
}
function vrai(nom, cond) { egal(nom, !!cond, true) }
const lire = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8')

const TAURI = { __TAURI_INTERNALS__: {} }

// Qui passe, qui est bloqué.
egal('navigateur (aucun repère)', etatBureau({}), 'navigateur')
egal('navigateur même avec un faux repère de version', etatBureau({ __POINTAGE_BUREAU__: { version: '0.1.0' } }), 'navigateur')
egal('application de bureau 1.0.1 (sans repère)', etatBureau(TAURI), 'obsolete')
egal('application de bureau 1.0.0 (sans repère)', etatBureau({ ...TAURI }), 'obsolete')
egal('repère illisible', etatBureau({ ...TAURI, __POINTAGE_BUREAU__: { version: 'abc' } }), 'obsolete')
egal('repère sans version', etatBureau({ ...TAURI, __POINTAGE_BUREAU__: {} }), 'obsolete')
egal('1.0.2 = minimum', etatBureau({ ...TAURI, __POINTAGE_BUREAU__: { version: '1.0.2' } }), 'a-jour')
egal('1.0.10 au-dessus', etatBureau({ ...TAURI, __POINTAGE_BUREAU__: { version: '1.0.10' } }), 'a-jour')
egal('2.0.0 au-dessus', etatBureau({ ...TAURI, __POINTAGE_BUREAU__: { version: '2.0.0' } }), 'a-jour')
egal('minimum futur 1.0.3 : la 1.0.2 se met à jour seule',
  etatBureau({ ...TAURI, __POINTAGE_BUREAU__: { version: '1.0.2' } }, '1.0.3'), 'obsolete-maj-auto')
egal('minimum actuel', VERSION_BUREAU_MINIMALE, '1.0.2')

// Mac : pas bloqué tant qu'aucune version Mac n'est publiée.
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15'
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/131'
egal('Mac 1.0.1 sans .dmg publié : passe', etatBureau(TAURI, undefined, MAC, false), 'a-jour')
egal('Mac 1.0.1 avec .dmg publié : bloqué', etatBureau(TAURI, undefined, MAC, true), 'obsolete')
egal('Windows 1.0.1 : bloqué', etatBureau(TAURI, undefined, WIN, false), 'obsolete')
egal('Windows 1.0.2 : passe', etatBureau({ ...TAURI, __POINTAGE_BUREAU__: { version: '1.0.2' } }, undefined, WIN), 'a-jour')
egal('navigateur Mac : passe', etatBureau({}, undefined, MAC), 'navigateur')

// Comparaison des numéros.
vrai('1.0.9 < 1.0.10', comparerVersions('1.0.9', '1.0.10') < 0)
vrai('1.1 > 1.0.99', comparerVersions('1.1', '1.0.99') > 0)
egal('1.0.2 = 1.0.2', comparerVersions('1.0.2', '1.0.2'), 0)

// Liens.
egal('Windows', lienInstallation('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/131'), LIEN_WINDOWS)
egal('Mac', lienInstallation('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), LIEN_MAC)
vrai('lien Windows stable', LIEN_WINDOWS.endsWith('/releases/latest/download/Pointage-Windows.exe'))

// L'écran de blocage lance le téléchargement tout seul, sans compte.
const ecran = lire('src/components/BureauObsolete.tsx')
vrai('téléchargement lancé tout seul', ecran.includes('window.location.href = lien'))
vrai('lien direct public, pas la page GitHub', !LIEN_WINDOWS.includes('/releases/tag/') && LIEN_WINDOWS.startsWith('https://github.com/'))

// Branchements.
const main = lire('src/main.tsx')
vrai('main.tsx remplace tout Pointage par l\'écran de blocage', main.includes('<BureauObsolete etat={bureau} />'))
const conf = JSON.parse(lire('src-tauri/tauri.conf.json'))
vrai('la version de l\'enveloppe atteint le minimum', comparerVersions(conf.version, VERSION_BUREAU_MINIMALE) >= 0)
vrai('l\'enveloppe pose le repère __POINTAGE_BUREAU__', lire('src-tauri/src/lib.rs').includes('__POINTAGE_BUREAU__'))
vrai('la publication crée Pointage-Windows.exe', lire('.github/workflows/application-bureau.yml').includes('sortie/Pointage-Windows.exe'))

console.log(`version-bureau : ${ok} vérifications réussies${ko ? `, ${ko} échecs` : ''}`)
if (ko) process.exit(1)
