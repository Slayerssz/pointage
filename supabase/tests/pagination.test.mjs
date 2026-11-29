/**
 * LA LECTURE PAR TRANCHES.
 *
 * Supabase coupe toute réponse à 1 000 lignes, sans erreur. C'est ce
 * qui faisait disparaître des cases du pointage sur les gros sites : la
 * grille demandait 1 240 pointages, en recevait 1 000, et pointer une
 * case neuve poussait la plus ancienne hors de la fenêtre — la case
 * d'un autre agent s'effaçait à l'écran sans que rien ne bouge en base.
 *
 * On vérifie ici que la lecture par tranches ramène tout, que le
 * découpage ne perd ni ne double une ligne, et qu'une lecture
 * déraisonnable s'arrête franchement au lieu de tourner sans fin.
 */
import fs from 'node:fs'
import { transformWithOxc } from 'vite'

const src = fs.readFileSync('src/lib/pagination.ts', 'utf8')
const { code } = await transformWithOxc(src, 'm.ts', { lang: 'ts' })
const { lireTout, TAILLE_PAGE } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

let P = 0, F = 0
const ok = (nom, condition, detail = '') => {
  if (condition) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}

/** Une table imaginaire de n lignes, qui coupe à 1 000 comme Supabase. */
function table(n) {
  const lignes = Array.from({ length: n }, (_, i) => ({ id: i }))
  const appels = []
  return {
    appels,
    page: (de, a) => {
      appels.push([de, a])
      const demande = a - de + 1
      // Le serveur ne rend jamais plus que son plafond, quoi qu'on demande.
      const fin = Math.min(de + Math.min(demande, TAILLE_PAGE), n)
      return Promise.resolve({ data: lignes.slice(de, fin), error: null })
    },
  }
}

console.log('\n  ── La lecture par tranches ───────────────────────────────────')

for (const n of [0, 1, 999, 1000, 1001, 1240, 3000]) {
  const t = table(n)
  const tout = await lireTout(t.page)
  ok(`${String(n).padStart(4)} ligne(s) : tout revient`, tout.length === n,
     `${tout.length} reçues`)
  const identifiants = new Set(tout.map((l) => l.id))
  ok(`${String(n).padStart(4)} ligne(s) : aucune perdue, aucune doublée`,
     identifiants.size === n && tout.every((l, i) => l.id === i))
}

// Le cas qui cassait : 1 240 pointages, en quatre… non, deux tranches.
const mois = table(1240)
await lireTout(mois.page)
ok('un mois de 1 240 pointages se lit en deux tranches',
   mois.appels.length === 2, JSON.stringify(mois.appels))
ok('… la première part de zéro', mois.appels[0][0] === 0)
ok('… la seconde reprend juste après la millième',
   mois.appels[1][0] === TAILLE_PAGE, String(mois.appels[1][0]))

// Une table pile à la taille d'une tranche : il faut une tranche de
// plus pour savoir qu'il n'y a rien derrière.
const pile = table(TAILLE_PAGE)
await lireTout(pile.page)
ok('mille lignes pile : une tranche de plus pour s’en assurer',
   pile.appels.length === 2, String(pile.appels.length))

// Une erreur du serveur remonte telle quelle.
let remontee = null
try {
  await lireTout(() => Promise.resolve({ data: null, error: { message: 'JWT expired' } }))
} catch (e) { remontee = e.message }
ok('une erreur du serveur remonte', remontee === 'JWT expired', String(remontee))

// Et l'on ne tourne pas sans fin : au-delà du raisonnable, on s'arrête.
let arret = null
try {
  await lireTout((de, a) => Promise.resolve({
    data: Array.from({ length: a - de + 1 }, (_, i) => ({ id: de + i })), error: null,
  }))
} catch (e) { arret = e.message }
ok('une lecture sans fin s’arrête franchement',
   Boolean(arret && /lignes pour une seule lecture/.test(arret)), String(arret))

console.log('\n' + '═'.repeat(68))
console.log(F === 0
  ? `  ✅  ${P} vérifications, toutes réussies`
  : `  ❌  ${F} échec(s) sur ${P + F}`)
console.log('═'.repeat(68))
process.exit(F ? 1 : 0)
