import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { formatDateFr } from '../lib/dates'
import { heureEnvoi } from '../lib/superviseur'
import { ErrorNote, Spinner } from './ui'

/**
 * LA CARTE DES FICHES DU JOUR (option, liste 5). Chaque site autonome, en
 * vert quand sa fiche est reçue (soumise ou validée), en rouge sinon. Ce
 * n'est pas une carte géographique : les sites n'ont pas de coordonnées.
 */
export function CarteFichesDuJour({ companyId, jour }: { companyId: string; jour: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['carte-fiches-jour', companyId, jour],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('tableau_superviseurs', { p_company: companyId, p_jour: jour })
      if (error) throw error
      return (data ?? []) as { site_id: string; site: string; superviseur_nom: string; statut: string; soumise_le: string | null }[]
    },
  })
  if (isLoading) return <Spinner label="Fiches du jour…" />
  if (error) return <ErrorNote>{(error as Error).message}</ErrorNote>
  const sites = [...(data ?? [])].sort((a, b) => a.site.localeCompare(b.site, 'fr'))
  if (sites.length === 0) return null
  const recues = sites.filter((s) => s.statut === 'soumise' || s.statut === 'verifiee').length
  return (
    <section data-testid="carte-fiches-jour" className="mb-5 rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Fiches du {formatDateFr(jour)}</h2>
        <p className="text-xs text-slate-500">
          <span className="font-semibold text-emerald-700">{recues} reçue(s)</span> ·{' '}
          <span className="font-semibold text-red-700">{sites.length - recues} manquante(s)</span>
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {sites.map((s) => {
          const recue = s.statut === 'soumise' || s.statut === 'verifiee'
          return (
            <li key={s.site_id} title={`${s.site} — ${s.superviseur_nom}`}
              className={`rounded-lg border px-2.5 py-2 ${recue
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-900'}`}>
              <span className="block truncate text-sm font-semibold">{s.site}</span>
              <span className="block truncate text-[11px] opacity-80">
                {recue && s.soumise_le ? `reçue à ${heureEnvoi(s.soumise_le)}` : 'pas encore reçue'} · {s.superviseur_nom}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** L'ARRIVÉE DES REMPLAÇANTS (option, liste 5) : ce que les superviseurs ont confirmé. */
export function ArriveesRemplacants({ companyId, jour }: { companyId: string; jour: string }) {
  const { data } = useQuery({
    queryKey: ['arrivees-remplacants-societe', companyId, jour],
    refetchInterval: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('arrivees_remplacants_jour', { p_company: companyId, p_site: null, p_jour: jour })
      if (error) return []
      return (data ?? []) as { site: string; agent: string; remplacant: string | null; arrive_le: string }[]
    },
  })
  if (!data || data.length === 0) return null
  return (
    <section data-testid="arrivees-remplacants" className="mb-5 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="mb-2 text-sm font-semibold text-slate-900">Remplaçants arrivés le {formatDateFr(jour)}</h2>
      <ul className="divide-y divide-slate-100 text-sm">
        {data.map((a, i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-3 py-1.5">
            <span className="font-semibold tabular-nums text-emerald-700">{heureEnvoi(a.arrive_le)}</span>
            <span className="text-slate-900">{a.remplacant ?? 'Remplaçant'}</span>
            <span className="text-slate-500">à la place de {a.agent} · {a.site}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** LES TÉLÉPHONES DES SUPERVISEURS (option, liste 5) : appareils, dernière connexion, version. */
export function TelephonesSuperviseurs() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['telephones-superviseurs'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('telephones_superviseurs')
      if (error) throw error
      return (data ?? []) as { compte: string; nom: string | null; navigateur: string | null; derniere_fois: string; version_app: string | null }[]
    },
  })
  return (
    <section data-testid="telephones-superviseurs" className="mt-6">
      <h2 className="mb-1 text-sm font-semibold text-slate-900">Téléphones des superviseurs</h2>
      <p className="mb-3 text-xs text-slate-500">
        Chaque appareil avec lequel un superviseur s’est connecté, et la version de l’appli qu’il a ouverte en dernier.
      </p>
      {isLoading && <Spinner label="Chargement…" />}
      {error && <ErrorNote>{(error as Error).message}</ErrorNote>}
      {data && data.length === 0 && <p className="text-sm text-slate-500">Aucun appareil pour l’instant.</p>}
      {data && data.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2 font-semibold">Superviseur</th>
                <th className="px-3 py-2 font-semibold">Appareil</th>
                <th className="px-3 py-2 font-semibold">Dernière connexion</th>
                <th className="px-3 py-2 font-semibold">Version</th>
              </tr>
            </thead>
            <tbody>
              {data.map((t, i) => (
                <tr key={i} className="border-b border-slate-100 last:border-0">
                  <td className="px-3 py-2 font-medium text-slate-900">{t.compte}</td>
                  <td className="px-3 py-2 text-slate-600">{[t.nom, t.navigateur].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="px-3 py-2 tabular-nums text-slate-600">
                    {formatDateFr(t.derniere_fois.slice(0, 10))} {heureEnvoi(t.derniere_fois)}
                  </td>
                  <td className="px-3 py-2">
                    {t.version_app
                      ? <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">{t.version_app}</span>
                      : <span className="text-xs text-slate-400">inconnue</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
