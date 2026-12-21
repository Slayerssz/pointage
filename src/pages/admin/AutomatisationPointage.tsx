import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { estAdministrateur } from '../../lib/roles'
import { formatDateFr } from '../../lib/dates'
import { useSites, useSitesPrincipaux } from '../../lib/queries'
import { lireTout } from '../../lib/pagination'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { messageErreur } from '../../lib/erreurBase'

/**
 * L'AUTOMATISATION DE POINTAGE.
 *
 * Ce qui s'appelait « raccourcis de pointage » et n'était qu'une liste
 * de modèles figés. Une automatisation est maintenant un objet qu'on
 * configure : un nom qu'on écrit soi-même, les jours de repos — qui se
 * changent à tout moment —, la lettre des jours travaillés et celle des
 * jours de repos.
 *
 * ELLE ÉCRIT JOUR APRÈS JOUR, jamais d'avance. Un mois posé d'avance
 * affirme ce que personne n'a encore fait. L'exception se demande
 * explicitement, site par site : « saisie avant l'arrivée du jour ».
 *
 * ET LA MAIN L'EMPORTE TOUJOURS : une case écrite par quelqu'un n'est
 * jamais reprise, et retirer l'automatisation ne défait que ce que le
 * logiciel avait posé.
 */

export const JOURS = [
  { n: 1, court: 'Lun' }, { n: 2, court: 'Mar' }, { n: 3, court: 'Mer' },
  { n: 4, court: 'Jeu' }, { n: 5, court: 'Ven' }, { n: 6, court: 'Sam' },
  { n: 7, court: 'Dim' },
]

/** Les lettres qu'une case peut porter, et ce qu'elles valent. */
const LETTRES = [
  { code: 'X', libelle: 'X — journée travaillée' },
  { code: 'X05', libelle: 'X05 — demi-journée' },
  { code: 'X15', libelle: 'X15 — une journée et demie' },
  { code: 'XX', libelle: 'XX — double garde (24 h)' },
  { code: 'RT', libelle: 'RT — repos travaillé' },
  { code: 'R', libelle: 'R — repos' },
  { code: 'C', libelle: 'C — congé' },
  { code: 'M', libelle: 'M — maladie' },
]

export function nomDesJours(jours: number[] | null | undefined): string {
  const liste = Array.isArray(jours) ? jours : []
  if (liste.length === 0) return 'aucun repos'
  return liste.map((n) => JOURS.find((j) => j.n === n)?.court ?? String(n)).join(', ')
}

interface Automatisation {
  id: string
  company_id: string | null
  nom: string
  jours_repos: number[]
  lettre_travail: string
  lettre_repos: string
  actif: boolean
}

/** La liste des automatisations, et leur éditeur. */
export function Automatisations() {
  const qc = useQueryClient()
  const [fiche, setFiche] = useState<Automatisation | 'nouvelle' | null>(null)

  const liste = useQuery({
    queryKey: ['automatisations', 'toutes'],
    queryFn: async (): Promise<Automatisation[]> => {
      const { data, error } = await supabase
        .from('automatisations').select('*').order('cree_le')
      if (error) throw error
      return data as Automatisation[]
    },
  })

  const usage = useQuery({
    queryKey: ['automatisations-usage'],
    queryFn: async (): Promise<Map<string, number>> => {
      const { data, error } = await supabase.rpc('agents_automatises')
      if (error) throw error
      const m = new Map<string, number>()
      for (const a of (data ?? []) as { automatisation_id: string }[]) {
        m.set(a.automatisation_id, (m.get(a.automatisation_id) ?? 0) + 1)
      }
      return m
    },
  })

  const supprimer = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('supprimer_automatisation', { p_id: id })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['automatisations'] })
      qc.invalidateQueries({ queryKey: ['automatisations-usage'] })
      qc.invalidateQueries({ queryKey: ['agents-automatises'] })
      qc.invalidateQueries({ queryKey: ['pointages-des-annexes'] })
    },
  })

  const dupliquer = useMutation({
    mutationFn: async (a: Automatisation) => {
      const { error } = await supabase.rpc('enregistrer_automatisation', {
        p_id: null,
        p_nom: `${a.nom} (copie)`,
        p_jours_repos: a.jours_repos,
        p_lettre_travail: a.lettre_travail,
        p_lettre_repos: a.lettre_repos,
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['automatisations'] }),
  })

  return (
    <div>
      <p className="mb-4 text-sm text-slate-600">
        Une automatisation porte un nom que vous écrivez, des jours de repos que vous
        changez quand vous voulez, et les lettres de votre choix. Elle remplit les
        journées <strong>jour après jour</strong>, jamais d’avance — sauf pour un site
        dont vous ouvrez expressément la « saisie avant l’arrivée du jour ».
      </p>

      <div className="mb-4 flex flex-wrap gap-2">
        <button
          onClick={() => setFiche('nouvelle')}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          + Automatisation
        </button>
      </div>

      {liste.isLoading && <Spinner label="Chargement…" />}
      {/* L'erreur de lecture, dite en clair : une fonction absente est
          un bloc SQL qui n'a pas été lancé, pas une panne de l'écran. */}
      {liste.error && !liste.data && (
        <div className="mb-4">
          <ErrorNote>{messageErreur(liste.error as Error)}</ErrorNote>
        </div>
      )}
      {supprimer.error && <ErrorNote>{messageErreur(supprimer.error as Error)}</ErrorNote>}
      {!liste.isLoading && (liste.data ?? []).length === 0 && (
        <EmptyState>Aucune automatisation. Créez-en une.</EmptyState>
      )}

      {(liste.data ?? []).length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {(liste.data ?? []).map((a) => {
            const combien = usage.data?.get(a.id) ?? 0
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">
                    {a.nom}
                  </span>
                  <span className="block truncate text-xs text-slate-500">
                    repos : {nomDesJours(a.jours_repos)} · travaillé : {a.lettre_travail}
                    {' '}· repos : {a.lettre_repos}
                    {combien > 0 && ` · ${combien} agent(s)`}
                  </span>
                </span>
                <button
                  onClick={() => setFiche(a)}
                  className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Modifier
                </button>
                <button
                  onClick={() => dupliquer.mutate(a)}
                  className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Dupliquer
                </button>
                <button
                  onClick={() => {
                    if (window.confirm(
                      combien > 0
                        ? `${combien} agent(s) suivent « ${a.nom} ». La supprimer défait `
                          + 'les journées qu’elle a posées — les saisies à la main restent. '
                          + 'Continuer ?'
                        : `Supprimer « ${a.nom} » ?`,
                    )) supprimer.mutate(a.id)
                  }}
                  disabled={supprimer.isPending}
                  className="shrink-0 rounded-lg border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-40"
                >
                  Supprimer
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {fiche && (
        <FicheAutomatisation
          automatisation={fiche === 'nouvelle' ? null : fiche}
          onClose={() => setFiche(null)}
          onEnregistre={() => {
            qc.invalidateQueries({ queryKey: ['automatisations'] })
            setFiche(null)
          }}
        />
      )}
    </div>
  )
}

function FicheAutomatisation({
  automatisation, onClose, onEnregistre,
}: {
  automatisation: Automatisation | null
  onClose: () => void
  onEnregistre: () => void
}) {
  const [nom, setNom] = useState(automatisation?.nom ?? '')
  const [repos, setRepos] = useState<number[]>(
    Array.isArray(automatisation?.jours_repos) ? automatisation!.jours_repos : [7],
  )
  const [travail, setTravail] = useState(automatisation?.lettre_travail ?? 'X')
  const [lettreRepos, setLettreRepos] = useState(automatisation?.lettre_repos ?? 'R')

  const enregistrer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('enregistrer_automatisation', {
        p_id: automatisation?.id ?? null,
        p_nom: nom,
        p_jours_repos: repos,
        p_lettre_travail: travail,
        p_lettre_repos: lettreRepos,
      })
      if (error) throw error
    },
    onSuccess: onEnregistre,
  })

  const basculer = (n: number) => setRepos((p) =>
    p.includes(n) ? p.filter((x) => x !== n) : [...p, n].sort((a, b) => a - b))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          {automatisation ? 'Modifier l’automatisation' : 'Nouvelle automatisation'}
        </h2>

        <label className="mb-1 block text-sm font-medium text-slate-700">Nom</label>
        <input
          autoFocus
          value={nom}
          onChange={(e) => setNom(e.target.value)}
          placeholder="26 jours repos samedi"
          className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <p className="mb-1 text-sm font-medium text-slate-700">Jours de repos</p>
        <div className="mb-1 flex flex-wrap gap-1.5">
          {JOURS.map((j) => (
            <button
              key={j.n}
              onClick={() => basculer(j.n)}
              className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${
                repos.includes(j.n)
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {j.court}
            </button>
          ))}
        </div>
        <p className="mb-4 text-xs text-slate-400">
          Modifiable à tout moment : le changement vaut à partir d’aujourd’hui, jamais
          sur les mois passés.
        </p>

        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Lettre des jours travaillés
            </span>
            <select value={travail} onChange={(e) => setTravail(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              {LETTRES.map((l) => (
                <option key={l.code} value={l.code}>{l.libelle}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Lettre des jours de repos
            </span>
            <select value={lettreRepos} onChange={(e) => setLettreRepos(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              {LETTRES.map((l) => (
                <option key={l.code} value={l.code}>{l.libelle}</option>
              ))}
            </select>
          </label>
        </div>

        {enregistrer.error && (
          <div className="mb-3"><ErrorNote>{messageErreur(enregistrer.error as Error)}</ErrorNote></div>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={onClose}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Annuler
          </button>
          <button
            onClick={() => enregistrer.mutate()}
            disabled={!nom.trim() || enregistrer.isPending}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {enregistrer.isPending ? '…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  )
}

interface AgentAutomatise {
  employee_id: string
  nom_prenom: string
  matricule: number | null
  societe: string
  site_principal: string | null
  annexe: string | null
  automatisation_id: string
  automatisation: string
  jours_repos: number[]
  lettre_travail: string
  lettre_repos: string
  depuis: string
  dernier_jour: string | null
  actif: boolean
  herite: boolean
  saisie_avant_jour: boolean
  journees_auto: number
}

/**
 * LA FENÊTRE « AGENTS AUTOMATISÉS ».
 *
 * Qui se remplit tout seul, avec quoi, et depuis quand. On y arrête ou
 * l'on y retire — un agent, ou dix d'un coup — sans que rien ne casse :
 * chaque appel est indépendant, une erreur sur l'un n'empêche pas les
 * autres, et ce qui a été fait est dit.
 *
 * ARRÊTER n'efface rien ; RETIRER défait les journées que le logiciel a
 * posées, et seulement celles-là, dans les mois encore ouverts.
 */
export function AgentsAutomatises() {
  const qc = useQueryClient()
  const { profile } = useAuth()
  const estAdmin = estAdministrateur(profile?.role)
  const [recherche, setRecherche] = useState('')
  const [filtreSociete, setFiltreSociete] = useState('')
  const [choisis, setChoisis] = useState<Set<string>>(new Set())
  const [ajout, setAjout] = useState(false)
  const [compte, setCompte] = useState<string | null>(null)

  const liste = useQuery({
    queryKey: ['agents-automatises', 'liste'],
    queryFn: async (): Promise<AgentAutomatise[]> => {
      const { data, error } = await supabase.rpc('agents_automatises')
      if (error) throw error
      return (data ?? []) as AgentAutomatise[]
    },
  })

  const rafraichir = () => {
    qc.invalidateQueries({ queryKey: ['agents-automatises'] })
    qc.invalidateQueries({ queryKey: ['automatisations-usage'] })
    qc.invalidateQueries({ queryKey: ['pointages-des-annexes'] })
    qc.invalidateQueries({ queryKey: ['periode-du-mois'] })
    setChoisis(new Set())
  }

  /**
   * UN PAR UN, ET SANS S'ARRÊTER AU PREMIER REFUS.
   *
   * Dix agents cochés, l'un d'eux dans un mois validé : les neuf autres
   * doivent passer quand même. On compte ce qui a été fait et l'on dit
   * ce qui a résisté, au lieu de tout abandonner.
   */
  const agir = useMutation({
    mutationFn: async (
      { ids, quoi }: { ids: string[]; quoi: 'arreter' | 'retirer' },
    ) => {
      let faits = 0
      let journees = 0
      const refus: string[] = []
      for (const id of ids) {
        const { data, error } = quoi === 'arreter'
          ? await supabase.rpc('arreter_automatisation_agent', { p_employee: id })
          : await supabase.rpc('retirer_automatisation_agent', {
              p_employee: id, p_defaire: true,
            })
        if (error) { refus.push(error.message); continue }
        faits += 1
        journees += Number(data ?? 0)
      }
      return { faits, journees, refus }
    },
    onSuccess: (r) => {
      setCompte(
        `${r.faits} agent(s) traité(s)`
        + (r.journees > 0 ? `, ${r.journees} journée(s) automatique(s) retirée(s)` : '')
        + (r.refus.length > 0 ? ` — ${r.refus.length} refus : ${r.refus[0]}` : ''),
      )
      window.setTimeout(() => setCompte(null), 10000)
      rafraichir()
    },
  })

  const q = recherche.trim().toLowerCase()
  const lignes = useMemo(() => (liste.data ?? []).filter((a) =>
    (!filtreSociete || a.societe === filtreSociete)
    && (!q || a.nom_prenom.toLowerCase().includes(q)
      || (a.annexe ?? '').toLowerCase().includes(q)
      || (a.site_principal ?? '').toLowerCase().includes(q)
      || a.automatisation.toLowerCase().includes(q))),
    [liste.data, filtreSociete, q])

  const societes = [...new Set((liste.data ?? []).map((a) => a.societe))].sort()

  return (
    <div>
      <p className="mb-4 text-sm text-slate-600">
        Les agents dont le mois se remplit tout seul, jour après jour, toutes sociétés
        confondues.
        <br />
        <strong>Arrêter</strong> cesse d’écrire la suite et laisse tout en place.{' '}
        <strong>Retirer</strong> défait en plus les journées posées par le logiciel —
        jamais celles qu’une main a écrites, jamais celles d’un mois déjà validé.
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Chercher un agent, un site, une automatisation…"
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
          + Automatiser
        </button>

        {choisis.size > 0 && (
          <span className="ml-auto flex flex-wrap gap-2">
            <button
              onClick={() => agir.mutate({ ids: [...choisis], quoi: 'arreter' })}
              disabled={agir.isPending}
              className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm font-semibold text-amber-900 disabled:opacity-40"
            >
              Arrêter ({choisis.size})
            </button>
            <button
              onClick={() => {
                if (window.confirm(
                  `Retirer l’automatisation de ${choisis.size} agent(s) et défaire les `
                  + 'journées que le logiciel a posées ?\n\nLes saisies à la main ne '
                  + 'seront pas touchées, ni les mois déjà validés.',
                )) agir.mutate({ ids: [...choisis], quoi: 'retirer' })
              }}
              disabled={agir.isPending}
              className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-800 disabled:opacity-40"
            >
              Retirer ({choisis.size})
            </button>
          </span>
        )}
      </div>

      {liste.isLoading && <Spinner label="Chargement…" />}
      {/* Une relecture qui échoue derrière une liste déjà à l'écran ne
          mérite pas un message rouge : la liste reste, et la prochaine
          relecture la mettra à jour. Seule une liste jamais lue le dit. */}
      {liste.error && !liste.data && (
        <div className="mb-4">
          <ErrorNote>Liste illisible : {messageErreur(liste.error as Error)}</ErrorNote>
        </div>
      )}
      {agir.error && <ErrorNote>{messageErreur(agir.error as Error)}</ErrorNote>}
      {compte && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {compte}
        </div>
      )}
      {!liste.isLoading && lignes.length === 0 && (
        <EmptyState>Aucun agent automatisé pour le moment.</EmptyState>
      )}

      {lignes.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {lignes.map((a) => (
            <li key={a.employee_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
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
                  {!a.actif && (
                    <span className="ml-2 text-xs text-slate-400">arrêtée</span>
                  )}
                  {a.herite && (
                    <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-800">
                      du site
                    </span>
                  )}
                  {a.saisie_avant_jour && (
                    <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                      saisie avant l’arrivée du jour
                    </span>
                  )}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {a.societe}
                  {a.site_principal ? ` · ${a.site_principal}` : ''}
                  {a.annexe ? ` — ${a.annexe}` : ''}
                </span>
              </span>
              <span className="shrink-0 text-right text-xs text-slate-500">
                <span className="block font-medium text-slate-700">{a.automatisation}</span>
                <span className="block">
                  repos : {nomDesJours(a.jours_repos)} · {a.lettre_travail}/{a.lettre_repos}
                </span>
                <span className="block text-slate-400">
                  depuis le {formatDateFr(a.depuis)} · {a.journees_auto} journée(s) posée(s)
                </span>
              </span>
              <button
                onClick={() => agir.mutate({ ids: [a.employee_id], quoi: 'arreter' })}
                disabled={agir.isPending}
                title="Cesse d’écrire la suite. Ce qui est posé reste."
                className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 disabled:opacity-40"
              >
                Arrêter
              </button>
              <button
                onClick={() => {
                  if (window.confirm(
                    `Retirer l’automatisation de ${a.nom_prenom} et défaire les `
                    + `${a.journees_auto} journée(s) que le logiciel a posées ?\n\n`
                    + 'Les saisies à la main ne seront pas touchées.',
                  )) agir.mutate({ ids: [a.employee_id], quoi: 'retirer' })
                }}
                disabled={agir.isPending}
                className="shrink-0 rounded-lg border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-40"
              >
                Retirer ({a.journees_auto})
              </button>
            </li>
          ))}
        </ul>
      )}

      {ajout && (
        <AutomatiserQuelquun
          estAdmin={estAdmin}
          onClose={() => setAjout(false)}
          onFait={() => { setAjout(false); rafraichir() }}
        />
      )}
    </div>
  )
}

/** Ce qu'il faut d'un agent pour le choisir dans une liste. */
interface AgentDuSite {
  id: string
  nom_prenom: string
  matricule: number | null
}

/**
 * AUTOMATISER : UN AGENT, OU UN SITE ENTIER.
 *
 * Le site est le geste courant — on automatise un lieu, et ses annexes
 * avec lui. Les agents qui y arriveront plus tard suivront, à la
 * prochaine ouverture du pointage ; celui qui a son automatisation à lui
 * la garde.
 */
function AutomatiserQuelquun({
  estAdmin, onClose, onFait,
}: { estAdmin: boolean; onClose: () => void; onFait: () => void }) {
  const { companyId } = useParams()
  const { data: annexes } = useSites(companyId)
  const { data: principaux } = useSitesPrincipaux(companyId)
  const [portee, setPortee] = useState<'site' | 'agent'>('site')
  const [site, setSite] = useState('')
  const [employe, setEmploye] = useState('')
  const [automatisation, setAutomatisation] = useState('')
  const [avantJour, setAvantJour] = useState(false)

  const autos = useQuery({
    queryKey: ['automatisations', 'actives'],
    queryFn: async (): Promise<Automatisation[]> => {
      const { data, error } = await supabase
        .from('automatisations').select('*').eq('actif', true).order('cree_le')
      if (error) throw error
      return data as Automatisation[]
    },
  })

  const agents = useQuery({
    queryKey: ['employes-du-site-automatisation', site],
    enabled: Boolean(site) && portee === 'agent',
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

  const siteChoisi = (annexes ?? []).find((s) => s.id === site)

  const poser = useMutation({
    mutationFn: async () => {
      if (portee === 'site') {
        // L'option du site d'abord : l'automatisation la lira en posant.
        if (estAdmin && siteChoisi
            && Boolean(siteChoisi.saisie_avant_jour) !== avantJour) {
          const { error: e1 } = await supabase.rpc('site_saisie_avant_jour', {
            p_site: site, p_ouvert: avantJour,
          })
          if (e1) throw e1
        }
        const { error } = await supabase.rpc('automatiser_site', {
          p_site: site, p_automatisation: automatisation,
        })
        if (error) throw error
      } else {
        const { error } = await supabase.rpc('automatiser_agent', {
          p_employee: employe, p_automatisation: automatisation, p_herite: false,
        })
        if (error) throw error
      }
    },
    onSuccess: onFait,
  })

  const nomPrincipal = (id: string | null) =>
    id ? ((principaux ?? []).find((p) => p.id === id)?.name ?? null) : null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Automatiser le pointage
        </h2>

        <div className="mb-4 flex overflow-hidden rounded-lg border border-slate-300">
          {([['site', 'Un site entier'], ['agent', 'Un agent']] as const)
            .map(([v, libelle]) => (
              <button
                key={v}
                onClick={() => setPortee(v)}
                className={`flex-1 px-3 py-2 text-sm font-medium ${
                  portee === v
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {libelle}
              </button>
            ))}
        </div>

        <label className="mb-1 block text-sm font-medium text-slate-700">
          {portee === 'site' ? 'Site (ses annexes suivent)' : 'Site de l’agent'}
        </label>
        <select
          value={site}
          onChange={(e) => {
            setSite(e.target.value)
            setEmploye('')
            const s = (annexes ?? []).find((x) => x.id === e.target.value)
            setAvantJour(Boolean(s?.saisie_avant_jour))
          }}
          className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">— Choisir —</option>
          {(annexes ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {nomPrincipal(s.site_principal_id) ? ` — ${nomPrincipal(s.site_principal_id)}` : ''}
            </option>
          ))}
        </select>

        {portee === 'agent' && (
          <>
            <label className="mb-1 block text-sm font-medium text-slate-700">Agent</label>
            <select
              value={employe}
              onChange={(e) => setEmploye(e.target.value)}
              disabled={!site}
              className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            >
              <option value="">{site ? '— Choisir —' : 'Choisissez d’abord le site'}</option>
              {(agents.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nom_prenom}{a.matricule != null ? ` (${a.matricule})` : ''}
                </option>
              ))}
            </select>
          </>
        )}

        <label className="mb-1 block text-sm font-medium text-slate-700">
          Automatisation
        </label>
        <select
          value={automatisation}
          onChange={(e) => setAutomatisation(e.target.value)}
          className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">— Choisir —</option>
          {(autos.data ?? []).map((a) => (
            <option key={a.id} value={a.id}>
              {a.nom} — repos {nomDesJours(a.jours_repos)} · {a.lettre_travail}
            </option>
          ))}
        </select>

        {portee === 'site' && (
          <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <label className={`flex items-start gap-2 text-sm ${
              estAdmin ? 'text-slate-700' : 'text-slate-400'
            }`}>
              <input
                type="checkbox"
                checked={avantJour}
                disabled={!estAdmin || !site}
                onChange={(e) => setAvantJour(e.target.checked)}
                className="mt-0.5 size-4"
              />
              <span>
                <strong>Saisie avant l’arrivée du jour</strong> pour ce site
                <span className="mt-0.5 block text-xs text-slate-500">
                  Fermée, l’automatisation s’arrête à aujourd’hui — c’est la règle.
                  Ouverte, elle remplit le mois entier d’avance. C’est ce qui laissait
                  la Présidence et le Ministère déjà remplis jusqu’au 31.
                  {!estAdmin && ' Réservé à l’administrateur.'}
                </span>
              </span>
            </label>
          </div>
        )}

        {poser.error && (
          <div className="mb-3"><ErrorNote>{messageErreur(poser.error as Error)}</ErrorNote></div>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={onClose}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Annuler
          </button>
          <button
            onClick={() => poser.mutate()}
            disabled={poser.isPending || !automatisation
              || (portee === 'site' ? !site : !employe)}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {poser.isPending ? '…' : 'Automatiser'}
          </button>
        </div>
      </div>
    </div>
  )
}
