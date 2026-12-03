import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { estAdministrateur } from '../../lib/roles'
import { formatDateFr } from '../../lib/dates'
import { useSites, useSitesPrincipaux } from '../../lib/queries'
import { lireTout } from '../../lib/pagination'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import GardeFou from '../../components/GardeFou'

/** Ce qu'il faut d'un agent pour le choisir dans une liste. */
interface AgentDuSite {
  id: string
  nom_prenom: string
  matricule: number | null
}

/**
 * LES PARAMÈTRES.
 *
 * Ce qui se règle une fois et sert partout : les raccourcis de saisie,
 * les agents dont le mois se remplit tout seul, les sections confiées à
 * chaque compte, et les postes depuis lesquels on se connecte.
 *
 * Réservée à l'administrateur — et pas seulement dans le menu : chaque
 * fonction appelée ici le vérifie en base. Quelqu'un qui taperait
 * l'adresse n'obtiendrait que des refus.
 */

const ONGLETS = [
  { cle: 'raccourcis', titre: 'Raccourcis de pointage' },
  { cle: 'programmes', titre: 'Agents programmés' },
  { cle: 'permissions', titre: 'Permissions' },
  { cle: 'postes', titre: 'Postes' },
  { cle: 'paie', titre: 'Paramètres de paie' },
] as const

type Onglet = (typeof ONGLETS)[number]['cle']

export default function ParametresPage() {
  const { profile } = useAuth()
  const [onglet, setOnglet] = useState<Onglet>('raccourcis')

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

      {/* Chaque onglet dans son garde-fou : une panne de l'un ne vide
          pas l'écran des autres. */}
      <GardeFou nom={`l’onglet ${onglet}`} key={onglet}>
        {onglet === 'raccourcis' && <Raccourcis />}
        {onglet === 'programmes' && <AgentsProgrammes />}
        {onglet === 'permissions' && <Permissions />}
        {onglet === 'postes' && <Postes />}
        {onglet === 'paie' && <ParametresPaie />}
      </GardeFou>
    </div>
  )
}

// ══════════════════════════════════════════════ 13a. RACCOURCIS ═══

interface Raccourci {
  id: string
  nom: string
  jours_cible: number
  statut_travail: string
  jours_repos: number[]
  ordre: number
  actif: boolean
}

const JOURS_SEMAINE = [
  { n: 1, nom: 'Lundi' }, { n: 2, nom: 'Mardi' }, { n: 3, nom: 'Mercredi' },
  { n: 4, nom: 'Jeudi' }, { n: 5, nom: 'Vendredi' }, { n: 6, nom: 'Samedi' },
  { n: 7, nom: 'Dimanche' },
]

/**
 * Les jours de repos, en toutes lettres.
 *
 * La liste peut revenir vide, nulle, ou absente — une programmation
 * d'avant ce réglage, une colonne non remplie. Lire `.length` dessus
 * vidait l'écran entier : c'est ce qui blanchissait les agents
 * programmés. On la ramène d'abord à une liste.
 */
const nomDesJours = (jours: number[] | null | undefined) => {
  const liste = Array.isArray(jours) ? jours : []
  return liste.length === 0
    ? 'aucun repos'
    : liste.map((j) => JOURS_SEMAINE.find((x) => x.n === j)?.nom ?? j).join(', ')
}

function Raccourcis() {
  const qc = useQueryClient()
  const [edite, setEdite] = useState<Raccourci | 'nouveau' | null>(null)

  const liste = useQuery({
    queryKey: ['raccourcis'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('raccourcis_pointage').select('*').order('ordre')
      if (error) throw error
      return data as Raccourci[]
    },
  })

  const compte = useQuery({
    queryKey: ['raccourcis-usage', (liste.data ?? []).map((r) => r.id).join(',')],
    enabled: (liste.data ?? []).length > 0,
    queryFn: async () => {
      const m = new Map<string, number>()
      for (const r of liste.data ?? []) {
        const { data } = await supabase.rpc('agents_du_raccourci', { p_id: r.id })
        m.set(r.id, Number(data ?? 0))
      }
      return m
    },
  })

  const supprimer = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc('supprimer_raccourci', { p_id: id })
      if (error) throw error
      return data as string
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['raccourcis'] })
      qc.invalidateQueries({ queryKey: ['agents-programmes'] })
    },
  })

  return (
    <div>
      <p className="mb-4 text-sm text-slate-600">
        Ce que propose le bouton <strong>+</strong> au bout de chaque ligne d’agent. Un
        raccourci écrit des journées ordinaires — X et R — exactement comme si on les
        avait saisies à la main. Il ne touche jamais un montant, n’écrase jamais une
        saisie manuelle, et ne pointe jamais l’avenir.
      </p>

      <div className="mb-4">
        <button
          onClick={() => setEdite('nouveau')}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          + Raccourci
        </button>
      </div>

      {liste.isLoading && <Spinner label="Chargement…" />}
      {supprimer.error && <ErrorNote>{(supprimer.error as Error).message}</ErrorNote>}
      {supprimer.data && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {supprimer.data}
        </p>
      )}

      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {(liste.data ?? []).map((r) => {
          const n = compte.data?.get(r.id) ?? 0
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-900">
                  {r.nom}
                  {!r.actif && <span className="ml-2 text-xs text-slate-400">inactif</span>}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {r.jours_cible} jours · {r.statut_travail} les jours travaillés ·
                  repos : {nomDesJours(r.jours_repos)}
                </span>
              </span>
              <span className="shrink-0 text-xs text-slate-500">
                {n === 0 ? 'personne' : `${n} agent${n > 1 ? 's' : ''}`}
              </span>
              <button
                onClick={() => setEdite(r)}
                className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Modifier
              </button>
              <button
                onClick={() => {
                  const message = n > 0
                    ? `${n} agent(s) suivent ce raccourci. Le supprimer arrêtera leur `
                      + 'programmation — ce qui est déjà pointé reste. Continuer ?'
                    : 'Supprimer ce raccourci ?'
                  if (window.confirm(message)) supprimer.mutate(r.id)
                }}
                className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
              >
                Supprimer
              </button>
            </li>
          )
        })}
      </ul>

      {edite && (
        <FicheRaccourci
          raccourci={edite === 'nouveau' ? null : edite}
          onClose={() => setEdite(null)}
          onEnregistre={() => {
            qc.invalidateQueries({ queryKey: ['raccourcis'] })
            setEdite(null)
          }}
        />
      )}
    </div>
  )
}

function FicheRaccourci({
  raccourci, onClose, onEnregistre,
}: {
  raccourci: Raccourci | null
  onClose: () => void
  onEnregistre: () => void
}) {
  const [nom, setNom] = useState(raccourci?.nom ?? '')
  const [jours, setJours] = useState(String(raccourci?.jours_cible ?? 26))
  const [statut, setStatut] = useState(raccourci?.statut_travail ?? 'X')
  const [repos, setRepos] = useState<number[]>(
    Array.isArray(raccourci?.jours_repos) ? raccourci!.jours_repos : [7],
  )
  const [actif, setActif] = useState(raccourci?.actif ?? true)

  const enregistrer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('enregistrer_raccourci', {
        p_id: raccourci?.id ?? null,
        p_nom: nom,
        p_jours_cible: Number(jours),
        p_statut: statut,
        p_jours_repos: repos,
        p_actif: actif,
        p_ordre: raccourci?.ordre ?? 10,
      })
      if (error) throw error
    },
    onSuccess: onEnregistre,
  })

  const cls = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'

  return (
    <div className="modale fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
         onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
           onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          {raccourci ? 'Modifier le raccourci' : 'Nouveau raccourci'}
        </h2>

        <label className="mb-1 block text-sm font-medium text-slate-700">Nom</label>
        <input autoFocus value={nom} onChange={(e) => setNom(e.target.value)}
               placeholder="ex. 22 jours (vendredi repos)" className={`${cls} mb-3`} />

        <label className="mb-1 block text-sm font-medium text-slate-700">
          Jours de travail visés
        </label>
        <input type="number" min={1} max={31} value={jours}
               onChange={(e) => setJours(e.target.value)} className={`${cls} mb-1`} />
        <p className="mb-3 text-xs text-slate-500">
          Ce nombre devient aussi les « jours de travail » de l’agent à qui on applique
          le raccourci.
        </p>

        <label className="mb-1 block text-sm font-medium text-slate-700">
          Lettre des journées travaillées
        </label>
        <select value={statut} onChange={(e) => setStatut(e.target.value)}
                className={`${cls} mb-3`}>
          <option value="X">X — Présent</option>
          <option value="XX">XX — Deux gardes</option>
          <option value="RT">RT — Repos travaillé</option>
        </select>

        <span className="mb-1 block text-sm font-medium text-slate-700">
          Jours de repos de la semaine
        </span>
        <div className="mb-3 grid grid-cols-2 gap-1.5">
          {JOURS_SEMAINE.map((j) => (
            <label key={j.n} className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={repos.includes(j.n)}
                onChange={() => setRepos((l) =>
                  l.includes(j.n) ? l.filter((x) => x !== j.n) : [...l, j.n].sort())}
                className="size-4"
              />
              {j.nom}
            </label>
          ))}
        </div>

        <label className="mb-3 flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={actif}
                 onChange={(e) => setActif(e.target.checked)} className="size-4" />
          Proposé dans le menu « + »
        </label>

        {enregistrer.error && (
          <div className="mb-3"><ErrorNote>{(enregistrer.error as Error).message}</ErrorNote></div>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={onClose}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
            Annuler
          </button>
          <button
            onClick={() => enregistrer.mutate()}
            disabled={!nom.trim() || enregistrer.isPending}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            {enregistrer.isPending ? '…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════ 13b + 13c. AGENTS PROGRAMMÉS ═══

interface AgentProgramme {
  programmation_id: string
  employee_id: string
  nom_prenom: string
  matricule: number | null
  societe: string
  site_principal: string | null
  annexe: string | null
  raccourci: string | null
  jours_cible: number
  jours_repos: number[]
  depuis: string
  dernier_jour: string | null
}

function AgentsProgrammes() {
  const qc = useQueryClient()
  const [recherche, setRecherche] = useState('')
  const [filtreSociete, setFiltreSociete] = useState('')
  const [choisis, setChoisis] = useState<Set<string>>(new Set())
  const [ajout, setAjout] = useState(false)

  const liste = useQuery({
    queryKey: ['agents-programmes'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('agents_programmes')
      if (error) throw error
      return data as AgentProgramme[]
    },
  })

  const arreter = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const employeeId of ids) {
        const { error } = await supabase.rpc('arreter_programmation', {
          p_employee: employeeId,
        })
        if (error) throw error
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agents-programmes'] })
      setChoisis(new Set())
    },
  })

  const q = recherche.trim().toLowerCase()
  const lignes = (liste.data ?? []).filter((a) =>
    (!filtreSociete || a.societe === filtreSociete)
    && (!q || a.nom_prenom.toLowerCase().includes(q)
      || (a.annexe ?? '').toLowerCase().includes(q)
      || (a.site_principal ?? '').toLowerCase().includes(q)))
  const societes = [...new Set((liste.data ?? []).map((a) => a.societe))].sort()

  return (
    <div>
      <p className="mb-4 text-sm text-slate-600">
        Les agents dont le mois se remplit tout seul, toutes sociétés confondues.
        Arrêter une programmation stoppe les saisies à venir — ce qui est déjà pointé
        reste tel quel.
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Chercher un agent, un site…"
          className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        {societes.length > 1 && (
          <select value={filtreSociete} onChange={(e) => setFiltreSociete(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Toutes les sociétés</option>
            {societes.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        )}
        <button
          onClick={() => setAjout(true)}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          + Programmer un agent
        </button>
        {choisis.size > 0 && (
          <button
            onClick={() => arreter.mutate([...choisis])}
            disabled={arreter.isPending}
            className="ml-auto rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 disabled:opacity-40"
          >
            {arreter.isPending ? '…' : `Arrêter (${choisis.size})`}
          </button>
        )}
      </div>

      {liste.isLoading && <Spinner label="Chargement…" />}
      {arreter.error && <ErrorNote>{(arreter.error as Error).message}</ErrorNote>}
      {!liste.isLoading && lignes.length === 0 && (
        <EmptyState>Aucun agent programmé pour le moment.</EmptyState>
      )}

      {lignes.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {lignes.map((a) => (
            <li key={a.programmation_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <input
                type="checkbox"
                checked={choisis.has(a.employee_id)}
                onChange={() => setChoisis((p) => {
                  const n = new Set(p)
                  if (n.has(a.employee_id)) n.delete(a.employee_id)
                  else n.add(a.employee_id)
                  return n
                })}
                className="size-4 shrink-0"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-900">
                  {a.nom_prenom}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {a.societe}
                  {a.site_principal ? ` · ${a.site_principal}` : ''}
                  {a.annexe ? ` — ${a.annexe}` : ''}
                </span>
              </span>
              <span className="shrink-0 text-right text-xs text-slate-500">
                <span className="block">
                  {a.raccourci ?? `${a.jours_cible ?? '—'} jours`}
                </span>
                <span className="block">repos : {nomDesJours(a.jours_repos)}</span>
                <span className="block text-slate-400">
                  depuis le {formatDateFr(a.depuis)}
                </span>
              </span>
              <button
                onClick={() => arreter.mutate([a.employee_id])}
                className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50"
              >
                Arrêter
              </button>
            </li>
          ))}
        </ul>
      )}

      {ajout && (
        <ProgrammerUnAgent
          onClose={() => setAjout(false)}
          onFait={() => {
            qc.invalidateQueries({ queryKey: ['agents-programmes'] })
            setAjout(false)
          }}
        />
      )}
    </div>
  )
}

/** On choisit d'abord le site, puis l'agent, puis son rythme. */
function ProgrammerUnAgent({
  onClose, onFait,
}: { onClose: () => void; onFait: () => void }) {
  const { companyId } = useParams()
  const { data: annexes } = useSites(companyId)
  const { data: principaux } = useSitesPrincipaux(companyId)
  const [site, setSite] = useState('')
  const [employe, setEmploye] = useState('')
  const [jours, setJours] = useState('26')
  const [repos, setRepos] = useState<number[]>([7])

  const agents = useQuery({
    queryKey: ['employes-du-site-programmation', site],
    enabled: Boolean(site),
    queryFn: async () => await lireTout<AgentDuSite>((de, a) => supabase
      .from('employees')
      .select('id, nom_prenom, matricule')
      .eq('site_id', site)
      .eq('actif', true)
      .is('archive_le', null)
      .order('nom_prenom')
      .order('id')
      .range(de, a)),
  })

  const programmer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('programmer_agent', {
        p_employee: employe,
        p_raccourci: null,
        p_jours_cible: Number(jours),
        p_jours_repos: repos,
        p_statut: 'X',
      })
      if (error) throw error
    },
    onSuccess: onFait,
  })

  const cls = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'
  const nomPrincipal = (id: string | null) =>
    id ? ((principaux ?? []).find((p) => p.id === id)?.name ?? '') : ''

  return (
    <div className="modale fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
         onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
           onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-1 text-lg font-semibold text-slate-900">Programmer un agent</h2>
        <p className="mb-4 text-sm text-slate-500">
          Son mois se remplira tout seul, jour après jour. Les journées déjà saisies à
          la main ne sont jamais écrasées.
        </p>

        <label className="mb-1 block text-sm font-medium text-slate-700">Site</label>
        <select value={site} onChange={(e) => { setSite(e.target.value); setEmploye('') }}
                className={`${cls} mb-3`}>
          <option value="">— Choisir un site —</option>
          {(annexes ?? []).map((a) => (
            <option key={a.id} value={a.id}>
              {nomPrincipal(a.site_principal_id)}{a.site_principal_id ? ' — ' : ''}{a.name}
            </option>
          ))}
        </select>

        <label className="mb-1 block text-sm font-medium text-slate-700">Agent</label>
        <select value={employe} onChange={(e) => setEmploye(e.target.value)}
                disabled={!site} className={`${cls} mb-3 disabled:bg-slate-50`}>
          <option value="">
            {site ? '— Choisir un agent —' : '— Choisir d’abord un site —'}
          </option>
          {(agents.data ?? []).map((e) => (
            <option key={e.id} value={e.id}>
              {e.matricule != null ? `${e.matricule} — ` : ''}{e.nom_prenom}
            </option>
          ))}
        </select>

        <label className="mb-1 block text-sm font-medium text-slate-700">
          Jours de travail
        </label>
        <input type="number" min={1} max={31} value={jours}
               onChange={(e) => setJours(e.target.value)} className={`${cls} mb-3`} />

        <span className="mb-1 block text-sm font-medium text-slate-700">
          Jours de repos de la semaine
        </span>
        <div className="mb-3 grid grid-cols-2 gap-1.5">
          {JOURS_SEMAINE.map((j) => (
            <label key={j.n} className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={repos.includes(j.n)}
                     onChange={() => setRepos((l) =>
                       l.includes(j.n) ? l.filter((x) => x !== j.n) : [...l, j.n].sort())}
                     className="size-4" />
              {j.nom}
            </label>
          ))}
        </div>

        {programmer.error && (
          <div className="mb-3"><ErrorNote>{(programmer.error as Error).message}</ErrorNote></div>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={onClose}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
            Annuler
          </button>
          <button
            onClick={() => programmer.mutate()}
            disabled={!employe || programmer.isPending}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            {programmer.isPending ? '…' : 'Programmer'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ════════════════════════════════════════════ 13d. PERMISSIONS ═══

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
      {(decider.error || supprimer.error) && (
        <ErrorNote>{((decider.error ?? supprimer.error) as Error).message}</ErrorNote>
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
                  if (window.confirm('Supprimer ce poste ? Il devra être autorisé de nouveau.')) {
                    supprimer.mutate(p.id)
                  }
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

function ParametresPaie() {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
      <p className="text-sm font-medium text-slate-700">Bientôt disponible</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
        Les réglages de paie viendront ici. Rien n’y est encore réglable, et aucun
        calcul de paie ne dépend de cet onglet.
      </p>
    </div>
  )
}
