import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import type { Company } from '../lib/types'
import { EmptyState, Spinner } from '../components/ui'
import { useOption } from '../lib/options'

export default function CompanySelectPage() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  /* DERNIÈRE SOCIÉTÉ EN PREMIER (liste 8, idée 493) : retenue sur ce poste. */
  const optDerniere = useOption('opt_derniere_societe')
  const derniere = localStorage.getItem('derniere-societe')
  const ouvrir = (id: string) => { localStorage.setItem('derniere-societe', id); navigate(`/c/${id}`) }

  const { data: companies, isLoading } = useQuery({
    queryKey: ['companies'],
    // Les droits d'un compte changent pendant qu'il travaille : on
    // relit la liste en revenant sur l'écran plutôt que de montrer
    // celle d'il y a une heure.
    refetchOnWindowFocus: true,
    staleTime: 0,
    queryFn: async (): Promise<Company[]> => {
      // Chacun ne reçoit que les sociétés qui lui sont confiées : la
      // règle est tenue par la base (BLOC 59), et un compte sans liste
      // les voit toutes, comme avant.
      const { data, error } = await supabase.from('companies').select('id, name').order('name')
      if (error) throw error
      return data
    },
  })

  return (
    <div className="mx-auto min-h-screen max-w-2xl px-4 py-10">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Choisir une entreprise</h1>
          <p className="mt-1 text-sm text-slate-500">
            Connecté en tant que <span className="font-medium">{profile?.username}</span>
          </p>
        </div>
        <button
          onClick={signOut}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Déconnexion
        </button>
      </div>

      {isLoading && <Spinner label="Chargement des entreprises…" />}
      {companies && companies.length === 0 && (
        <EmptyState>
          Aucune entreprise ne vous est attribuée. Contactez l'administrateur.
        </EmptyState>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {[...(companies ?? [])]
          .sort((a, b) => (optDerniere ? Number(b.id === derniere) - Number(a.id === derniere) : 0))
          .map((c) => (
          <button
            key={c.id}
            onClick={() => ouvrir(c.id)}
            data-derniere={optDerniere && c.id === derniere ? 'oui' : undefined}
            className={`group rounded-2xl border p-5 text-left shadow-sm transition hover:border-emerald-400 hover:shadow-md ${
              optDerniere && c.id === derniere ? 'border-emerald-400 bg-emerald-50 ring-2 ring-emerald-200' : 'border-slate-200 bg-white'}`}
          >
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
                <path d="M3 21h18M5 21V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v14M9 9h2m2 0h2M9 13h2m2 0h2M9 17h2m2 0h2" />
              </svg>
            </div>
            <p className="font-semibold text-slate-900 group-hover:text-emerald-700">{c.name}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {optDerniere && c.id === derniere ? 'Ouverte la dernière fois · ' : ''}Accéder au tableau de bord →
            </p>
          </button>
        ))}
        {companies && companies.length > 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
                <path d="M12 5v14m-7-7h14" />
              </svg>
            </div>
            <p className="font-semibold text-slate-400">D'autres entreprises</p>
            <p className="mt-0.5 text-xs text-slate-400">Bientôt disponible</p>
          </div>
        )}
      </div>
    </div>
  )
}
