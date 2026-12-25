import { messageErreur } from '../../lib/erreurBase'
import { useParams } from 'react-router-dom'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useParamUrl } from '../../lib/urlEtat'
import { useAuth } from '../../contexts/AuthContext'
import { estAdministrateur } from '../../lib/roles'
import { formatDateFr } from '../../lib/dates'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import GardeFou from '../../components/GardeFou'
import BaremeIgr from '../../components/BaremeIgr'
import { AgentsAutomatises, Automatisations } from './AutomatisationPointage'
import ParametresProgramme from './ParametresProgramme'
import ReglagesPage from '../ReglagesPage'
import { useOption } from '../../lib/options'
import { confirmer, demanderConfirmation } from '../../components/Confirmation'

/**
 * LES PARAMÈTRES.
 *
 * Ce qui se règle une fois et sert partout : l'automatisation de
 * pointage,
 * les agents dont le mois se remplit tout seul, les sections confiées à
 * chaque compte, et les postes depuis lesquels on se connecte.
 *
 * Réservée à l'administrateur — et pas seulement dans le menu : chaque
 * fonction appelée ici le vérifie en base. Quelqu'un qui taperait
 * l'adresse n'obtiendrait que des refus.
 */

const ONGLETS = [
  { cle: 'raccourcis', titre: 'Automatisation de pointage' },
  { cle: 'programmes', titre: 'Agents automatisés' },
  { cle: 'permissions', titre: 'Permissions' },
  { cle: 'postes', titre: 'Postes' },
  { cle: 'paie', titre: 'Paramètres de paie' },
  // « Réglages » n'est plus une entrée de menu à part : c'est une
  // fenêtre d'ici, à côté des paramètres de paie. On y venait pour les
  // mêmes raisons et au même moment.
  { cle: 'reglages', titre: 'Réglages' },
  { cle: 'programme', titre: 'Paramètres Programme' },
] as const

type Onglet = (typeof ONGLETS)[number]['cle']

/** Les onglets rangés par catégories (option, liste 2). */
const CATEGORIES_ONGLETS: [string, Onglet[]][] = [
  ['Pointage', ['raccourcis', 'programmes']],
  ['Paie', ['paie']],
  ['Accès', ['permissions', 'postes']],
  ['Logiciel', ['reglages', 'programme']],
]

export default function ParametresPage() {
  const { profile } = useAuth()
  /* La fenêtre ouverte vit dans l'adresse : « /reglages » y mène
     directement, et un lien partagé ouvre ce qu'on regardait. */
  const [vue, setVue] = useParamUrl('vue', 'raccourcis')
  const onglet = (ONGLETS.some((o) => o.cle === vue) ? vue : 'raccourcis') as Onglet
  const setOnglet = (o: Onglet) => setVue(o)
  const parCategories = useOption('opt_parametres_categories')

  if (!estAdministrateur(profile?.role)) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <p className="text-sm font-medium text-slate-700">
          Les paramètres sont réservés à l’administrateur.
        </p>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Paramètres</h1>
        <p className="text-sm text-slate-500">
          Ce qui se règle une fois et sert partout. Chaque réglage est vérifié par la
          base, et non seulement par l’écran.
        </p>
      </div>

      {parCategories ? (
        <div className="mb-5 flex flex-wrap gap-x-6 gap-y-3 border-b border-slate-200 pb-1">
          {CATEGORIES_ONGLETS.map(([titre, cles]) => (
            <div key={titre}>
              <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{titre}</p>
              <div className="flex flex-wrap gap-1">
                {cles.map((cle) => (
                  <button
                    key={cle}
                    onClick={() => setOnglet(cle)}
                    className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition ${
                      onglet === cle
                        ? 'border-emerald-600 text-emerald-700'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {ONGLETS.find((o) => o.cle === cle)?.titre}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
      <div className="mb-5 flex flex-wrap gap-1 border-b border-slate-200">
        {ONGLETS.map((o) => (
          <button
            key={o.cle}
            onClick={() => setOnglet(o.cle)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition ${
              onglet === o.cle
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {o.titre}
          </button>
        ))}
      </div>
      )}

      {/* Chaque onglet dans son garde-fou : une panne de l'un ne vide
          pas l'écran des autres. */}
      <GardeFou nom={`l’onglet ${onglet}`} key={onglet}>
        {onglet === 'raccourcis' && <Automatisations />}
        {onglet === 'programmes' && <AgentsAutomatises />}
        {onglet === 'permissions' && <Permissions />}
        {onglet === 'postes' && <Postes />}
        {onglet === 'paie' && <ParametresPaie />}
        {onglet === 'reglages' && <ReglagesPage dansParametres />}
        {onglet === 'programme' && <ParametresProgramme />}
      </GardeFou>
    </div>
  )
}

// ══════════════════════════════════════════════ 13a. RACCOURCIS ═══

function Permissions() {
  const qc = useQueryClient()
  const [compte, setCompte] = useState('')

  const comptes = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_liste_utilisateurs')
      if (error) throw error
      return data as { user_id: string; username: string; full_name: string | null
                       role: string; actif: boolean }[]
    },
  })

  const sections = useQuery({
    queryKey: ['admin-sections', compte],
    enabled: Boolean(compte),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_sections_de', { p_user: compte })
      if (error) throw error
      return data as { code: string; libelle: string; accordee: boolean }[]
    },
  })

  const [choisies, setChoisies] = useState<string[] | null>(null)
  const courantes = choisies
    ?? (sections.data ?? []).filter((s) => s.accordee).map((s) => s.code)

  const enregistrer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('admin_definir_sections', {
        p_user: compte, p_sections: courantes,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-sections', compte] })
      setChoisies(null)
    },
  })

  const choisi = (comptes.data ?? []).find((c) => c.user_id === compte)
  const estAdmin = choisi && ['admin', 'owner', 'dev'].includes(choisi.role)

  return (
    <div>
      <p className="mb-4 text-sm text-slate-600">
        Les sections qu’un compte peut ouvrir. <strong>Aucune case cochée</strong> veut
        dire <strong>toutes celles de son rôle</strong> — l’état d’avant ce réglage.
        Une section retirée disparaît de son menu <em>et</em> ses écritures sont
        refusées par la base.
      </p>

      <select
        value={compte}
        onChange={(e) => { setCompte(e.target.value); setChoisies(null) }}
        className="mb-4 w-full max-w-sm rounded-lg border border-slate-300 px-3 py-2 text-sm"
      >
        <option value="">— Choisir un compte —</option>
        {(comptes.data ?? []).map((c) => (
          <option key={c.user_id} value={c.user_id}>
            {c.full_name || c.username} ({c.role})
          </option>
        ))}
      </select>

      {compte && estAdmin && (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          Un administrateur ouvre toutes les sections : il ne se restreint pas.
        </p>
      )}

      {compte && !estAdmin && (
        <>
          {sections.isLoading && <Spinner label="Chargement…" />}
          <div className="grid gap-1.5 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
            {(sections.data ?? []).map((s) => (
              <label key={s.code} className="flex items-center gap-2.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={courantes.includes(s.code)}
                  onChange={() => setChoisies(
                    courantes.includes(s.code)
                      ? courantes.filter((c) => c !== s.code)
                      : [...courantes, s.code],
                  )}
                  className="size-4"
                />
                {s.libelle}
              </label>
            ))}
          </div>

          {enregistrer.error && (
            <div className="mt-3"><ErrorNote>{(enregistrer.error as Error).message}</ErrorNote></div>
          )}

          <div className="mt-3 flex items-center gap-3">
            <button
              onClick={() => enregistrer.mutate()}
              disabled={enregistrer.isPending}
              className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
            >
              {enregistrer.isPending ? '…' : 'Enregistrer'}
            </button>
            <span className="text-xs text-slate-500">
              {courantes.length === 0
                ? 'Aucune case cochée : ce compte garde tout ce que son rôle lui donne.'
                : `${courantes.length} section(s) confiée(s).`}
            </span>
          </div>
        </>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════ 1. POSTES ═══

function Postes() {
  const qc = useQueryClient()
  const optConfirmations = useOption('opt_confirmations_style')
  // DÉCONNEXION À DISTANCE (option, liste 5).
  const optDeconnexion = useOption('opt_deconnexion_distance')
  const [deconnecte, setDeconnecte] = useState<string | null>(null)
  const deconnecter = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('admin_deconnecter_poste', { p_poste: id })
      if (error) throw error
      return id
    },
    onSuccess: (id) => setDeconnecte(id),
  })

  const mode = useQuery({
    queryKey: ['mode-postes'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mode_postes')
      if (error) throw error
      return data as string
    },
  })

  const postes = useQuery({
    queryKey: ['postes'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_postes', { p_user: null })
      if (error) throw error
      return data as {
        id: string; user_id: string; compte: string | null; nom: string | null
        navigateur: string | null; autorise: boolean
        premiere_fois: string; derniere_fois: string; connexions: number
      }[]
    },
  })

  const changerMode = useMutation({
    mutationFn: async (m: string) => {
      const { error } = await supabase.rpc('admin_mode_postes', { p_mode: m })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['mode-postes'] }),
  })

  const decider = useMutation({
    mutationFn: async (v: { id: string; autorise: boolean }) => {
      const { error } = await supabase.rpc('admin_decider_poste', {
        p_poste: v.id, p_autorise: v.autorise, p_nom: null,
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['postes'] }),
  })

  const supprimer = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('admin_supprimer_poste', { p_poste: id })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['postes'] }),
  })

  const enAttente = (postes.data ?? []).filter((p) => !p.autorise)

  return (
    <div>
      <p className="mb-4 text-sm text-slate-600">
        Chaque PC qui ouvre une session s’inscrit ici. Le premier poste d’un compte est
        autorisé d’office ; les suivants attendent votre décision. C’est le compte prêté
        à quelqu’un d’autre qu’on voit apparaître.
      </p>

      <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <span className="text-sm font-medium text-slate-700">Un poste inconnu :</span>
        {[
          { v: 'signaler', t: 'est signalé ici' },
          { v: 'bloquer', t: 'ne peut rien écrire' },
        ].map((o) => (
          <button
            key={o.v}
            onClick={() => changerMode.mutate(o.v)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              mode.data === o.v
                ? 'bg-slate-900 text-white'
                : 'border border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {o.t}
          </button>
        ))}
        {enAttente.length > 0 && (
          <span className="ml-auto rounded-lg bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-800">
            {enAttente.length} poste(s) en attente
          </span>
        )}
      </div>

      {postes.isLoading && <Spinner label="Chargement…" />}
      {(decider.error || supprimer.error || deconnecter.error) && (
        <ErrorNote>{((decider.error ?? supprimer.error ?? deconnecter.error) as Error).message}</ErrorNote>
      )}
      {!postes.isLoading && (postes.data ?? []).length === 0 && (
        <EmptyState>Aucun poste enregistré pour le moment.</EmptyState>
      )}

      {(postes.data ?? []).length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {(postes.data ?? []).map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-900">
                  {p.compte ?? 'compte supprimé'}
                  {!p.autorise && (
                    <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">
                      en attente
                    </span>
                  )}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {p.nom ? `${p.nom} · ` : ''}{p.navigateur ?? 'navigateur inconnu'} ·{' '}
                  {p.connexions} connexion(s) · vu le{' '}
                  {formatDateFr(p.derniere_fois.slice(0, 10))}
                </span>
              </span>
              {optDeconnexion && (deconnecte === p.id ? (
                <span className="shrink-0 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
                  Session fermée
                </span>
              ) : (
                <button
                  data-testid="deconnecter-poste"
                  onClick={() => {
                    void confirmer(`Fermer la session de ${p.compte ?? 'ce compte'} sur ce poste ? S’il est ouvert, il se déconnecte dans la minute ; sinon à sa prochaine ouverture. Les autres postes de ce compte devront aussi se reconnecter.`,
                      { titre: 'Déconnexion à distance', ok: 'Déconnecter', danger: true })
                      .then((oui) => { if (oui) deconnecter.mutate(p.id) })
                  }}
                  className="shrink-0 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                >
                  Déconnecter
                </button>
              ))}
              <button
                onClick={() => decider.mutate({ id: p.id, autorise: !p.autorise })}
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  p.autorise
                    ? 'border-slate-300 text-slate-600 hover:bg-slate-50'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                }`}
              >
                {p.autorise ? 'Retirer l’accès' : 'Autoriser'}
              </button>
              <button
                onClick={() => {
                  void demanderConfirmation(optConfirmations,
                    'Supprimer ce poste ? Il devra être autorisé de nouveau.',
                    { titre: 'Supprimer un poste', ok: 'Supprimer', danger: true })
                    .then((oui) => { if (oui) supprimer.mutate(p.id) })
                }}
                className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
              >
                Supprimer
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ════════════════════════════════════════ 13e. PARAMÈTRES DE PAIE ═══

/**
 * LES PARAMÈTRES DE PAIE.
 *
 * Le taux horaire et les deux retenues, pour chaque société. Ils se
 * changent à tout moment — un SMIG, un taux de cotisation, cela bouge
 * par décret et personne ne doit attendre un déploiement.
 *
 * CE QUI EST VALIDÉ NE BOUGE PLUS. Un mois clos garde les taux avec
 * lesquels il a été calculé : changer le SMIG en mars ne réécrit pas
 * janvier. Les mois ouverts, eux, suivent au prochain calcul.
 *
 * LE PLAFOND D'HEURES est ici aussi, et non dans le code : 191 heures
 * est une loi (2 288 ÷ 12), et les lois changent.
 */
function ParametresPaie() {
  const { companyId } = useParams()
  const qc = useQueryClient()

  const p = useQuery({
    queryKey: ['parametres-paie-taux', companyId],
    enabled: Boolean(companyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('parametres_paie')
        .select('smig_horaire, taux_cnss, taux_amo, plafond_heures, heures_mensuelles')
        .eq('company_id', companyId).maybeSingle()
      if (error) throw error
      return data
    },
  })

  const enregistrer = useMutation({
    mutationFn: async (v: Record<string, number>) => {
      /* La table ne s'écrit pas en direct : une mise à jour y touchait
         zéro ligne, sans un mot. La base a sa fonction (BLOC 102),
         réservée à l'administrateur. */
      const { error } = await supabase.rpc('regler_taux_paie', {
        p_company: companyId,
        p_smig_horaire: v.smig_horaire ?? null,
        p_taux_cnss: v.taux_cnss ?? null,
        p_taux_amo: v.taux_amo ?? null,
        p_plafond_heures: v.plafond_heures ?? null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['parametres-paie-taux', companyId] })
      qc.invalidateQueries({ queryKey: ['lignes-paie'] })
    },
  })

  const CHAMPS = [
    { cle: 'smig_horaire', titre: 'Taux horaire SMIG (brut)', unite: 'DH',
      aide: 'Le brut de chaque heure payée, pour les agents au mode Heure.' },
    { cle: 'taux_cnss', titre: 'Part salariale C.N.S.S.', unite: '%',
      aide: 'Retenue sur le brut. Ne concerne pas les agents au mois.' },
    { cle: 'taux_amo', titre: 'Part salariale A.M.O.', unite: '%',
      aide: 'Retenue sur le brut, après la C.N.S.S.' },
    { cle: 'plafond_heures', titre: 'Plafond d’heures mensuelles', unite: 'h',
      aide: '2 288 heures par an ÷ 12 = 191. Au-delà, c’est de l’heure '
          + 'supplémentaire : elle n’est ni affichée, ni calculée, ni payée ici.' },
  ]

  return (
    <div className="max-w-2xl">
      <p className="mb-4 text-sm text-slate-500">
        Les taux de cette société. Un changement recalcule les mois encore
        <strong> ouverts</strong> ; un mois validé garde ceux avec lesquels il a
        été calculé.
      </p>

      {p.isLoading && <Spinner label="Chargement…" />}
      {p.error && <ErrorNote>{messageErreur(p.error as Error)}</ErrorNote>}
      {enregistrer.error && (
        <div className="mb-3"><ErrorNote>{messageErreur(enregistrer.error as Error)}</ErrorNote></div>
      )}

      {p.data && (
        <ul className="space-y-4">
          {CHAMPS.map((c) => (
            <li key={c.cle} className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-800">{c.titre}</p>
                <p className="mt-0.5 text-xs text-slate-500">{c.aide}</p>
              </div>
              <form
                className="flex items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault()
                  const v = Number(String(new FormData(e.currentTarget).get('v'))
                    .replace(',', '.'))
                  if (Number.isFinite(v) && v > 0) enregistrer.mutate({ [c.cle]: v })
                }}
              >
                <input
                  name="v"
                  defaultValue={String((p.data as Record<string, number>)[c.cle] ?? '')}
                  className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-right text-sm tabular-nums"
                />
                <span className="w-6 text-xs text-slate-500">{c.unite}</span>
                <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white">
                  Enregistrer
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      {companyId && <SamediEtMajoration companyId={companyId} />}
      {companyId && <InterrupteurIr companyId={companyId} />}

      {p.data && (
        <p className="mt-5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Avec ces taux, {Number(p.data.plafond_heures ?? 191)} heures donnent un brut
          de {(Number(p.data.plafond_heures ?? 191) * Number(p.data.smig_horaire ?? 17.92))
            .toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DH
          et un net de {(() => {
            const b = Math.round(Number(p.data.plafond_heures ?? 191)
              * Number(p.data.smig_horaire ?? 17.92) * 100) / 100
            const c = Math.round(b * Number(p.data.taux_cnss ?? 4.48)) / 100
            const a = Math.round(b * Number(p.data.taux_amo ?? 2.26)) / 100
            return (b - c - a).toLocaleString('fr-FR',
              { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          })()} DH.
        </p>
      )}
    </div>
  )
}


interface ReglesHeures {
  heures_sup_actives: boolean | null
  majoration_double: number | null
  majoration_repos_travaille: number | null
  majoration_heures_sup: number | null
  majoration_sup_active: boolean | null
  majoration_sup_mode: string | null
  samedi_actif: boolean | null
  samedi_heures: number | null
}

/* LE SAMEDI ET LA MAJORATION, ICI, À LA VUE. Ces réglages vivaient
   dans la fenêtre de la société, sous Gestion : personne ne les
   trouvait. Ils passent par les mêmes fonctions de la base. */
function SamediEtMajoration({ companyId }: { companyId: string }) {
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: ['parametres-paie', companyId, 'samedi'],
    queryFn: async (): Promise<ReglesHeures | null> => {
      const { data, error } = await supabase.from('parametres_paie')
        .select('*').eq('company_id', companyId).maybeSingle()
      if (error) throw error
      return data as ReglesHeures | null
    },
  })
  /* BLOC 108 : LA MAJORATION EST UNE RÈGLE GÉNÉRALE, la même pour toutes
     les sociétés et tous les agents. Une base sans le bloc n'a pas la
     table : on retombe sur la copie de la société, comme avant. */
  const generale = useQuery({
    queryKey: ['regles-paie-generales'],
    queryFn: async () => {
      const { data, error } = await supabase.from('regles_paie_generales')
        .select('*').maybeSingle()
      if (error) return null
      return data as { majoration_sup_active: boolean; majoration_sup_mode: string;
                       majoration_heures_sup: number } | null
    },
  })
  const [samediActif, setSamediActif] = useState<boolean | null>(null)
  const [samediHeures, setSamediHeures] = useState<string | null>(null)
  const [majActive, setMajActive] = useState<boolean | null>(null)
  const [majMode, setMajMode] = useState<'pourcent' | 'dirhams' | null>(null)
  const [majValeur, setMajValeur] = useState<string | null>(null)
  const [fait, setFait] = useState(false)

  const d = q.data
  const g = generale.data ?? d
  const aGenerale = Boolean(generale.data)
  const sa = samediActif ?? d?.samedi_actif === true
  const sh = samediHeures ?? (d?.samedi_heures ? String(d.samedi_heures) : '')
  const ma = majActive ?? g?.majoration_sup_active !== false
  const mm = majMode ?? (g?.majoration_sup_mode === 'dirhams' ? 'dirhams' : 'pourcent')
  const mv = majValeur ?? String(g?.majoration_heures_sup ?? 0)

  const enregistrer = useMutation({
    mutationFn: async () => {
      const heures = Number(sh.replace(',', '.'))
      if (sa && !(heures > 0 && heures <= 24)) {
        throw new Error('Dites combien d’heures fait un samedi (entre 0 et 24), ou décochez la case.')
      }
      const valeur = Number(mv.replace(',', '.'))
      if (!Number.isFinite(valeur) || valeur < 0) {
        throw new Error('La majoration doit être un nombre positif.')
      }
      // Le samedi est celui de la société ; les autres majorations
      // restent telles qu'elles sont.
      const samediChange = sa !== (d?.samedi_actif === true)
        || (sa ? heures : 0) !== Number(d?.samedi_heures ?? 0)
      if (samediChange) {
        const { error } = await supabase.rpc('regler_heures_sup', {
          p_company: companyId,
          p_actives: d?.heures_sup_actives !== false,
          p_majoration_double: Number(d?.majoration_double ?? 0),
          p_majoration_repos: Number(d?.majoration_repos_travaille ?? 0),
          p_majoration_sup: Number(d?.majoration_heures_sup ?? 0),
          p_samedi_actif: sa,
          p_samedi_heures: sa ? heures : 0,
        })
        if (error) throw error
      }
      // La majoration : une seule règle, pour tout le groupe.
      const majChange = ma !== (g?.majoration_sup_active !== false)
        || mm !== (g?.majoration_sup_mode === 'dirhams' ? 'dirhams' : 'pourcent')
        || valeur !== Number(g?.majoration_heures_sup ?? 0)
      if (majChange) {
        const { error: e2 } = await supabase.rpc(
          aGenerale ? 'regler_majoration_generale' : 'regler_majoration_heures_sup',
          aGenerale ? { p_active: ma, p_mode: mm, p_valeur: valeur }
                    : { p_company: companyId, p_active: ma, p_mode: mm, p_valeur: valeur })
        if (e2) throw e2
      }
    },
    onSuccess: () => {
      setFait(true)
      setSamediActif(null); setSamediHeures(null)
      setMajActive(null); setMajMode(null); setMajValeur(null)
      qc.invalidateQueries({ queryKey: ['parametres-paie'] })
      qc.invalidateQueries({ queryKey: ['parametres-paie-taux'] })
      qc.invalidateQueries({ queryKey: ['regles-paie-generales'] })
      qc.invalidateQueries({ queryKey: ['taux-paie'] })
      qc.invalidateQueries({ queryKey: ['taux-brut-net'] })
      // La base vient de recalculer les mois ouverts.
      qc.invalidateQueries({ queryKey: ['lignes-paie'] })
    },
  })

  if (q.isLoading) return <Spinner label="Chargement…" />
  if (q.error) return <ErrorNote>{messageErreur(q.error as Error)}</ErrorNote>

  const toucher = () => setFait(false)
  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">Samedi et heures au-delà du plafond</h2>

      <label className="mt-3 flex items-start gap-2 text-sm text-slate-800">
        <input type="checkbox" className="mt-0.5" checked={sa}
               onChange={(e) => { setSamediActif(e.target.checked); toucher() }} />
        <span>
          Heures fixes le samedi
          <span className="block text-xs text-slate-500">
            Un samedi travaillé compte ce nombre d’heures, et non une journée ordinaire.
          </span>
        </span>
      </label>
      <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <strong>Agent payé à l’heure avec son propre total d’heures</strong> (130, 170, 191…) :
        un mois pointé en entier, repos marqués « R », tombe pile sur son total, quels que
        soient ses heures par jour et le nombre de dimanches. Une garde double (XX), un repos
        travaillé (RT) ou un férié travaillé (XF) ajoutent ses heures par jour en heures
        supplémentaires, majorées selon la règle ci-dessous. La case ci-dessus ne vaut que
        pour les agents sans total à eux.
      </p>
      {sa && (
        <div className="ms-6 mt-2 flex items-center gap-1.5">
          <input value={sh} onChange={(e) => { setSamediHeures(e.target.value); toucher() }}
                 inputMode="decimal" placeholder="ex. 6,25"
                 className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-right text-sm tabular-nums" />
          <span className="text-xs text-slate-500">heures le samedi</span>
        </div>
      )}

      <label className="mt-4 flex items-start gap-2 text-sm text-slate-800">
        <input type="checkbox" className="mt-0.5" checked={ma}
               onChange={(e) => { setMajActive(e.target.checked); toucher() }} />
        <span>
          Majorer les heures au-delà du plafond
          <span className="block text-xs text-slate-500">
            {aGenerale
              ? 'Règle générale : la même pour toutes les sociétés et tous les agents. '
                + 'Décoché, ces heures se paient au taux normal.'
              : 'Décoché, ces heures se paient au taux normal.'}
          </span>
        </span>
      </label>
      {ma && (
        <div className="ms-6 mt-2 flex items-center gap-1.5">
          <input value={mv} onChange={(e) => { setMajValeur(e.target.value); toucher() }}
                 inputMode="decimal"
                 className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-right text-sm tabular-nums" />
          <select value={mm} onChange={(e) => { setMajMode(e.target.value as 'pourcent' | 'dirhams'); toucher() }}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
            <option value="pourcent">% du taux horaire</option>
            <option value="dirhams">DH de plus par heure</option>
          </select>
        </div>
      )}

      {enregistrer.error && (
        <div className="mt-3"><ErrorNote>{messageErreur(enregistrer.error as Error)}</ErrorNote></div>
      )}
      <div className="mt-4 flex items-center gap-3">
        <button onClick={() => enregistrer.mutate()} disabled={enregistrer.isPending}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
          {enregistrer.isPending ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        {fait && <span className="text-xs text-emerald-700">Enregistré. La paie des mois ouverts est recalculée{aGenerale ? ' dans toutes les sociétés' : ''}, et le pointage l’affiche.</span>}
      </div>
    </section>
  )
}


/* L'I.R. : EN MARCHE OU À L'ARRÊT (BLOC 105), ET SES RÈGLES (BLOC 106).
   Éteint par défaut : la plupart des salaires n'en subissent pas.
   Éteint, aucun I.R. n'est retenu, ni sur le bulletin ni dans le calcul
   brut ⇄ net. Les règles sont pré-remplies avec la loi de finances 2027
   et se changent ici. Une base sans ces blocs grise ce qui lui manque. */
interface ParamsIr {
  ir_actif?: boolean | null
  ir_frais_pro_taux?: number | null
  ir_frais_pro_plafond_annuel?: number | null
  ir_deduction_personne?: number | null
  ir_deduction_plafond?: number | null
  plafond_cnss?: number | null
}

function InterrupteurIr({ companyId }: { companyId: string }) {
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: ['parametres-paie', companyId, 'ir'],
    queryFn: async () => {
      const { data, error } = await supabase.from('parametres_paie')
        .select('*').eq('company_id', companyId).maybeSingle()
      if (error) throw error
      return (data ?? {}) as ParamsIr
    },
  })
  const rafraichir = () => {
    qc.invalidateQueries({ queryKey: ['parametres-paie', companyId] })
    qc.invalidateQueries({ queryKey: ['taux-brut-net', companyId] })
    qc.invalidateQueries({ queryKey: ['bulletins'] })
  }
  const regler = useMutation({
    mutationFn: async (actif: boolean) => {
      const { error } = await supabase.rpc('regler_ir', { p_company: companyId, p_actif: actif })
      if (error) throw error
    },
    onSuccess: rafraichir,
  })

  const [fpTaux, setFpTaux] = useState<string | null>(null)
  const [fpPlafond, setFpPlafond] = useState<string | null>(null)
  const [ded, setDed] = useState<string | null>(null)
  const [dedMax, setDedMax] = useState<string | null>(null)
  const [plafondCnss, setPlafondCnss] = useState<string | null>(null)
  const [fait, setFait] = useState<string | null>(null)

  const d = q.data
  const v = (x: string | null, base: number | null | undefined, defaut: number) =>
    x ?? String(base ?? defaut).replace('.', ',')
  const nb = (x: string) => Number(x.replace(/\s/g, '').replace(',', '.'))

  const enregistrerRegles = useMutation({
    mutationFn: async () => {
      const valeurs = [v(fpTaux, d?.ir_frais_pro_taux, 45), v(fpPlafond, d?.ir_frais_pro_plafond_annuel, 35000),
                       v(ded, d?.ir_deduction_personne, 700), v(dedMax, d?.ir_deduction_plafond, 4200)].map(nb)
      if (valeurs.some((x) => !Number.isFinite(x) || x < 0)) {
        throw new Error('Chaque règle doit être un nombre positif.')
      }
      const { error } = await supabase.rpc('regler_regles_ir', {
        p_company: companyId, p_frais_pro_taux: valeurs[0], p_frais_pro_plafond_annuel: valeurs[1],
        p_deduction_personne: valeurs[2], p_deduction_plafond: valeurs[3],
      })
      if (error) throw error
    },
    onSuccess: () => {
      setFpTaux(null); setFpPlafond(null); setDed(null); setDedMax(null)
      setFait('regles'); rafraichir()
    },
  })
  const enregistrerPlafond = useMutation({
    mutationFn: async () => {
      const t = (plafondCnss ?? '').trim()
      const val = t === '' ? null : nb(t)
      if (val !== null && !(val > 0)) throw new Error('Le plafond doit être positif, ou vide.')
      const { error } = await supabase.rpc('regler_plafond_cnss', { p_company: companyId, p_plafond: val })
      if (error) throw error
    },
    onSuccess: () => { setPlafondCnss(null); setFait('plafond'); rafraichir() },
  })

  if (q.isLoading) return null
  const avecInterrupteur = d != null && 'ir_actif' in d
  const avecRegles = d != null && 'ir_frais_pro_taux' in d
  const actif = d?.ir_actif === true
  const champ = (libelle: string, aide: string, valeur: string, poser: (x: string) => void, unite: string) => (
    <label className="block">
      <span className="text-sm text-slate-800">{libelle}</span>
      <span className="block text-xs text-slate-500">{aide}</span>
      <span className="mt-1 flex items-center gap-1.5">
        <input value={valeur} onChange={(e) => { poser(e.target.value); setFait(null) }}
               inputMode="decimal" disabled={!avecRegles}
               className="w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-right text-sm tabular-nums disabled:bg-slate-100" />
        <span className="text-xs text-slate-500">{unite}</span>
      </span>
    </label>
  )

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">Impôt sur le revenu (I.R.)</h2>
      <label className="mt-3 flex items-start gap-2 text-sm text-slate-800">
        <input type="checkbox" className="mt-0.5" checked={actif}
               disabled={!avecInterrupteur || regler.isPending}
               onChange={(e) => regler.mutate(e.target.checked)} />
        <span>
          Retenir l’I.R. sur les salaires
          <span className="block text-xs text-slate-500">
            Désactivé : aucun I.R. n’est retenu, ni sur les bulletins ni dans le calcul
            brut ⇄ net de la fiche employé. Activé : l’I.R. suit les règles et le barème
            ci-dessous, et le nombre de personnes à charge de la fiche de chaque agent.
          </span>
          {!avecInterrupteur && (
            <span className="mt-1 block text-xs text-amber-700">
              La base n’a pas encore la mise à jour BLOC 105.
            </span>
          )}
        </span>
      </label>
      {regler.error && (
        <div className="mt-3"><ErrorNote>{messageErreur(regler.error as Error)}</ErrorNote></div>
      )}

      <div className="mt-5 border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-slate-800">Règles de calcul</h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Base imposable = brut − C.N.S.S. − A.M.O. − frais professionnels. Puis le barème,
          puis la réduction pour personnes à charge. Pré-rempli avec la loi de finances 2027.
        </p>
        {!avecRegles && (
          <p className="mt-1 text-xs text-amber-700">La base n’a pas encore la mise à jour BLOC 106.</p>
        )}
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {champ('Frais professionnels', 'En % du salaire brut.',
                 v(fpTaux, d?.ir_frais_pro_taux, 45), setFpTaux, '%')}
          {champ('Plafond des frais professionnels', 'Par an (35 000 DH = 2 916,67 DH par mois).',
                 v(fpPlafond, d?.ir_frais_pro_plafond_annuel, 35000), setFpPlafond, 'DH / an')}
          {champ('Réduction par personne à charge', 'Par an, ôtée de l’I.R.',
                 v(ded, d?.ir_deduction_personne, 700), setDed, 'DH / an')}
          {champ('Plafond de la réduction', 'Par an, toutes personnes comprises.',
                 v(dedMax, d?.ir_deduction_plafond, 4200), setDedMax, 'DH / an')}
        </div>
        {enregistrerRegles.error && (
          <div className="mt-3"><ErrorNote>{messageErreur(enregistrerRegles.error as Error)}</ErrorNote></div>
        )}
        <div className="mt-3 flex items-center gap-3">
          <button onClick={() => enregistrerRegles.mutate()} disabled={!avecRegles || enregistrerRegles.isPending}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
            {enregistrerRegles.isPending ? 'Enregistrement…' : 'Enregistrer les règles'}
          </button>
          {fait === 'regles' && <span className="text-xs text-emerald-700">Enregistré.</span>}
        </div>
      </div>

      <div className="mt-5 border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-slate-800">Plafond de la C.N.S.S.</h3>
        <p className="mt-0.5 text-xs text-slate-500">
          La loi plafonne la cotisation à 6 000 DH de salaire par mois. Vide, elle porte sur tout
          le brut, comme aujourd’hui. Il change le bulletin des salaires au-delà du plafond,
          même I.R. désactivé ; la paie des lignes ne le lit pas.
        </p>
        <div className="mt-2 flex items-center gap-1.5">
          <input value={plafondCnss ?? (d?.plafond_cnss != null ? String(d.plafond_cnss).replace('.', ',') : '')}
                 onChange={(e) => { setPlafondCnss(e.target.value); setFait(null) }}
                 inputMode="decimal" placeholder="vide" disabled={!avecRegles}
                 className="w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-right text-sm tabular-nums disabled:bg-slate-100" />
          <span className="text-xs text-slate-500">DH / mois</span>
          <button onClick={() => enregistrerPlafond.mutate()}
                  disabled={!avecRegles || plafondCnss === null || enregistrerPlafond.isPending}
                  className="ms-2 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
            Enregistrer
          </button>
          {fait === 'plafond' && <span className="text-xs text-emerald-700">Enregistré.</span>}
        </div>
        {enregistrerPlafond.error && (
          <div className="mt-3"><ErrorNote>{messageErreur(enregistrerPlafond.error as Error)}</ErrorNote></div>
        )}
      </div>

      <div className="mt-5 border-t border-slate-100 pt-4">
        <BaremeIgr />
        <p className="mt-2 text-xs text-slate-500">
          Le barème est mensuel et commun à toutes les sociétés. Pré-rempli avec 2027 :
          exonéré jusqu’à 5 000 DH par mois, puis 10, 20, 34 et 37 %.
        </p>
      </div>
    </section>
  )
}
