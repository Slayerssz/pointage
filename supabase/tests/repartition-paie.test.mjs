/**
 * TOUT LE MONDE EST SUR UNE LISTE, UNE SEULE FOIS.
 *
 * Des agents n'ont pas été payés parce qu'ils ne figuraient sur aucune
 * liste imprimée : leur fiche portait un mode de règlement vide, et la
 * page n'offrait de bouton que pour les trois modes connus. Le groupe
 * s'affichait, comptait dans les totaux — et ne s'imprimait pas.
 *
 * Ces vérifications exigent une PARTITION : la réunion des listes est
 * le mois entier, sans oubli et sans doublon. C'est la seule garantie
 * qui tienne quand une fiche est incomplète.
 */
import fs from 'node:fs'
import { transformWithOxc } from 'vite'

const src = fs.readFileSync('src/lib/repartitionPaie.ts', 'utf8')
const { code } = await transformWithOxc(src, 'r.ts', { lang: 'ts' })
const { repartir, categorieDe, controlePaie } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

let P = 0, F = 0
const ok = (nom, condition, detail = '') => {
  if (condition) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}

let n = 0
const ligne = (mode, net = 1000, extra = {}) => ({
  id: `l${++n}`, nom_prenom: `AGENT ${n}`, mode_reglement: mode,
  net_a_payer: net, rib: '0123456789', site_nom: 'SITE', site_principal_nom: null,
  ...extra,
})

console.log('\n  ── Le mode de chaque ligne ───────────────────────────────────')

ok('« Virement » est un virement', categorieDe(ligne('Virement')) === 'virement')
ok('« virement bancaire » aussi', categorieDe(ligne('virement bancaire')) === 'virement')
ok('« Versement » est un versement', categorieDe(ligne('Versement')) === 'versement')
ok('« Espece » sans accent est des espèces', categorieDe(ligne('Espece')) === 'especes')
ok('« ESPÈCES » aussi', categorieDe(ligne('ESPÈCES')) === 'especes')

// LE CŒUR DU BUG : ces quatre cas tombaient dans un groupe sans bouton.
ok('un mode vide n’est pas perdu', categorieDe(ligne('')) === 'sans_mode')
ok('un mode nul non plus', categorieDe(ligne(null)) === 'sans_mode')
ok('un mode fait d’espaces non plus', categorieDe(ligne('   ')) === 'sans_mode')
ok('un mot inattendu non plus', categorieDe(ligne('Chèque')) === 'sans_mode')

console.log('\n  ── La répartition est une partition ──────────────────────────')

const mois = [
  ligne('Virement'), ligne('Virement'), ligne('Versement'),
  ligne('Espece'), ligne(null), ligne('Chèque'), ligne('  '),
]
const cats = repartir(mois)

const reunion = cats.flatMap((c) => c.lignes)
ok('la réunion des catégories compte tout le monde', reunion.length === mois.length,
   `${reunion.length} / ${mois.length}`)
ok('… et personne deux fois',
   new Set(reunion.map((l) => l.id)).size === mois.length)
ok('… et chacun est bien celui du mois',
   reunion.every((l) => mois.some((m) => m.id === l.id)))
ok('les trois fiches incomplètes sont ensemble, et nommées',
   cats.find((c) => c.cle === 'sans_mode')?.lignes.length === 3)
ok('aucune catégorie vide n’est rendue', cats.every((c) => c.lignes.length > 0))
ok('le virement vient en premier', cats[0].cle === 'virement')

const vide = repartir([])
ok('un mois sans personne ne rend aucune catégorie', vide.length === 0)

console.log('\n  ── Le rapprochement nomme les oubliés ────────────────────────')

// Ce qui se passait avant : on imprimait les trois modes connus, et le
// quatrième groupe restait à terre.
const avant = controlePaie(mois, cats.filter((c) => c.cle !== 'sans_mode'))
ok('le rapprochement voit les trois oubliés', avant.manquants.length === 3,
   String(avant.manquants.length))
ok('… il les NOMME, pour qu’on les paie',
   avant.manquants.every((l) => typeof l.nom_prenom === 'string' && l.nom_prenom !== ''))
ok('… et il se déclare incomplet', avant.complet === false)
ok('… l’écart de montant est celui des trois',
   avant.total - avant.totalImprime === 3000,
   String(avant.total - avant.totalImprime))

// Ce qui se passe maintenant : les quatre catégories partent.
const apres = controlePaie(mois, cats)
ok('avec les quatre listes, plus personne ne manque', apres.manquants.length === 0)
ok('… ni de doublon', apres.doublons.length === 0)
ok('… le rapprochement est complet', apres.complet === true)
ok('… les comptes concordent',
   apres.agents === apres.agentsImprimes && apres.total === apres.totalImprime,
   `${apres.agents}/${apres.agentsImprimes} · ${apres.total}/${apres.totalImprime}`)

// Un agent sur deux listes serait payé deux fois : on le dit aussi.
const deuxFois = controlePaie(mois, [...cats, { lignes: [mois[0]] }])
ok('un agent sur deux listes est signalé', deuxFois.doublons.length === 1
   && deuxFois.doublons[0].id === mois[0].id)
ok('… et le rapprochement n’est pas complet', deuxFois.complet === false)

console.log('\n  ── Les fiches à corriger ─────────────────────────────────────')

ok('les fiches sans mode de règlement sont comptées', apres.sansMode.length === 3)

const avecSansRib = [
  ligne('Virement', 1000, { rib: '' }),
  ligne('Versement', 1000, { rib: null }),
  ligne('Espece', 1000, { rib: '' }),       // les espèces n'en ont pas besoin
  ligne('Virement', 1000, { rib: '00112233' }),
]
const cRib = controlePaie(avecSansRib, repartir(avecSansRib))
ok('un virement et un versement sans R.I.B. sont signalés', cRib.sansRib.length === 2,
   String(cRib.sansRib.length))
ok('… et les espèces sans R.I.B. ne le sont pas',
   !cRib.sansRib.some((l) => l.mode_reglement === 'Espece'))
ok('… tout le monde reste sur une liste malgré tout', cRib.complet === true)

console.log('\n  ── Mille agents ne se perdent pas ───────────────────────────')

const mille = Array.from({ length: 1000 }, (_, i) =>
  ligne(['Virement', 'Versement', 'Espece', null, 'Chèque'][i % 5], 100 + i))
const cMille = controlePaie(mille, repartir(mille))
ok('mille agents, tous sur une liste', cMille.complet === true)
ok('… et le total y est au centime',
   cMille.total === cMille.totalImprime, `${cMille.total} / ${cMille.totalImprime}`)

console.log('\n' + '═'.repeat(68))
console.log(F === 0
  ? `  ✅  ${P} vérifications, toutes réussies`
  : `  ❌  ${F} échec(s) sur ${P + F}`)
console.log('═'.repeat(68))
process.exit(F ? 1 : 0)
