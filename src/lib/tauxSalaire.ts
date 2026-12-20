import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { useBaremeIgr } from './bulletin'
import type { TauxBrutNet } from './brutNet'

/** Les taux de la société qui font passer du brut au net, et l'heure. */
export interface TauxSociete extends TauxBrutNet {
  smig_horaire: number
  plafond_heures: number
  majoration_heures_sup: number
  majoration_sup_active: boolean
  majoration_sup_mode: 'pourcent' | 'dirhams'
  /** L'I.R. est-il retenu ? (Paramètres de paie, éteint par défaut) */
  ir_actif: boolean
}


export function useTauxSalaire(companyId: string | undefined) {
  const bareme = useBaremeIgr()
  const parametres = useQuery({
    queryKey: ['taux-brut-net', companyId],
    enabled: Boolean(companyId),
    queryFn: async () => {
      // « * » : une base qui n'a pas une colonne récente ne fait pas
      // tomber tout l'écran.
      const { data, error } = await supabase
        .from('parametres_paie').select('*').eq('company_id', companyId).maybeSingle()
      if (error) throw error
      return (data ?? {}) as Record<string, unknown>
    },
  })
  return useMemo((): TauxSociete | null => {
    if (!parametres.data) return null
    const p = parametres.data
    const n = (v: unknown, d: number) => (v == null || v === '' ? d : Number(v))
    return {
      taux_cnss: n(p.taux_cnss, 4.48),
      taux_amo: n(p.taux_amo, 2.26),
      plafond_cnss: p.plafond_cnss == null ? null : Number(p.plafond_cnss),
      seuil_igr: n(p.seuil_igr, 6000),
      // I.R. à l'arrêt (BLOC 105, éteint par défaut) : pas de barème,
      // donc pas d'I.R. Une base sans la colonne compte comme « à l'arrêt ».
      ir_actif: p.ir_actif === true,
      bareme: (p.ir_actif === true ? (bareme.data ?? []) : []).map((t) => ({
        salaire_min: Number(t.salaire_min),
        salaire_max: t.salaire_max == null ? null : Number(t.salaire_max),
        taux: Number(t.taux),
        somme_a_deduire: Number(t.somme_a_deduire),
      })),
      frais_pro_taux: n(p.ir_frais_pro_taux, 45),
      frais_pro_plafond_annuel: n(p.ir_frais_pro_plafond_annuel, 35000),
      deduction_personne: n(p.ir_deduction_personne, 700),
      deduction_plafond: n(p.ir_deduction_plafond, 4200),
      smig_horaire: n(p.smig_horaire, 17.92),
      plafond_heures: n(p.plafond_heures, 191),
      majoration_heures_sup: n(p.majoration_heures_sup, 0),
      majoration_sup_active: p.majoration_sup_active !== false,
      majoration_sup_mode: p.majoration_sup_mode === 'dirhams' ? 'dirhams' : 'pourcent',
    }
  }, [parametres.data, bareme.data])
}

