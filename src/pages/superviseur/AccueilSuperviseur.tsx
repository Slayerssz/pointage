import { useMots } from '../../lib/langue'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useOption } from '../../lib/options'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import {
  COULEUR_STATUT, heureEnvoi, useAujourdhui, useMesSites,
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
  // LA QUATRIÈME LISTE (BLOC 132) — chacune éteinte, rien ne change.
  const optVert = useOption('opt_sites_faits_vert')
  const optHeure = useOption('opt_heure_envoi')
  const optRenvoyee = useOption('opt_fiche_renvoyee_haut')
  const optDernier = useOption('opt_dernier_site')
  const optReponse = useOption('opt_reponse_visible')
  // LA CINQUIÈME LISTE (BLOC 134) — chacune éteinte, rien ne change.
  const optFeries = useOption('opt_feries_a_venir')
  const optRebours = useOption('opt_compte_a_rebours')
  const naviguer = useNavigate()

  /* LE DERNIER SITE : à l'ouverture de l'appli (une fois par session),
     on retourne directement sur la fiche qu'il pointait. */
  useEffect(() => {
    if (!optDernier || !sites.data || sessionStorage.getItem('dernier-site-vu')) return
    sessionStorage.setItem('dernier-site-vu', 'oui')
    const dernier = localStorage.getItem(`dernier-site:${profile?.user_id ?? ''}`)
    if (dernier && sites.data.some((s) => s.site_id === dernier)) {
      naviguer(`/superviseur/fiche/${dernier}`)
    }
  }, [optDernier, sites.data, profile?.user_id, naviguer])

  const etats = useQuery({
    queryKey: ['superviseur-etat-fiches', jour, (sites.data ?? []).map((s) => s.site_id).join(',')],
    enabled: Boolean(jour) && (sites.data ?? []).length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const ids = (sites.data ?? []).map((s) => s.site_id)
      const { data, error } = await supabase
        .from('fiches_presence')
        .select('site_id, statut, motif_retour, soumise_le')
        .in('site_id', ids)
        .eq('jour', jour!)
      if (error) throw error
      const m = new Map<string, {
        statut: StatutFiche; motif_retour: string | null; soumise_le: string | null }>()
      for (const f of (data ?? []) as {
        site_id: string; statut: StatutFiche; motif_retour: string | null; soumise_le: string | null
      }[]) m.set(f.site_id, { statut: f.statut, motif_retour: f.motif_retour, soumise_le: f.soumise_le })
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

      {optReponse && <ReponsesNouvelles />}

      {optRebours && jour && (sites.data ?? []).some((s) => {
        const st = etats.data?.get(s.site_id)?.statut
        return st !== 'soumise' && st !== 'verifiee'
      }) && <CompteARebours />}

      <ul className="space-y-3">
        {[...(sites.data ?? [])]
          // FICHE RENVOYÉE EN AVANT : c'est elle qu'il doit corriger maintenant.
          .sort((a, b) => !optRenvoyee ? 0
            : Number(etats.data?.get(b.site_id)?.statut === 'retournee')
              - Number(etats.data?.get(a.site_id)?.statut === 'retournee'))
          .map((s) => {
          const etat = etats.data?.get(s.site_id)
          const statut: StatutFiche = etat?.statut ?? 'non_commencee'
          const faits = pointes.data?.get(s.site_id) ?? 0
          const reste = Math.max(0, s.agents - faits)
          const parti = statut === 'soumise' || statut === 'verifiee'
          return (
            <li key={s.site_id}>
              <Link
                /* Chemin ABSOLU : « fiche/… » se lisait depuis
                   « /superviseur/accueil » et visait
                   « /superviseur/accueil/fiche/… », qui n'existe pas —
                   on retombait sur l'accueil sans rien comprendre. */
                to={`/superviseur/fiche/${s.site_id}`}
                className={`block rounded-2xl border p-4 active:border-emerald-400 ${
                  !optVert ? 'border-slate-200 bg-white'
                    : parti ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-slate-100'}`}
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
                {statut === 'retournee' && etat?.motif_retour && (optRenvoyee ? (
                  <p className="mt-2 rounded-lg border border-red-300 bg-red-50 p-2 text-sm font-semibold text-red-700">
                    {t('retourneeMotif')} : {etat.motif_retour}
                  </p>
                ) : (
                  <p className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-900">
                    Retournée : {etat.motif_retour}
                  </p>
                ))}
                {optHeure && parti && etat?.soumise_le && (
                  <p className="mt-2 text-xs text-slate-500">{t('envoyeeA')} {heureEnvoi(etat.soumise_le)}</p>
                )}
              </Link>
            </li>
          )
        })}
      </ul>

      {optFeries && jour && (sites.data ?? []).length > 0 && (
        <FeriesAVenir jour={jour} societes={[...new Set((sites.data ?? []).map((s) => s.company_id))]} />
      )}
    </div>
  )
}

/** L'heure qu'il est à Casablanca, en minutes depuis minuit (jamais l'heure du téléphone seule). */
function minutesCasablanca(): number {
  const [h, m] = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date()).split(':').map(Number)
  return h * 60 + m
}

/**
 * LE TEMPS QUI RESTE AVANT L'HEURE LIMITE (option, liste 5). L'heure est
 * celle des réglages des superviseurs ; elle se relit chaque demi-minute.
 */
function CompteARebours() {
  const t = useMots()
  const limite = useQuery({
    queryKey: ['heure-limite-superviseur'],
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('superviseur_reglage', { p_cle: 'heure_limite' })
      if (error) return null
      return String(data ?? '').slice(0, 5)
    },
  })
  const [maintenant, setMaintenant] = useState(minutesCasablanca)
  useEffect(() => {
    const id = window.setInterval(() => setMaintenant(minutesCasablanca()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  if (!limite.data || !/^\d{1,2}:\d{2}$/.test(limite.data)) return null
  const [h, m] = limite.data.split(':').map(Number)
  const reste = h * 60 + m - maintenant
  const passee = reste <= 0
  return (
    <div data-testid="compte-a-rebours" className={`mb-4 flex items-center gap-3 rounded-2xl border p-3 ${
      passee ? 'border-red-300 bg-red-50' : reste <= 60 ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`}>
      <span className={`shrink-0 text-2xl font-bold tabular-nums ${passee ? 'text-red-700' : reste <= 60 ? 'text-amber-800' : 'text-slate-900'}`}>
        {passee ? limite.data : `${Math.floor(reste / 60)} ${t('heuresCourt')} ${String(reste % 60).padStart(2, '0')} ${t('minutesCourt')}`}
      </span>
      <span className="min-w-0 text-sm text-slate-600">
        {passee ? t('limitePassee') : <>{t('resteAvantLimite')} ({t('avant')} {limite.data})</>}
      </span>
    </div>
  )
}

/** LES PROCHAINS JOURS FÉRIÉS (option, liste 5) : ceux du groupe et de ses sociétés. */
function FeriesAVenir({ jour, societes }: { jour: string; societes: string[] }) {
  const t = useMots()
  const feries = useQuery({
    queryKey: ['feries-a-venir', jour, societes.join(',')],
    staleTime: 60 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('jours_feries')
        .select('id, nom, date_debut, date_fin, company_id')
        .gte('date_fin', jour).order('date_debut').limit(12)
      if (error) throw error
      return ((data ?? []) as { id: string; nom: string; date_debut: string; date_fin: string; company_id: string | null }[])
        .filter((f) => !f.company_id || societes.includes(f.company_id)).slice(0, 4)
    },
  })
  if (!feries.data) return null
  return (
    <div data-testid="feries-a-venir" className="mt-5 rounded-2xl border border-slate-200 bg-white p-3">
      <p className="mb-2 text-sm font-semibold text-slate-900">{t('feriesAVenir')}</p>
      {feries.data.length === 0 && <p className="text-sm text-slate-500">{t('aucunFerie')}</p>}
      <ul className="space-y-1.5">
        {feries.data.map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
            <span className="min-w-0 truncate font-medium text-slate-800">{f.nom}</span>
            <span className="shrink-0 tabular-nums text-slate-500">
              {formatDateFr(f.date_debut)}{f.date_fin !== f.date_debut ? ` → ${formatDateFr(f.date_fin)}` : ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface Demande { id: string; genre: 'conge' | 'avance'; agent: string; statut: string; motif_decision: string | null }

/**
 * LA RÉPONSE DU BUREAU, SANS ALLER LA CHERCHER (option, liste 4).
 * Ses demandes de congé ou d'avance tranchées depuis sa dernière visite :
 * un bandeau vert ou rouge, et « Compris » le range. La première fois,
 * les réponses déjà connues comptent comme vues.
 */
function ReponsesNouvelles() {
  const t = useMots()
  const { profile } = useAuth()
  const cle = `reponses-vues:${profile?.user_id ?? ''}`
  const [vues, setVues] = useState<Record<string, string> | null>(() => {
    try { return JSON.parse(localStorage.getItem(cle) ?? 'null') } catch { return null }
  })
  const demandes = useQuery({
    queryKey: ['mes-demandes-conge-avance'],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_demandes_conge_avance')
      if (error) return [] as Demande[]
      return (data ?? []) as Demande[]
    },
  })
  const tranchees = (demandes.data ?? []).filter((d) => d.statut !== 'en_attente')
  const ranger = () => {
    const v = Object.fromEntries(tranchees.map((d) => [d.id, d.statut]))
    localStorage.setItem(cle, JSON.stringify(v))
    setVues(v)
  }
  useEffect(() => { if (demandes.data && vues === null) ranger() })
  const nouvelles = vues === null ? [] : tranchees.filter((d) => vues[d.id] !== d.statut)
  if (nouvelles.length === 0) return null
  return (
    <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-3" data-testid="reponses-nouvelles">
      <p className="mb-2 text-sm font-semibold text-slate-900">{t('reponseBureau')}</p>
      <ul className="space-y-1.5">
        {nouvelles.slice(0, 5).map((d) => (
          <li key={d.id} className={`rounded-lg px-3 py-2 text-sm ${
            d.statut === 'refusee' ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>
            <strong>{t(d.genre === 'conge' ? 'demandeConge' : 'demandeAvance')}</strong> · {d.agent} :{' '}
            {t('st_' + d.statut)}
            {d.motif_decision && <span className="block text-xs">{d.motif_decision}</span>}
          </li>
        ))}
      </ul>
      <button type="button" onClick={ranger}
        className="mt-2 min-h-10 w-full rounded-xl bg-slate-900 text-sm font-semibold text-white">
        {t('compris')}
      </button>
    </div>
  )
}
