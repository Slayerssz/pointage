/**
 * LE MOIS DE L'AGENT TOMBE PILE SUR SON PLAFOND (BLOC 109).
 *
 * Pour un agent payé à l'heure qui a son propre total d'heures (130,
 * 170, 191…), quelles que soient ses heures par jour :
 *
 *   jours prévus   = les jours du mois où il est en poste, moins ses
 *                    repos (R) et ses repos travaillés (RT)
 *   heures du mois = plafond × jours travaillés ÷ jours prévus
 *
 * Un mois pointé en entier (repos marqués R) donne pile le plafond,
 * qu'il ait 4 ou 5 dimanches. La garde double (XX), le repos travaillé
 * (RT) et le férié travaillé (XF) ajoutent les heures par jour de la
 * fiche, en heures supplémentaires.
 *
 * La même règle que la paie (generer_lignes_paie, BLOC 109) : la grille
 * de pointage lit ce que le bulletin comptera.
 */
export interface JourPointe {
  pointed_on: string | null
  type_garde: string | null
  status: string | null
}

const VALEUR: Record<string, number> = { X05: 0.5, X: 1, X15: 1.5, XX: 2, RT: 2, F: 1, XF: 2 }

const iso = (d: Date) => d.toISOString().slice(0, 10)

export function heuresPlafondAgent(
  jours: Iterable<JourPointe>,
  o: {
    plafond: number | null | undefined
    plafondLegal: number
    heuresParJour: number
    annee: number
    mois: number
    embauche?: string | null
    sortie?: string | null
    congePaye?: boolean
    maladiePayee?: boolean
  },
): { normales: number; sup: number; prevus: number; travailles: number; plafond: number } | null {
  const cap = Math.min(Number(o.plafond ?? 0), o.plafondLegal || 191)
  if (!(cap > 0)) return null
  const debutMois = iso(new Date(Date.UTC(o.annee, o.mois - 1, 1)))
  const finMois = iso(new Date(Date.UTC(o.annee, o.mois, 0)))
  const nbJours = new Date(Date.UTC(o.annee, o.mois, 0)).getUTCDate()
  const debut = o.embauche && o.embauche.slice(0, 10) > debutMois ? o.embauche.slice(0, 10) : debutMois
  const fin = o.sortie && o.sortie.slice(0, 10) < finMois ? o.sortie.slice(0, 10) : finMois
  const enPoste = Math.round((Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${debut}T00:00:00Z`)) / 86400000) + 1
  if (enPoste <= 0) return null

  let repos = 0, rt = 0, xx = 0, xf = 0, x15 = 0, gardes = 0, conge = 0, maladie = 0
  for (const p of jours) {
    if (p.status !== 'validated' || !p.pointed_on) continue
    const d = p.pointed_on.slice(0, 10)
    if (d < debut || d > fin) continue
    const t = p.type_garde ?? ''
    if (t === 'R') repos++
    if (t === 'RT') rt++
    if (t === 'XX') xx++
    if (t === 'XF') xf++
    if (t === 'X15') x15++
    if (t === 'C') conge++
    if (t === 'M') maladie++
    gardes += VALEUR[t] ?? 0
  }
  const prevus = (enPoste - repos - rt) * nbJours / enPoste
  if (!(prevus > 0)) return null
  const travailles = gardes - (xx + rt + xf) - rt - 0.5 * x15
    + (o.congePaye === false ? 0 : conge) + (o.maladiePayee === false ? 0 : maladie)
  const r2 = (n: number) => Math.round(n * 100) / 100
  return {
    normales: r2(cap * Math.min(Math.max(travailles, 0), prevus) / prevus),
    sup: r2((xx + rt + xf + 0.5 * x15) * o.heuresParJour),
    prevus,
    travailles,
    plafond: cap,
  }
}
