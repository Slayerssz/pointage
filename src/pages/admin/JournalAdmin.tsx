import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useSites } from '../../lib/queries'
import { messageErreur } from '../../lib/erreurBase'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { DetailDuGeste, TEINTE, quand, type Ligne } from './JournalPage'

/**
 * LE JOURNAL DES MODIFICATIONS, POUR L'ADMINISTRATEUR (option).
 *
 * Qui a changé quoi, quand, l'ancienne et la nouvelle valeur : le
 * pointage, la paie, les paramètres. On cherche par agent (nom ou
 * C.I.N.), par site, et par date. La base fait la recherche : on ne
 * rapporte pas trois mois de journal pour n'en montrer qu'un jour.
 */
interface LigneAdmin extends Ligne {
  agent: string | null
  site: string | null
}

export default function JournalAdmin() {
  const { companyId } = useParams()
  const { data: sites } = useSites(companyId)
  const aujourdhui = new Date().toISOString().slice(0, 10)
  const [agent, setAgent] = useState('')
  const [site, setSite] = useState('')
  const [du, setDu] = useState('')
  const [au, setAu] = useState('')
  const [combien, setCombien] = useState(200)
  const [ouverte, setOuverte] = useState<LigneAdmin | null>(null)
  const [cherche, setCherche] = useState({ agent: '', site: '', du: '', au: '' })

  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: ['journal-admin', companyId, cherche, combien],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('journal_rechercher', {
        p_company: companyId ?? null,
        p_agent: cherche.agent || null,
        p_site: cherche.site || null,
        p_du: cherche.du || null,
        p_au: cherche.au || null,
        p_limite: combien,
      })
      if (error) throw error
      return (data ?? []) as LigneAdmin[]
    },
  })

  const filtre = Boolean(cherche.agent || cherche.site || cherche.du || cherche.au)

  return (
    <div className="mx-auto max-w-4xl">
      <form
        className="mb-3 flex flex-wrap items-end gap-2"
        onSubmit={(e) => { e.preventDefault(); setCombien(200); setCherche({ agent, site, du, au }) }}
      >
        <label className="text-xs text-slate-600">
          Agent
          <input value={agent} onChange={(e) => setAgent(e.target.value)} placeholder="Nom ou C.I.N."
                 className="mt-1 block w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </label>
        <label className="text-xs text-slate-600">
          Site
          <select value={site} onChange={(e) => setSite(e.target.value)}
                  className="mt-1 block w-48 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">Tous les sites</option>
            {(sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-600">
          Du
          <input type="date" value={du} max={aujourdhui} onChange={(e) => setDu(e.target.value)}
                 className="mt-1 block rounded-lg border border-slate-300 px-2 py-2 text-sm" />
        </label>
        <label className="text-xs text-slate-600">
          Au
          <input type="date" value={au} min={du || undefined} onChange={(e) => setAu(e.target.value)}
                 className="mt-1 block rounded-lg border border-slate-300 px-2 py-2 text-sm" />
        </label>
        <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">
          Chercher
        </button>
        {filtre && (
          <button type="button"
                  onClick={() => { setAgent(''); setSite(''); setDu(''); setAu('');
                                   setCherche({ agent: '', site: '', du: '', au: '' }) }}
                  className="text-sm font-medium text-slate-500 underline hover:text-slate-800">
            Tout afficher
          </button>
        )}
        <span className="ml-auto text-sm text-slate-500">
          {isFetching ? '…' : `${(data ?? []).length} ligne(s)`}
        </span>
      </form>

      {isLoading && <Spinner label="Lecture du journal…" />}
      {error && <ErrorNote>{messageErreur(error as Error)}</ErrorNote>}

      {data && data.length === 0 && (
        <EmptyState>{filtre ? 'Rien ne correspond à cette recherche.' : 'Le journal est encore vide.'}</EmptyState>
      )}

      {data && data.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {data.map((l) => (
            <li key={l.id} className="px-4 py-3 sm:flex sm:items-baseline sm:gap-x-2">
              <div className="flex items-baseline gap-2 sm:contents">
                <span className="text-xs text-slate-400 tabular-nums sm:w-36 sm:shrink-0">
                  {quand(l.fait_le)}
                </span>
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                  TEINTE[l.action] ?? 'bg-slate-100 text-slate-700'}`}>
                  {l.action}
                </span>
                <button onClick={() => setOuverte(l)}
                        className="ml-auto shrink-0 text-xs font-medium text-blue-700 underline hover:text-blue-900 sm:order-last sm:ml-0">
                  voir
                </button>
              </div>
              <span className="mt-1 block min-w-0 flex-1 text-sm text-slate-800 sm:mt-0">
                <strong className="font-semibold">{l.auteur ?? 'inconnu'}</strong> {l.resume}
                {l.site && <span className="text-xs text-slate-400"> · {l.site}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {data && data.length >= combien && (
        <div className="mt-3 text-center">
          <button onClick={() => setCombien((n) => n + 300)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Afficher plus
          </button>
        </div>
      )}

      {ouverte && (
        <DetailDuGeste ligne={ouverte} companyId={companyId} onClose={() => setOuverte(null)} />
      )}
    </div>
  )
}
