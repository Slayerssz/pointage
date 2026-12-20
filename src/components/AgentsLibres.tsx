import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { messageErreur } from '../lib/erreurBase'
import { useMots } from '../lib/langue'

/**
 * LES AGENTS LIBRES POUR REMPLACER UN ABSENT (option).
 *
 * Ceux qui sont en poste ce jour-là sans journée travaillée — au repos,
 * ou pas encore pointés — du même site d'abord, puis du même site
 * principal, puis de la même ville. Une liste pour décrocher le
 * téléphone : rien ne s'écrit d'ici. Celui qui vient se pointe ensuite
 * comme d'habitude.
 */
interface AgentLibre {
  employee_id: string
  nom_prenom: string
  site: string
  ville: string | null
  telephone: string | null
  etat: string
  proximite: number
}

const PROCHE = ['', 'memeSite', 'memePrincipal', 'memeVille']
const ETAT: Record<string, string> = { 'au repos': 'auRepos', 'pas encore pointé': 'pasEncorePointe' }

export default function AgentsLibres({ employeeId, jour, compact = false }:
  { employeeId: string; jour: string; compact?: boolean }) {
  const t = useMots()
  const { data, isLoading, error } = useQuery({
    queryKey: ['agents-libres', employeeId, jour],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('agents_libres', {
        p_employee: employeeId, p_jour: jour,
      })
      if (error) throw error
      return (data ?? []) as AgentLibre[]
    },
  })

  if (isLoading) return <p className="text-xs text-slate-500">{t('agentsLibresRecherche')}</p>
  if (error) return <p className="text-xs text-red-700">{messageErreur(error as Error)}</p>
  if (!data || data.length === 0) {
    return <p className="text-xs text-slate-500">{t('agentsLibresAucun')}</p>
  }
  return (
    <ul className={`divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white ${
      compact ? 'max-h-48 overflow-y-auto' : ''}`}>
      {data.map((a) => (
        <li key={a.employee_id} className="flex items-center gap-2 px-3 py-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-slate-900">{a.nom_prenom}</span>
            <span className="block truncate text-xs text-slate-500">
              {a.site} · {PROCHE[a.proximite] ? t(PROCHE[a.proximite]) : ''} · {ETAT[a.etat] ? t(ETAT[a.etat]) : a.etat}
            </span>
          </span>
          {a.telephone && (
            <a href={`tel:${a.telephone.replace(/\s+/g, '')}`}
               className="shrink-0 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800">
              {t('appeler')}
            </a>
          )}
        </li>
      ))}
    </ul>
  )
}
