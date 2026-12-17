/**
 * LES RÉGLAGES DU POSTE.
 *
 * Ils tiennent au POSTE, pas au compte : c'est ce qu'on demande. Le
 * bureau a un grand écran, le poste de garde une tablette dans la
 * lumière, et la même personne qui passe de l'un à l'autre ne veut pas
 * la même taille de texte ni le même fond. Ils vivent donc dans
 * « localStorage » — rien à charger, rien à attendre, et le prochain
 * démarrage les retrouve.
 *
 * Ils s'appliquent sur <html> : un attribut pour le thème, un pour la
 * densité, la taille en pixels sur la racine (tout le reste est en rem,
 * donc tout suit), et la direction du texte.
 */

export type Theme = 'clair' | 'sombre'
export type Taille = 'petit' | 'moyen' | 'grand'
export type Densite = 'confortable' | 'compact'
export type Langue = 'fr' | 'ar'

export interface Reglages {
  theme: Theme
  taille: Taille
  densite: Densite
  langue: Langue
  /** L'écran sur lequel on tombe en entrant dans une société. */
  ecranDepart: string
  /** L'ordre des entrées du menu, par leur dernier segment d'adresse. */
  ordreMenu: string[]
  /**
   * LES EXPLICATIONS SOUS LES CHAMPS.
   *
   * Elles aident celui qui découvre un écran et encombrent celui qui
   * le connaît par cœur. C'est donc un réglage de POSTE, comme la
   * taille du texte : la secrétaire qui saisit deux cents fiches les
   * coupe, le nouveau les garde.
   */
  explications: boolean
  /**
   * LE PANNEAU LATÉRAL, REPLIÉ OU NON.
   *
   * Réglage de POSTE, comme la taille du texte : sur un écran de
   * treize pouces, le tableau du pointage se lit à l'étroit et les
   * soixante pixels du menu comptent ; sur le grand écran du bureau
   * on veut les intitulés sous les yeux.
   */
  menuReplie: boolean
}

export const DEFAUTS: Reglages = {
  theme: 'clair',
  taille: 'moyen',
  densite: 'confortable',
  langue: 'fr',
  ecranDepart: '',
  ordreMenu: [],
  explications: true,
  menuReplie: false,
}

export const CLE = 'reglages-poste'

/** Les pixels de la racine : tout le reste est en rem et suit. */
const PIXELS: Record<Taille, string> = {
  petit: '14px', moyen: '16px', grand: '18px',
}

export function lireReglages(): Reglages {
  try {
    const brut = localStorage.getItem(CLE)
    if (!brut) return DEFAUTS
    const lu = JSON.parse(brut) as Partial<Reglages>
    return {
      ...DEFAUTS,
      ...lu,
      // Une valeur inconnue — un réglage d'une version d'avant — ne doit
      // pas casser l'écran : on retombe sur le défaut.
      theme: lu.theme === 'sombre' ? 'sombre' : 'clair',
      taille: ['petit', 'moyen', 'grand'].includes(String(lu.taille))
        ? lu.taille as Taille : 'moyen',
      densite: lu.densite === 'compact' ? 'compact' : 'confortable',
      langue: lu.langue === 'ar' ? 'ar' : 'fr',
      ordreMenu: Array.isArray(lu.ordreMenu) ? lu.ordreMenu.filter((x) => typeof x === 'string') : [],
    }
  } catch {
    return DEFAUTS
  }
}

/** Pose les réglages sur le document. Appelé à chaque changement. */
export function appliquerReglages(r: Reglages) {
  const html = document.documentElement
  html.dataset.theme = r.theme
  html.dataset.densite = r.densite
  html.style.fontSize = PIXELS[r.taille]
  // L'arabe se lit de droite à gauche : la mise en page entière se
  // retourne, menu compris.
  html.dir = r.langue === 'ar' ? 'rtl' : 'ltr'
  html.lang = r.langue
}

/**
 * RANGER LE MENU DANS L'ORDRE VOULU.
 *
 * L'ordre est une liste de clés — le dernier segment de l'adresse d'une
 * entrée, « paie », « validation », « employes ». Ce qui n'y figure pas
 * garde sa place d'origine, à la fin : une entrée nouvelle apparaît
 * ainsi sans qu'on ait à toucher au réglage, et une entrée disparue ne
 * laisse pas de trou.
 *
 * La visibilité par rôle n'entre pas en jeu : on ne range que ce que le
 * compte voit déjà.
 */
export function rangerSelonOrdre<T>(
  entrees: T[],
  cleDe: (e: T) => string,
  ordre: string[],
): T[] {
  if (ordre.length === 0) return entrees
  const rang = new Map(ordre.map((c, i) => [c, i]))
  return [...entrees].sort((a, b) => {
    const ra = rang.get(cleDe(a))
    const rb = rang.get(cleDe(b))
    if (ra == null && rb == null) return entrees.indexOf(a) - entrees.indexOf(b)
    if (ra == null) return 1
    if (rb == null) return -1
    return ra - rb
  })
}
