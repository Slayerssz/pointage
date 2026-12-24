import { useMots } from '../../lib/langue'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/erreurBase'
import { COULEUR_STATUT, heureEnvoi, useMesPermissions, useMesSites } from '../../lib/superviseur'
import { useOption } from '../../lib/options'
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
  const t = useMots()
  const naviguer = useNavigate()
  const { data: permissions } = useMesPermissions()
  // LA QUATRIÈME LISTE (BLOC 132) : l'heure d'envoi, et la fiche renvoyée en tête.
  const optHeure = useOption('opt_heure_envoi')
  const optRenvoyee = useOption('opt_fiche_renvoyee_haut')
  /* UNE FICHE D'UN SITE QU'ON NE LUI CONFIE PLUS reste dans son
     historique — c'est sa trace — mais ne s'ouvre plus : la base
     refusait, et le superviseur restait devant « Ce site ne vous a pas
     été confié » sans comprendre pourquoi. */
  const { data: mesSites } = useMesSites()
  const ouvrable = (siteId: string) =>
    !mesSites || mesSites.some((s) => s.site_id === siteId)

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
        {t('historiqueFerme')}
      </p>
    )
  }

  return (
    <div className="pb-6">
      <h1 className="text-lg font-semibold text-slate-900">{t('historique')}</h1>
      <p className="mt-1 text-sm text-slate-500">
        {t('trenteJours')}
      </p>

      {fiches.isLoading && <div className="mt-4"><Spinner label={t('chargement')} /></div>}
      {fiches.error && (
        <div className="mt-4"><ErrorNote>{messageErreur(fiches.error as Error)}</ErrorNote></div>
      )}

      {!fiches.isLoading && !fiches.error && (fiches.data?.length ?? 0) === 0 && (
        <p className="mt-10 text-center text-sm text-slate-500">
          {t('aucuneFiche')}
        </p>
      )}

      <ul className="mt-4 space-y-2">
        {[...(fiches.data ?? [])]
          .sort((a, b) => !optRenvoyee ? 0
            : Number(b.statut === 'retournee') - Number(a.statut === 'retournee'))
          .map((f) => (
          <li key={f.fiche_id} className="rounded-xl border border-slate-200 bg-white p-3">
            <button
              onClick={() => { if (ouvrable(f.site_id)) naviguer(`/superviseur/fiche/${f.site_id}`) }}
              disabled={!ouvrable(f.site_id)}
              className="flex w-full items-start justify-between gap-3 text-left disabled:cursor-default"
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
                {t(f.statut)}
              </span>
            </button>
            {!ouvrable(f.site_id) && (
              <p className="mt-2 text-xs text-slate-500">
                Ce site ne vous est plus confié : la fiche reste ici pour mémoire.
              </p>
            )}
            {optHeure && f.soumise_le && (f.statut === 'soumise' || f.statut === 'verifiee') && (
              <p className="mt-1 text-xs text-slate-500">{t('envoyeeA')} {heureEnvoi(f.soumise_le)}</p>
            )}
            {f.motif_retour && f.statut === 'retournee' && (
              <p className={optRenvoyee
                ? 'mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700'
                : 'mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900'}>
                {t('retourneeMotif')} : {f.motif_retour}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
