import { useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useOption } from '../lib/options'
import { useAuth } from '../contexts/AuthContext'
import { lireReglages, useReglages, type Reglages } from '../lib/reglages'

/** Ce qui suit le compte d'un PC à l'autre. Le reste reste au poste. */
const SUIVIS = ['theme', 'taille', 'densite', 'langue'] as const
type Suivis = Pick<Reglages, (typeof SUIVIS)[number]>
const extraire = (r: Reglages): Suivis => ({ theme: r.theme, taille: r.taille, densite: r.densite, langue: r.langue })

/**
 * LES RÉGLAGES QUI SUIVENT L'UTILISATEUR (option, liste 5).
 *
 * À l'ouverture, la langue, le fond et la taille du texte gardés sur le
 * compte reviennent sur ce PC ; ensuite, chaque changement fait ici est
 * gardé sur le compte, sans rien dire. Rien ne s'affiche.
 */
export default function ReglagesSuivent() {
  const actif = useOption('opt_reglages_utilisateur')
  const { profile } = useAuth()
  const [, poser] = useReglages()
  const pret = useRef<string | null>(null)

  useEffect(() => {
    if (!actif || !profile) return
    let fini = false
    pret.current = null
    void supabase.rpc('mes_reglages').then(({ data, error }) => {
      if (fini || error) return
      const garde = (data ?? null) as Partial<Suivis> | null
      if (garde && typeof garde === 'object') {
        const ici = extraire(lireReglages())
        const suite: Partial<Reglages> = {}
        for (const k of SUIVIS) if (garde[k] && garde[k] !== ici[k]) Object.assign(suite, { [k]: garde[k] })
        if (Object.keys(suite).length > 0) poser(suite)
      } else {
        void supabase.rpc('poser_mes_reglages', { p_reglages: extraire(lireReglages()) }).then(() => { /* rien */ })
      }
      pret.current = profile.user_id
    })
    return () => { fini = true }
  }, [actif, profile, poser])

  useEffect(() => {
    if (!actif || !profile) return
    let minuterie: number | undefined
    const garder = () => {
      if (pret.current !== profile.user_id) return
      window.clearTimeout(minuterie)
      minuterie = window.setTimeout(() => {
        void supabase.rpc('poser_mes_reglages', { p_reglages: extraire(lireReglages()) }).then(() => { /* rien */ })
      }, 800)
    }
    window.addEventListener('reglages-changes', garder)
    return () => { window.removeEventListener('reglages-changes', garder); window.clearTimeout(minuterie) }
  }, [actif, profile])

  return null
}
