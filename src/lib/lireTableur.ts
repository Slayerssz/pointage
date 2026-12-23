/**
 * LIRE UN TABLEAU DÉPOSÉ DANS L'ASSISTANT (idée 82) : CSV ou Excel (.xlsx).
 *
 * Sans bibliothèque de plus : un .xlsx est un fichier zip de quelques XML.
 * Le navigateur sait décompresser (DecompressionStream) ; on lit la
 * première feuille, en texte. Rien ne quitte l'ordinateur.
 */

/** Les lignes d'un CSV (point-virgule, virgule ou tabulation). */
export function lireCsv(texte: string): string[][] {
  const lignes = texte.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim())
  if (lignes.length === 0) return []
  const sep = [';', '\t', ','].sort((a, b) => lignes[0].split(b).length - lignes[0].split(a).length)[0]
  return lignes.map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, '').trim()))
}

/** Les fichiers d'un zip, décompressés au besoin (méthode 8 : deflate). */
async function fichiersZip(octets: Uint8Array): Promise<Map<string, string>> {
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength)
  // La fin du répertoire central : la signature 0x06054b50, cherchée depuis la fin.
  let fin = -1
  for (let k = octets.length - 22; k >= Math.max(0, octets.length - 70000); k--) {
    if (vue.getUint32(k, true) === 0x06054b50) { fin = k; break }
  }
  if (fin < 0) throw new Error('Ce fichier n’est pas un Excel (.xlsx) lisible.')
  const n = vue.getUint16(fin + 10, true)
  let p = vue.getUint32(fin + 16, true)
  const sortie = new Map<string, string>()
  for (let k = 0; k < n; k++) {
    if (vue.getUint32(p, true) !== 0x02014b50) break
    const methode = vue.getUint16(p + 10, true)
    const taille = vue.getUint32(p + 20, true)
    const lnom = vue.getUint16(p + 28, true)
    const lext = vue.getUint16(p + 30, true)
    const lcom = vue.getUint16(p + 32, true)
    const local = vue.getUint32(p + 42, true)
    const nom = new TextDecoder().decode(octets.subarray(p + 46, p + 46 + lnom))
    p += 46 + lnom + lext + lcom
    if (!/^xl\/(sharedStrings|worksheets\/sheet1)\.xml$/.test(nom)) continue
    const debut = local + 30 + vue.getUint16(local + 26, true) + vue.getUint16(local + 28, true)
    const brut = octets.subarray(debut, debut + taille)
    if (methode === 0) { sortie.set(nom, new TextDecoder().decode(brut)); continue }
    const flux = new Blob([new Uint8Array(brut)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    sortie.set(nom, await new Response(flux).text())
  }
  return sortie
}

const deXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

/** La colonne d'une référence (« C12 » → 2). */
function colonne(ref: string): number {
  let n = 0
  for (const c of ref.replace(/\d+/g, '')) n = n * 26 + (c.charCodeAt(0) - 64)
  return n - 1
}

/** La première feuille d'un .xlsx, en lignes de texte. */
export async function lireXlsx(octets: Uint8Array): Promise<string[][]> {
  const f = await fichiersZip(octets)
  const feuille = f.get('xl/worksheets/sheet1.xml')
  if (!feuille) throw new Error('La première feuille du classeur est introuvable.')
  const partages = [...(f.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => deXml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')))
  const lignes: string[][] = []
  for (const l of feuille.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const ligne: string[] = []
    for (const c of l[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /r="([A-Z]+\d+)"/.exec(c[1])?.[1]
      const type = /t="(\w+)"/.exec(c[1])?.[1]
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? '')?.[1] ?? /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] ?? '')?.[1] ?? ''
      const k = ref ? colonne(ref) : ligne.length
      ligne[k] = type === 's' ? partages[Number(v)] ?? '' : deXml(v)
    }
    lignes.push(Array.from(ligne, (x) => x ?? ''))
  }
  return lignes
}

/** Un fichier déposé : CSV ou Excel. */
export async function lireTableur(fichier: File): Promise<string[][]> {
  const octets = new Uint8Array(await fichier.arrayBuffer())
  if (octets[0] === 0x50 && octets[1] === 0x4b) return lireXlsx(octets)
  return lireCsv(new TextDecoder().decode(octets))
}
