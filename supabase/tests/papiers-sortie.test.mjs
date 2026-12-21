/**
 * LES PAPIERS DU DÉPART, MODIFIABLES PAR CHAMPS.
 *
 * Le reçu de la section Sorties et la démission s'ouvrent dans l'écran
 * des Documents RH. On vérifie que leurs champs gardent leur place dans
 * le texte (sinon ce qu'on tape n'apparaîtrait pas), et qu'une zone
 * créée sur le reçu entre bien dans le modèle et dans le panneau.
 *
 *   node --experimental-strip-types supabase/tests/papiers-sortie.test.mjs
 */
import { register } from 'node:module'

/* Les modules de l'écran s'importent sans extension (« ./societes ») :
   Vite s'en charge, Node non. On lui apprend à essayer « .ts ». */
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(spec, ctx, next) {
    try { return await next(spec, ctx) }
    catch (e) {
      if (spec.startsWith('.') && !/\\.[a-z]+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }`))


const { modeleSolde } = await import('../../src/lib/soldeToutCompte.ts')
const { documentRhDe } = await import('../../src/lib/documentsRh.ts')
const { relierChamps } = await import('../../src/lib/relierChamps.ts')
const { creerZone, nouvelId } = await import('../../src/lib/zonesDocument.ts')

let P = 0, F = 0
const ok = (nom, vrai, detail = '') => {
  if (vrai) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}
const texte = (m) => JSON.stringify([m.titre, ...m.blocs])

console.log('\n  Reçu pour solde de tout compte (Sorties)')
const solde = modeleSolde('GROUPE TRIPLE AAA', null)
const relie = relierChamps(solde)
for (const id of ['nom', 'cin', 'adresse', 'montant', 'mode', 'fait_le', 'societe', 'siege']) {
  ok(`le champ « ${id} » a sa place dans le texte`, texte(relie).includes(`{{${id}}}`))
  ok(`le champ « ${id} » reste au panneau`, relie.champs.some((c) => c.id === id))
}
ok('le texte du reçu n’est pas changé à l’ouverture',
  JSON.stringify(relie.blocs) === JSON.stringify(solde.blocs))

// Une zone posée sur « Mon certificat de travail, et » : le mot
// « certificat » devient un champ.
const bloc = solde.blocs.findIndex((b) => b.texte === 'Mon certificat de travail, et')
const debut = 'Mon '.length
const fin = debut + 'certificat de travail'.length
const id = nouvelId(solde)
const zone = creerZone(solde, { bloc, item: null, debut, fin, texte: 'certificat de travail' },
  { id, label: 'Pièce remise', type: 'texte' })
ok('la zone créée entre dans le texte', zone.blocs[bloc].texte === `Mon {{${id}}}, et`,
  zone.blocs[bloc].texte)
ok('la zone créée entre au panneau', zone.champs.some((c) => c.id === id))
ok('les autres champs du reçu restent', ['nom', 'montant', 'mode'].every((c) => zone.champs.some((x) => x.id === c)))

console.log('\n  Démission (la même que dans les Documents RH)')
const dem = documentRhDe('demission')
ok('la démission existe dans les Documents RH', Boolean(dem))
const demM = relierChamps(dem.modele('GROUPE TRIPLE AAA'))
for (const id of ['nom', 'cin', 'fonction', 'fait_a', 'fait_le']) {
  ok(`le champ « ${id} » a sa place dans la démission`, texte(demM).includes(`{{${id}}}`))
}
ok('la démission est en arabe', demM.langue === 'ar')

console.log(`\n  ${P} réussi(s), ${F} échoué(s)\n`)
if (F) process.exit(1)
