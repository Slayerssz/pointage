import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/erreurBase'
import { COULEUR_STATUT, LIBELLE_STATUT, useMesPermissions } from '../../lib/superviseur'
import { ErrorNote, Spinner } from '../../components/ui'
import type { StatutFiche } from '../../lib/superviseur'

/**
 * TRENTE JOURS EN ARRIÈRE.
 *
 * Assez pour retrouver la journée qu'on lui conteste — « vous n'avez
 * jamais envoyé la fiche du 12 » — assez court pour que la liste
 * reste lisible sur un téléphone. Le motif d'un retour y figure :
 * c'est souvent la seule trace écrite de ce qui s'est dit.
 */
interface FichePassee {
  fiche_id: string
  site_id: string
  site: string
  jour: string
  statut: StatutFiche
  agents: number
  pointes: number
  motif_retour: string | null
  soumise_le: string | null
}

export default function HistoriqueSuperviseur() {
  const naviguer = useNavigate()
  const { data: permissions } = useMesPermissions()

  const fiches = useQuery({
    queryKey: ['mes-fiches'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_fiches', { p_jours: 30 })
      if (error) throw error
      return (data ?? []) as FichePassee[]
    },
  })

  if (permissions && permissions.historique === false) {
    return (
      <p className="mt-10 text-center text-sm text-slate-500">
        L’historique n’est pas ouvert pour votre compte.
      </p>
    )
  }

  return (
    <div className="pb-6">
      <h1 className="text-lg font-semibold text-slate-900">Historique</h1>
      <p className="mt-1 text-sm text-slate-500">
        Vos trente derniers jours, et ce que le bureau en a fait.
      </p>

      {fiches.isLoading && <div className="mt-4"><Spinner label="Chargement…" /></div>}
      {fiches.error && (
        <div className="mt-4"><ErrorNote>{messageErreur(fiches.error as Error)}</ErrorNote></div>
      )}

      {!fiches.isLoading && !fiches.error && (fiches.data?.length ?? 0) === 0 && (
        <p className="mt-10 text-center text-sm text-slate-500">
          Aucune fiche sur les trente derniers jours.
        </p>
      )}

      <ul className="mt-4 space-y-2">
        {(fiches.data ?? []).map((f) => (
          <li key={f.fiche_id} className="rounded-xl border border-slate-200 bg-white p-3">
            <button
              onClick={() => naviguer(`/superviseur/fiche/${f.site_id}`)}
              className="flex w-full items-start justify-between gap-3 text-left"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium text-slate-900">{f.site}</span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  {new Date(f.jour + 'T12:00').toLocaleDateString('fr-FR', {
                    weekday: 'long', day: 'numeric', month: 'long',
                  })} · {f.pointes} / {f.agents} pointés
                </span>
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                COULEUR_STATUT[f.statut] ?? 'bg-slate-100 text-slate-700'}`}>
                {LIBELLE_STATUT[f.statut] ?? f.statut}
              </span>
            </button>
            {f.motif_retour && f.statut === 'retournee' && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Retournée : {f.motif_retour}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
