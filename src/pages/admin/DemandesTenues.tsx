import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { formatDateFr } from '../../lib/dates'
import { messageErreur } from '../../lib/erreurBase'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { LIBELLE_STATUT_DEMANDE, TEINTE_STATUT_DEMANDE } from '../../lib/demandesRh'

/**
 * LES DEMANDES DE TENUES DES SUPERVISEURS.
 *
 * Le superviseur demande depuis son téléphone (une tenue, une taille,
 * une photo s'il le faut) ; le bureau répond ici : accepter, refuser
 * avec un motif que le superviseur lira, ou marquer livrée.
 */
interface DemandeTenue {
  id: string; site: string; libelle: string; quantite: number; motif: string | null
  a_photo: boolean; statut: string; demande_par: string; demande_le: string
  motif_decision: string | null
}

export default function DemandesTenues() {
  const { companyId } = useParams()
  const qc = useQueryClient()
  const [photo, setPhoto] = useState<string | null>(null)

  const demandes = useQuery({
    queryKey: ['demandes-materiel', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<DemandeTenue[]> => {
      const { data, error } = await supabase.rpc('demandes_materiel_liste', { p_company: companyId })
      if (error) throw error
      return (data ?? []) as DemandeTenue[]
    },
  })

  const decider = useMutation({
    mutationFn: async ({ id, statut }: { id: string; statut: 'acceptee' | 'refusee' | 'livree' }) => {
      let motif: string | null = null
      if (statut === 'refusee') {
        motif = window.prompt('Pourquoi ? (le superviseur le lira)') ?? ''
        if (!motif.trim()) return
      }
      const { error } = await supabase.rpc('decider_demande_materiel', {
        p_id: id, p_statut: statut, p_motif: motif })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['demandes-materiel', companyId] }),
  })

  const voir = async (id: string) => {
    const { data, error } = await supabase.rpc('photo_materiel', { p_genre: 'demande', p_id: id })
    if (!error && data) setPhoto(String(data))
  }

  return (
    <div>
      {decider.error && <div className="mb-3"><ErrorNote>{messageErreur(decider.error as Error)}</ErrorNote></div>}
      {demandes.isLoading && <Spinner label="Chargement…" />}
      {demandes.error && <ErrorNote>{messageErreur(demandes.error as Error)}</ErrorNote>}
      {!demandes.isLoading && !demandes.error && (demandes.data?.length ?? 0) === 0 && (
        <EmptyState>Aucune demande de tenue pour le moment.</EmptyState>
      )}
      <ul className="space-y-2">
        {(demandes.data ?? []).map((d) => (
          <li key={d.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-medium text-slate-900">{d.quantite} × {d.libelle}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {d.site} · demandé par {d.demande_par} le {formatDateFr(d.demande_le.slice(0, 10))}
                </p>
                {d.motif && <p className="mt-1 italic text-slate-600">« {d.motif} »</p>}
                {d.motif_decision && <p className="mt-1 text-xs text-slate-500">Réponse : {d.motif_decision}</p>}
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                TEINTE_STATUT_DEMANDE[d.statut] ?? 'bg-slate-100'}`}>
                {LIBELLE_STATUT_DEMANDE[d.statut] ?? d.statut}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {d.a_photo && (
                <button onClick={() => voir(d.id)} className="text-xs font-medium underline">Voir la photo</button>
              )}
              {d.statut === 'en_attente' && (
                <button onClick={() => decider.mutate({ id: d.id, statut: 'acceptee' })}
                        className="rounded border border-slate-300 px-2 py-1 text-xs font-medium">Accepter</button>
              )}
              {(d.statut === 'en_attente' || d.statut === 'acceptee') && (
                <>
                  <button onClick={() => decider.mutate({ id: d.id, statut: 'livree' })}
                          className="rounded bg-emerald-600 px-2 py-1 text-xs font-semibold text-white">
                    Marquer livrée
                  </button>
                  <button onClick={() => decider.mutate({ id: d.id, statut: 'refusee' })}
                          className="rounded border border-slate-300 px-2 py-1 text-xs font-medium">Refuser</button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {photo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
             onClick={() => setPhoto(null)}>
          <img src={photo} alt="Photo de la demande" className="max-h-full max-w-full rounded-lg" />
        </div>
      )}
    </div>
  )
}
