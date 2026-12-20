/**
 * LE SAMEDI DE L'AGENT QUI A SON PROPRE PLAFOND (BLOC 108).
 *
 * Du lundi au vendredi, l'agent fait ses heures par jour. Son samedi
 * vaut ce qui manque pour que le mois tombe pile sur son plafond :
 *
 *   samedi = (plafond − heures par jour × jours du lundi au vendredi)
 *            ÷ nombre de samedis du mois,
 *            jamais sous 0, jamais au-dessus d'une journée.
 *
 * La même règle que la paie (public.heures_samedi_agent) : l'écran de
 * pointage et la fiche employé lisent ce que le bulletin comptera.
 */
export function joursDuMois(annee: number, mois: number): { semaine: number; samedis: number } {
  const n = new Date(Date.UTC(annee, mois, 0)).getUTCDate()
  let semaine = 0, samedis = 0
  for (let j = 1; j <= n; j++) {
    const d = new Date(Date.UTC(annee, mois - 1, j)).getUTCDay()
    if (d >= 1 && d <= 5) semaine++
    else if (d === 6) samedis++
  }
  return { semaine, samedis }
}

export function heuresSamediAgent(
  plafondAgent: number | null | undefined,
  plafondLegal: number,
  heuresParJour: number,
  annee: number,
  mois: number,
): number | null {
  const cap = Number(plafondAgent ?? 0)
  if (!(cap > 0) || !(heuresParJour > 0)) return null
  const { semaine, samedis } = joursDuMois(annee, mois)
  if (samedis <= 0) return null
  const brut = (Math.min(cap, plafondLegal || 191) - heuresParJour * semaine) / samedis
  return Math.min(Math.max(brut, 0), heuresParJour)
}

/** « 1,75 h » : pour l'affichage. */
export const heuresTexte = (h: number) =>
  `${h.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} h`
