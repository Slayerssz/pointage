import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'

/**
 * LA SYNCHRONISATION INSTANTANÉE (option, BLOC 121).
 *
 * Quand un autre poste enregistre quelque chose, la base envoie aussitôt
 * un petit signal (le nom de la table, l'auteur, aucune donnée) et l'on
 * relit seulement les listes touchées, sans recharger la page. Rien
 * n'est écrit ici : on relit.
 *
 * CE QU'ON NE CASSE PAS. Une relecture ne touche que les listes affichées ;
 * ce qui est tapé dans une fiche vit dans la fiche, pas dans ces listes, et
 * reste donc à l'écran. Les changements arrivent groupés (une seconde),
 * pour qu'une automatisation de deux cents cases ne relise pas deux cents
 * fois.
 *
 * Le canal est privé (comptes connectés seulement), et la relecture se
 * fait avec les droits du compte : chacun ne voit que ce qu'il voyait.
 */

/** Pour chaque table, les listes de l'écran à relire (début de leur clé). */
const A_RELIRE: Record<string, RegExp> = {
  pointages: /pointage|fiche|planning|tableau-superviseurs|periode|totaux|apercu|alertes|resume|dashboard|effectifs|jours-du-mois|remplacements|historique|agents-libres|lignes-paie|ecarts|superviseur-|positions/,
  employees: /employe|agents|site-employ|historique|contrats|solde|dashboard|effectifs|recherche|fin-marche|jours-du-mois/,
  sites: /sites|site-|effectifs|dashboard|fin-marche|superviseur-mes-sites/,
  sites_principaux: /sites|site-|effectifs/,
  lignes_paie: /paie|lignes|periode|totaux|bulletins|dettes|etat-paiement|checklist|ecarts|resume/,
  periodes_paie: /paie|periode|totaux|checklist|etat-paiement|resume/,
  paiements_agents: /paiement|checklist|periode/,
  bulletins_emis: /bulletins/,
  sorties: /sortie|employe|agents-sortis|archives/,
  fiches_presence: /fiche|tableau-superviseurs|superviseur-|alertes|changements/,
  fiches_presence_lignes: /fiche|tableau-superviseurs|superviseur-|changements/,
  demandes_conge: /demandes|conges|alertes/,
  demandes_avance: /demandes|alertes|dettes/,
  demandes_materiel: /demandes|stock|alertes/,
  demandes_sortie: /demandes|sortie|alertes/,
  propositions_salaire: /propositions|alertes/,
  notes: /notes/,
  remplacants: /remplac/,
  remplacant_journees: /remplac|paie/,
  conges: /conges|solde/,
  contrats: /contrats|alertes/,
}

export function useSynchroInstantanee(actif: boolean, moi?: string) {
  const qc = useQueryClient()
  useEffect(() => {
    if (!actif) return
    // Les tables changées par un autre poste : relues tout de suite.
    const autres = new Set<string>()
    // Celles que ce poste vient d'écrire : l'écran qui a écrit a déjà
    // relu ce qu'il fallait ; les autres listes sont seulement marquées
    // « à relire », et se relisent quand on les rouvre. Pas de double
    // chargement après chaque clic.
    const miennes = new Set<string>()
    let minuteur: ReturnType<typeof setTimeout> | null = null

    const relire = () => {
      minuteur = null
      const motifs = (tables: Set<string>) => {
        const m = [...tables].map((t) => A_RELIRE[t]).filter(Boolean)
        tables.clear()
        return (q: { queryKey: readonly unknown[] }) => {
          const tete = String(q.queryKey[0] ?? '')
          return m.some((x) => x.test(tete))
        }
      }
      // IDÉE 212 de l'assistant : le dernier tableau de la conversation se relit aussi.
      if (autres.size) window.dispatchEvent(new CustomEvent('pointage:synchro', { detail: [...autres] }))
      if (autres.size) void qc.invalidateQueries({ predicate: motifs(autres) })
      if (miennes.size) void qc.invalidateQueries({ predicate: motifs(miennes), refetchType: 'none' })
    }

    // UN SIGNAL PAR ÉCRITURE (BLOC 122) : la base envoie le nom de la table
    // et l'auteur, rien d'autre. Avant, « postgres_changes » faisait relire
    // chaque ligne changée par le serveur pour chaque poste, et un recalcul
    // de paie saturait la base (23 déc., 14h15 et 14h58).
    const canal = supabase.channel('synchro', { config: { private: true } })
      .on('broadcast', { event: 'change' }, ({ payload }) => {
        const t = String((payload as { t?: string })?.t ?? '')
        if (!A_RELIRE[t]) return
        const auteur = (payload as { u?: string | null })?.u
        if (moi && auteur === moi) miennes.add(t); else autres.add(t)
        if (!minuteur) minuteur = setTimeout(relire, 1_000)
      })
    void supabase.realtime.setAuth().then(() => canal.subscribe())
    return () => {
      if (minuteur) clearTimeout(minuteur)
      void supabase.removeChannel(canal)
    }
  }, [actif, moi, qc])
}
