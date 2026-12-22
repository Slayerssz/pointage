import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { useOption } from './options'
import { useAuth } from '../contexts/AuthContext'

/**
 * LE SON À L'ARRIVÉE D'UNE FICHE (option, BLOC 119).
 *
 * Au bureau, on relit toutes les 30 secondes le nombre de fiches du jour
 * soumises par les superviseurs et pas encore vérifiées. Ce nombre
 * s'affiche sur l'entrée « Espace superviseur » du menu ; quand il
 * monte, un petit son (deux notes douces) le signale. On ne fait que
 * lire : rien ne change dans les fiches.
 */
export function useFichesSoumises(companyId: string | undefined) {
  const actif = useOption('opt_son_fiche')
  const { profile } = useAuth()
  const bureau = ['validator', 'admin'].includes(String(profile?.role ?? ''))
  const lecture = useQuery({
    queryKey: ['fiches-soumises', companyId],
    enabled: actif && bureau && Boolean(companyId),
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
    retry: false,
    queryFn: async (): Promise<number> => {
      const { count, error } = await supabase.from('fiches_presence')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', companyId!).eq('statut', 'soumise')
      if (error) throw error
      return count ?? 0
    },
  })
  const n = lecture.data
  const avant = useRef<number | null>(null)
  useEffect(() => {
    if (n == null) return
    if (avant.current != null && n > avant.current) jouerSon()
    avant.current = n
  }, [n])
  return actif && bureau ? (n ?? 0) : 0
}

let contexte: AudioContext | null = null
export function jouerSon() {
  try {
    const Ctx = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    contexte ??= new Ctx()
    const t0 = contexte.currentTime
    for (const [i, freq] of [880, 1318.5].entries()) {
      const osc = contexte.createOscillator()
      const gain = contexte.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const debut = t0 + i * 0.16
      gain.gain.setValueAtTime(0.0001, debut)
      gain.gain.exponentialRampToValueAtTime(0.18, debut + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, debut + 0.35)
      osc.connect(gain).connect(contexte.destination)
      osc.start(debut)
      osc.stop(debut + 0.4)
    }
  } catch { /* pas de son possible : tant pis */ }
}
