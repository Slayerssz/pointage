/**
 * QUAND LA POIGNÉE PARAÎT, ET CE QU'ELLE FAIT.
 *
 * Le petit carré d'Excel, au coin de la case. Il ne servait qu'à
 * RECOPIER une lettre sur les cases voisines, et n'apparaissait donc
 * que sur une case déjà remplie.
 *
 * Mais une case VIDE a elle aussi quelque chose à dire : « que
 * toutes celles-là soient vides comme moi ». Effacer trente journées
 * une par une, menu après menu, prenait dix minutes — et c'est le
 * geste qu'on fait quand on s'est trompé de ligne, c'est-à-dire au
 * pire moment.
 *
 * LA RÈGLE VIT ICI, À PART, pour qu'on puisse l'éprouver sans
 * navigateur. Dans le tableau elle tenait en une condition au milieu
 * d'un « onMouseEnter » : impossible à vérifier autrement qu'en
 * cliquant, et impossible à protéger d'une refonte.
 */

export interface CaseDuTableau {
  /** Le jour de la case, en « aaaa-mm-jj ». */
  jour: string
  /** La lettre posée, s'il y en a une. */
  typeGarde?: string | null
  /** L'état du pointage : seul « validated » se recopie. */
  statut?: string | null
  dateSortie?: string | null
  dateEmbauche?: string | null
}

export type Poignee =
  /** Tirer recopie la lettre sur les cases voisines. */
  | { quoi: 'recopier'; type: string }
  /** Tirer VIDE les cases voisines. */
  | { quoi: 'vider' }
  /** Pas de poignée : on n'écrit pas ici. */
  | null

/**
 * Ce que la poignée fera sur cette case, ou rien du tout.
 *
 * L'AVENIR RESTE HORS D'ATTEINTE, et l'après-sortie aussi : c'étaient
 * déjà les règles, elles ne bougent pas. Ajouter le vidage ne devait
 * ouvrir aucune porte qui était fermée.
 */
export function poigneeDe(c: CaseDuTableau, aujourdHui: string): Poignee {
  // On n'écrit pas dans l'avenir.
  if (c.jour > aujourdHui) return null
  // Ni après le départ de quelqu'un, ni avant son arrivée.
  if (c.dateSortie && c.jour > c.dateSortie) return null
  if (c.dateEmbauche && c.jour < c.dateEmbauche) return null

  /* ON NE RECOPIE QU'UNE JOURNÉE VALIDÉE : une saisie en attente
     n'est pas encore une vérité, et la répandre sur trente cases en
     ferait trente mensonges. */
  if (c.statut === 'validated' && c.typeGarde) {
    return { quoi: 'recopier', type: String(c.typeGarde) }
  }
  // Tout le reste — case vide, ou saisie non validée — se vide.
  return { quoi: 'vider' }
}
