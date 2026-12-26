import { useEffect, useState } from 'react'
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

/** Les réglages de vitesse (listes 6 et 7) ; éteints, tout est comme avant. */
export interface OptionsSynchro {
  /** 316 : fenêtre cachée, les relectures attendent le retour. */
  legere?: boolean
  /** 419 : un interrupteur changé relit les réglages. */
  reglages?: boolean
  /** 433 : après une veille ou une coupure, tout se remet à jour et le canal se rouvre. */
  reprise?: boolean
}

export function useSynchroInstantanee(actif: boolean, moi?: string, opts: OptionsSynchro = {}) {
  const qc = useQueryClient()
  const { legere = false, reglages = false, reprise = false } = opts
  // 433 : une coupure ou une longue veille rouvre le canal (le compteur relance l'effet).
  const [relance, setRelance] = useState(0)
  useEffect(() => {
    if (!actif || !reprise) return
    let cacheeDepuis = 0
    const revenir = () => {
      void qc.invalidateQueries()
      setRelance((n) => n + 1)
    }
    const visibilite = () => {
      if (document.visibilityState === 'hidden') { cacheeDepuis = Date.now(); return }
      if (cacheeDepuis && Date.now() - cacheeDepuis > 30_000) revenir()
      cacheeDepuis = 0
    }
    window.addEventListener('online', revenir)
    document.addEventListener('visibilitychange', visibilite)
    return () => {
      window.removeEventListener('online', revenir)
      document.removeEventListener('visibilitychange', visibilite)
    }
  }, [actif, reprise, qc])

  useEffect(() => {
    if (!actif) return
    const tables = reglages ? { ...A_RELIRE, parametres_programme: /options-programme/ } : A_RELIRE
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
      // 316 : fenêtre cachée, on attend le retour ; la synchro reste ouverte.
      if (legere && document.visibilityState === 'hidden') return
      const motifs = (lot: Set<string>) => {
        const m = [...lot].map((t) => tables[t]).filter(Boolean)
        lot.clear()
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
        if (!tables[t]) return
        const auteur = (payload as { u?: string | null })?.u
        if (moi && auteur === moi) miennes.add(t); else autres.add(t)
        if (!minuteur) minuteur = setTimeout(relire, 1_000)
      })
    void supabase.realtime.setAuth().then(() => canal.subscribe())
    // 316 : au retour sur la fenêtre, ce qui a changé entre-temps se relit d'un coup.
    const auRetour = () => {
      if (document.visibilityState === 'visible' && (autres.size || miennes.size) && !minuteur) relire()
    }
    if (legere) document.addEventListener('visibilitychange', auRetour)
    return () => {
      if (minuteur) clearTimeout(minuteur)
      if (legere) document.removeEventListener('visibilitychange', auRetour)
      void supabase.removeChannel(canal)
    }
  }, [actif, moi, qc, legere, reglages, relance])
}
