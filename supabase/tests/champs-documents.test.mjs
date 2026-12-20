/**
 * CE QU'ON TAPE À GAUCHE S'ÉCRIT SUR LA PAGE.
 *
 * Le 20 décembre 2026, « Nom et prénom » tapé sur l'engagement de
 * congés annuels n'apparaissait nulle part : 29 des 37 documents RH
 * proposaient des champs sans place dans leur texte. Cet essai garde
 * la règle : TOUT champ proposé dans le panneau a sa place, sur tous
 * les documents, et l'on ne touche pas à ceux qui étaient déjà justes.
 *
 *   node --experimental-strip-types supabase/tests/champs-documents.test.mjs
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

const { DOCUMENTS_RH } = await import('../../src/lib/documentsRh.ts')
const { relierChamps, champsSansPlace, idsCites } = await import('../../src/lib/relierChamps.ts')

let P = 0, F = 0
const ok = (nom, vrai, detail = '') => {
  if (vrai) { P++; console.log('    ✓ ' + nom) }
  else { F++; console.log('    ✗ ' + nom + (detail ? '  → ' + detail : '')) }
}
const lignes = (m) => [m.titre, ...m.blocs.flatMap((b) =>
  b.type === 'puces' ? b.items : b.type === 'espace' ? [] : [b.texte])]
const SOC = "AYA'S HOME NAILS & SPA"

console.log('\n  Tous les documents RH')
let sans = []
for (const d of DOCUMENTS_RH) {
  const m = relierChamps(d.modele(SOC))
  const s = champsSansPlace(m).map((c) => c.id)
  if (s.length) sans.push(`${d.cle}: ${s.join(',')}`)
}
ok('chaque champ du panneau a sa place dans le texte (37 documents)', sans.length === 0, sans.join(' ; '))

let inventes = []
for (const d of DOCUMENTS_RH) {
  const avant = d.modele(SOC)
  const apres = relierChamps(avant)
  const permis = new Set([...avant.champs.map((c) => c.id), ...apres.champs.map((c) => c.id)])
  for (const id of idsCites(lignes(apres))) if (!permis.has(id)) inventes.push(`${d.cle}:${id}`)
}
ok('aucun repère ne renvoie à un champ inconnu', inventes.length === 0, inventes.join(' '))

let bouges = []
for (const d of DOCUMENTS_RH) {
  const avant = d.modele(SOC)
  if (champsSansPlace(avant).length) continue
  const apres = relierChamps(avant)
  if (JSON.stringify(apres) !== JSON.stringify(avant)) bouges.push(d.cle)
}
ok('un document déjà juste ressort au caractère près', bouges.length === 0, bouges.join(' '))

let instables = []
for (const d of DOCUMENTS_RH) {
  const une = relierChamps(d.modele(SOC))
  const deux = relierChamps(une)
  if (JSON.stringify(une) !== JSON.stringify(deux)) instables.push(d.cle)
}
ok('relier deux fois ne change rien', instables.length === 0, instables.join(' '))

let perdus = []
for (const d of DOCUMENTS_RH) {
  const avant = d.modele(SOC)
  const apres = relierChamps(avant)
  // Le texte d'origine reste, une fois les repères et pointillés ôtés.
  const net = (t) => t.replace(/\{\{\w+\}\}/g, '').replace(/[.…:\s]/g, '')
  const a = lignes(avant).map(net).join('|')
  // Ôter la ligne de date ajoutée avant la signature, s'il y en a une.
  const lb = lignes(apres).map(net)
  if (lb.length > lignes(avant).length) {
    const i = lb.lastIndexOf('حرربتاريخ') >= 0 ? lb.lastIndexOf('حرربتاريخ') : lb.lastIndexOf('Faitle')
    if (i >= 0) lb.splice(i, 1)
  }
  const b = lb.join('|')
  if (a !== b) perdus.push(d.cle)
}
ok('pas un mot du texte d’origine ne disparaît', perdus.length === 0, perdus.join(' '))

console.log('\n  L’engagement — congés annuels (le cas signalé)')
{
  const m = relierChamps(DOCUMENTS_RH.find((d) => d.cle === 'engagement_conges').modele(SOC))
  const l = lignes(m)
  ok('« السيد » reçoit le nom', l.includes('السيد : {{nom}}'))
  ok('« رقم البطاقة التعريف الوطنية » reçoit le C.I.N.', l.includes('رقم البطاقة التعريف الوطنية : {{cin}}'))
  ok('« الساكن » reçoit le domicile', l.includes('الساكن : {{adresse}}'))
  ok('« طنجة في » garde la date', l.includes('طنجة في {{fait_le}}'))
  ok('le panneau propose les 4 champs', m.champs.map((c) => c.id).join(',') === 'nom,cin,adresse,fait_le')
}

console.log('\n  Les pointillés')
{
  const m = relierChamps(DOCUMENTS_RH.find((d) => d.cle === 'engagement_arret').modele(SOC))
  const l = lignes(m).join('\n')
  ok('trois pointillés d’une même ligne : nom, C.I.N. et domicile',
    l.includes('السيد: {{nom}}، مغربي') && l.includes('رقم : {{cin}}') && l.includes('والساكن {{adresse}}'))
  ok('une date au milieu d’une phrase n’est pas la date du document',
    l.includes('بتاريخ {{date_texte}}') && m.champs.some((c) => c.id === 'date_texte' && c.type === 'date'))
  ok('la date du document a sa ligne avant la signature',
    lignes(m).includes('حرر بتاريخ : {{fait_le}}'))
}
{
  const m = relierChamps(DOCUMENTS_RH.find((d) => d.cle === 'engagement_declaration_travail').modele(SOC))
  const l = lignes(m).join('\n')
  ok('« المزداد بتاريخ ………… » (naissance) ne devient pas la date du document',
    /المزداد بتاريخ: [.…]/.test(l))
}
{
  const m = relierChamps(DOCUMENTS_RH.find((d) => d.cle === 'reconnaissance_dette').modele(SOC))
  const l = lignes(m).join('\n')
  ok('« مبلغ ………… » est le montant, les mensualités qui suivent restent en pointillés',
    l.includes('مبلغ {{montant}} درهم') && l.includes('دفعات…………'))
}

console.log('\n  Un modèle importé à la main')
{
  const m = relierChamps({
    titre: 'Attestation', langue: 'fr', gauche: '', droite: 'Signature',
    champs: [
      { id: 'nom', label: 'Nom et prénom', type: 'texte' },
      { id: 'cin', label: 'N° C.I.N.', type: 'texte' },
      { id: 'champ1', label: 'Numéro de dossier', type: 'texte' },
    ],
    blocs: [
      { type: 'para', texte: 'Nom :' },
      { type: 'para', texte: 'Titulaire de la C.I.N. n° ……….. demeurant à Tanger.' },
      { type: 'para', texte: 'Dossier {{champ1}}' },
    ],
  })
  const l = lignes(m)
  ok('« Nom : » seul sur sa ligne reçoit le nom', l.includes('Nom : {{nom}}'))
  ok('les pointillés après « C.I.N. n° » reçoivent le C.I.N.', l.some((x) => x.includes('n° {{cin}}')))
  ok('un champ déjà placé n’est pas déplacé', l.includes('Dossier {{champ1}}'))
}

console.log(`\n  ${P} réussi(s), ${F} échec(s)\n`)
if (F) process.exit(1)
