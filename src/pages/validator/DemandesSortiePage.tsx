import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { formatDateFr } from '../../lib/dates'
import { messageErreur } from '../../lib/erreurBase'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'

/**
 * CE QUE LES SUPERVISEURS DEMANDENT, ET QUE LE BUREAU TRANCHE.
 *
 * Un superviseur voit partir un agent avant le bureau : il est sur
 * place. Mais il ne décide pas d'une sortie — il la DEMANDE, avec le
 * nom de celui qui reprend le poste, parce que c'est la première
 * question qu'on lui poserait.
 *
 * Confirmer ici ne fait pas tout : cela ENREGISTRE la sortie, comme
 * depuis la fenêtre « Sorties » d'à côté. Le reçu signé, lui, se dépose
 * et se valide là-bas. Une demande venue d'un téléphone ne saute
 * aucune pièce.
 */
interface Demande {
  id: string
  company_id: string
  employee_id: string
  agent: string
  site: string
  date_sortie: string
  motif: string | null
  remplacant: string
  remplacant_genre: string
  statut: string
  demande_par: string
  demande_le: string
  motif_decision: string | null
  decide_le: string | null
}

const TEINTE: Record<string, string> = {
  en_attente: 'bg-amber-100 text-amber-800',
  confirmee: 'bg-emerald-100 text-emerald-800',
  refusee: 'bg-red-100 text-red-800',
}

const MOT: Record<string, string> = {
  en_attente: 'En attente',
  confirmee: 'Confirmée',
  refusee: 'Refusée',
}

export default function DemandesSortiePage() {
  const { companyId } = useParams()
  const qc = useQueryClient()
  const [ouverte, setOuverte] = useState<string | null>(null)
  const [refus, setRefus] = useState<string | null>(null)

  const liste = useQuery({
    queryKey: ['demandes-sortie', companyId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('demandes_sortie_en_attente', {
        p_company: companyId,
      })
      if (error) throw error
      return (data ?? []) as Demande[]
    },
  })

  const rafraichir = () => {
    qc.invalidateQueries({ queryKey: ['demandes-sortie', companyId] })
    qc.invalidateQueries({ queryKey: ['sorties'] })
    qc.invalidateQueries({ queryKey: ['employees'] })
  }

  const confirmer = useMutation({
    mutationFn: async (
      { id, montant, mode, motif }:
      { id: string; montant: number; mode: string; motif: string },
    ) => {
      const { error } = await supabase.rpc('confirmer_demande_sortie', {
        p_demande: id, p_montant: montant, p_mode: mode,
        p_motif: motif || null, p_champs: {},
      })
      if (error) throw error
    },
    onSuccess: () => { setOuverte(null); rafraichir() },
  })

  const refuser = useMutation({
    mutationFn: async ({ id, motif }: { id: string; motif: string }) => {
      const { error } = await supabase.rpc('refuser_demande_sortie', {
        p_demande: id, p_motif: motif,
      })
      if (error) throw error
    },
    onSuccess: () => { setRefus(null); rafraichir() },
  })

  const demandes = liste.data ?? []
  const attente = demandes.filter((d) => d.statut === 'en_attente')

  return (
    <div>
      <p className="mb-4 text-sm text-slate-500">
        Les départs que les superviseurs signalent depuis leur téléphone. Confirmer
        enregistre la sortie ; le reçu signé se dépose ensuite dans « Sorties ».
      </p>

      {liste.isLoading && <Spinner label="Chargement…" />}
      {liste.error && <ErrorNote>{messageErreur(liste.error as Error)}</ErrorNote>}

      {!liste.isLoading && !liste.error && demandes.length === 0 && (
        <EmptyState>
          Aucune demande : les superviseurs n’ont signalé aucun départ.
        </EmptyState>
      )}

      {attente.length > 0 && (
        <p className="mb-3 text-sm font-medium text-amber-800">
          {attente.length} demande(s) en attente de votre décision.
        </p>
      )}

      <ul className="space-y-2">
        {demandes.map((d) => (
          <li key={d.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-slate-900">{d.agent}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {d.site} · sortie au {formatDateFr(d.date_sortie)} · demandée par{' '}
                  {d.demande_par}
                </p>
                <p className="mt-1 text-sm text-slate-700">
                  Remplacé par <strong>{d.remplacant}</strong>{' '}
                  <span className="text-slate-500">({d.remplacant_genre})</span>
                </p>
                {d.motif && (
                  <p className="mt-1 text-sm italic text-slate-600">« {d.motif} »</p>
                )}
                {d.motif_decision && d.statut !== 'en_attente' && (
                  <p className="mt-1 text-xs text-slate-500">
                    Réponse : {d.motif_decision}
                  </p>
                )}
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                TEINTE[d.statut] ?? 'bg-slate-100 text-slate-700'}`}>
                {MOT[d.statut] ?? d.statut}
              </span>
            </div>

            {d.statut === 'en_attente' && (
              <div className="mt-3 border-t border-slate-100 pt-3">
                {ouverte !== d.id && refus !== d.id && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => { setRefus(null); setOuverte(d.id) }}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white"
                    >
                      Confirmer la sortie
                    </button>
                    <button
                      onClick={() => { setOuverte(null); setRefus(d.id) }}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
                    >
                      Refuser
                    </button>
                  </div>
                )}

                {ouverte === d.id && (
                  <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const f = new FormData(e.currentTarget)
                      confirmer.mutate({
                        id: d.id,
                        montant: Number(f.get('montant')),
                        mode: String(f.get('mode')),
                        motif: String(f.get('motif') ?? ''),
                      })
                    }}
                  >
                    <label className="text-xs text-slate-600">
                      Solde de tout compte
                      <input
                        name="montant" type="number" min="0" step="any" required autoFocus
                        className="mt-1 block w-36 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                      />
                    </label>
                    <label className="text-xs text-slate-600">
                      Règlement
                      <select
                        name="mode"
                        className="mt-1 block rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                      >
                        <option value="Espece">Espèce</option>
                        <option value="Virement">Virement</option>
                        <option value="Cheque">Chèque</option>
                      </select>
                    </label>
                    <input
                      name="motif"
                      placeholder="Note (facultatif)"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    />
                    <button
                      disabled={confirmer.isPending}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Enregistrer la sortie
                    </button>
                    <button
                      type="button" onClick={() => setOuverte(null)}
                      className="px-2 py-1.5 text-sm text-slate-600"
                    >
                      Annuler
                    </button>
                  </form>
                )}

                {refus === d.id && (
                  <form
                    className="flex flex-wrap items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const f = new FormData(e.currentTarget)
                      refuser.mutate({ id: d.id, motif: String(f.get('motif') ?? '') })
                    }}
                  >
                    <input
                      name="motif" required autoFocus
                      placeholder="Pourquoi ? (le superviseur le lira)"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    />
                    <button
                      disabled={refuser.isPending}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Refuser
                    </button>
                    <button
                      type="button" onClick={() => setRefus(null)}
                      className="px-2 py-1.5 text-sm text-slate-600"
                    >
                      Annuler
                    </button>
                  </form>
                )}

                {(confirmer.error || refuser.error) && (
                  <div className="mt-2">
                    <ErrorNote>
                      {messageErreur((confirmer.error ?? refuser.error) as Error)}
                    </ErrorNote>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
