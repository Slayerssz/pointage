/**
 * LE LOGICIEL EST DÉPLOYÉ AVANT QUE LE BLOC SQL NE SOIT LANCÉ.
 *
 * Il y a toujours quelques heures où l'écran demande une colonne que
 * la base n'a pas encore. PostgREST ne rend pas un champ vide : la
 * requête ENTIÈRE échoue, et c'est la liste des employés — l'écran
 * le plus utilisé du logiciel — qui disparaît.
 *
 * Vu en vrai : « Erreur : column employees.salaire_net does not
 * exist » à la place de tout le tableau.
 */
import {
  COLONNES_EMPLOYE, COLONNES_EMPLOYE_SOCLE, colonneManquante,
} from '../../src/lib/colonnesEmploye.ts'

let total = 0, echecs = 0
const ok = (quoi, vrai, detail = '') => {
  total++
  if (vrai) console.log(`    ✓ ${quoi}`)
  else { echecs++; console.log(`    ✗ ${quoi}${detail ? `  → ${detail}` : ''}`) }
}
const section = (t) => console.log(`\n  ${t}`)

section('Les colonnes de la fiche')
{
  const neuves = ['salaire_net', 'jours_par_semaine', 'heures_mensuelles_agent']
  for (const c of neuves) {
    ok(`« ${c} » est demandée quand elle existe`, COLONNES_EMPLOYE.includes(c))
    ok(`… et absente du repli`, !COLONNES_EMPLOYE_SOCLE.includes(c))
  }
  /* LE SOCLE DOIT RESTER COMPLET : s'il manquait un champ ordinaire,
     le repli afficherait une liste mutilée au lieu d'une liste
     normale sans les trois nouveautés. */
  for (const c of ['id', 'nom_prenom', 'cin', 'salaire', 'actif', 'site_id', 'matricule']) {
    ok(`le repli garde « ${c} »`, COLONNES_EMPLOYE_SOCLE.includes(c))
  }
}

section('Reconnaître le refus de la base')
{
  ok('le code 42703 est reconnu', colonneManquante({ code: '42703' }))
  ok('… et le message aussi',
     colonneManquante({ message: 'column employees.salaire_net does not exist' }))
  /* ON NE DOIT PAS PRENDRE N'IMPORTE QUELLE PANNE POUR CELLE-CI :
     retomber sur le repli à chaque erreur masquerait les vraies. */
  ok('une autre erreur n’est pas confondue',
     !colonneManquante({ code: '42501', message: 'permission denied' }))
  ok('… ni une table absente', !colonneManquante({ code: '42P01',
     message: 'relation "x" does not exist' }))
  ok('rien ne casse sur une erreur vide', !colonneManquante(null))
}

console.log('\n' + '═'.repeat(68))
console.log(echecs === 0
  ? `  ✅  ${total} vérifications, toutes réussies`
  : `  ❌  ${echecs} échec(s) sur ${total}`)
console.log('═'.repeat(68) + '\n')
process.exit(echecs === 0 ? 0 : 1)
