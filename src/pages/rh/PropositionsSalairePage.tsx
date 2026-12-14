import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { formatDateFr } from '../../lib/dates'
import { messageErreur } from '../../lib/erreurBase'
import { useParamUrl } from '../../lib/urlEtat'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'

/**
 * LES SALAIRES QUE LE TERRAIN PROPOSE.
 *
 * Le superviseur voit l'homme travailler ; le bureau tient les
 * chiffres. Il propose un montant et dit pourquoi ; vous tranchez.
 *
 * APPROUVER ÉCRIT SUR LA FICHE — le même champ que vous remplissez à
 * la main depuis l'écran des employés, celui dont la paie se sert
 * déjà. Rien de neuf dans son mécanisme : la paie du mois se
 * recalculera comme toujours. Le montant d'avant est affiché à côté,
 * pour qu'on voie ce que l'on change.
 */
interface Proposition {
  id: string
  company_id: string
  qui: string
  genre: string
  site: string
  montant: number
  salaire_actuel: number | null
  du: string | null
  motif: string | null
  statut: string
  propose_par: string
  propose_le: string
  motif_decision: string | null
  decide_le: string | null
}

const TEINTE: Record<string, string> = {
  en_attente: 'bg-amber-100 text-amber-800',
  approuvee: 'bg-emerald-100 text-emerald-800',
  refusee: 'bg-red-100 text-red-800',
}

const MOT: Record<string, string> = {
  en_attente: 'En attente',
  approuvee: 'Approuvée',
  refusee: 'Refusée',
}

const ETATS = [
  { cle: '', titre: 'Toutes' },
  { cle: 'en_attente', titre: 'En attente' },
  { cle: 'approuvee', titre: 'Approuvées' },
  { cle: 'refusee', titre: 'Refusées' },
]

/* « dansSection » : logée comme carte de l'« Espace superviseur », la
   page laisse à la section son titre et sa largeur — comme les
   fenêtres de « Sortie ». Ouverte seule, rien ne change. */
export default function PropositionsSalairePage({ dansSection }: { dansSection?: boolean }) {
  const { companyId } = useParams()
  const qc = useQueryClient()
  const [etat, setEtat] = useParamUrl('etat', 'en_attente')
  const [refus, setRefus] = useState<string | null>(null)

  const liste = useQuery({
    queryKey: ['propositions-salaire', companyId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('propositions_salaire_liste', {
        p_company: companyId,
      })
      if (error) throw error
      return (data ?? []) as Proposition[]
    },
  })

  const decider = useMutation({
    mutationFn: async (
      { id, decision, motif }: { id: string; decision: string; motif: string },
    ) => {
      const { error } = await supabase.rpc('decider_proposition_salaire', {
        p_proposition: id, p_decision: decision, p_motif: motif || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setRefus(null)
      qc.invalidateQueries({ queryKey: ['propositions-salaire', companyId] })
      qc.invalidateQueries({ queryKey: ['employees'] })
      qc.invalidateQueries({ queryKey: ['remplacants'] })
    },
  })

  const toutes = liste.data ?? []
  const visibles = etat ? toutes.filter((p) => p.statut === etat) : toutes
  const attente = toutes.filter((p) => p.statut === 'en_attente').length

  return (
    <div className={dansSection ? '' : 'mx-auto w-full max-w-4xl'}>
{!dansSection && (
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">
          Propositions de salaire
        </h1>
        <p className="text-sm text-slate-500">
          Ce que les superviseurs proposent depuis le terrain. Approuver inscrit le
          montant sur la fiche de l’intéressé ; refuser demande un motif, qu’il lira.
        </p>
      </div>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        {ETATS.map((e) => (
          <button
            key={e.cle}
            onClick={() => setEtat(e.cle)}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${
              etat === e.cle
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
            }`}
          >
            {e.titre}
            {e.cle === 'en_attente' && attente > 0 ? ` (${attente})` : ''}
          </button>
        ))}
      </div>

      {liste.isLoading && <Spinner label="Chargement…" />}
      {liste.error && <ErrorNote>{messageErreur(liste.error as Error)}</ErrorNote>}

      {!liste.isLoading && !liste.error && visibles.length === 0 && (
        <EmptyState>
          {etat === 'en_attente'
            ? 'Aucune proposition n’attend votre décision.'
            : 'Rien à afficher pour ce filtre.'}
        </EmptyState>
      )}

      <ul className="space-y-2">
        {visibles.map((p) => (
          <li key={p.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-slate-900">
                  {p.qui} <span className="text-xs text-slate-500">({p.genre})</span>
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {p.site} · proposée par {p.propose_par}
                  {p.du ? ` · à partir du ${formatDateFr(p.du)}` : ''}
                </p>
                <p className="mt-1.5 text-sm text-slate-800">
                  {p.salaire_actuel != null && (
                    <span className="text-slate-500 line-through">
                      {Number(p.salaire_actuel).toLocaleString('fr-FR')} DH
                    </span>
                  )}{' '}
                  <strong className="text-base">
                    {Number(p.montant).toLocaleString('fr-FR')} DH
                  </strong>
                </p>
                {p.motif && (
                  <p className="mt-1 text-sm italic text-slate-600">« {p.motif} »</p>
                )}
                {p.motif_decision && p.statut !== 'en_attente' && (
                  <p className="mt-1 text-xs text-slate-500">
                    Réponse : {p.motif_decision}
                  </p>
                )}
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                TEINTE[p.statut] ?? 'bg-slate-100 text-slate-700'}`}>
                {MOT[p.statut] ?? p.statut}
              </span>
            </div>

            {p.statut === 'en_attente' && (
              <div className="mt-3 border-t border-slate-100 pt-3">
                {refus !== p.id ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => decider.mutate({
                        id: p.id, decision: 'approuvee', motif: '',
                      })}
                      disabled={decider.isPending}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Approuver et inscrire sur la fiche
                    </button>
                    <button
                      onClick={() => setRefus(p.id)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
                    >
                      Refuser
                    </button>
                  </div>
                ) : (
                  <form
                    className="flex flex-wrap items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const f = new FormData(e.currentTarget)
                      decider.mutate({
                        id: p.id, decision: 'refusee',
                        motif: String(f.get('motif') ?? ''),
                      })
                    }}
                  >
                    <input
                      name="motif" required autoFocus
                      placeholder="Pourquoi ? (le superviseur le lira)"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    />
                    <button
                      disabled={decider.isPending}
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
                {decider.error && (
                  <div className="mt-2">
                    <ErrorNote>{messageErreur(decider.error as Error)}</ErrorNote>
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
