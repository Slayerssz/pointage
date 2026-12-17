import type { DocxLu, ParagrapheLu } from './lireDocx'

/**
 * LIRE UN DOCUMENT SCANNÉ, SANS QU'IL SORTE DU BUREAU.
 *
 * Beaucoup de documents marocains n'ont jamais existé qu'en papier.
 * Leur PDF est une photo : pas un caractère à reprendre. Il faut donc
 * RECONNAÎTRE les lettres dans l'image.
 *
 * TOUT SE PASSE SUR LA MACHINE. Les pièces qui passent ici portent
 * des noms, des numéros de C.I.N., des adresses — l'état civil de gens
 * qui n'ont rien demandé. Les envoyer à un service en ligne, ce serait
 * faire sortir du bureau des papiers que le bureau garde sous clé.
 * Les dictionnaires eux-mêmes sont servis par NOTRE serveur : pas un
 * tiers n'apprend qu'on lit de l'arabe ici, et cela marche quand la
 * ligne tombe.
 *
 * CE N'EST PAS DE LA MAGIE. Un scan net donne un texte propre ; une
 * photocopie pâle, une photo prise de travers ou une écriture à la
 * main donnent de la bouillie. On rend ce qu'on a lu ET la confiance
 * qu'on y met, pour que personne n'enregistre un modèle farci de
 * fautes en croyant la machine.
 */

/** Ce qu'on sait d'une reconnaissance, une fois faite. */
export interface ResultatOcr extends DocxLu {
  /** De 0 à 100 : la confiance moyenne de la reconnaissance. */
  confiance: number
  /** Combien de pages ont été lues. */
  pages: number
}

export interface AvanceeOcr {
  page: number
  pages: number
  /** De 0 à 1, pour la page en cours. */
  part: number
  quoi: string
}

/**
 * RIEN NE DOIT TOURNER SANS FIN.
 *
 * Quand les dictionnaires ne peuvent pas être chargés — première
 * lecture sans réseau, fichiers absents du serveur — la bibliothèque
 * n'échoue pas : elle ATTEND. Pour toujours. L'écran affiche
 * « Préparation… » et ne bouge plus, et celui qui regarde finit par
 * recharger la page en se demandant ce qu'il a cassé. Vérifié : le
 * cache vidé et le chemin faux, la lecture ne rendait jamais la main.
 *
 * Mieux vaut une phrase au bout d'une minute qu'un sablier éternel.
 */
async function avecDelai<T>(p: Promise<T>, secondes: number, quoi: string): Promise<T> {
  let minuteur: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, rejeter) => {
        minuteur = setTimeout(() => rejeter(new Error(quoi)), secondes * 1000)
      }),
    ])
  } finally {
    if (minuteur) clearTimeout(minuteur)
  }
}

const ARABE = /[؀-ۿݐ-ݿ]/g

function estArabe(t: string): boolean {
  const ar = (t.match(ARABE) ?? []).length
  const lettres = (t.match(/[\p{L}]/gu) ?? []).length
  return lettres > 0 && ar / lettres > 0.4
}

/**
 * LA RÉSOLUTION. En dessous de 200 points par pouce, la
 * reconnaissance se trompe sur les petits caractères — et un numéro
 * de C.I.N. mal lu est pire que pas de C.I.N. du tout. Au-delà de
 * 300, on paie des secondes pour rien.
 */
const PPP = 300
const ECHELLE = PPP / 72

/** Une page de PDF, rendue en image pour être lue. */
async function pageEnImage(page: {
  getViewport: (o: { scale: number }) => { width: number; height: number }
  render: (o: object) => { promise: Promise<void> }
}): Promise<HTMLCanvasElement> {
  const vue = page.getViewport({ scale: ECHELLE })
  const toile = document.createElement('canvas')
  toile.width = Math.floor(vue.width)
  toile.height = Math.floor(vue.height)
  const ctx = toile.getContext('2d')
  if (!ctx) throw new Error('toile indisponible')
  // LE BLANC D'ABORD. Sans fond, les parties non peintes restent
  // transparentes et sortent NOIRES à la lecture : la page entière
  // passerait pour une tache.
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, toile.width, toile.height)
  await page.render({ canvasContext: ctx, viewport: vue }).promise
  return toile
}

/**
 * Reconnaît le texte d'un PDF scanné ou d'une image.
 *
 * Ne jette pas : rend un résultat vide et dit pourquoi. Celui qui
 * importe doit lire une phrase, jamais tomber sur une page blanche.
 */
export async function lireParOcr(
  fichier: File | Blob,
  avancee?: (a: AvanceeOcr) => void,
): Promise<ResultatOcr> {
  const vide = (motif: string): ResultatOcr =>
    ({ paragraphes: [], perdu: [motif], confiance: 0, pages: 0 })

  let Tesseract: typeof import('tesseract.js')
  try {
    Tesseract = await import('tesseract.js')
  } catch {
    return vide('Le lecteur d’images n’a pas pu être chargé.')
  }

  // Les images à lire : soit les pages du PDF, soit l'image elle-même.
  let images: (HTMLCanvasElement | Blob)[] = []
  const octets = new Uint8Array(await fichier.arrayBuffer())
  const tete = new TextDecoder().decode(octets.subarray(0, 5))

  if (tete.startsWith('%PDF')) {
    try {
      const { chargerPdfjs } = await import('./lirePdf')
      const pdfjs = await chargerPdfjs()
      const tache = pdfjs.getDocument({ data: octets, disableFontFace: true })
      const doc = await tache.promise
      try {
        /* TROIS PAGES AU PLUS. Chacune prend dix à trente secondes :
           un document de vingt pages immobiliserait quelqu'un un quart
           d'heure devant un écran qui tourne. Les modèles qu'on
           importe en font une ou deux. */
        const n = Math.min(doc.numPages, 3)
        for (let i = 1; i <= n; i++) {
          images.push(await pageEnImage(await doc.getPage(i) as never))
        }
        if (doc.numPages > n) {
          // On le dira plus bas, avec le reste.
          images = images.slice(0, n)
        }
      } finally {
        try { await tache.destroy() } catch { /* déjà refermé */ }
      }
    } catch {
      return vide('Ce PDF n’a pas pu être ouvert pour être lu.')
    }
  } else {
    images = [fichier]
  }

  if (images.length === 0) return vide('Rien à lire dans ce fichier.')

  let ouvrier
  try {
    /* LES DICTIONNAIRES VIENNENT DE NOTRE SERVEUR. Par défaut cette
       bibliothèque va les chercher chez un hébergeur tiers : cela
       marcherait, mais le bureau dépendrait d'une ligne qui tombe, et
       un inconnu saurait qu'on lit de l'arabe ici. */
    ouvrier = await avecDelai(Tesseract.createWorker(['ara', 'fra'], 1, {
      langPath: '/ocr',
      gzip: true,
      logger: (m: { status?: string; progress?: number }) => {
        avancee?.({
          page: 1,
          pages: images.length,
          part: m.progress ?? 0,
          quoi: m.status === 'recognizing text' ? 'Lecture…'
            : m.status === 'loading language traineddata' ? 'Chargement des dictionnaires…'
            : 'Préparation…',
        })
      },
    }), 90, 'dictionnaires')
  } catch {
    return vide('Les dictionnaires de reconnaissance n’ont pas pu être chargés. '
              + 'La première lecture a besoin du réseau — ensuite elle s’en passe. '
              + 'Vérifiez la connexion, puis réessayez.')
  }

  const paragraphes: ParagrapheLu[] = []
  let confianceTotale = 0
  let lignesComptees = 0

  try {
    for (let i = 0; i < images.length; i++) {
      avancee?.({ page: i + 1, pages: images.length, part: 0, quoi: 'Lecture…' })
      /* Une minute par page : au-delà, quelque chose ne va pas, et
         l'on rend la main plutôt que de la retenir. */
      const { data } = await avecDelai(
        ouvrier.recognize(images[i] as never), 60, 'lecture')
      type Ligne = { text?: string; confidence?: number }
      const lignes: Ligne[] =
        (data as unknown as { lines?: Ligne[] }).lines
        ?? (data.text ?? '').split('\n').map((t: string) => ({ text: t, confidence: data.confidence }))

      for (const l of lignes) {
        const texte = (l.text ?? '').replace(/\s+/g, ' ').trim()
        if (!texte) continue
        confianceTotale += l.confidence ?? 0
        lignesComptees++
        paragraphes.push({
          texte,
          // L'O.C.R. ne dit rien des titres : il ne rend que des mots.
          // La première ligne courte d'une page en est un, souvent.
          genre: paragraphes.length === 0 && texte.length < 60 ? 'titre' : 'para',
          arabe: estArabe(texte),
        })
      }
    }
  } catch (e) {
    return vide(String((e as Error)?.message) === 'lecture'
      ? 'La lecture a pris trop de temps et a été interrompue. '
        + 'L’image est peut-être trop grande ou trop chargée.'
      : 'La lecture a échoué en cours de route.')
  } finally {
    try { await ouvrier.terminate() } catch { /* déjà arrêté */ }
  }

  const confiance = lignesComptees ? Math.round(confianceTotale / lignesComptees) : 0
  const perdu = [
    'la mise en page : un scan ne garde ni paragraphes ni titres',
  ]
  if (paragraphes.length === 0) {
    return vide('Rien n’a pu être lu dans cette image. Elle est peut-être trop '
              + 'pâle, de travers, ou manuscrite.')
  }
  return { paragraphes, perdu, confiance, pages: images.length }
}
