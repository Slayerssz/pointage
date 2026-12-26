import { dehydrate, hydrate, type QueryClient } from '@tanstack/react-query'

/**
 * DERNIÈRES DONNÉES AFFICHÉES TOUT DE SUITE (option, liste 7, idée 415).
 *
 * Ce que les écrans ont lu est gardé sur ce poste, au nom du compte. À la
 * connexion suivante du MÊME compte, chaque écran s'ouvre avec ce qu'il
 * montrait, puis se relit aussitôt (ces données sont « vieilles » pour
 * React Query, qui les redemande à l'ouverture). Une déconnexion efface tout.
 *
 * Seules les données simples sont gardées : une carte (la grille du
 * pointage) ne se garde pas, elle se relit comme avant.
 */
export const CLE_DERNIERES_DONNEES = 'pointage-dernieres-donnees'
export const DRAPEAU_DERNIERES_DONNEES = 'pointage-dernieres-donnees-actif'

export function effacerDernieresDonnees() {
  try { localStorage.removeItem(CLE_DERNIERES_DONNEES) } catch { /* rien */ }
}

function simple(v: unknown, prof = 0): boolean {
  if (v === null || typeof v !== 'object') return typeof v !== 'function'
  if (v instanceof Map || v instanceof Set || v instanceof Date || v instanceof Blob) return false
  if (prof > 4) return true
  const valeurs = Array.isArray(v) ? v.slice(0, 5) : Object.values(v).slice(0, 40)
  return valeurs.every((x) => simple(x, prof + 1))
}

export function garderDernieresDonnees(qc: QueryClient, uid: string) {
  const etat = dehydrate(qc, {
    shouldDehydrateQuery: (q) => q.state.status === 'success' && q.state.data !== undefined && simple(q.state.data),
  })
  const texte = JSON.stringify({ uid, etat })
  if (texte.length > 3_000_000) return // trop gros pour ce poste : on ne garde rien
  try { localStorage.setItem(CLE_DERNIERES_DONNEES, texte) } catch { /* plein */ }
}

export function reprendreDernieresDonnees(qc: QueryClient, uid: string) {
  try {
    const brut = localStorage.getItem(CLE_DERNIERES_DONNEES)
    if (!brut) return
    const o = JSON.parse(brut) as { uid?: string; etat?: unknown }
    if (o.uid === uid && o.etat) hydrate(qc, o.etat)
  } catch { /* illisible : on repart de la base */ }
}
