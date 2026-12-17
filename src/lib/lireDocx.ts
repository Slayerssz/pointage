/**
 * LIRE UN .DOCX, SANS RIEN INSTALLER.
 *
 * Un .docx est un ZIP qui contient du XML. Le navigateur sait déjà
 * dézipper — « DecompressionStream('deflate-raw') » est là depuis des
 * années — et il sait déjà lire du XML. Ajouter une bibliothèque de
 * trois cents kilo-octets pour cela, c'est alourdir un logiciel que
 * des superviseurs ouvrent sur un téléphone, au bord d'un trottoir,
 * en 3G.
 *
 * CE QU'ON GARDE : les paragraphes, leur niveau (titre, section,
 * corps), les listes à puces, les tableaux (aplatis en lignes), et le
 * sens de lecture. Ce qu'on perd : les images, les colonnes, les
 * polices exactes, les en-têtes et pieds de page. C'est dit en face à
 * celui qui importe — un document qui revient amputé sans prévenir
 * est pire qu'un refus.
 */

export interface ParagrapheLu {
  texte: string
  /** « titre » en tête, « section » pour un intertitre, « para » sinon. */
  genre: 'titre' | 'section' | 'para' | 'puce'
  /** Vrai si le paragraphe est majoritairement en caractères arabes. */
  arabe: boolean
}

export interface DocxLu {
  paragraphes: ParagrapheLu[]
  /** Ce que le format portait et qu'on n'a pas su garder. */
  perdu: string[]
}

/* ── Le ZIP, à la main ─────────────────────────────────────────────── */

/**
 * On ne lit QUE l'entrée demandée, par le catalogue de fin de fichier.
 * Parcourir les en-têtes locaux de bout en bout marche aussi, mais un
 * document de cent pages ferait défiler cent images pour rien.
 */
async function entreeZip(octets: Uint8Array, chemin: string): Promise<Uint8Array | null> {
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength)
  // Le catalogue finit par un bloc « PK\x05\x06 », à chercher par la fin.
  let fin = -1
  for (let i = octets.length - 22; i >= 0 && i > octets.length - 66000; i--) {
    if (vue.getUint32(i, true) === 0x06054b50) { fin = i; break }
  }
  if (fin < 0) return null
  const nb = vue.getUint16(fin + 10, true)
  let p = vue.getUint32(fin + 16, true)

  for (let i = 0; i < nb; i++) {
    if (vue.getUint32(p, true) !== 0x02014b50) return null
    const methode = vue.getUint16(p + 10, true)
    const taille = vue.getUint32(p + 20, true)
    const nLen = vue.getUint16(p + 28, true)
    const eLen = vue.getUint16(p + 30, true)
    const cLen = vue.getUint16(p + 32, true)
    const debutLocal = vue.getUint32(p + 42, true)
    const nom = new TextDecoder().decode(octets.subarray(p + 46, p + 46 + nLen))
    if (nom === chemin) {
      // L'en-tête local redit les longueurs de nom et d'extra, qui
      // diffèrent souvent de celles du catalogue.
      const nLen2 = vue.getUint16(debutLocal + 26, true)
      const eLen2 = vue.getUint16(debutLocal + 28, true)
      const debut = debutLocal + 30 + nLen2 + eLen2
      const brut = octets.subarray(debut, debut + taille)
      if (methode === 0) return brut
      if (methode !== 8) return null
      return await degonfler(brut)
    }
    p += 46 + nLen + eLen + cLen
  }
  return null
}

async function degonfler(brut: Uint8Array): Promise<Uint8Array> {
  const flux = new Blob([brut as unknown as BlobPart]).stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(flux).arrayBuffer())
}

/* ── Le XML de Word ────────────────────────────────────────────────── */

const ARABE = /[؀-ۿݐ-ݿ]/g

function estArabe(t: string): boolean {
  const ar = (t.match(ARABE) ?? []).length
  const lettres = (t.match(/[\p{L}]/gu) ?? []).length
  return lettres > 0 && ar / lettres > 0.4
}

/** Le texte d'un paragraphe : ses « w:t », ses tabulations, ses sauts. */
function texteDe(p: Element): string {
  let out = ''
  for (const n of Array.from(p.getElementsByTagName('*'))) {
    const nom = n.nodeName.replace(/^.*:/, '')
    if (nom === 't') out += n.textContent ?? ''
    else if (nom === 'tab') out += ' '
    else if (nom === 'br') out += '\n'
  }
  return out.replace(/[ \t]+/g, ' ').trim()
}

/**
 * LE GENRE D'UN PARAGRAPHE. Word le dit de deux façons : par un style
 * nommé (« Heading1 »), ou par la seule mise en forme (gras, centré,
 * plus grand). Les documents du groupe n'emploient presque jamais les
 * styles : on regarde donc aussi la forme, sinon tout serait du corps
 * de texte et le document ressortirait plat.
 */
function genreDe(p: Element, i: number, texte: string): ParagrapheLu['genre'] {
  const style = p.querySelector('pStyle')?.getAttribute('w:val')
    ?? p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') ?? ''
  if (/^(ListParagraph|Liste)/i.test(style) || p.getElementsByTagName('w:numPr').length) {
    return 'puce'
  }
  if (/^(Heading1|Titre1|Title)/i.test(style)) return 'titre'
  if (/^(Heading|Titre)\d?/i.test(style)) return 'section'

  const gras = p.getElementsByTagName('w:b').length > 0
  const centre = (p.getElementsByTagName('w:jc')[0]?.getAttribute('w:val') ?? '') === 'center'
  const court = texte.length > 0 && texte.length < 70
  // Le tout premier paragraphe, gras ou centré et court : c'est le titre.
  if (i === 0 && court && (gras || centre)) return 'titre'
  if (court && gras && !/[.؟?!]$/.test(texte)) return 'section'
  return 'para'
}

/**
 * Lit un .docx et rend ses paragraphes, avec ce qu'on n'a pas su garder.
 * Ne jette pas sur un fichier illisible : rend un document vide et le
 * dit. Celui qui importe doit voir un message, pas une page blanche.
 */
export async function lireDocx(fichier: File | Blob): Promise<DocxLu> {
  const perdu: string[] = []
  let octets: Uint8Array
  try {
    octets = new Uint8Array(await fichier.arrayBuffer())
  } catch {
    return { paragraphes: [], perdu: ['Le fichier n’a pas pu être lu.'] }
  }
  // « PK » : la signature d'un ZIP. Un .doc d'avant 2007 n'en est pas un.
  if (octets[0] !== 0x50 || octets[1] !== 0x4b) {
    return {
      paragraphes: [],
      perdu: ['Ce fichier n’est pas un .docx. Un ancien .doc doit d’abord '
            + 'être réenregistré au format .docx depuis Word.'],
    }
  }

  let xml: Uint8Array | null = null
  try {
    xml = await entreeZip(octets, 'word/document.xml')
  } catch {
    xml = null
  }
  if (!xml) return { paragraphes: [], perdu: ['Le document interne est introuvable.'] }

  const doc = new DOMParser().parseFromString(
    new TextDecoder().decode(xml), 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) {
    return { paragraphes: [], perdu: ['Le document interne est illisible.'] }
  }

  // Ce que le format portait et qu'on ne garde pas : on le dit.
  if (doc.getElementsByTagName('w:drawing').length
      || doc.getElementsByTagName('w:pict').length) {
    perdu.push('les images')
  }
  if (doc.getElementsByTagName('w:tbl').length) {
    perdu.push('la grille des tableaux (leur texte est gardé, ligne par ligne)')
  }

  const paragraphes: ParagrapheLu[] = []
  const tous = doc.getElementsByTagName('w:p')
  for (let i = 0; i < tous.length; i++) {
    const texte = texteDe(tous[i])
    if (!texte) continue
    // Un saut de ligne dans un paragraphe reste une coupure à l'écran.
    for (const bout of texte.split('\n').map((b) => b.trim()).filter(Boolean)) {
      paragraphes.push({
        texte: bout,
        genre: genreDe(tous[i], paragraphes.length, bout),
        arabe: estArabe(bout),
      })
    }
  }
  if (paragraphes.length === 0) perdu.push('aucun texte trouvé')
  return { paragraphes, perdu }
}
