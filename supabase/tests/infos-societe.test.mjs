/**
 * LA FICHE DE LA SOCIÉTÉ REMPLIT SES DOCUMENTS — ET CEUX D'AUCUNE AUTRE.
 *
 * Le 21 décembre 2026 : l'adresse arabe de GROUPE TRIPLE AAA était
 * écrite en dur dans 13 documents RH et s'imprimait sous le nom de
 * TRIMAX, de BO, d'AMARSI… Cet essai garde la règle :
 *   - sans fiche, GROUPE TRIPLE AAA imprime ce qu'il imprimait ;
 *   - aucune autre société n'imprime l'adresse de GROUPE TRIPLE AAA ;
 *   - ce qu'on saisit dans la fiche passe dans les documents.
 *
 *   node --experimental-strip-types supabase/tests/infos-societe.test.mjs
 */
import { register } from 'node:module'
import { readFileSync } from 'node:fs'

register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(spec, ctx, next) {
    try { return await next(spec, ctx) }
    catch (e) {
      if (spec.startsWith('.') && !/\\.[a-z]+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }`))

const { DOCUMENTS_RH } = await import('../../src/lib/documentsRh.ts')
const { societeDe, definirInfosSocietes } = await import('../../src/lib/societes.ts')
const { valeursSociete, CHAMPS_SOCIETE } = await import('../../src/lib/champsSociete.ts')
const { CHAMPS_COURANTS } = await import('../../src/lib/relierChamps.ts')
const { modeleSolde } = await import('../../src/lib/soldeToutCompte.ts')

let P = 0, F = 0
const ok = (nom, vrai, detail = '') => {
  if (vrai) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? ' — ' + detail : '')) }
}
const texte = (m) => JSON.stringify(m)
const GTA = 'GROUPE TRIPLE AAA'
const AUTRES = ['TRIMAX SURVEILLANCE', 'BO NETTOYAGE', 'AMARSI EVENT SARL', 'MFA3 SERVICE']

console.log('\n  Sans fiche saisie')
definirInfosSocietes([])
const avecAdresse = DOCUMENTS_RH.filter((d) => texte(d.modele(GTA)).includes('فلورينسيا'))
// 13 documents d'origine, plus l'attestation de travail en arabe (liste 8, BLOC 136).
ok('GROUPE TRIPLE AAA garde son adresse dans ses documents', avecAdresse.length === 14, String(avecAdresse.length))
for (const s of AUTRES) {
  const fautifs = DOCUMENTS_RH.filter((d) => texte(d.modele(s)).includes('فلورينسيا'))
  ok(`${s} n'imprime plus l'adresse de GROUPE TRIPLE AAA`, fautifs.length === 0,
     fautifs.map((d) => d.cle).join(', '))
}
ok('la ville reste Tanger tant que la fiche ne dit rien',
   texte(DOCUMENTS_RH.find((d) => d.cle === 'avis_directeur_regional')?.modele('TRIMAX SURVEILLANCE')).includes('طنجة'))
ok('aucun nom d’agent écrit en dur (الخالدي ادريس)',
   !readFileSync(new URL('../../src/lib/documentsRh.ts', import.meta.url), 'utf8').includes('الخالدي ادريس'))
ok('VIGILMA garde son R.C. connu du code', societeDe('VIGILMA GARD MAROC')?.rc === '135975')
ok('une société inconnue sans fiche reste inconnue', societeDe('MFA3 SERVICE') === null)

console.log('\n  Avec une fiche saisie')
definirInfosSocietes([
  { name: 'TRIMAX SURVEILLANCE', modele_document: 'TRIMAX',
    infos_legales: { raison_sociale: 'TRIMAX SURVEILLANCE SARL AU', siege_ar: 'عنوان تريماكس',
                     ville_ar: 'تطوان', rc: '99999', ice: '001234567000089', gerant: 'Gérant Test' } },
  { name: 'MFA3 SERVICE', infos_legales: { rc: '11111', siege: 'Rue Test, Tanger' } },
  { name: GTA, modele_document: 'GROUPE TRIPLE A', infos_legales: { siege_ar: 'مقر جديد' } },
])
const t = societeDe('TRIMAX SURVEILLANCE')
ok('la fiche prime sur le code (raison sociale)', t?.raisonSociale === 'TRIMAX SURVEILLANCE SARL AU')
ok('ce que la fiche laisse vide garde la valeur du code (siège français)', t?.siege.startsWith('12 COMP AL FIRDAOUS'))
ok('trouvée aussi par la clé de modèle', societeDe('TRIMAX renommée', 'TRIMAX')?.rc === '99999')
ok('une société sans entrée dans le code prend sa fiche', societeDe('MFA3 SERVICE')?.rc === '11111'
   && societeDe('MFA3 SERVICE')?.raisonSociale === 'MFA3 SERVICE')
const docT = DOCUMENTS_RH.filter((d) => texte(d.modele('TRIMAX SURVEILLANCE')).includes('عنوان تريماكس'))
ok('le siège arabe de la fiche remplace les pointillés (14 documents)', docT.length === 14, String(docT.length))
ok('la ville arabe de la fiche remplace Tanger',
   texte(DOCUMENTS_RH.find((d) => d.cle === 'avis_directeur_regional')?.modele('TRIMAX SURVEILLANCE')).includes('تطوان'))
ok('GROUPE TRIPLE AAA prend sa fiche quand elle est saisie',
   DOCUMENTS_RH.filter((d) => texte(d.modele(GTA)).includes('مقر جديد')).length === 14)
ok('TRIMAX n’imprime rien de GROUPE TRIPLE AAA',
   !DOCUMENTS_RH.some((d) => /مقر جديد|فلورينسيا/.test(texte(d.modele('TRIMAX SURVEILLANCE')))))
const solde = modeleSolde('TRIMAX SURVEILLANCE', 'TRIMAX')
ok('le solde de tout compte reprend le R.C. de la fiche', solde.defauts?.rc === '99999')
const v = valeursSociete('TRIMAX SURVEILLANCE')
ok('les zones « Société — … » se remplissent', v.societe_ice === '001234567000089' && v.societe_gerant === 'Gérant Test')
ok('les zones société sont proposées dans l’éditeur',
   CHAMPS_SOCIETE.every((c) => CHAMPS_COURANTS.some((x) => x.id === c.id)))
ok('une zone société d’une autre société reste vide chez qui n’a pas de fiche',
   valeursSociete('BO NETTOYAGE').societe_rc === '')

console.log(`\n  ${P} réussi(s), ${F} échoué(s)\n`)
if (F) process.exit(1)
