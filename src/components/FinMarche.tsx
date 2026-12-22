import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useOption } from '../lib/options'
import { DateInputFr } from './ui'
import { isoDuJour } from '../lib/maroc'

/**
 * LA FIN DU MARCHÉ (option « Fin des marchés », BLOC 119).
 *
 * Un champ de date dans la fenêtre d'un site (annexe ou site principal).
 * La cloche prévient 60 jours avant. Le champ lit et écrit la date
 * lui-même : le reste de la fenêtre n'en dépend pas, et une base sans
 * le BLOC 119 cache simplement le champ.
 */
export function useFinMarche(genre: 'site' | 'principal', id: string | undefined) {
  const actif = useOption('opt_fin_marche')
  const lecture = useQuery({
    queryKey: ['fin-marche', genre, id],
    enabled: actif && Boolean(id),
    retry: false,
    queryFn: async (): Promise<string> => {
      const { data, error } = await supabase
        .from(genre === 'site' ? 'sites' : 'sites_principaux')
        .select('fin_marche').eq('id', id!).single()
      if (error) throw error
      return ((data as { fin_marche: string | null }).fin_marche) ?? ''
    },
  })
  return { actif: actif && !lecture.isError, valeur: lecture.data ?? '', pret: lecture.isSuccess || !id }
}

export function ChampFinMarche({
  genre, id, valeur, onChange, className,
}: {
  genre: 'site' | 'principal'
  id: string | undefined
  valeur: string
  onChange: (iso: string) => void
  className: string
}) {
  const lu = useFinMarche(genre, id)
  const [touche, setTouche] = useState(false)
  useEffect(() => { if (!touche && lu.valeur) onChange(lu.valeur) }, [lu.valeur, touche, onChange])
  if (!lu.actif) return null
  const jours = valeur ? Math.round((new Date(valeur + 'T12:00').getTime()
    - new Date(isoDuJour() + 'T12:00').getTime()) / 86_400_000) : null
  return (
    <div className="mb-3">
      <label className="mb-1 block text-sm font-medium text-slate-700">Fin du marché client</label>
      <DateInputFr value={valeur} onChange={(v) => { setTouche(true); onChange(v) }} className={className} />
      <p className={`mt-1 text-xs ${jours != null && jours <= 60 ? 'font-medium text-amber-700' : 'text-slate-500'}`}>
        {jours == null ? 'Vide : pas de date. Avec une date, la cloche prévient 60 jours avant.'
          : jours < 0 ? `Marché terminé depuis ${-jours} jour(s).`
          : jours <= 60 ? `Plus que ${jours} jour(s) : la cloche le signale.`
          : `Dans ${jours} jours. La cloche préviendra 60 jours avant.`}
      </p>
    </div>
  )
}

/** Enregistre la date si elle a changé (après l'enregistrement du site). */
export async function enregistrerFinMarche(
  genre: 'site' | 'principal', id: string, avant: string, apres: string,
  qc: ReturnType<typeof useQueryClient>,
) {
  if ((avant || '') === (apres || '')) return
  const { error } = await supabase.rpc('regler_fin_marche', {
    p_genre: genre, p_id: id, p_date: apres || null,
  })
  if (error) throw error
  qc.invalidateQueries({ queryKey: ['fin-marche', genre, id] })
  qc.invalidateQueries({ queryKey: ['alertes-du-jour'] })
}
