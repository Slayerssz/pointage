import { useEffect, useSyncExternalStore } from 'react'

/**
 * CE QUI EST OUVERT À L'ÉCRAN, POUR L'ASSISTANT (23 déc. 2026).
 *
 * La page dit d'elle-même ce qu'elle montre : le site et le mois de la
 * grille, l'agent dont la fiche est ouverte… L'assistant le lit pour
 * répondre « ici » sans qu'on lui redise tout. Rien n'est lu en base :
 * c'est ce que l'écran a déjà.
 *
 * Une page publie avec `usePublierContexte`, et le retire en se fermant.
 */
export interface ContexteEcran {
  /** Les annexes affichées (une seule le plus souvent). */
  sites?: { id: string; nom: string }[]
  /** Le nom de ce qui est ouvert : site principal ou annexe. */
  titreSite?: string
  annee?: number
  mois?: number
  /** L'agent dont la fiche est ouverte. */
  agent?: { id: string; nom: string }
}

let courant: ContexteEcran = {}
const abonnes = new Set<() => void>()

export function lireContexte(): ContexteEcran { return courant }
export function abonnerContexte(f: () => void) { abonnes.add(f); return () => { abonnes.delete(f) } }

function poser(c: ContexteEcran) { courant = c; abonnes.forEach((f) => f()) }

/** Publie une partie du contexte tant que le composant est à l'écran. */
export function usePublierContexte(partie: ContexteEcran | null) {
  const signature = JSON.stringify(partie)
  useEffect(() => {
    if (!partie) return
    poser({ ...courant, ...partie })
    return () => {
      const reste = { ...courant }
      for (const k of Object.keys(partie) as (keyof ContexteEcran)[]) delete reste[k]
      poser(reste)
    }
    // La signature suffit : la partie est un petit objet recréé à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])
}

export function useContexteEcran(): ContexteEcran {
  return useSyncExternalStore(abonnerContexte, lireContexte, lireContexte)
}
