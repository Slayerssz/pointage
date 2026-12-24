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
  // NOTIFICATION (option, liste 4) : la même lecture, et une notification
  // de l'ordinateur quand le nombre monte, même Pointage en arrière-plan.
  const notifier = useOption('opt_notification_fiche')
  const { profile } = useAuth()
  const bureau = ['validator', 'admin'].includes(String(profile?.role ?? ''))
  useEffect(() => {
    if (!notifier || !bureau || typeof Notification === 'undefined') return
    if (Notification.permission !== 'default') return
    // Le navigateur ne pose la question qu'après un geste : le premier clic.
    const demander = () => { void Notification.requestPermission() }
    document.addEventListener('click', demander, { once: true })
    return () => document.removeEventListener('click', demander)
  }, [notifier, bureau])
  const lecture = useQuery({
    queryKey: ['fiches-soumises', companyId],
    enabled: (actif || notifier) && bureau && Boolean(companyId),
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
    if (avant.current != null && n > avant.current) {
      if (actif) jouerSon()
      if (notifier) notifierFiche(n - avant.current)
    }
    avant.current = n
  }, [n, actif, notifier])
  return actif && bureau ? (n ?? 0) : 0
}

function notifierFiche(combien: number) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    new Notification('Pointage', {
      body: combien > 1 ? `${combien} nouvelles fiches de superviseurs à vérifier.`
        : 'Une nouvelle fiche de superviseur à vérifier.',
      tag: 'fiche-superviseur',
    })
  } catch { /* pas de notification possible : tant pis */ }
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
