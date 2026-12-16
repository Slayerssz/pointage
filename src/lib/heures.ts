/**
 * LES HEURES QU'ON AFFICHE, JAMAIS AU-DESSUS DU PLAFOND.
 *
 * Les mois clos d'avant la règle gardent en base les heures telles
 * qu'elles ont été calculées — 248 pour certains — et il n'est pas
 * question d'y toucher : un mois validé est signé, et le réécrire
 * serait pire que de l'afficher de travers.
 *
 * Mais ce qui dépasse est de l'heure supplémentaire, et elle ne doit
 * JAMAIS paraître : la voir sur un écran de paie, c'est la croire
 * comptée. On plafonne donc à l'affichage, à l'impression et à
 * l'export — la donnée reste, la lecture est juste.
 *
 * (Pour un agent au mois, ces heures ne sont de toute façon
 * qu'indicatives : son salaire ne s'en déduit pas.)
 */
export const PLAFOND_HEURES_DEFAUT = 191

export function heuresAffichees(
  heures: number | null | undefined,
  plafond: number = PLAFOND_HEURES_DEFAUT,
): number | null {
  if (heures == null) return null
  return Math.min(Number(heures), plafond)
}
