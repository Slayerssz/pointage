import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import { useOption } from './options'
import { useAuth } from '../contexts/AuthContext'

/**
 * LES SITES FAVORIS (option, BLOC 119).
 *
 * Chaque compte épingle les sites qu'il ouvre le plus (une étoile) ; ils
 * restent en haut de la liste du Pointage. Un favori peut être un site
 * principal ou une annexe. Chacun ne voit que les siens (la base y veille).
 */
export function useSitesFavoris() {
  const actif = useOption('opt_sites_favoris')
  const { profile } = useAuth()
  const qc = useQueryClient()
  const cle = ['sites-favoris', profile?.user_id]
  const lecture = useQuery({
    queryKey: cle,
    enabled: actif && Boolean(profile?.user_id),
    retry: false,
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await supabase.from('sites_favoris').select('site_id')
      if (error) throw error
      return new Set((data ?? []).map((r: { site_id: string }) => r.site_id))
    },
  })
  const basculer = useMutation({
    mutationFn: async (id: string) => {
      const deja = lecture.data?.has(id)
      const { error } = deja
        ? await supabase.from('sites_favoris').delete().eq('site_id', id)
        : await supabase.from('sites_favoris').insert({ site_id: id })
      if (error) throw error
    },
    onMutate: async (id: string) => {
      const avant = qc.getQueryData<Set<string>>(cle)
      const apres = new Set(avant ?? [])
      if (apres.has(id)) apres.delete(id); else apres.add(id)
      qc.setQueryData(cle, apres)
      return { avant }
    },
    onError: (_e, _id, ctx) => { if (ctx?.avant) qc.setQueryData(cle, ctx.avant) },
    onSettled: () => qc.invalidateQueries({ queryKey: cle }),
  })
  const pret = actif && !lecture.isError
  return {
    actif: pret,
    favoris: lecture.data ?? new Set<string>(),
    basculer: (id: string) => basculer.mutate(id),
  }
}

export function Etoile({ allumee, onClick, titre }: { allumee: boolean; onClick: () => void; titre?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick() }}
      title={titre ?? (allumee ? 'Retirer des favoris' : 'Épingler en haut de la liste')}
      aria-pressed={allumee}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition hover:bg-amber-50 ${
        allumee ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'}`}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill={allumee ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8">
        <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z" strokeLinejoin="round" />
      </svg>
    </button>
  )
}
