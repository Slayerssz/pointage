/**
 * LA FICHE DU MOIS : QUI FIGURE, ET SUR QUELS JOURS.
 *
 * Le papier ne porte aucune donnée saisie — mais il décide de ce que le
 * superviseur pourra écrire. Une case ouverte sur un jour où la
 * personne n'était pas là, et l'on se retrouve avec une présence signée
 * pour quelqu'un qui était parti.
 */
import fs from 'node:fs'
import { transformWithOxc } from 'vite'

const src = fs.readFileSync('src/lib/fichePointage.ts', 'utf8')
const { code } = await transformWithOxc(src, 'm.ts', { lang: 'ts' })
const {
  joursDeLaLigne, joursDuMois, mentionPeriode, periodePartielle, rangerLignes, lettreDuJour,
} = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

let P = 0, F = 0
const ok = (nom, condition, detail = '') => {
  if (condition) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}

console.log('\n  ── Les jours de chaque ligne ─────────────────────────────────')

ok('décembre fait 31 jours', joursDuMois(2026, 12) === 31)
ok('février 2026 en fait 28', joursDuMois(2026, 2) === 28)
ok('février 2028 en fait 29', joursDuMois(2028, 2) === 29)

const moisEntier = { debut: '2026-12-01', fin: '2026-12-31' }
ok('le mois entier ouvre les 31 cases',
   joursDeLaLigne(moisEntier, 2026, 12).filter(Boolean).length === 31)
ok('… et ne porte aucune mention', mentionPeriode(moisEntier, 2026, 12) === '')
ok('… il n’est pas partiel', periodePartielle(moisEntier, 2026, 12) === false)

const parti = { debut: '2026-12-01', fin: '2026-12-14' }
const joursParti = joursDeLaLigne(parti, 2026, 12)
ok('celui qui part le 14 a ses quatorze premiers jours',
   joursParti.filter(Boolean).length === 14 && joursParti[13] === true && joursParti[14] === false)
ok('… et la fiche le dit', mentionPeriode(parti, 2026, 12) === 'du 01 au 14',
   mentionPeriode(parti, 2026, 12))

const arrive = { debut: '2026-12-15', fin: '2026-12-31' }
const joursArrive = joursDeLaLigne(arrive, 2026, 12)
ok('celui qui arrive le 15 n’a rien avant',
   joursArrive[13] === false && joursArrive[14] === true)
ok('… et la fiche le dit', mentionPeriode(arrive, 2026, 12) === 'du 15 au 31',
   mentionPeriode(arrive, 2026, 12))

// Les deux ensemble couvrent le mois, sans trou ni recouvrement : c'est
// le poste tenu à deux, et c'est ce qu'il faut pour le payer juste.
const ensemble = joursParti.map((p, i) => (p ? 1 : 0) + (joursArrive[i] ? 1 : 0))
ok('le partant et son remplaçant couvrent le mois, sans trou ni doublon',
   ensemble.every((v) => v === 1), ensemble.join(''))

const entreDeux = { debut: '2026-12-10', fin: '2026-12-20' }
ok('un passage en plein mois se lit « du 10 au 20 »',
   mentionPeriode(entreDeux, 2026, 12) === 'du 10 au 20',
   mentionPeriode(entreDeux, 2026, 12))

// Un horodatage complet (la base rend parfois une date avec l'heure)
ok('une date horodatée se lit comme une date',
   joursDeLaLigne({ debut: '2026-12-15T00:00:00.000Z', fin: '2026-12-31T00:00:00.000Z' },
                  2026, 12).filter(Boolean).length === 17)

console.log('\n  ── L’ordre des lignes ────────────────────────────────────────')

const lignes = [
  { ligne_type: 'agent', nom_prenom: 'ZAHIR OMAR', remplace: null },
  { ligne_type: 'remplacant', nom_prenom: 'JOKER UN', remplace: 'BENALI SAID' },
  { ligne_type: 'agent', nom_prenom: 'BENALI SAID', remplace: null },
  { ligne_type: 'remplacant', nom_prenom: 'JOKER SEUL', remplace: null },
]
const range = rangerLignes(lignes).map((l) => l.nom_prenom)
ok('les agents sont dans l’ordre alphabétique',
   range.indexOf('BENALI SAID') < range.indexOf('ZAHIR OMAR'), range.join(' · '))
ok('… le remplaçant se range juste sous celui qu’il couvre',
   range[range.indexOf('BENALI SAID') + 1] === 'JOKER UN', range.join(' · '))
ok('… et celui qu’on ne sait pas rattacher ferme la marche',
   range[range.length - 1] === 'JOKER SEUL', range.join(' · '))
ok('… personne n’est perdu en route', range.length === 4, String(range.length))

console.log('\n  ── La lettre du jour ─────────────────────────────────────────')
// 1er décembre 2026 : un mardi.
ok('le 1er décembre 2026 est un mardi', lettreDuJour(2026, 12, 1) === 'M')
ok('le 6 décembre 2026 est un dimanche', lettreDuJour(2026, 12, 6) === 'D')

console.log('\n' + '═'.repeat(68))
console.log(F === 0
  ? `  ✅  ${P} vérifications, toutes réussies`
  : `  ❌  ${F} échec(s) sur ${P + F}`)
console.log('═'.repeat(68))
process.exit(F ? 1 : 0)
