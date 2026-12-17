/**
 * LA POIGNÉE DU POINTAGE.
 *
 * Elle ne servait qu'à recopier, donc elle n'apparaissait que sur une
 * case remplie. Elle paraît maintenant sur une case VIDE aussi, où
 * elle VIDE les voisines — effacer trente journées une par une, menu
 * après menu, prenait dix minutes.
 *
 * CE QUI COMPTE ICI : que l'ajout n'ait ouvert AUCUNE porte qui était
 * fermée. L'avenir, l'après-sortie, l'avant-embauche doivent rester
 * hors d'atteinte exactement comme avant.
 */
import { poigneeDe } from '../../src/lib/poignee.ts'

let total = 0, echecs = 0
const ok = (quoi, vrai, detail = '') => {
  total++
  if (vrai) console.log(`    ✓ ${quoi}`)
  else { echecs++; console.log(`    ✗ ${quoi}${detail ? `  → ${detail}` : ''}`) }
}
const section = (t) => console.log(`\n  ${t}`)
const AUJ = '2026-12-17'

section('Ce que la poignée fait')
{
  const pleine = poigneeDe(
    { jour: '2026-12-10', typeGarde: 'X', statut: 'validated' }, AUJ)
  ok('une case remplie recopie sa lettre',
     pleine?.quoi === 'recopier' && pleine.type === 'X', JSON.stringify(pleine))

  const vide = poigneeDe({ jour: '2026-12-10' }, AUJ)
  ok('une case vide VIDE les voisines', vide?.quoi === 'vider', JSON.stringify(vide))

  ok('aujourd’hui s’écrit encore',
     poigneeDe({ jour: AUJ }, AUJ)?.quoi === 'vider')

  /* UNE SAISIE NON VALIDÉE N'EST PAS ENCORE UNE VÉRITÉ : la répandre
     sur trente cases en ferait trente mensonges. */
  const attente = poigneeDe(
    { jour: '2026-12-10', typeGarde: 'X', statut: 'pending' }, AUJ)
  ok('une saisie en attente ne se recopie pas', attente?.quoi === 'vider',
     JSON.stringify(attente))
}

section('Les portes qui étaient fermées le restent')
{
  ok('l’avenir reste hors d’atteinte',
     poigneeDe({ jour: '2026-12-18' }, AUJ) === null)
  ok('… même avec une lettre déjà posée',
     poigneeDe({ jour: '2026-12-18', typeGarde: 'X', statut: 'validated' }, AUJ) === null)

  ok('après la sortie de quelqu’un, rien',
     poigneeDe({ jour: '2026-12-10', dateSortie: '2026-12-05' }, AUJ) === null)
  ok('… mais le jour de la sortie s’écrit encore',
     poigneeDe({ jour: '2026-12-05', dateSortie: '2026-12-05' }, AUJ)?.quoi === 'vider')

  ok('avant l’embauche, rien',
     poigneeDe({ jour: '2026-12-01', dateEmbauche: '2026-12-05' }, AUJ) === null)
  ok('… et le jour de l’embauche s’écrit',
     poigneeDe({ jour: '2026-12-05', dateEmbauche: '2026-12-05' }, AUJ)?.quoi === 'vider')

  /* LA RECOPIE D'AVANT NE DOIT PAS AVOIR CHANGÉ : c'est la promesse
     faite — « le comportement existant doit rester intact ». */
  const avant = [
    ['2026-12-10', 'X'], ['2026-12-11', 'XX'], ['2026-12-12', 'RT'],
    ['2026-12-13', 'AJ'], ['2026-12-14', 'F'],
  ]
  for (const [jour, lettre] of avant) {
    const p = poigneeDe({ jour, typeGarde: lettre, statut: 'validated' }, AUJ)
    ok(`« ${lettre} » se recopie comme avant`,
       p?.quoi === 'recopier' && p.type === lettre, JSON.stringify(p))
  }
}

console.log('\n' + '═'.repeat(68))
console.log(echecs === 0
  ? `  ✅  ${total} vérifications, toutes réussies`
  : `  ❌  ${echecs} échec(s) sur ${total}`)
console.log('═'.repeat(68) + '\n')
process.exit(echecs === 0 ? 0 : 1)
