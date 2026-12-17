/**
 * L'IMPORT DE DOCUMENTS, ÉPROUVÉ SUR DE VRAIS FICHIERS.
 *
 * Les .docx du groupe sont la seule mesure qui vaille : un lecteur qui
 * marche sur un fichier fabriqué pour l'essai et cale sur ceux qu'on
 * veut importer n'a rien prouvé du tout.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { lireDocx } from '../../src/lib/lireDocx.ts'
import { detecterChamps } from '../../src/lib/champsDetectes.ts'

let total = 0, echecs = 0
const ok = (quoi, vrai, detail = '') => {
  total++
  if (vrai) console.log(`    ✓ ${quoi}`)
  else { echecs++; console.log(`    ✗ ${quoi}${detail ? `  → ${detail}` : ''}`) }
}
const section = (t) => console.log(`\n  ${t}`)

/* Le DOMParser du navigateur n'existe pas sous Node : on ne va pas
   installer un navigateur pour un essai. Un analyseur minimal suffit,
   puisqu'on ne lit qu'une poignée de balises connues. */
if (typeof DOMParser === 'undefined') {
  const { JSDOM } = await import('jsdom').catch(() => ({ JSDOM: null }))
  if (JSDOM) globalThis.DOMParser = new JSDOM().window.DOMParser
}

const dossier = path.join(os.homedir(), 'Downloads')
const fichiers = fs.existsSync(dossier)
  ? fs.readdirSync(dossier).filter((f) => f.endsWith('.docx') && !f.startsWith('~$'))
  : []

section('Le lecteur .docx')
if (typeof DOMParser === 'undefined') {
  console.log('    — sauté : pas d’analyseur XML sous ce Node —')
} else if (fichiers.length === 0) {
  console.log('    — sauté : aucun .docx sous la main —')
} else {
  /* DEUX DES TRENTE-CINQ FICHIERS NE SONT PAS DES .DOCX : ce sont de
     vieux .doc binaires (Word 97) qu'on a simplement RENOMMÉS. Word
     les ouvre quand même, ce qui fait qu'on ne s'en aperçoit jamais.
     Le lecteur doit donc les reconnaître et DIRE QUOI FAIRE, au lieu
     de rendre une page blanche : c'est le cas le plus courant chez
     quelqu'un qui importe un vieux modèle. */
  const OLE = [0xd0, 0xcf, 0x11, 0xe0]
  let lus = 0, vides = 0
  const exemples = [], renommes = []
  for (const f of fichiers) {
    const octets = fs.readFileSync(path.join(dossier, f))
    const vieux = OLE.every((o, i) => octets[i] === o)
    const lu = await lireDocx(new Blob([octets]))
    if (vieux) {
      renommes.push([f, lu])
      continue
    }
    if (lu.paragraphes.length > 0) { lus++; exemples.push([f, lu]) } else vides++
  }
  ok('tous les vrais .docx se lisent', vides === 0, `${vides} illisible(s) sur ${lus + vides}`)
  ok('le texte en ressort', lus > 0, `${lus} lus`)
  ok('un vieux .doc renommé est reconnu, pas avalé en silence',
     renommes.every(([, l]) => l.paragraphes.length === 0
       && l.perdu.some((m) => /réenregistré|docx/i.test(m))),
     `${renommes.length} fichier(s) concerné(s)`)

  const [nom, lu] = exemples[0]
  ok('les paragraphes ont un genre',
     lu.paragraphes.every((p) => ['titre', 'section', 'para', 'puce'].includes(p.genre)))
  ok('l’arabe est reconnu comme tel',
     exemples.some(([, l]) => l.paragraphes.some((p) => p.arabe)), nom)

  section('La détection des champs')
  let avecChamps = 0, totalTrouves = 0
  for (const [, l] of exemples) {
    const d = detecterChamps(l, 'Sans titre')
    if (d.modele.champs.length > 0) avecChamps++
    totalTrouves += d.trouves.length
  }
  /* LA VRAIE MESURE : presque tous les documents doivent livrer des
     champs. Un lecteur qui rend un texte sans aucun trou n'a fait que
     recopier — ce que Word fait déjà, et mieux. */
  ok('presque tous les documents livrent des champs',
     avecChamps >= exemples.length - 2, `${avecChamps}/${exemples.length}`)
  ok('des champs nommés sont reconnus', totalTrouves > 0, `${totalTrouves} champs`)

  /* UN DOCUMENT CONNU, CHAMP PAR CHAMP. Les trois lignes nues de
     l'engagement de congé — « السيد », « رقم البطاقة التعريف الوطنية »,
     « الساكن » — n'ont pas un seul pointillé : le blanc est
     sous-entendu. Elles étaient ignorées, et le document le plus
     simple du lot ressortait sans aucun champ. */
  const engagement = exemples.find(([f]) =>
    f.normalize('NFC').includes('التزام العطل'.normalize('NFC')))
  if (engagement) {
    const d = detecterChamps(engagement[1], 'Sans titre')
    const ids = d.modele.champs.map((c) => c.id)
    for (const attendu of ['nom', 'cin', 'adresse', 'fait_le']) {
      ok(`« ${attendu} » est reconnu sur une ligne nue`, ids.includes(attendu), ids.join(', '))
    }
    ok('et rien n’y reste à nommer à la main', d.inconnus === 0, String(d.inconnus))
  }

  /* CE QU'ON NE DEVINE PAS, ON NE L'INVENTE PAS : un trou qu'on ne
     sait pas nommer reste un champ à nommer, jamais un champ deviné
     au hasard. Inventer, c'est imprimer un document amputé. */
  let devines = 0
  for (const [, l] of exemples) {
    for (const c of detecterChamps(l, 'x').modele.champs) {
      if (/^champ\d+$/.test(c.id) && !/À nommer/.test(c.label)) devines++
    }
  }
  ok('aucun champ n’est nommé au hasard', devines === 0, String(devines))

  // CE QUI COMPTE VRAIMENT : aucune date écrite ne doit survivre, sinon
  // le modèle ressortirait daté du jour où on l'a importé.
  const datees = []
  for (const [f, l] of exemples) {
    const d = detecterChamps(l, 'Sans titre')
    for (const b of d.modele.blocs) {
      const t = b.type === 'puces' ? b.items.join(' ') : (b.texte ?? '')
      if (/\b\d{1,2}\/\d{1,2}\/\d{4}\b/.test(t)) datees.push(`${f}: ${t.slice(0, 40)}`)
    }
  }
  ok('aucune date écrite ne survit à l’import', datees.length === 0,
     datees.slice(0, 2).join(' | '))

  // Et le texte ne doit pas se perdre en route.
  const [, l2] = exemples[0]
  const d2 = detecterChamps(l2, 'Sans titre')
  const dedans = d2.modele.blocs.reduce(
    (n, b) => n + (b.type === 'puces' ? b.items.length : b.type === 'espace' ? 0 : 1), 0)
  ok('tous les paragraphes arrivent dans le modèle',
     dedans >= l2.paragraphes.length - 1, `${dedans} pour ${l2.paragraphes.length}`)
}

section('Un fichier qui n’est pas un .docx')
{
  const faux = await lireDocx(new Blob([new Uint8Array([1, 2, 3, 4])]))
  ok('il est refusé sans planter', faux.paragraphes.length === 0)
  ok('et l’on dit pourquoi', faux.perdu.some((p) => /docx/i.test(p)), faux.perdu.join(' '))
}

console.log('\n' + '═'.repeat(68))
console.log(echecs === 0
  ? `  ✅  ${total} vérifications, toutes réussies`
  : `  ❌  ${echecs} échec(s) sur ${total}`)
console.log('═'.repeat(68) + '\n')
process.exit(echecs === 0 ? 0 : 1)
