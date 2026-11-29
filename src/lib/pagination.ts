/**
 * LIRE UNE TABLE EN ENTIER, ET NON LES MILLE PREMIÈRES LIGNES.
 *
 * ─────────────────────────────────────────────────────────────────────
 *  LE BUG QUE CE FICHIER CORRIGE
 * ─────────────────────────────────────────────────────────────────────
 *
 * Supabase ne renvoie JAMAIS plus de 1 000 lignes par requête. Pas
 * d'erreur, pas d'avertissement : la réponse est simplement coupée.
 *
 * La grille du mois demandait tous les pointages d'un site, triés du
 * plus récent au plus ancien. Un site de quarante agents en produit
 * 40 × 31 = 1 240. On en recevait 1 000 — les 240 plus ANCIENS
 * manquaient, et leurs cases paraissaient vides alors qu'elles étaient
 * pointées.
 *
 * Pire : pointer une case neuve crée une ligne horodatée à l'instant.
 * Elle entrait en tête du tri, et poussait la plus ancienne hors des
 * 1 000. À l'écran, pointer Abdullah faisait DISPARAÎTRE une case de
 * Mohamed — alors que rien n'avait été effacé en base. L'inverse aussi,
 * selon qui portait la ligne la plus ancienne. C'est ce qu'on voyait
 * sur les deux plus gros sites d'Eden Vert, et nulle part ailleurs :
 * ce sont les seuls à dépasser le millier.
 *
 * ─────────────────────────────────────────────────────────────────────
 *
 * On lit donc par tranches de 1 000 jusqu'à ce qu'une tranche revienne
 * incomplète. Le tri doit être STABLE et total — sinon deux tranches
 * peuvent se recouvrir ou s'oublier mutuellement.
 */

/** Ce que Supabase rend au maximum pour une requête. */
export const TAILLE_PAGE = 1000

/**
 * Garde-fou : au-delà, on préfère une erreur franche à une boucle qui
 * ramène un million de lignes dans le navigateur.
 */
const PAGES_MAX = 60

export interface ReponseListe<T> {
  data: T[] | null
  error: { message: string } | null
}

/**
 * Appelle `page(de, à)` autant de fois qu'il le faut et rend tout.
 *
 * `page` doit poser un tri total (par exemple employé puis jour) :
 * sans lui, l'ordre des lignes d'une tranche à l'autre n'est pas
 * garanti, et l'on perdrait ou doublerait des lignes au passage.
 */
export async function lireTout<T>(
  page: (de: number, a: number) => PromiseLike<ReponseListe<T>>,
): Promise<T[]> {
  const tout: T[] = []
  for (let i = 0; i < PAGES_MAX; i++) {
    const de = i * TAILLE_PAGE
    const { data, error } = await page(de, de + TAILLE_PAGE - 1)
    if (error) throw error
    const tranche = data ?? []
    tout.push(...tranche)
    // Une tranche incomplète : c'était la dernière.
    if (tranche.length < TAILLE_PAGE) return tout
  }
  throw new Error(
    `Plus de ${PAGES_MAX * TAILLE_PAGE} lignes pour une seule lecture : `
    + 'restreignez la période ou le site.',
  )
}
