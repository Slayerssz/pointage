import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { formatDateFr } from '../../lib/dates'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import AnalyticsPaie from '../../components/AnalyticsPaie'
import { useOption } from '../../lib/options'
import { lireTout } from '../../lib/pagination'

interface Dashboard {
  date: string
  entreprises: number
  employes_total: number
  employes_actifs: number
  employes_sortis: number
  retraite_atteinte: number
  retraite_proche: number
  presents_today: number
  en_attente_today: number
  refuses_today: number
  attendus_today: number
  absents_today: number
  repos_today: number
  par_entreprise: { nom: string; employes: number; actifs: number; retraite: number }[]
  par_qualification: { label: string; n: number }[]
  par_ville: { label: string; n: number }[]
  par_reglement: { label: string; n: number }[]
  age_tranches: Record<string, number>
  embauches_par_mois: { mois: string; n: number }[]
  pointages_semaine: { date: string; valides: number; en_attente: number; refuses: number }[]
}

export default function AnalyticsPage() {
  // Sélecteur d'entreprise : « toutes » ou une entreprise précise.
  const [scope, setScope] = useState<string>('all')
  // GRAPHIQUES INTERACTIFS (option) : une barre cliquée montre ses agents.
  const interactif = useOption('opt_graphiques_interactifs')
  const [choix, setChoix] = useState<Choix | null>(null)
  const choisir = (type: Choix['type']) =>
    interactif ? (label: string) => setChoix({ type, label }) : undefined
  // LA CINQUIÈME LISTE (BLOC 134) — chacune éteinte, rien ne change.
  const optParSuperviseur = useOption('opt_agents_par_superviseur')
  const optPyramide = useOption('opt_pyramide_ages')

  const { data: allCompanies } = useQuery({
    queryKey: ['companies-all'],
    queryFn: async () => {
      const { data, error } = await supabase.from('companies').select('id, name').order('name')
      if (error) throw error
      return data
    },
  })

  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', scope],
    queryFn: async (): Promise<Dashboard> => {
      const { data, error } = await supabase.rpc('admin_dashboard', {
        p_company: scope === 'all' ? null : scope,
      })
      if (error) throw error
      return data as Dashboard
    },
  })

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mb-1 text-xl font-semibold text-slate-900">Tableau de bord</h1>
          <p className="text-sm text-slate-500">
            {data ? `Données au ${formatDateFr(data.date)}` : 'Vue d’ensemble et statistiques'}
          </p>
        </div>
        <select
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="all">Toutes les entreprises</option>
          {allCompanies?.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>

      {isLoading && <Spinner label="Calcul des statistiques…" />}
      {error && <ErrorNote>Erreur : {error.message}</ErrorNote>}

      {data && (
        <div className="space-y-6">
          {/* Effectif */}
          <Section title="Effectif">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Entreprises" value={data.entreprises} />
              <Stat label="Employés (total)" value={data.employes_total} />
              <Stat label="En poste" value={data.employes_actifs} tone="green" />
              <Stat label="Sortis" value={data.employes_sortis} tone="slate" />
            </div>
          </Section>

          {/* Retraite */}
          <Section title="Retraite (65 ans)">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Âge de retraite atteint" value={data.retraite_atteinte} tone="red" />
              <Stat label="Proche (≤ 30 jours)" value={data.retraite_proche} tone="amber" />
            </div>
          </Section>

          {/* Paie — les montants réellement versés */}
          <AnalyticsPaie companyId={scope === 'all' ? null : scope} />

          {/* Présences du jour */}
          <Section title={`Présences du jour (${formatDateFr(data.date)})`}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Attendus" value={data.attendus_today} />
              <Stat label="Présents (validés)" value={data.presents_today} tone="green" />
              <Stat label="En attente" value={data.en_attente_today} tone="amber" />
              <Stat label="Refusés" value={data.refuses_today} tone="red" />
              <Stat label="Absents" value={data.absents_today} tone="red" />
              <Stat label="En repos" value={data.repos_today} tone="blue" />
            </div>
          </Section>

          {/* Pointages de la semaine */}
          <Section title="Pointages des 7 derniers jours">
            <WeekBars data={data.pointages_semaine} />
          </Section>

          {/* Répartitions */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Section title="Par entreprise">
              <BarList
                items={data.par_entreprise.map((e) => ({ label: e.nom, n: e.actifs }))}
                emptyLabel="Aucune donnée"
                onChoisir={choisir('entreprise')}
              />
            </Section>
            <Section title="Par qualification">
              <BarList items={data.par_qualification} emptyLabel="Aucune donnée" onChoisir={choisir('qualification')} />
            </Section>
            <Section title="Répartition par âge (en poste)">
              <BarList
                items={Object.entries(data.age_tranches).map(([label, n]) => ({ label, n }))}
                keepOrder
                onChoisir={choisir('age')}
              />
            </Section>
            <Section title="Par mode de règlement">
              <BarList items={data.par_reglement} emptyLabel="Aucune donnée" onChoisir={choisir('reglement')} />
            </Section>
            <Section title="Villes (top 12)">
              <BarList items={data.par_ville} emptyLabel="Aucune donnée" onChoisir={choisir('ville')} />
            </Section>
            <Section title="Embauches (12 derniers mois)">
              <BarList
                items={data.embauches_par_mois.map((m) => ({ label: m.mois, n: m.n }))}
                keepOrder
                onChoisir={choisir('embauche')}
              />
            </Section>
          </div>

          {optParSuperviseur && <AgentsParSuperviseur scope={scope} />}
          {optPyramide && (
            <PyramideAges scope={scope} jour={data.date} societes={allCompanies ?? []} />
          )}
        </div>
      )}

      {interactif && choix && data && (
        <PanneauAgents
          choix={choix}
          scope={scope}
          jour={data.date}
          societes={allCompanies ?? []}
          onFermer={() => setChoix(null)}
        />
      )}
    </div>
  )
}

/** La barre cliquée : quel graphique, et quelle étiquette. */
interface Choix {
  type: 'entreprise' | 'qualification' | 'ville' | 'reglement' | 'age' | 'embauche'
  label: string
}

interface AgentGraphique {
  id: string
  nom_prenom: string
  cin: string | null
  actif: boolean
  company_id: string
  qualification: string | null
  ville: string | null
  mode_reglement: string | null
  date_naissance: string | null
  date_embauche: string | null
  site: { name: string } | null
}

/** Âge révolu au jour du tableau de bord, comme en base. */
function age(naissance: string, jour: string) {
  const [an, mn, jn] = naissance.split('-').map(Number)
  const [aj, mj, jj] = jour.split('-').map(Number)
  return aj - an - (mj < mn || (mj === mn && jj < jn) ? 1 : 0)
}

/**
 * LES AGENTS DERRIÈRE UNE BARRE.
 *
 * On relit les fiches avec le même périmètre que le tableau de bord,
 * puis on garde celles qui tombent dans la barre — avec les mêmes
 * règles que le calcul en base (en poste, « (non renseigné) », âge
 * au jour affiché). Rien n'est écrit.
 */
function PanneauAgents({ choix, scope, jour, societes, onFermer }: {
  choix: Choix
  scope: string
  jour: string
  societes: { id: string; name: string }[]
  onFermer: () => void
}) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['analytics-agents', scope],
    queryFn: () => lireTout<AgentGraphique>((de, a) => {
      let r = supabase.from('employees').select(
        'id, nom_prenom, cin, actif, company_id, qualification, ville, mode_reglement, '
        + 'date_naissance, date_embauche, site:sites(name)')
      if (scope !== 'all') r = r.eq('company_id', scope)
      return r.order('nom_prenom').order('id').range(de, a)
        .returns<AgentGraphique[]>()
    }),
  })

  const nr = (v: string | null) => v ?? '(non renseigné)'
  const garde = (e: AgentGraphique) => {
    const l = choix.label
    switch (choix.type) {
      case 'entreprise': return e.actif && societes.find((c) => c.id === e.company_id)?.name === l
      case 'qualification': return e.actif && nr(e.qualification) === l
      case 'ville': return e.actif && nr(e.ville) === l
      case 'reglement': return e.actif && nr(e.mode_reglement) === l
      case 'embauche': return (e.date_embauche ?? '').slice(0, 7) === l
      case 'age': {
        if (!e.actif || !e.date_naissance) return false
        const a = age(e.date_naissance, jour)
        if (l === '65+') return a >= 65
        const [min, max] = l.split('-').map(Number)
        return a >= min && a <= max
      }
    }
  }
  const agents = (data ?? []).filter(garde)

  return (
    <div className="modale fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onFermer}>
      <div
        data-testid="panneau-agents-graphique"
        className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">
            {choix.label}
            {data && <span className="ml-2 text-sm font-normal text-slate-500">{agents.length} agent(s)</span>}
          </h2>
          <button onClick={onFermer} className="text-slate-400 hover:text-slate-700" aria-label="Fermer">✕</button>
        </div>
        {isLoading && <Spinner label="Lecture des agents…" />}
        {error && <ErrorNote>Erreur : {(error as Error).message}</ErrorNote>}
        {data && agents.length === 0 && <EmptyState>Aucun agent</EmptyState>}
        {agents.length > 0 && (
          <div className="overflow-y-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="py-1.5 pr-2 font-semibold">Nom</th>
                  <th className="py-1.5 pr-2 font-semibold">C.I.N.</th>
                  <th className="py-1.5 font-semibold">Site</th>
                </tr>
              </thead>
              <tbody>
                {agents.map((e) => (
                  <tr key={e.id} className="border-b border-slate-100 last:border-0">
                    <td className="py-1.5 pr-2 text-slate-900">{e.nom_prenom}</td>
                    <td className="py-1.5 pr-2 tabular-nums text-slate-600">{e.cin ?? '—'}</td>
                    <td className="py-1.5 text-slate-600">{e.site?.name ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
      {children}
    </section>
  )
}

const STAT_TONES = {
  slate: 'text-slate-900',
  green: 'text-emerald-600',
  amber: 'text-amber-600',
  red: 'text-red-600',
  blue: 'text-blue-600',
} as const

function Stat({
  label,
  value,
  tone = 'slate',
}: {
  label: string
  value: number
  tone?: keyof typeof STAT_TONES
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className={`text-2xl font-semibold tabular-nums ${STAT_TONES[tone]}`}>
        {value.toLocaleString('fr-FR')}
      </p>
      <p className="mt-1 text-xs text-slate-500">{label}</p>
    </div>
  )
}

/** Barres de magnitude (une seule teinte émeraude). */
function BarList({
  items,
  emptyLabel,
  keepOrder,
  onChoisir,
}: {
  items: { label: string; n: number }[]
  emptyLabel?: string
  keepOrder?: boolean
  /** Graphiques interactifs : une ligne cliquée ouvre ses agents. */
  onChoisir?: (label: string) => void
}) {
  if (!items || items.length === 0) return <EmptyState>{emptyLabel ?? 'Aucune donnée'}</EmptyState>
  const rows = keepOrder ? items : [...items].sort((a, b) => b.n - a.n)
  const max = Math.max(1, ...rows.map((r) => r.n))
  return (
    <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      {rows.map((r) => (
        <div
          key={r.label}
          {...(onChoisir && {
            role: 'button',
            tabIndex: 0,
            'data-testid': 'barre-graphique',
            title: 'Voir les agents',
            onClick: () => onChoisir(r.label),
            onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') onChoisir(r.label) },
          })}
          className={`flex items-center gap-3 ${onChoisir ? '-mx-1 cursor-pointer rounded px-1 hover:bg-slate-50' : ''}`}
        >
          <span className="w-40 shrink-0 truncate text-xs text-slate-600" title={r.label}>
            {r.label}
          </span>
          <div className="h-5 flex-1 overflow-hidden rounded bg-slate-100">
            <div
              className="h-full rounded bg-emerald-500"
              style={{ width: `${(r.n / max) * 100}%`, minWidth: r.n > 0 ? '0.5rem' : 0 }}
            />
          </div>
          <span className="w-10 shrink-0 text-right text-xs font-medium tabular-nums text-slate-700">
            {r.n}
          </span>
        </div>
      ))}
    </div>
  )
}

/** Barres empilées par jour : validés / en attente / refusés (couleurs de statut). */
function WeekBars({
  data,
}: {
  data: { date: string; valides: number; en_attente: number; refuses: number }[]
}) {
  const max = Math.max(1, ...data.map((d) => d.valides + d.en_attente + d.refuses))
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-end justify-between gap-2" style={{ height: 160 }}>
        {data.map((d) => {
          const total = d.valides + d.en_attente + d.refuses
          const h = (v: number) => `${(v / max) * 140}px`
          return (
            <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
              <div className="flex w-full max-w-10 flex-col justify-end" style={{ height: 140 }}>
                {d.refuses > 0 && <div style={{ height: h(d.refuses) }} className="rounded-t bg-red-400" title={`${d.refuses} refusé(s)`} />}
                {d.en_attente > 0 && <div style={{ height: h(d.en_attente) }} className="bg-amber-400" title={`${d.en_attente} en attente`} />}
                {d.valides > 0 && <div style={{ height: h(d.valides) }} className="rounded-b bg-emerald-500" title={`${d.valides} validé(s)`} />}
                {total === 0 && <div className="h-1 rounded bg-slate-100" />}
              </div>
              <span className="text-[10px] text-slate-400">{d.date.slice(8, 10)}/{d.date.slice(5, 7)}</span>
            </div>
          )
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-emerald-500" /> Validés</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-amber-400" /> En attente</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-red-400" /> Refusés</span>
      </div>
    </div>
  )
}

/** AGENTS PAR SUPERVISEUR (option, liste 5) : les agents en poste sur ses sites. */
function AgentsParSuperviseur({ scope }: { scope: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['agents-par-superviseur', scope],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('agents_par_superviseur', { p_company: scope === 'all' ? null : scope })
      if (error) throw error
      return (data ?? []) as { superviseur: string; nom: string; agents: number; sites: number }[]
    },
  })
  return (
    <div data-testid="agents-par-superviseur">
      <Section title="Agents par superviseur">
        {isLoading && <Spinner label="Calcul…" />}
        {error && <ErrorNote>Erreur : {(error as Error).message}</ErrorNote>}
        {data && (
          <BarList
            items={data.map((r) => ({ label: `${r.nom} (${r.sites} site${r.sites > 1 ? 's' : ''})`, n: r.agents }))}
            emptyLabel="Aucun superviseur avec des sites"
          />
        )}
      </Section>
    </div>
  )
}

const TRANCHES_AGE = ['65+', '55-64', '45-54', '35-44', '25-34', '18-24'] as const

/**
 * PYRAMIDE DES ÂGES PAR SOCIÉTÉ (option, liste 5). Les agents en poste,
 * par tranche d'âge — les plus âgés en haut, comme une pyramide.
 */
function PyramideAges({ scope, jour, societes }: {
  scope: string; jour: string; societes: { id: string; name: string }[]
}) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['pyramide-ages', scope],
    queryFn: () => lireTout<{ id: string; company_id: string; date_naissance: string | null }>((de, a) => {
      let r = supabase.from('employees').select('id, company_id, date_naissance')
        .eq('actif', true).is('date_sortie', null).is('archive_le', null)
      if (scope !== 'all') r = r.eq('company_id', scope)
      return r.order('id').range(de, a)
    }),
  })
  const tranche = (n: string) => {
    const a = age(n, jour)
    if (a >= 65) return '65+'
    if (a >= 55) return '55-64'
    if (a >= 45) return '45-54'
    if (a >= 35) return '35-44'
    if (a >= 25) return '25-34'
    return '18-24'
  }
  const parSociete = new Map<string, Record<string, number>>()
  for (const e of data ?? []) {
    if (!e.date_naissance) continue
    const m = parSociete.get(e.company_id) ?? Object.fromEntries(TRANCHES_AGE.map((t) => [t, 0]))
    m[tranche(e.date_naissance)]++
    parSociete.set(e.company_id, m)
  }
  const lignes = [...parSociete.entries()]
    .map(([id, m]) => ({ nom: societes.find((c) => c.id === id)?.name ?? '—', m }))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
  const max = Math.max(1, ...lignes.flatMap((l) => Object.values(l.m)))
  return (
    <div data-testid="pyramide-ages">
      <Section title="Pyramide des âges par société (en poste)">
        {isLoading && <Spinner label="Lecture des agents…" />}
        {error && <ErrorNote>Erreur : {(error as Error).message}</ErrorNote>}
        {data && lignes.length === 0 && <EmptyState>Aucune date de naissance renseignée</EmptyState>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {lignes.map((l) => (
            <div key={l.nom} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="mb-2 truncate text-sm font-semibold text-slate-800" title={l.nom}>{l.nom}</p>
              <div className="space-y-1">
                {TRANCHES_AGE.map((t) => (
                  <div key={t} className="flex items-center gap-2">
                    <span className="w-12 shrink-0 text-right text-[11px] tabular-nums text-slate-500">{t}</span>
                    <div className="flex h-4 flex-1 justify-center rounded bg-slate-50">
                      <div className="h-full rounded bg-emerald-500"
                        style={{ width: `${(l.m[t] / max) * 100}%`, minWidth: l.m[t] > 0 ? '0.4rem' : 0 }} />
                    </div>
                    <span className="w-8 shrink-0 text-xs font-medium tabular-nums text-slate-700">{l.m[t]}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>
    </div>
  )
}
