import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { formatDateFr } from '../lib/dates'
import { typeNoteDe } from '../lib/typesNote'

interface NoteAgent {
  id: string
  titre: string | null
  texte: string
  type: string | null
  cree_le: string
  date_effet: string | null
}

/**
 * LES NOTES D'UN AGENT, DANS SA FICHE (liste 8, idée 487).
 *
 * Celles qui le nomment (son nom choisi dans la note, ou écrit avec #).
 * Chacun n'en lit que ce qu'il lit déjà dans l'écran des notes : les
 * siennes, ou toutes pour l'administrateur. La base en décide.
 */
export default function NotesAgent({ employeeId }: { employeeId: string }) {
  const [ouvert, setOuvert] = useState(true)
  const notes = useQuery({
    queryKey: ['notes-agent', employeeId],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from('notes')
        .select('id, titre, texte, type, cree_le, date_effet')
        .eq('employee_id', employeeId)
        .order('cree_le', { ascending: false })
        .limit(20)
      if (error) return [] as NoteAgent[]
      return (data ?? []) as NoteAgent[]
    },
  })
  const liste = notes.data ?? []
  if (liste.length === 0) return null
  return (
    <section data-testid="notes-agent" className="mb-5 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
      <button type="button" onClick={() => setOuvert((v) => !v)}
        className="flex w-full items-center justify-between text-left text-sm font-semibold text-amber-900">
        <span>Notes sur cet agent ({liste.length})</span>
        <span className="text-xs font-medium text-amber-700">{ouvert ? 'Replier' : 'Voir'}</span>
      </button>
      {ouvert && (
        <ul className="mt-2 space-y-1.5">
          {liste.map((n) => {
            const t = typeNoteDe(n.type)
            return (
              <li key={n.id} className="rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-700">
                <span className="font-medium text-slate-500">{formatDateFr(n.cree_le.slice(0, 10))}</span>
                {t && <span className={`ml-2 rounded px-1.5 py-0.5 font-semibold ${t.couleur}`}>{t.libelle}</span>}
                {n.titre && <span className="ml-2 font-semibold text-slate-900">{n.titre}</span>}
                {n.texte.trim() && <span className="mt-0.5 block whitespace-pre-wrap">{n.texte}</span>}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/**
 * LES NOTES DU SITE, EN HAUT DE LA GRILLE (liste 8, idée 545).
 *
 * Celles qui nomment un agent de la grille, ou qui citent le site dans
 * leur titre ou leur texte. Une petite icône, et la liste en un clic.
 */
export function NotesSite({ titre, agents }: { titre: string; agents: string[] }) {
  const [ouvert, setOuvert] = useState(false)
  const ids = [...agents].sort().slice(0, 300)
  const nom = titre.replaceAll(',', ' ').replaceAll('(', ' ').replaceAll(')', ' ').replaceAll('%', ' ').trim()
  const notes = useQuery({
    queryKey: ['notes-site', nom, ids.join(',')],
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const clauses = [`titre.ilike.%${nom}%`, `texte.ilike.%${nom}%`]
      if (ids.length) clauses.push(`employee_id.in.(${ids.join(',')})`)
      const { data, error } = await supabase.from('notes')
        .select('id, titre, texte, type, cree_le, date_effet')
        .or(clauses.join(','))
        .order('cree_le', { ascending: false })
        .limit(30)
      if (error) return [] as NoteAgent[]
      return (data ?? []) as NoteAgent[]
    },
  })
  const liste = notes.data ?? []
  if (liste.length === 0) return null
  return (
    <div className="relative">
      <button type="button" data-testid="notes-site" onClick={() => setOuvert((v) => !v)}
        title="Les notes sur ce site et ses agents"
        className="flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100">
        <span aria-hidden>📝</span> Notes ({liste.length})
      </button>
      {ouvert && (
        <div className="absolute left-0 top-full z-30 mt-1 max-h-80 w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <ul className="space-y-1.5">
            {liste.map((n) => {
              const t = typeNoteDe(n.type)
              return (
                <li key={n.id} className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                  <span className="font-medium text-slate-500">{formatDateFr(n.cree_le.slice(0, 10))}</span>
                  {t && <span className={`ml-2 rounded px-1.5 py-0.5 font-semibold ${t.couleur}`}>{t.libelle}</span>}
                  {n.titre && <span className="ml-2 font-semibold text-slate-900">{n.titre}</span>}
                  {n.texte.trim() && <span className="mt-0.5 block whitespace-pre-wrap">{n.texte.slice(0, 300)}</span>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
