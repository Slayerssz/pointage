import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useSites } from '../lib/queries'
import { formatDateFr, todayIso } from '../lib/dates'
import { messageErreur } from '../lib/erreurBase'
import { useAuth } from '../contexts/AuthContext'
import { estAdministrateur } from '../lib/roles'
import { DateInputFr, ErrorNote } from './ui'
import type { Employee } from '../lib/types'

interface Lien { sens: 'vers' | 'depuis'; autre_employee: string; autre_societe: string; societe: string; date_effet: string }

/**
 * LE TRANSFERT ENTRE SOCIÉTÉS (option, liste 5).
 *
 * Rien des mois passés ne bouge : pointages, paies et bulletins restent
 * dans l'ancienne société, là où ils ont été faits. On recrée la fiche
 * dans la nouvelle (l'identité est recopiée), on relie les deux dans les
 * deux sens, et l'ancienne sort la veille du transfert, comme une sortie
 * ordinaire.
 */
export default function TransfertSociete({ employee, onFait }: {
  employee: Employee
  /** Le transfert fait, la fiche ouverte se ferme : elle n'a plus la date de sortie à jour. */
  onFait?: () => void
}) {
  const qc = useQueryClient()
  const { profile } = useAuth()
  const admin = estAdministrateur(profile?.role)
  const [ouvert, setOuvert] = useState(false)
  const [societe, setSociete] = useState('')
  const [site, setSite] = useState('')
  const [date, setDate] = useState(todayIso())
  const [sortie, setSortie] = useState(true)
  const liens = useQuery({
    queryKey: ['transferts-employe', employee.id],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('transferts_de_employe', { p_employee: employee.id })
      if (error) return [] as Lien[]
      return (data ?? []) as Lien[]
    },
  })
  const societes = useQuery({
    queryKey: ['companies'],
    enabled: ouvert,
    queryFn: async () => {
      const { data, error } = await supabase.from('companies').select('id, name').order('name')
      if (error) throw error
      return data as { id: string; name: string }[]
    },
  })
  const { data: sites } = useSites(societe || undefined)
  const transferer = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('transferer_employe', {
        p_employee: employee.id, p_societe: societe, p_site: site, p_date: date, p_sortie: sortie })
      if (error) throw error
      return data as string
    },
    onSuccess: () => {
      setOuvert(false)
      for (const cle of ['transferts-employe', 'employees', 'employees-list', 'employees-actifs', 'employees-sortis']) {
        qc.invalidateQueries({ queryKey: [cle] })
      }
      onFait?.()
    },
  })
  const dejaParti = (liens.data ?? []).some((l) => l.sens === 'vers')
  if (!admin && (liens.data ?? []).length === 0) return null
  return (
    <div data-testid="transfert-societe" className="mb-3 space-y-2">
      {(liens.data ?? []).map((l) => (
        <p key={l.autre_employee} className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
          <span>
            {l.sens === 'vers' ? 'Transféré vers' : 'Transféré depuis'} <strong>{l.societe}</strong> le {formatDateFr(l.date_effet)}
          </span>
          <Link to={`/c/${l.autre_societe}/employes?agent=${l.autre_employee}`}
            className="font-semibold underline decoration-dotted">
            Ouvrir l’autre fiche
          </Link>
        </p>
      ))}
      {admin && !dejaParti && !ouvert && (
        <div className="flex justify-end">
          <button type="button" onClick={() => setOuvert(true)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            Transférer vers une autre société
          </button>
        </div>
      )}
      {ouvert && (
        <form className="rounded-xl border border-slate-200 bg-slate-50 p-3"
          onSubmit={(e) => { e.preventDefault(); if (societe && site && date) transferer.mutate() }}>
          <p className="text-sm font-semibold text-slate-900">Transférer {employee.nom_prenom}</p>
          <p className="mb-2 text-xs text-slate-500">
            Une nouvelle fiche est créée dans l’autre société avec son identité. Ses mois passés restent ici.
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            <select value={societe} onChange={(e) => { setSociete(e.target.value); setSite('') }} required
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">Société…</option>
              {(societes.data ?? []).filter((c) => c.id !== employee.company_id)
                .map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={site} onChange={(e) => setSite(e.target.value)} required disabled={!societe}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50">
              <option value="">Site…</option>
              {(sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <DateInputFr value={date} onChange={setDate} />
          </div>
          <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={sortie} onChange={(e) => setSortie(e.target.checked)} className="size-4" />
            Sortie de cette société la veille ({date ? formatDateFr(addJours(date, -1)) : '—'})
          </label>
          {transferer.error && <div className="mt-2"><ErrorNote>{messageErreur(transferer.error as Error)}</ErrorNote></div>}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setOuvert(false)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700">Annuler</button>
            <button type="submit" disabled={!societe || !site || !date || transferer.isPending}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
              {transferer.isPending ? 'Transfert…' : 'Transférer'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

function addJours(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
