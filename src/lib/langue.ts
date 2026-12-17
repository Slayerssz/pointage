import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { mot, langueDuPoste, poserLangueDuPoste, type Langue } from './mots'
import { appliquerReglages, CLE, lireReglages } from './reglagesPoste'

export { mot, langueDuPoste, poserLangueDuPoste } from './mots'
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
  /* LA LANGUE DU COMPTE COMMANDE TOUT, mise en page comprise.
     Il y avait DEUX interrupteurs pour une seule chose : les mots
     venaient du compte, le sens de lecture venait du poste. Le
     superviseur qui mettait SON COMPTE en arabe obtenait donc des mots
     arabes dans une page qui se lisait toujours de gauche à droite —
     menu du mauvais côté, textes collés au mauvais bord — et il lui
     fallait deviner qu'un second réglage existait ailleurs.
     Le compte reprend donc la main sur le poste, et la langue du
     poste n'est plus qu'un souvenir pour l'écran de connexion. */
  useEffect(() => {
    if (!langue) return
    poserLangueDuPoste(langue)
    const r = lireReglages()
    if (r.langue !== langue) {
      localStorage.setItem(CLE, JSON.stringify({ ...r, langue }))
      appliquerReglages({ ...r, langue })
      window.dispatchEvent(new Event('reglages-changes'))
    }
  }, [langue])
  const t = (cle: string) => mot(cle, l)
  t.langue = l
  t.rtl = l === 'ar'
  return t
}

/** Les mots de la page de connexion, avant toute session. */
export function useMotsDuPoste() {
  const [l, poser] = useState<Langue>(() => langueDuPoste())
  const t = (cle: string) => mot(cle, l)
  t.langue = l
  t.rtl = l === 'ar'
  t.basculer = () => {
    const autre: Langue = l === 'ar' ? 'fr' : 'ar'
    poserLangueDuPoste(autre)
    poser(autre)
  }
  return t
}
