import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { formatDateFr } from '../lib/dates'
import { messageErreur } from '../lib/erreurBase'
import { ouvrirPiece } from '../lib/piecesNotes'
import { ErrorNote } from './ui'

export interface Candidat {
  id: string; nom_prenom: string; telephone: string | null; cin: string | null; note: string | null
  photo_path: string | null; site_id: string | null; site: string | null; propose_par_nom: string | null
  propose_le: string; statut: string; motif_refus: string | null
}

/** Les candidats d'une société, tels que le bureau les voit. */
export function useCandidats(companyId: string | undefined, actif: boolean) {
  return useQuery({
    queryKey: ['candidats-societe', companyId],
    enabled: actif && Boolean(companyId),
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('candidats_societe', { p_company: companyId })
      if (error) throw error
      return (data ?? []) as Candidat[]
    },
  })
}

/**
 * LES CANDIDATS PROPOSÉS DEPUIS LE TERRAIN (option, liste 5).
 *
 * Accepter ouvre « Ajouter un employé » déjà rempli : la fiche n'existe
 * qu'une fois que le bureau l'a vérifiée et enregistrée. Refuser demande
 * un motif, que le superviseur lira sur son téléphone.
 */
export default function CandidatsBureau({ companyId }: { companyId: string }) {
  const qc = useQueryClient()
  const naviguer = useNavigate()
  const candidats = useCandidats(companyId, true)
  const [refusDe, setRefusDe] = useState<string | null>(null)
  const [motif, setMotif] = useState('')
  const traiter = useMutation({
    mutationFn: async (v: { id: string; accepte: boolean; motif?: string }) => {
      const { error } = await supabase.rpc('traiter_candidat', { p_id: v.id, p_accepte: v.accepte, p_motif: v.motif ?? null })
      if (error) throw error
      return v
    },
    onSuccess: (v) => {
      qc.invalidateQueries({ queryKey: ['candidats-societe'] })
      qc.invalidateQueries({ queryKey: ['cloche-extras'] })
      setRefusDe(null); setMotif('')
      if (v.accepte) naviguer(`/c/${companyId}/employes?candidat=${v.id}`)
    },
  })
  const liste = candidats.data ?? []
  if (liste.length === 0) return null
  return (
    <section data-testid="candidats-bureau" className="mb-5 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">Candidats proposés par les superviseurs</h2>
      <p className="mb-3 text-xs text-slate-500">
        Accepter ouvre la fiche « Ajouter un employé » déjà remplie : rien n’est créé tant que vous ne l’enregistrez pas.
      </p>
      {traiter.error && <div className="mb-2"><ErrorNote>{messageErreur(traiter.error as Error)}</ErrorNote></div>}
      <ul className="divide-y divide-slate-100">
        {liste.map((c) => (
          <li key={c.id} className="py-2.5">
            <div className="flex flex-wrap items-start gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-900">{c.nom_prenom}</span>
                <span className="block text-xs text-slate-500">
                  {[c.telephone, c.cin ? `C.I.N. ${c.cin}` : null, c.site].filter(Boolean).join(' · ')}
                </span>
                <span className="block text-xs text-slate-400">
                  Proposé par {c.propose_par_nom ?? 'un superviseur'} le {formatDateFr(c.propose_le.slice(0, 10))}
                </span>
                {c.note && <span className="mt-0.5 block text-xs text-slate-600">« {c.note} »</span>}
                {c.statut === 'refusee' && c.motif_refus && (
                  <span className="mt-0.5 block text-xs text-red-700">Refusé : {c.motif_refus}</span>
                )}
              </span>
              {c.photo_path && (
                <button type="button" onClick={() => void ouvrirPiece(c.photo_path!).catch(() => { /* lien expiré */ })}
                  className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50">
                  Photo
                </button>
              )}
              {c.statut === 'en_attente' ? (
                <span className="flex shrink-0 gap-2">
                  <button type="button" onClick={() => traiter.mutate({ id: c.id, accepte: true })} disabled={traiter.isPending}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                    Accepter
                  </button>
                  <button type="button" onClick={() => { setRefusDe(c.id); setMotif('') }}
                    className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50">
                    Refuser
                  </button>
                </span>
              ) : (
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  c.statut === 'acceptee' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                  {c.statut === 'acceptee' ? 'Accepté' : 'Refusé'}
                </span>
              )}
            </div>
            {refusDe === c.id && (
              <form className="mt-2 flex gap-2" onSubmit={(e) => {
                e.preventDefault(); traiter.mutate({ id: c.id, accepte: false, motif })
              }}>
                <input autoFocus value={motif} onChange={(e) => setMotif(e.target.value)} required
                  placeholder="Motif du refus (le superviseur le lira)"
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                <button className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white">Refuser</button>
                <button type="button" onClick={() => setRefusDe(null)} className="px-2 text-xs text-slate-500">Annuler</button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
