import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { supabase } from './supabase'
import { mot, type Langue } from './mots'

export { mot } from './mots'
export type { Langue } from './mots'

/**
 * LA LANGUE, CÔTÉ ÉCRAN.
 *
 * Le dictionnaire vit à part, dans « mots.ts », et n'importe rien :
 * on peut l'éprouver sans navigateur ni base, et c'est ainsi qu'on
 * trouve les traductions oubliées.
 */
/** Sa langue, telle qu'elle est enregistrée sur son compte. */
export function useMaLangue() {
  return useQuery({
    queryKey: ['ma-langue'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('ma_langue')
      if (error) throw error
      return ((data as string) === 'ar' ? 'ar' : 'fr') as Langue
    },
    // La langue ne change pas trois fois par heure : on la garde.
    staleTime: 5 * 60 * 1000,
  })
}

export function useChoisirLangue() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (langue: Langue) => {
      const { error } = await supabase.rpc('choisir_ma_langue', { p_langue: langue })
      if (error) throw error
      return langue
    },
    /* LE CHANGEMENT EST IMMÉDIAT, et il ne vide pas le cache : une
       saisie en cours ne doit pas disparaître parce qu'on a touché la
       langue. On remplace la valeur, le reste ne bouge pas. */
    onSuccess: (langue) => { qc.setQueryData(['ma-langue'], langue) },
  })
}

/** Le raccourci des écrans : `const t = useMots()` puis `t('accueil')`. */
export function useMots() {
  const { data: langue } = useMaLangue()
  const l: Langue = langue ?? 'fr'
  const t = (cle: string) => mot(cle, l)
  t.langue = l
  t.rtl = l === 'ar'
  return t
}
