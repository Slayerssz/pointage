import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'

/**
 * LES OPTIONS DE CONFORT (BLOC 104).
 *
 * Douze interrupteurs, réglés par l'administrateur dans Paramètres >
 * Paramètres Programme. Éteinte, une option ne montre RIEN : l'écran
 * est celui d'avant, au bouton près. C'est la seule règle de ce
 * fichier, et chaque écran la suit en demandant « est-elle allumée ? »
 * avant de dessiner quoi que ce soit de neuf.
 *
 * TANT QUE LE BLOC N'EST PAS LANCÉ, la base ne connaît pas la fonction :
 * on lit alors « tout éteint », et le logiciel marche comme avant.
 */
export type CleOption =
  | 'opt_impression_periode'
  | 'opt_resume_cloture'
  | 'opt_alertes'
  | 'opt_cin_validite'
  | 'opt_journal_admin'
  | 'opt_pointage_position'
  | 'opt_remplacement_absent'
  | 'opt_pointage_hors_ligne'
  | 'opt_sauvegarde_mois'
  | 'opt_fiche_historique'
  | 'opt_recherche_rapide'
  | 'opt_annuler_pointage'

export const CLE_OPTIONS = ['options-programme'] as const

export function useOptions() {
  return useQuery({
    queryKey: CLE_OPTIONS,
    // Une option qu'on vient d'allumer doit se voir au prochain écran,
    // sans recharger la page : on relit souvent, c'est un petit objet.
    staleTime: 15_000,
    retry: false,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase.rpc('options_programme')
      if (error) return {}
      return (data ?? {}) as Record<string, string>
    },
  })
}

/** Vrai seulement si l'option est allumée. En doute : éteinte. */
export function useOption(cle: CleOption): boolean {
  const { data } = useOptions()
  return data?.[cle] === 'oui'
}

/** Une valeur réglée (la distance du pointage avec position). */
export function useValeurOption(cle: string, defaut: string): string {
  const { data } = useOptions()
  return data?.[cle] ?? defaut
}
