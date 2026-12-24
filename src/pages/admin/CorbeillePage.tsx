import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { formatDateFr } from '../../lib/dates'
import { Compteur, EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { useOption } from '../../lib/options'
import { demanderConfirmation } from '../../components/Confirmation'

/**
 * LA CORBEILLE DE 30 JOURS (option, BLOC 119) — administrateurs.
 *
 * Chaque ligne est UNE suppression : un agent (avec ses pointages, ses
 * contrats, ses congés…), un site, ou des cases de pointage effacées
 * d'un geste. « Restaurer » remet le tout tel qu'avant. Au-delà de 30
 * jours, la ligne disparaît d'elle-même.
 */
interface Lot {
  lot: number
  genre: 'employe' | 'site' | 'pointage'
  libelle: string
  elements: number
  cases: number
  jours_min: string | null
  jours_max: string | null
  site_nom: string | null
  supprime_le: string
  supprime_par: string | null
  restaure_le: string | null
}

const GENRES: Record<Lot['genre'], { mot: string; ton: string }> = {
  employe: { mot: 'Agent', ton: 'bg-sky-50 text-sky-700 ring-sky-200' },
  site: { mot: 'Site', ton: 'bg-violet-50 text-violet-700 ring-violet-200' },
  pointage: { mot: 'Pointage', ton: 'bg-amber-50 text-amber-700 ring-amber-200' },
}

function quoi(l: Lot): string {
  if (l.genre === 'pointage') {
    const periode = l.jours_min && l.jours_max
      ? (l.jours_min === l.jours_max ? `le ${formatDateFr(l.jours_min)}`
        : `du ${formatDateFr(l.jours_min)} au ${formatDateFr(l.jours_max)}`) : ''
    return `${l.cases} case${l.cases > 1 ? 's' : ''} effacée${l.cases > 1 ? 's' : ''}`
      + (l.site_nom ? ` · ${l.site_nom}` : '') + (periode ? ` · ${periode}` : '')
  }
  const avec = l.elements - 1
  return l.libelle + (avec > 0 ? ` (et ${avec} élément${avec > 1 ? 's' : ''} lié${avec > 1 ? 's' : ''} : pointages, contrats…)` : '')
}

const joursRestants = (le: string) =>
  Math.max(0, 30 - Math.floor((Date.now() - new Date(le).getTime()) / 86_400_000))

export default function CorbeillePage() {
  const { companyId } = useParams()
  const qc = useQueryClient()
  const optConfirmations = useOption('opt_confirmations_style')
  const lots = useQuery({
    queryKey: ['corbeille', companyId],
    enabled: Boolean(companyId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('corbeille_liste', { p_company: companyId })
      if (error) throw error
      return (data ?? []) as Lot[]
    },
  })
  const restaurer = useMutation({
    mutationFn: async (lot: number) => {
      const { data, error } = await supabase.rpc('restaurer_corbeille', { p_lot: lot })
      if (error) throw error
      return data as { remis: number; deja_la: number; rattaches: number }
    },
    onSuccess: () => {
      for (const cle of ['corbeille', 'employees', 'sites', 'pointages-des-annexes',
                         'employes-des-annexes', 'effectifs-sites']) {
        qc.invalidateQueries({ queryKey: [cle] })
      }
    },
  })

  const liste = lots.data ?? []
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Corbeille</h2>
          <p className="text-sm text-slate-500">
            Ce qui a été supprimé ces 30 derniers jours. « Restaurer » remet tout tel qu’avant,
            avec ce qui était parti en même temps.
          </p>
        </div>
        <Compteur n={liste.filter((l) => !l.restaure_le).length} singulier="suppression" pluriel="suppressions" />
      </div>

      {lots.isLoading && <Spinner label="Chargement…" />}
      {lots.error && <ErrorNote>{(lots.error as Error).message}</ErrorNote>}
      {restaurer.error && <div className="mb-3"><ErrorNote>Restauration impossible : {(restaurer.error as Error).message}</ErrorNote></div>}
      {restaurer.data && (
        <p className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Restauré : {restaurer.data.remis} élément(s) remis
          {restaurer.data.rattaches > 0 ? `, ${restaurer.data.rattaches} rattaché(s)` : ''}
          {restaurer.data.deja_la > 0 ? `, ${restaurer.data.deja_la} déjà revenu(s) entre-temps` : ''}.
        </p>
      )}
      {!lots.isLoading && liste.length === 0 && <EmptyState>Rien n’a été supprimé ces 30 derniers jours.</EmptyState>}

      {liste.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {liste.map((l) => {
            const g = GENRES[l.genre] ?? GENRES.pointage
            const reste = joursRestants(l.supprime_le)
            return (
              <li key={l.lot} className={`flex flex-wrap items-center gap-3 px-4 py-3 ${l.restaure_le ? 'opacity-60' : ''}`}>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${g.ton}`}>{g.mot}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{quoi(l)}</p>
                  <p className="text-xs text-slate-500">
                    Supprimé le {new Date(l.supprime_le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                    {l.supprime_par ? ` par ${l.supprime_par}` : ''}
                    {l.restaure_le ? ` · restauré le ${new Date(l.restaure_le).toLocaleDateString('fr-FR')}` : ` · encore ${reste} jour${reste > 1 ? 's' : ''}`}
                  </p>
                </div>
                {!l.restaure_le && (
                  <button
                    onClick={() => {
                      void demanderConfirmation(optConfirmations, `Restaurer : ${quoi(l)} ?`,
                        { titre: 'Restaurer', ok: 'Restaurer' })
                        .then((oui) => { if (oui) restaurer.mutate(l.lot) })
                    }}
                    disabled={restaurer.isPending}
                    className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    Restaurer
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
