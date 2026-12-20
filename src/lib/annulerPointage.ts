/**
 * LE BOUTON « ANNULER » DE LA GRILLE (option « Annuler le dernier
 * pointage », éteinte par défaut).
 *
 * On ne garde que les gestes de CETTE séance, dans CETTE grille : poser
 * une lettre, effacer une journée, tirer la poignée de recopie (tout le
 * tirage s'annule d'un coup). Rien d'autre n'entre dans la pile.
 *
 * Une case n'est remise que si l'on sait la remettre à l'identique : une
 * journée vide, ou une journée posée par le bureau. Une journée en
 * attente (photo d'un agent), ou faisant partie d'un congé, ne se
 * recrée pas d'un clic : ces cases-là sont laissées comme elles sont,
 * et on le dit.
 */

export interface CaseTouchee {
  employee_id: string
  date: string
  /** La lettre d'avant le geste ; null = la case était vide. */
  avant: string | null
  /** La lettre posée par le geste ; null = la case a été vidée. */
  apres: string | null
}

export interface Geste {
  cases: CaseTouchee[]
  /** Cases touchées par le geste mais impossibles à remettre. */
  ignorees: number
}

/** Ce qu'une case portait, et si on saura le remettre. */
export interface EtatCase {
  type_garde?: string | null
  status?: string | null
  photo_path?: string | null
  conge_id?: string | null
}

export function avantDe(pt: EtatCase | null | undefined): { remettable: boolean; type: string | null } {
  if (!pt) return { remettable: true, type: null }
  // Une journée refusée ne s'affiche pas : la case est vide aux yeux du bureau.
  if (pt.status === 'refused') return { remettable: true, type: null }
  if (pt.status === 'pending' || pt.photo_path || pt.conge_id) {
    return { remettable: false, type: pt.type_garde ?? null }
  }
  return { remettable: true, type: pt.type_garde ?? null }
}

/** Assemble un geste à partir des cases, en écartant celles qu'on ne sait pas remettre. */
export function faireGeste(
  cases: { employee_id: string; date: string; avant: EtatCase | null | undefined; apres: string | null }[],
): Geste | null {
  const gardees: CaseTouchee[] = []
  let ignorees = 0
  for (const c of cases) {
    const a = avantDe(c.avant)
    if (!a.remettable) { ignorees += 1; continue }
    // Rien n'a changé : rien à défaire.
    if ((a.type ?? null) === (c.apres ?? null)) continue
    gardees.push({ employee_id: c.employee_id, date: c.date, avant: a.type, apres: c.apres })
  }
  if (gardees.length === 0 && ignorees === 0) return null
  return { cases: gardees, ignorees }
}

/** La pile, bornée : au-delà de 50 gestes, les plus anciens s'en vont. */
export const PILE_MAX = 50
export function empiler(pile: Geste[], g: Geste | null): Geste[] {
  if (!g || g.cases.length === 0) return pile
  const p = [...pile, g]
  return p.length > PILE_MAX ? p.slice(p.length - PILE_MAX) : p
}

/** Ce que l'annulation doit faire, case par case, dans l'ordre inverse du geste. */
export function etapesAnnulation(g: Geste): { employee_id: string; date: string; remettre: string | null; etait: string | null }[] {
  return [...g.cases].reverse().map((c) => ({
    employee_id: c.employee_id, date: c.date, remettre: c.avant, etait: c.apres,
  }))
}

/**
 * Ctrl+Z (ou Cmd+Z) appartient à la grille SAUF quand on écrit dans un
 * champ : là, il défait la frappe, comme partout ailleurs.
 */
export function estCtrlZ(e: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  return (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z'
}

export function dansUnChamp(cible: EventTarget | null): boolean {
  const el = cible as { tagName?: string; isContentEditable?: boolean } | null
  if (!el) return false
  const t = String(el.tagName ?? '').toUpperCase()
  return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || Boolean(el.isContentEditable)
}
