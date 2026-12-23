import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'

/**
 * LA SYNCHRONISATION INSTANTANÉE (option, BLOC 121).
 *
 * Quand un autre poste enregistre quelque chose, la base le dit tout de
 * suite (Supabase Realtime) et l'on relit seulement les listes touchées,
 * sans recharger la page. Rien n'est écrit ici : on relit.
 *
 * CE QU'ON NE CASSE PAS. Une relecture ne touche que les listes affichées ;
 * ce qui est tapé dans une fiche vit dans la fiche, pas dans ces listes, et
 * reste donc à l'écran. Les changements arrivent groupés (une seconde),
 * pour qu'une automatisation de deux cents cases ne relise pas deux cents
 * fois.
 *
 * Chaque poste ne reçoit que les lignes que ses droits lui laissent lire.
 */

/** Pour chaque table, les listes de l'écran à relire (début de leur clé). */
const A_RELIRE: Record<string, RegExp> = {
  pointages: /pointage|fiche|planning|tableau-superviseurs|periode|totaux|apercu|alertes|resume|dashboard|effectifs|jours-du-mois|remplacements|historique|agents-libres|lignes-paie|ecarts|superviseur-|positions/,
  employees: /employe|agents|site-employ|photo|historique|contrats|solde|dashboard|effectifs|recherche|fin-marche|jours-du-mois/,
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

export function useSynchroInstantanee(actif: boolean) {
  const qc = useQueryClient()
  useEffect(() => {
    if (!actif) return
    const enAttente = new Set<string>()
    let minuteur: ReturnType<typeof setTimeout> | null = null

    const relire = () => {
      minuteur = null
      const motifs = [...enAttente].map((t) => A_RELIRE[t])
      enAttente.clear()
      void qc.invalidateQueries({
        predicate: (q) => {
          const tete = String(q.queryKey[0] ?? '')
          return motifs.some((m) => m.test(tete))
        },
      })
    }

    let canal = supabase.channel('synchro-instantanee')
    for (const table of Object.keys(A_RELIRE)) {
      canal = canal.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        enAttente.add(table)
        if (!minuteur) minuteur = setTimeout(relire, 1_000)
      })
    }
    canal.subscribe()
    return () => {
      if (minuteur) clearTimeout(minuteur)
      void supabase.removeChannel(canal)
    }
  }, [actif, qc])
}
