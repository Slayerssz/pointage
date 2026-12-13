/**
 * UN REFUS DE LA BASE DOIT DIRE QUOI FAIRE.
 *
 * « La fenêtre Agents automatisés affiche toujours une erreur rouge. »
 * La cause n'était pas l'écran : le logiciel appelait une fonction que
 * la base n'avait pas encore — le bloc SQL n'avait pas été lancé.
 * PostgREST répondait « Could not find the function… », ce qui ressemble
 * à une panne et n'indique rien.
 */
import fs from 'node:fs'
import { transformWithOxc } from 'vite'

const { code } = await transformWithOxc(
  fs.readFileSync('src/lib/erreurBase.ts', 'utf8'), 'e.ts', { lang: 'ts' })
const { messageErreur } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

let P = 0, F = 0
const ok = (nom, condition, detail = '') => {
  if (condition) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}

console.log('\n  ── Une fonction absente nomme son bloc ───────────────────────')

const absente = messageErreur({
  code: 'PGRST202',
  message: 'Could not find the function public.agents_automatises without parameters in the schema cache',
})
ok('elle dit quel bloc lancer', absente.includes('BLOC 73'), absente)
ok('… et nomme la fonction', absente.includes('agents_automatises'))
ok('… sans jargon de PostgREST', !absente.includes('schema cache'))

ok('une fonction du bloc 74 nomme le bloc 74',
   messageErreur({ code: 'PGRST202',
     message: 'Could not find the function public.enroler_sous_automatisation_du_site' })
     .includes('BLOC 74'))
ok('une fonction de l’espace superviseur nomme le bloc 76',
   messageErreur({ code: 'PGRST202',
     message: 'Could not find the function public.fiche_verifier' }).includes('BLOC 76'))
ok('… et celle de son administration, le bloc 77',
   messageErreur({ code: 'PGRST202',
     message: 'Could not find the function public.liste_superviseurs' }).includes('BLOC 77'))
ok('une fonction du bloc 72 aussi',
   messageErreur({ code: 'PGRST202',
     message: 'Could not find the function public.checklist_paiement' })
     .includes('BLOC 72'))

const inconnue = messageErreur({ code: 'PGRST202',
  message: 'Could not find the function public.fonction_de_demain' })
ok('une fonction qu’on ne connaît pas reste compréhensible',
   inconnue.includes('bloc SQL reste à lancer'), inconnue)

console.log('\n  ── Les autres refus ──────────────────────────────────────────')

ok('une table absente parle de bloc, pas de « relation »',
   messageErreur({ code: '42P01', message: 'relation "public.x" does not exist' })
     .includes('bloc SQL reste à lancer'))
ok('un refus de droit se dit comme un droit',
   messageErreur({ code: '42501', message: 'permission denied for table employees' })
     .includes('droit'))
ok('un message métier passe tel quel',
   messageErreur({ message: 'Ce remplaçant n’existe pas.' }) === 'Ce remplaçant n’existe pas.')
ok('une vraie Error passe aussi',
   messageErreur(new Error('Réseau indisponible')) === 'Réseau indisponible')
ok('rien du tout ne casse rien', messageErreur(null) === '' && messageErreur(undefined) === '')

console.log('\n' + '═'.repeat(68))
console.log(F === 0
  ? `  ✅  ${P} vérifications, toutes réussies`
  : `  ❌  ${F} échec(s) sur ${P + F}`)
console.log('═'.repeat(68))
process.exit(F ? 1 : 0)
