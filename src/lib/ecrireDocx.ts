import type { Bloc, ModeleContrat } from './contratsModeles'

/**
 * ÉCRIRE UN .DOCX, SANS RIEN INSTALLER.
 *
 * On sait déjà LIRE un .docx en dézippant du XML (voir « lireDocx ») ;
 * en écrire un, c'est le même chemin à l'envers. Le navigateur sait
 * compresser — « CompressionStream » — et il n'y a que quatre fichiers
 * à poser dans l'archive. Une bibliothèque pour cela pèserait plus que
 * tout ce qu'elle produirait.
 *
 * POURQUOI DU WORD ALORS QU'ON SAIT DÉJÀ FAIRE DU PDF : parce qu'un
 * PDF ne se corrige pas. Le bureau reçoit une formule à changer, un
 * article de loi qui bouge, un nom de société qui évolue — avec un
 * PDF il faut tout retaper. Le Word se rouvre, se corrige, et se
 * réimporte ici.
 *
 * L'ARABE EST ÉCRIT DE DROITE À GAUCHE : sans « bidi » et « rtl » sur
 * chaque paragraphe, Word affiche les mots dans le bon sens mais la
 * ponctuation et les nombres au mauvais bout — et le document a l'air
 * fait par quelqu'un qui ne lit pas la langue.
 */

/* ── Le ZIP, à la main (l'envers de « lireDocx ») ──────────────────── */

/** La table de CRC-32, celle du format ZIP. */
const TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(o: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < o.length; i++) c = TABLE[(c ^ o[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

async function comprimer(brut: Uint8Array): Promise<Uint8Array> {
  const flux = new Blob([brut as unknown as BlobPart]).stream()
    .pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(flux).arrayBuffer())
}

interface Entree { nom: string; brut: Uint8Array; zip: Uint8Array; crc: number }

async function faireZip(fichiers: { nom: string; texte: string }[]): Promise<Blob> {
  const enc = new TextEncoder()
  const entrees: Entree[] = []
  for (const f of fichiers) {
    const brut = enc.encode(f.texte)
    entrees.push({ nom: f.nom, brut, zip: await comprimer(brut), crc: crc32(brut) })
  }

  const morceaux: Uint8Array[] = []
  const catalogue: Uint8Array[] = []
  let position = 0

  const u16 = (v: number) => [v & 0xff, (v >> 8) & 0xff]
  const u32 = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff]

  for (const e of entrees) {
    const nom = enc.encode(e.nom)
    const tete = Uint8Array.from([
      ...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(8),
      ...u16(0), ...u16(0),
      ...u32(e.crc), ...u32(e.zip.length), ...u32(e.brut.length),
      ...u16(nom.length), ...u16(0),
    ])
    morceaux.push(tete, nom, e.zip)
    catalogue.push(Uint8Array.from([
      ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(8),
      ...u16(0), ...u16(0),
      ...u32(e.crc), ...u32(e.zip.length), ...u32(e.brut.length),
      ...u16(nom.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(0), ...u32(position),
    ]), nom)
    position += tete.length + nom.length + e.zip.length
  }

  const tailleCatalogue = catalogue.reduce((n, c) => n + c.length, 0)
  const fin = Uint8Array.from([
    ...u32(0x06054b50), ...u16(0), ...u16(0),
    ...u16(entrees.length), ...u16(entrees.length),
    ...u32(tailleCatalogue), ...u32(position), ...u16(0),
  ])
  return new Blob([...morceaux, ...catalogue, fin] as BlobPart[], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })
}

/* ── Le XML de Word ────────────────────────────────────────────────── */

/** Les cinq caractères que le XML ne supporte pas tels quels. */
function ech(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

function paragraphe(texte: string, opts: {
  gras?: boolean; taille?: number; centre?: boolean; rtl?: boolean; puce?: boolean
} = {}): string {
  const { gras, taille = 22, centre, rtl, puce } = opts
  /* « bidi » retourne le paragraphe, « rtl » chaque suite de
     caractères. Sans les deux, Word met les mots dans le bon sens
     mais la ponctuation au mauvais bout. */
  const pPr = '<w:pPr>'
    + (rtl ? '<w:bidi/>' : '')
    + (centre ? '<w:jc w:val="center"/>' : rtl ? '<w:jc w:val="right"/>' : '')
    + (puce ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : '')
    + `<w:spacing w:after="120"/><w:rPr>${rtl ? '<w:rtl/>' : ''}`
    + (gras ? '<w:b/><w:bCs/>' : '') + `<w:sz w:val="${taille}"/>`
    + `<w:szCs w:val="${taille}"/></w:rPr></w:pPr>`
  const rPr = '<w:rPr>' + (rtl ? '<w:rtl/>' : '') + (gras ? '<w:b/><w:bCs/>' : '')
    + `<w:sz w:val="${taille}"/><w:szCs w:val="${taille}"/></w:rPr>`
  // « xml:space » : sans lui, Word mange les espaces du début et de
  // la fin, et « Nom :        » perd sa place à remplir.
  return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${ech(texte)}</w:t></w:r></w:p>`
}

function corpsDe(modele: ModeleContrat, valeurs: Record<string, string>): string {
  const rtl = modele.langue === 'ar'
  /* LES JETONS SONT REMPLACÉS QUAND ON A LA VALEUR, et laissés en
     clair sinon : un document exporté sans agent doit rester un
     MODÈLE, avec ses trous visibles, prêt à être corrigé puis
     réimporté. Remplacer par du vide donnerait une ligne muette où
     l'on ne saurait plus qu'il manquait quelque chose. */
  const remplir = (t: string) => t.replace(/\{\{(\w+)\}\}/g, (tout, cle) => {
    const v = valeurs[cle]
    return v != null && v !== '' ? v : tout
  })

  const out: string[] = [
    paragraphe(remplir(modele.titre), { gras: true, taille: 32, centre: true, rtl }),
    paragraphe('', { rtl }),
  ]
  for (const b of modele.blocs as Bloc[]) {
    if (b.type === 'espace') { out.push(paragraphe('', { rtl })); continue }
    if (b.type === 'puces') {
      for (const i of b.items) out.push(paragraphe(remplir(i), { rtl, puce: true }))
      continue
    }
    if (b.type === 'section' || b.type === 'titre') {
      out.push(paragraphe(remplir(b.texte), { gras: true, taille: 26, rtl }))
      continue
    }
    out.push(paragraphe(remplir(b.texte), { rtl }))
  }

  // Les signatures, s'il y en a.
  if (modele.gauche || modele.droite) {
    out.push(paragraphe('', { rtl }), paragraphe('', { rtl }))
    out.push(paragraphe(
      [modele.gauche, modele.droite].filter(Boolean).join('                    '),
      { gras: true, rtl }))
  }
  if (modele.mentionSignature) {
    out.push(paragraphe(modele.mentionSignature, { rtl, taille: 18 }))
  }
  return out.join('')
}

/**
 * Fabrique le .docx d'un document et le rend sous forme de « Blob ».
 * Les jetons dont on n'a pas la valeur restent écrits : le fichier
 * sert alors de MODÈLE, corrigeable puis réimportable.
 */
export async function ecrireDocx(
  modele: ModeleContrat,
  valeurs: Record<string, string> = {},
): Promise<Blob> {
  const rtl = modele.langue === 'ar'
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>${corpsDe(modele, valeurs)}<w:sectPr>${rtl ? '<w:bidi/>' : ''}
<w:pgSz w:w="11906" w:h="16838"/>
<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/>
</w:sectPr></w:body></w:document>`

  const typesContenu = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
</Types>`

  const relsRacine = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`

  const relsDocument = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
</Relationships>`

  // Les puces : Word refuse d'ouvrir un document qui en annonce sans
  // les définir. Une seule liste suffit, elle sert à tout.
  const numerotation = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0">
<w:numFmt w:val="bullet"/><w:lvlText w:val="•"/>
<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>
</w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
</w:numbering>`

  return await faireZip([
    { nom: '[Content_Types].xml', texte: typesContenu },
    { nom: '_rels/.rels', texte: relsRacine },
    { nom: 'word/document.xml', texte: document },
    { nom: 'word/_rels/document.xml.rels', texte: relsDocument },
    { nom: 'word/numbering.xml', texte: numerotation },
  ])
}

/** Fabrique le fichier et le propose au téléchargement. */
export async function telechargerDocx(
  modele: ModeleContrat,
  nom: string,
  valeurs: Record<string, string> = {},
): Promise<void> {
  const blob = await ecrireDocx(modele, valeurs)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${nom.replace(/[\\/:*?"<>|]/g, '-')}.docx`
  a.click()
  // On rend l'adresse au navigateur : sans cela le fichier reste en
  // mémoire tant que l'onglet est ouvert.
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
