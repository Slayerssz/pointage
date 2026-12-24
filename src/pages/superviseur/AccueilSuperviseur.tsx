import { useMots } from '../../lib/langue'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { useOption } from '../../lib/options'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import {
  COULEUR_STATUT, useAujourdhui, useMesSites,
  type StatutFiche,
} from '../../lib/superviseur'
import { formatDateFr } from '../../lib/dates'
import { messageErreur } from '../../lib/erreurBase'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'

/**
 * MES SITES AUJOURD'HUI.
 *
 * Ce que le superviseur veut savoir en sortant son téléphone : combien
 * de postes il lui reste à faire, et lesquels. Une carte par site, le
 * compte des agents pointés, et l'état de la fiche.
 *
 * Rien tant qu'un administrateur ne lui a rien confié : la liste est
 * vide, et elle le dit sans faire croire à une panne.
 */
// ASSISTANT 383 : téléchargé seulement quand l'interrupteur est allumé.
const AssistantSuperviseur = lazy(() => import('../../components/AssistantSuperviseur'))

export default function AccueilSuperviseur() {
  const optAssistant = useOption('opt_asst_assistant_superviseurs')
  const t = useMots()
  const { profile } = useAuth()
  const { data: jour } = useAujourdhui()
  const sites = useMesSites()

  const etats = useQuery({
    queryKey: ['superviseur-etat-fiches', jour, (sites.data ?? []).map((s) => s.site_id).join(',')],
    enabled: Boolean(jour) && (sites.data ?? []).length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const ids = (sites.data ?? []).map((s) => s.site_id)
      const { data, error } = await supabase
        .from('fiches_presence')
        .select('site_id, statut, motif_retour')
        .in('site_id', ids)
        .eq('jour', jour!)
      if (error) throw error
      const m = new Map<string, { statut: StatutFiche; motif_retour: string | null }>()
      for (const f of (data ?? []) as {
        site_id: string; statut: StatutFiche; motif_retour: string | null
      }[]) m.set(f.site_id, { statut: f.statut, motif_retour: f.motif_retour })
      return m
    },
  })

  const pointes = useQuery({
    queryKey: ['superviseur-pointes', jour, (sites.data ?? []).map((s) => s.site_id).join(',')],
    enabled: Boolean(jour) && (sites.data ?? []).length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const m = new Map<string, number>()
      for (const s of sites.data ?? []) {
        const { data } = await supabase.rpc('fiche_du_jour', {
          p_site: s.site_id, p_jour: jour,
        })
        const lignes = (data ?? []) as { type_garde: string | null }[]
        m.set(s.site_id, lignes.filter((l) => l.type_garde).length)
      }
      return m
    },
  })

  return (
    <div>
      <header className="mb-4">
        <h1 className="text-lg font-semibold text-slate-900">{t('mesSitesAujourdhui')}</h1>
        <p className="text-sm text-slate-500">
          {jour ? formatDateFr(jour) : '…'}
          {profile?.full_name ? ` · ${profile.full_name}` : ''}
        </p>
      </header>

      {optAssistant && jour && (sites.data ?? []).length > 0 && (
        <Suspense fallback={null}><AssistantSuperviseur jour={jour} sites={sites.data ?? []} /></Suspense>
      )}

      {sites.isLoading && <Spinner label={t('chargement')} />}
      {sites.error && <ErrorNote>{messageErreur(sites.error as Error)}</ErrorNote>}

      {!sites.isLoading && (sites.data ?? []).length === 0 && (
        <EmptyState>{t('aucunSite')}</EmptyState>
      )}

      <ul className="space-y-3">
        {(sites.data ?? []).map((s) => {
          const etat = etats.data?.get(s.site_id)
          const statut: StatutFiche = etat?.statut ?? 'non_commencee'
          const faits = pointes.data?.get(s.site_id) ?? 0
          const reste = Math.max(0, s.agents - faits)
          return (
            <li key={s.site_id}>
              <Link
                /* Chemin ABSOLU : « fiche/… » se lisait depuis
                   « /superviseur/accueil » et visait
                   « /superviseur/accueil/fiche/… », qui n'existe pas —
                   on retombait sur l'accueil sans rien comprendre. */
                to={`/superviseur/fiche/${s.site_id}`}
                className="block rounded-2xl border border-slate-200 bg-white p-4 active:border-emerald-400"
              >
                <div className="flex items-start gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold text-slate-900">
                      {s.annexe}
                    </span>
                    {s.site_principal && (
                      <span className="block truncate text-xs text-slate-500">
                        {s.site_principal}
                      </span>
                    )}
                    <span className="mt-1 block text-xs text-slate-400">{s.societe}</span>
                  </span>
                  <span className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold ${
                    COULEUR_STATUT[statut]
                  }`}>
                    {t(statut)}
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-3">
                  <span className="text-sm tabular-nums text-slate-700">
                    <strong className="text-lg">{faits}</strong> / {s.agents} {t('pointes')}
                  </span>
                  {reste > 0 && (
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
                      {reste} {t('aFaire')}
                    </span>
                  )}
                </div>

                {/* Une fiche retournée : le motif saute aux yeux, parce
                    que c'est ce qu'il doit corriger maintenant. */}
                {statut === 'retournee' && etat?.motif_retour && (
                  <p className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-900">
                    Retournée : {etat.motif_retour}
                  </p>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
