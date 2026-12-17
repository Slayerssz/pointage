import type { ParagrapheLu, DocxLu } from './lireDocx'
import type * as PdfJs from 'pdfjs-dist'

/**
 * LIRE UN PDF.
 *
 * Un PDF n'est pas un document : c'est une liste d'ordres de dessin.
 * « Pose ce caractère à 14,2 cm du bord, celui-là 3 mm plus loin. »
 * Il n'y a ni paragraphe, ni titre, ni ordre de lecture — ces notions
 * ont été perdues à l'impression. On les reconstitue à partir des
 * seules positions, et c'est pour cela qu'un PDF revient toujours
 * moins bien rangé qu'un .docx. Quand les deux existent, le .docx
 * vaut mieux, et l'écran le dit.
 *
 * LE CAS QUI COMPTE : UN SCAN. Beaucoup de documents marocains n'ont
 * jamais existé qu'en papier, et leur PDF n'est qu'une PHOTO. Il n'y
 * a alors aucun texte à extraire — pas un caractère. Rendre une page
 * vide en silence serait odieux : on le reconnaît, on le dit, et l'on
 * explique ce qu'il faudrait pour le lire.
 *
 * LA BIBLIOTHÈQUE N'EST CHARGÉE QU'ICI, à la demande. Elle pèse plus
 * d'un mégaoctet : la faire descendre à chaque ouverture, pour une
 * fonction dont on se sert trois fois l'an, punirait le superviseur
 * qui n'importe jamais rien.
 */

/* « Promise.try » EST RÉCENT, et le lecteur de PDF s'en sert. Sans
   lui il ne démarre pas du tout : rien ne s'affiche, et l'on croit à
   une panne du logiciel. Chrome l'a depuis 2024, Safari depuis la fin
   2024 — un téléphone Android de quatre ans ne l'a pas. On le pose
   nous-mêmes quand il manque, en trois lignes, plutôt que de refuser
   le service à ceux qui ont le matériel le plus modeste. */
const P = Promise as unknown as {
  try?: (f: (...a: never[]) => unknown, ...a: never[]) => Promise<unknown>
}
if (typeof P.try !== 'function') {
  P.try = (f, ...a) => new Promise((res) => res(f(...a)))
}

const ARABE = /[؀-ۿݐ-ݿ]/g

function estArabe(t: string): boolean {
  const ar = (t.match(ARABE) ?? []).length
  const lettres = (t.match(/[\p{L}]/gu) ?? []).length
  return lettres > 0 && ar / lettres > 0.4
}

interface Morceau { texte: string; x: number; y: number; hauteur: number }

/**
 * RECONSTITUER LES LIGNES. Deux morceaux sont sur la même ligne si
 * leurs hauteurs se recouvrent — pas s'ils ont le même « y » exact :
 * un exposant, un accent ou une police mêlée décalent de quelques
 * centièmes, et l'on couperait la ligne en deux.
 */
function enLignes(morceaux: Morceau[]): Morceau[][] {
  const lignes: Morceau[][] = []
  for (const m of [...morceaux].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const derniere = lignes[lignes.length - 1]
    const ref = derniere?.[0]
    if (ref && Math.abs(ref.y - m.y) < Math.max(ref.hauteur, m.hauteur) * 0.6) {
      derniere.push(m)
    } else {
      lignes.push([m])
    }
  }
  return lignes
}

/**
 * LE GENRE D'UNE LIGNE, D'APRÈS SA TAILLE. Le PDF ne dit pas « ceci
 * est un titre » ; il dit « ceci est écrit en 18 points ». On compare
 * donc à la taille courante du document : nettement plus grand, c'est
 * un titre ; un peu plus grand et court, une section.
 */
function genreDe(hauteur: number, courante: number, texte: string, premier: boolean)
  : ParagrapheLu['genre'] {
  if (/^[-•·*▪]\s+/.test(texte)) return 'puce'
  if (hauteur > courante * 1.35) return premier ? 'titre' : 'section'
  if (hauteur > courante * 1.12 && texte.length < 70) return 'section'
  return 'para'
}

/**
 * CHARGER LE LECTEUR DE PDF, UNE SEULE FOIS ET POUR TOUT LE MONDE.
 *
 * LA VERSION « LEGACY », ET C'EST VOULU. La version courante emploie
 * des nouveautés de 2025 — « Uint8Array.toHex », « Promise.try » —
 * qu'un Chrome d'il y a deux ans n'a pas. Sur le poste du bureau,
 * elle ne démarrerait pas du tout : aucun message, aucun texte, rien.
 * La « legacy » lit exactement les mêmes fichiers.
 *
 * L'OUVRIER EST UN FIL À PART, ET IL LE FAUT. Analyser un PDF prend
 * des secondes ; sur le fil principal l'écran se fige — plus un
 * bouton, plus un menu. Un logiciel figé passe pour cassé : on
 * recharge, et l'on perd sa saisie.
 *
 * L'O.C.R. s'en sert aussi, pour peindre les pages d'un scan avant de
 * les lire. Deux chargements séparés feraient descendre la même
 * bibliothèque deux fois.
 */
export async function chargerPdfjs(): Promise<typeof PdfJs> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs') as typeof PdfJs
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    // L'adresse est résolue par l'empaqueteur, qui copie le fichier à
    // côté du reste : rien n'est allé chercher au-dehors.
    pdfjs.GlobalWorkerOptions.workerSrc =
      new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString()
  }
  return pdfjs
}

export async function lirePdf(fichier: File | Blob): Promise<DocxLu> {
  let octets: Uint8Array
  try {
    octets = new Uint8Array(await fichier.arrayBuffer())
  } catch {
    return { paragraphes: [], perdu: ['Le fichier n’a pas pu être lu.'] }
  }
  // « %PDF » : sans cela, inutile de réveiller la bibliothèque.
  const tete = new TextDecoder().decode(octets.subarray(0, 5))
  if (!tete.startsWith('%PDF')) {
    return { paragraphes: [], perdu: ['Ce fichier n’est pas un PDF.'] }
  }

  let pdfjs: typeof PdfJs
  try {
    pdfjs = await chargerPdfjs()
  } catch {
    return { paragraphes: [], perdu: ['Le lecteur de PDF n’a pas pu être chargé.'] }
  }

  const perdu: string[] = []
  let doc
  // Le « destroy » est porté par la tâche, non par le document : c'est
  // elle qui tient l'ouvrier, et c'est elle qu'il faut refermer.
  let tache: ReturnType<typeof pdfjs.getDocument> | null = null
  try {
    tache = pdfjs.getDocument({
      data: octets,
      // Un PDF venu du dehors ne doit rien pouvoir déclencher :
      // ni police chargée dans la page, ni ressource allée chercher
      // ailleurs. On lit un fichier déposé par un tiers.
      disableFontFace: true,
    })
    doc = await tache.promise
  } catch (e) {
    const m = String((e as Error)?.message ?? '')
    if (/password/i.test(m)) {
      return { paragraphes: [], perdu: ['Ce PDF est protégé par un mot de passe.'] }
    }
    return { paragraphes: [], perdu: ['Ce PDF n’a pas pu être ouvert.'] }
  }

  const morceaux: Morceau[] = []
  let images = 0
  /* ON REFERME LE DOCUMENT, QUOI QU'IL ARRIVE. Chaque lecture ouvre
     un fil de travail à part ; sans « destroy », il reste en vie. Dix
     documents importés dans l'après-midi, dix fils qui dorment en
     mangeant la mémoire — et sur un poste modeste, cela finit par se
     voir. Le « finally » couvre aussi la panne en cours de route. */
  try {
  const pages = Math.min(doc.numPages, 30)
  if (doc.numPages > pages) {
    perdu.push(`seules les ${pages} premières pages sur ${doc.numPages}`)
  }

  for (let n = 1; n <= pages; n++) {
    const page = await doc.getPage(n)
    const contenu = await page.getTextContent()
    for (const it of contenu.items) {
      const t = it as { str?: string; transform?: number[]; height?: number }
      const texte = (t.str ?? '').trim()
      if (!texte) continue
      const tr = t.transform ?? [0, 0, 0, 0, 0, 0]
      morceaux.push({
        texte,
        x: tr[4] ?? 0,
        // Les pages s'empilent : sans décalage, la page 2 se mêlerait
        // à la page 1 au tri, et le document sortirait dans le désordre.
        y: (tr[5] ?? 0) - n * 100000,
        hauteur: Math.abs(t.height ?? tr[3] ?? 10) || 10,
      })
    }
    try {
      const ops = await page.getOperatorList()
      images += ops.fnArray.filter((f: number) =>
        f === pdfjs.OPS.paintImageXObject || f === pdfjs.OPS.paintXObject).length
    } catch { /* l'inventaire des images n'est qu'un indice */ }
  }

  /* AUCUN TEXTE, MAIS DES IMAGES : C'EST UN SCAN. Le dire, et dire
     quoi faire. Rendre une page vide laisserait croire à une panne,
     et l'on chercherait l'erreur du mauvais côté pendant une heure. */
  if (morceaux.length === 0) {
    return {
      paragraphes: [],
      perdu: [images > 0
        ? 'Ce PDF est une image : un document scanné ou photographié. '
          + 'Il ne contient aucun texte à reprendre. Importez le fichier Word '
          + 'd’origine s’il existe, ou retapez le texte.'
        : 'Aucun texte n’a été trouvé dans ce PDF.'],
    }
  }

  // La taille courante : la médiane, et non la moyenne, qu'un titre
  // en 48 points suffirait à fausser.
  const tailles = morceaux.map((m) => m.hauteur).sort((a, b) => a - b)
  const courante = tailles[Math.floor(tailles.length / 2)] || 10

  const paragraphes: ParagrapheLu[] = []
  for (const ligne of enLignes(morceaux)) {
    const arabe = estArabe(ligne.map((m) => m.texte).join(''))
    /* L'ARABE SE LIT DE DROITE À GAUCHE : les morceaux posés sur la
       page vont du plus grand « x » au plus petit. Trier à l'endroit
       rendrait la phrase à l'envers, mot par mot. */
    const ordre = arabe ? [...ligne].sort((a, b) => b.x - a.x) : ligne
    const texte = ordre.map((m) => m.texte).join(' ').replace(/\s+/g, ' ').trim()
    if (!texte) continue
    const hauteur = Math.max(...ligne.map((m) => m.hauteur))
    paragraphes.push({
      texte,
      genre: genreDe(hauteur, courante, texte, paragraphes.length === 0),
      arabe,
    })
  }

  if (images > 0) perdu.push(`${images} image(s)`)
  perdu.push('la mise en page : un PDF ne garde pas ses paragraphes, '
           + 'ils sont reconstitués d’après les positions')
  return { paragraphes, perdu }
  } finally {
    try { await tache?.destroy() } catch { /* déjà refermé */ }
  }
}
