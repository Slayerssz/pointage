/** Le total mensuel d'un rythme, arrondi à l'heure entière — la règle
    de la paie (heures_payees) : 8 h × 5,5 j × 52 ÷ 12 = 190,67 → 191 h. */
export function heuresDuRythme(heuresParJour: number, joursParSemaine: number): number {
  return Math.round(heuresParJour * joursParSemaine * 52 / 12)
}
