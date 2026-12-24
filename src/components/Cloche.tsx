import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useOption } from '../lib/options'
import { useAuth } from '../contexts/AuthContext'
import { formatDateFr } from '../lib/dates'

/**
 * LA CLOCHE (option « Alertes automatiques »).
 *
 * Ce qui demande qu'on s'en occupe, sans aller le chercher : un site
 * resté sans pointage, une C.I.N. ou un contrat qui expire dans le
 * mois, une demande qui attend depuis deux jours. La base fait le tour
 * à la lecture — chaque matin, à la première ouverture, et toutes les
 * dix minutes ensuite. Rien de planifié à oublier.
 *
 * Elle ne fait que montrer. Un clic mène à l'écran où l'on agit.
 */
export interface Alerte {
  genre: 'site_sans_pointage' | 'cin' | 'contrat' | 'demande' | 'fin_marche'
  titre: string
  detail: string
  lien: string
  ref_id: string | null
  quand: string | null
}

const GROUPES: { genre: Alerte['genre']; titre: string }[] = [
  { genre: 'site_sans_pointage', titre: 'Sites sans pointage' },
  { genre: 'cin', titre: 'C.I.N. qui expirent' },
  { genre: 'contrat', titre: 'Contrats qui finissent' },
  { genre: 'demande', titre: 'Demandes en attente' },
  // BLOC 119 — la fin des marchés (option), 60 jours avant.
  { genre: 'fin_marche', titre: 'Marchés qui finissent' },
]

/** Les alertes du jour (option allumée, comptes du bureau) : la cloche et l'assistant lisent les mêmes. */
export function useAlertesDuJour(companyId: string | undefined) {
  const actif = useOption('opt_alertes')
  const { profile } = useAuth()
  const bureau = ['validator', 'admin', 'rh', 'paie', 'owner', 'dev']
    .includes(String(profile?.role ?? ''))
  const alertes = useQuery({
    queryKey: ['alertes-du-jour', companyId],
    enabled: actif && bureau && Boolean(companyId),
    refetchInterval: 10 * 60_000,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('alertes_du_jour', { p_company: companyId })
      if (error) throw error
      return (data ?? []) as Alerte[]
    },
  })
  return { alertes, visible: actif && bureau && Boolean(companyId) }
}

export default function Cloche({ companyId, sombre = true }:
  { companyId: string | undefined; sombre?: boolean }) {
  const { alertes, visible } = useAlertesDuJour(companyId)
  const [ouvert, setOuvert] = useState(false)
  const versAssistant = useOption('opt_asst_cloche_assistant')
  const boite = useRef<HTMLDivElement>(null)
  const naviguer = useNavigate()

  useEffect(() => {
    if (!ouvert) return
    const dehors = (e: MouseEvent) => {
      if (!boite.current?.contains(e.target as Node)) setOuvert(false)
    }
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') setOuvert(false) }
    document.addEventListener('mousedown', dehors)
    document.addEventListener('keydown', touche)
    return () => {
      document.removeEventListener('mousedown', dehors)
      document.removeEventListener('keydown', touche)
    }
  }, [ouvert])

  if (!visible) return null
  const liste = alertes.data ?? []

  return (
    <div ref={boite} className="relative">
      <button
        onClick={() => { setOuvert((v) => !v); if (!ouvert) void alertes.refetch() }}
        title="Alertes"
        aria-label={`Alertes : ${liste.length}`}
        className={`relative flex h-9 w-9 items-center justify-center rounded-xl ${
          sombre ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
                 : 'text-slate-600 hover:bg-slate-100'}`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {liste.length > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {liste.length > 99 ? '99+' : liste.length}
          </span>
        )}
      </button>

      {ouvert && (
        <div className="fixed top-16 right-2 z-[70] max-h-[70vh] w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white text-left shadow-2xl md:top-auto md:right-auto md:bottom-4 md:left-64">
          <div className="sticky top-0 border-b border-slate-100 bg-white px-3 py-2">
            <p className="text-sm font-semibold text-slate-900">Alertes</p>
            <p className="text-[11px] text-slate-500">Vérifiées à l’ouverture, puis toutes les 10 minutes.</p>
          </div>
          {alertes.isLoading && <p className="px-3 py-3 text-sm text-slate-500">Vérification…</p>}
          {alertes.error && (
            <p className="px-3 py-3 text-sm text-red-700">{(alertes.error as Error).message}</p>
          )}
          {!alertes.isLoading && !alertes.error && liste.length === 0 && (
            <p className="px-3 py-4 text-sm text-slate-500">Rien à signaler.</p>
          )}
          {GROUPES.map((g) => {
            const dans = liste.filter((a) => a.genre === g.genre)
            if (dans.length === 0) return null
            return (
              <div key={g.genre} className="border-b border-slate-100 py-1 last:border-0">
                <p className="px-3 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {g.titre} ({dans.length})
                </p>
                <ul>
                  {dans.slice(0, 30).map((a, i) => (
                    <li key={`${a.ref_id ?? a.titre}-${a.quand ?? ''}-${i}`} className="flex items-center">
                      <button
                        onClick={() => { setOuvert(false); naviguer(`/c/${companyId}/${a.lien}`) }}
                        className="block w-full px-3 py-1.5 text-left hover:bg-slate-50"
                      >
                        <span className="block truncate text-sm font-medium text-slate-800">{a.titre}</span>
                        <span className="block text-xs text-slate-500">
                          {a.detail}
                          {a.genre === 'site_sans_pointage' && a.quand ? ` (${formatDateFr(a.quand)})` : ''}
                        </span>
                      </button>
                      {/* IDÉE 174 de l'assistant : l'alerte expliquée, avec la correction. */}
                      {versAssistant && (
                        <button type="button" data-testid="cloche-demander" title="Demander à l’assistant"
                          onClick={() => { setOuvert(false); window.dispatchEvent(new CustomEvent('assistant:demander', { detail: { texte: questionAlerte(a) } })) }}
                          className="mr-2 flex-none rounded-full border border-emerald-300 px-2 py-0.5 text-[11px] text-emerald-700 hover:bg-emerald-50">
                          Demander
                        </button>
                      )}
                    </li>
                  ))}
                  {dans.length > 30 && (
                    <li className="px-3 py-1 text-xs text-slate-400">… et {dans.length - 30} autre(s).</li>
                  )}
                </ul>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** IDÉE 174 : la question posée à l'assistant pour une alerte de la cloche. */
function questionAlerte(a: Alerte): string {
  switch (a.genre) {
    case 'site_sans_pointage': return `Pourquoi le site ${a.titre} est rouge ?`
    case 'cin': return `Pourquoi la fiche de ${a.titre} est orange ?`
    case 'contrat': return `Parle-moi de ${a.titre}`
    case 'fin_marche': return `fin du marché de ${a.titre}`
    default: return 'Demandes en attente'
  }
}
