/**
 * LE BOUTON ANNULER (Ctrl+Z) ET LA FILE HORS LIGNE — la logique seule.
 *
 *   node --experimental-strip-types supabase/tests/annuler-hors-ligne.test.mjs
 */
import {
  avantDe, faireGeste, empiler, etapesAnnulation, estCtrlZ, dansUnChamp, PILE_MAX,
} from '../../src/lib/annulerPointage.ts'
import {
  lireFile, ajouterALaFile, envoyerLaFile, estErreurReseau, jourDeCasablancaLocal,
} from '../../src/lib/fileHorsLigne.ts'

let P = 0, F = 0
const echecs = []
function ok(nom, condition, detail = '') {
  if (condition) { P++; console.log('    ✓ ' + nom) }
  else { F++; echecs.push(nom); console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}
const section = (t) => console.log('\n  ── ' + t + ' ' + '─'.repeat(Math.max(0, 58 - t.length)))

section('Annuler : ce qu’on sait remettre')
ok('une case vide se remet vide', avantDe(null).remettable && avantDe(null).type === null)
ok('une journée du bureau se remet', avantDe({ type_garde: 'X', status: 'validated' }).type === 'X')
ok('une journée refusée compte comme vide', avantDe({ type_garde: 'X', status: 'refused' }).type === null)
ok('une journée en attente ne se remet pas', !avantDe({ type_garde: 'X', status: 'pending' }).remettable)
ok('une journée avec photo ne se remet pas', !avantDe({ type_garde: 'X', status: 'validated', photo_path: 'a.jpg' }).remettable)
ok('une journée de congé ne se remet pas', !avantDe({ type_garde: 'C', status: 'validated', conge_id: 'c1' }).remettable)

section('Annuler : les gestes')
const g1 = faireGeste([{ employee_id: 'e1', date: '2026-12-01', avant: null, apres: 'X' }])
ok('poser X sur une case vide → annuler la vide', g1.cases.length === 1 && g1.cases[0].avant === null && g1.cases[0].apres === 'X')
const g2 = faireGeste([{ employee_id: 'e1', date: '2026-12-01', avant: { type_garde: 'X', status: 'validated' }, apres: 'X' }])
ok('reposer la même lettre ne fait pas de geste', g2 === null)
const g3 = faireGeste([
  { employee_id: 'e1', date: '2026-12-02', avant: { type_garde: 'R', status: 'validated' }, apres: 'X' },
  { employee_id: 'e1', date: '2026-12-03', avant: { type_garde: 'X', status: 'pending' }, apres: 'X' },
  { employee_id: 'e1', date: '2026-12-04', avant: { type_garde: 'C', status: 'validated', conge_id: 'c' }, apres: 'X' },
  { employee_id: 'e2', date: '2026-12-02', avant: null, apres: 'X' },
])
ok('une recopie garde ses cases remettables', g3.cases.length === 2)
ok('… et compte celles qu’on ne touche pas', g3.ignorees === 2)
const et = etapesAnnulation(g3)
ok('l’annulation défait dans l’ordre inverse', et[0].employee_id === 'e2' && et[1].remettre === 'R')
ok('vider une journée s’annule en la remettant', etapesAnnulation(faireGeste([{
  employee_id: 'e1', date: '2026-12-05', avant: { type_garde: 'M', status: 'validated' }, apres: null,
}]))[0].remettre === 'M')
let pile = []
for (let i = 0; i < PILE_MAX + 10; i++) pile = empiler(pile, g1)
ok(`la pile garde au plus ${PILE_MAX} gestes`, pile.length === PILE_MAX)
ok('un geste vide n’entre pas dans la pile', empiler([], null).length === 0
   && empiler([], { cases: [], ignorees: 3 }).length === 0)

section('Annuler : le clavier')
const k = (o) => ({ key: 'z', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...o })
ok('Ctrl+Z', estCtrlZ(k({ ctrlKey: true })))
ok('Cmd+Z (Mac)', estCtrlZ(k({ metaKey: true })))
ok('Ctrl+Maj+Z n’est pas Annuler', !estCtrlZ(k({ ctrlKey: true, shiftKey: true })))
ok('Z seul n’est pas Annuler', !estCtrlZ(k({})))
ok('dans un champ de texte, Ctrl+Z reste au champ', dansUnChamp({ tagName: 'INPUT' })
   && dansUnChamp({ tagName: 'textarea' }) && dansUnChamp({ tagName: 'DIV', isContentEditable: true }))
ok('sur la grille, Ctrl+Z est à l’annulation', !dansUnChamp({ tagName: 'DIV' }) && !dansUnChamp(null))

section('Hors ligne : la file du téléphone')
const memoire = () => {
  const m = new Map()
  return { getItem: (c) => m.get(c) ?? null, setItem: (c, v) => m.set(c, v), removeItem: (c) => m.delete(c) }
}
const r = memoire()
const s = (employee, type, site = 'S1') => ({ site, jour: '2026-12-20', employee, type, remarque: null })
ajouterALaFile('sup1', s('a', 'X'), r)
ajouterALaFile('sup1', s('b', 'AJ'), r)
ajouterALaFile('sup1', s('a', 'R'), r)
ok('la même case retapée ne garde que la dernière lettre', lireFile('sup1', r).length === 2
   && lireFile('sup1', r).find((x) => x.employee === 'a').type === 'R')
ok('l’ordre de frappe est gardé', lireFile('sup1', r).map((x) => x.employee).join() === 'b,a')
ok('un autre compte ne voit pas cette file', lireFile('sup2', r).length === 0)

let appels = []
let res = await envoyerLaFile('sup1', async (x) => {
  appels.push(x.employee)
  throw new Error('TypeError: Failed to fetch')
}, r)
ok('réseau absent : rien ne part, rien ne se perd', res.envoyees === 0 && res.reste === 2 && appels.length === 1)

appels = []
res = await envoyerLaFile('sup1', async (x) => {
  appels.push(x.employee)
  if (x.employee === 'b') throw new Error('La fiche a déjà été soumise.')
}, r)
ok('le réseau revenu : tout part, dans l’ordre', appels.join() === 'b,a' && res.envoyees === 1)
ok('une saisie refusée par la base sort de la file et se dit', res.refusees.length === 1
   && res.refusees[0].motif.includes('soumise') && res.reste === 0)
ok('la file est vide après l’envoi', lireFile('sup1', r).length === 0)
ok('« Failed to fetch » est une panne de réseau', estErreurReseau(new Error('TypeError: Failed to fetch')))
ok('un refus de la base n’est pas une panne de réseau', !estErreurReseau(new Error('Ce site ne vous a pas été confié')))
const rCasse = { getItem: () => '{pas du json', setItem() {}, removeItem() {} }
ok('une file abîmée ne casse rien', lireFile('x', rCasse).length === 0)

section('Hors ligne : le jour')
ok('0 h 30 UTC : déjà le jour même à Casablanca', jourDeCasablancaLocal(new Date('2026-12-20T00:30:00Z')) === '2026-12-20')
ok('midi UTC : même jour', jourDeCasablancaLocal(new Date('2026-12-20T12:00:00Z')) === '2026-12-20')

console.log('\n' + '═'.repeat(68))
if (F === 0) console.log(`  ✅  ${P} vérifications, toutes réussies`)
else {
  console.log(`  ❌  ${F} échec(s) sur ${P + F}`)
  for (const e of echecs) console.log('     - ' + e)
  process.exit(1)
}
