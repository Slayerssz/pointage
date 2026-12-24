import { useMemo, useState } from 'react'
import { useEtatMemorise } from '../lib/memoire'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { messageErreur } from '../lib/erreurBase'
import { useOption } from '../lib/options'
import { demanderConfirmation } from './Confirmation'
import { useSiteEmployesTous } from '../lib/queries'
import { Compteur, ErrorNote, Spinner } from './ui'

/**
 * LES SIX FAÇONS DE REGARDER SES SITES.
 *
 * Une liste suffit pour dix sites ; à deux cents elle ne dit plus
 * rien. Chaque vue répond à une question différente :
 *
 *   Liste    — « ouvre-moi celui-ci », le geste de tous les jours
 *   Tableau  — « lesquels n'ont personne ? », trié, colonnes au choix
 *   Cartes   — « montre-moi l'ensemble », d'un coup d'œil
 *   Kanban   — « qui tient quoi ? », par superviseur, ville ou état
 *   Arbre    — « qu'y a-t-il sous ce site principal ? »
 *   Carte    — « où est-ce, exactement ? »
 *
 * TOUTES LISENT LA MÊME CHOSE : `sites_tableau` en base. Six vues qui
 * vont chacune chercher ses chiffres donneraient six comptes
 * différents du même site, et l'on ne saurait plus lequel croire.
 */
export interface LigneSite {
  site_id: string
  nom: string
  site_principal_id: string | null
  site_principal_nom: string | null
  adresse: string | null
  latitude: number | null
  longitude: number | null
  ville: string | null
  agents: number
  superviseur_nom: string | null
  autonome: boolean
  pointes: number
  statut_fiche: string
}

export type Vue = 'liste' | 'tableau' | 'cartes' | 'kanban' | 'arbre' | 'carte'

export const VUES: { cle: Vue; titre: string; icone: string }[] = [
  { cle: 'liste', titre: 'Liste', icone: 'M4 6h16M4 12h16M4 18h16' },
  { cle: 'tableau', titre: 'Tableau', icone: 'M3 5h18v14H3zM3 10h18M9 5v14' },
  { cle: 'cartes', titre: 'Cartes', icone: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { cle: 'kanban', titre: 'Kanban', icone: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z' },
  { cle: 'arbre', titre: 'Arborescence', icone: 'M5 4v12a2 2 0 0 0 2 2h12M9 9h10M9 18h10' },
  { cle: 'carte', titre: 'Carte', icone: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14' },
]

/** Les colonnes du tableau, et ce qu'on peut cacher. */
const COLONNES = [
  { cle: 'principal', titre: 'Site principal' },
  { cle: 'ville', titre: 'Ville' },
  { cle: 'agents', titre: 'Agents' },
  { cle: 'mode', titre: 'Mode' },
  { cle: 'superviseur', titre: 'Superviseur' },
  { cle: 'etat', titre: 'Aujourd’hui' },
] as const

const LIBELLE_FICHE: Record<string, string> = {
  non_commencee: 'Non commencée', brouillon: 'Brouillon',
  soumise: 'Soumise', verifiee: 'Vérifiée', retournee: 'Retournée',
}

export function useSitesTableau(companyId?: string) {
  return useQuery({
    queryKey: ['sites-tableau', companyId],
    enabled: Boolean(companyId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('sites_tableau', {
        p_company: companyId, p_jour: null,
      })
      if (error) throw error
      return (data ?? []) as LigneSite[]
    },
  })
}

function Etat({ l }: { l: LigneSite }) {
  if (!l.autonome) {
    return (
      <span className="tabular-nums text-slate-600">
        {l.pointes} / {l.agents} pointés
      </span>
    )
  }
  const t = LIBELLE_FICHE[l.statut_fiche] ?? l.statut_fiche
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
      l.statut_fiche === 'verifiee' ? 'bg-emerald-100 text-emerald-800'
        : l.statut_fiche === 'soumise' ? 'bg-blue-100 text-blue-800'
        : l.statut_fiche === 'retournee' ? 'bg-amber-100 text-amber-800'
        : 'bg-slate-100 text-slate-700'}`}>
      {t}
    </span>
  )
}

interface Props {
  vue: Vue
  lignes: LigneSite[]
  onOuvrir: (l: LigneSite) => void
  cleMaps?: string | null
  onSituer?: (l: LigneSite) => void
}

export default function VuesSites({ vue, lignes, onOuvrir, cleMaps, onSituer }: Props) {
  // FILTRES MÉMORISÉS (option) : colonnes, regroupement et tri gardés.
  const [colonnes, setColonnes] = useEtatMemorise<string[]>('vues-sites:colonnes', COLONNES.map((c) => c.cle))
  const [groupe, setGroupe] = useEtatMemorise<'superviseur' | 'mode' | 'ville' | 'etat'>('vues-sites:groupe', 'superviseur')

  // DÉPLACER ENTRE SITES (option) : on glisse un agent d'une carte du
  // kanban sur une autre. Même fonction que « Affecter quelqu'un » sous
  // la grille : la base garde ses règles (droits, mois clos).
  const deplacerActif = useOption('opt_deplacer_sites')
  const optConfirmations = useOption('opt_confirmations_style')
  const qc = useQueryClient()
  const [glisse, setGlisse] = useState<{ id: string; nom: string; depuis: LigneSite } | null>(null)
  const [survol, setSurvol] = useState<string | null>(null)
  const deplacer = useMutation({
    mutationFn: async (v: { employee: string; site: string }) => {
      const { error } = await supabase.rpc('affecter_employe_annexe', {
        p_employee: v.employee, p_site: v.site,
      })
      if (error) throw error
    },
    onSuccess: () => {
      for (const cle of ['sites', 'sites-principaux', 'effectifs-sites',
                         'employes-des-annexes', 'pointages-des-annexes',
                         'employees', 'site-employes-tous', 'sites-tableau']) {
        qc.invalidateQueries({ queryKey: [cle] })
      }
    },
  })
  const deposer = (vers: LigneSite) => {
    const g = glisse
    setGlisse(null)
    setSurvol(null)
    if (!g || g.depuis.site_id === vers.site_id) return
    void demanderConfirmation(optConfirmations, `Déplacer ${g.nom} de ${g.depuis.nom} vers ${vers.nom} ?\n\n`
      + 'Ses journées des mois encore ouverts suivent. Les mois déjà clos restent où ils ont été payés.',
      { titre: 'Déplacer un agent', ok: 'Déplacer' }).then((oui) => {
      if (oui) deplacer.mutate({ employee: g.id, site: vers.site_id })
    })
  }

  // ── TABLEAU ──
  const [tri, setTri] = useEtatMemorise<{ col: string; sens: 1 | -1 }>('vues-sites:tri', { col: 'nom', sens: 1 })
  const triees = useMemo(() => [...lignes].sort((a, b) => {
    const v = (l: LigneSite) => tri.col === 'agents' ? l.agents
      : tri.col === 'ville' ? (l.ville ?? '')
      : tri.col === 'superviseur' ? (l.superviseur_nom ?? '')
      : tri.col === 'principal' ? (l.site_principal_nom ?? '')
      : l.nom
    const x = v(a), y = v(b)
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * tri.sens
    return String(x).localeCompare(String(y), 'fr') * tri.sens
  }), [lignes, tri])

  if (vue === 'tableau') {
    return (
      <div>
        <details className="mb-2">
          <summary className="cursor-pointer text-xs font-medium text-slate-500">
            Colonnes
          </summary>
          <div className="mt-2 flex flex-wrap gap-3">
            {COLONNES.map((c) => (
              <label key={c.cle} className="flex items-center gap-1.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={colonnes.includes(c.cle)}
                  onChange={() => setColonnes(
                    colonnes.includes(c.cle) ? colonnes.filter((x) => x !== c.cle) : [...colonnes, c.cle])}
                />
                {c.titre}
              </label>
            ))}
          </div>
        </details>

        <div className="mb-2"><Compteur n={triees.length} singulier="site" pluriel="sites" /></div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                {[{ cle: 'nom', titre: 'Site' },
                  ...COLONNES.filter((c) => colonnes.includes(c.cle))].map((c) => (
                  <th key={c.cle} className="px-3 py-2 font-semibold">
                    <button
                      onClick={() => setTri({
                        col: c.cle, sens: tri.col === c.cle && tri.sens === 1 ? -1 : 1,
                      })}
                      className="inline-flex items-center gap-1 hover:text-slate-800"
                    >
                      {c.titre}
                      {tri.col === c.cle && <span>{tri.sens === 1 ? '↑' : '↓'}</span>}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {triees.map((l) => (
                <tr
                  key={l.site_id}
                  onClick={() => onOuvrir(l)}
                  className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50"
                >
                  <td className="px-3 py-2 font-medium text-slate-900">{l.nom}</td>
                  {colonnes.includes('principal') && (
                    <td className="px-3 py-2 text-slate-600">{l.site_principal_nom ?? '—'}</td>
                  )}
                  {colonnes.includes('ville') && (
                    <td className="px-3 py-2 text-slate-600">{l.ville ?? '—'}</td>
                  )}
                  {colonnes.includes('agents') && (
                    <td className="px-3 py-2 tabular-nums text-slate-700">{l.agents}</td>
                  )}
                  {colonnes.includes('mode') && (
                    <td className="px-3 py-2 text-slate-600">
                      {l.autonome ? 'Autonome' : 'Traditionnel'}
                    </td>
                  )}
                  {colonnes.includes('superviseur') && (
                    <td className="px-3 py-2 text-slate-600">{l.superviseur_nom ?? '—'}</td>
                  )}
                  {colonnes.includes('etat') && (
                    <td className="px-3 py-2"><Etat l={l} /></td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  // ── CARTES ──
  if (vue === 'cartes') {
    return (
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {lignes.map((l) => (
          <button
            key={l.site_id}
            onClick={() => onOuvrir(l)}
            className="rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-slate-400"
          >
            <span className="block truncate text-sm font-semibold text-slate-900">{l.nom}</span>
            {l.site_principal_nom && (
              <span className="mt-0.5 block truncate text-xs text-slate-500">
                {l.site_principal_nom}
              </span>
            )}
            <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              <span className="tabular-nums">{l.agents} agent(s)</span>
              {l.ville && <span>{l.ville}</span>}
              {l.autonome && <span className="text-blue-700">{l.superviseur_nom}</span>}
            </span>
            <span className="mt-2 block"><Etat l={l} /></span>
          </button>
        ))}
      </div>
    )
  }

  // ── KANBAN ──
  if (vue === 'kanban') {
    const cle = (l: LigneSite) =>
      groupe === 'superviseur' ? (l.superviseur_nom ?? 'Sans superviseur')
        : groupe === 'mode' ? (l.autonome ? 'Autonome' : 'Traditionnel')
        : groupe === 'ville' ? (l.ville ?? 'Ville inconnue')
        : (LIBELLE_FICHE[l.statut_fiche] ?? l.statut_fiche)
    const colonnesK = new Map<string, LigneSite[]>()
    for (const l of lignes) {
      const k = cle(l)
      colonnesK.set(k, [...(colonnesK.get(k) ?? []), l])
    }
    return (
      <div>
        {deplacerActif && deplacer.error && (
          <div className="mb-2"><ErrorNote>{messageErreur(deplacer.error as Error)}</ErrorNote></div>
        )}
        {deplacerActif && deplacer.isPending && (
          <p className="mb-2 text-xs text-slate-500">Déplacement en cours…</p>
        )}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">Grouper par</span>
          {([['superviseur', 'Superviseur'], ['mode', 'Mode'],
             ['ville', 'Ville'], ['etat', 'État du jour']] as const).map(([v, t]) => (
            <button
              key={v}
              onClick={() => setGroupe(v)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                groupe === v ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700'}`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="flex gap-3 overflow-x-auto pb-2">
          {[...colonnesK.entries()]
            .sort((a, b) => a[0].localeCompare(b[0], 'fr'))
            .map(([titre, items]) => (
            <div key={titre} className="w-64 shrink-0 rounded-xl bg-slate-50 p-2">
              <p className="mb-2 px-1 text-xs font-semibold text-slate-600">
                {titre} <span className="text-slate-400">({items.length})</span>
              </p>
              <ul className="space-y-1.5">
                {items.map((l) => (
                  <li
                    key={l.site_id}
                    {...(deplacerActif && {
                      'data-testid': 'kanban-carte',
                      onDragOver: (e: React.DragEvent) => {
                        if (!glisse) return
                        e.preventDefault()
                        setSurvol(l.site_id)
                      },
                      onDragLeave: () => setSurvol((s) => (s === l.site_id ? null : s)),
                      onDrop: (e: React.DragEvent) => { e.preventDefault(); deposer(l) },
                      className: `rounded-lg ${survol === l.site_id && glisse?.depuis.site_id !== l.site_id
                        ? 'ring-2 ring-emerald-500' : ''}`,
                    })}
                  >
                    <button
                      onClick={() => onOuvrir(l)}
                      className="w-full rounded-lg bg-white p-2 text-left text-sm hover:ring-1 hover:ring-slate-300"
                    >
                      <span className="block truncate font-medium text-slate-900">{l.nom}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {l.agents} agent(s)
                      </span>
                    </button>
                    {deplacerActif && l.agents > 0 && (
                      <AgentsDeCarte
                        site={l}
                        glisse={glisse?.id ?? null}
                        onPrendre={(id, nom) => setGlisse({ id, nom, depuis: l })}
                        onLacher={() => { setGlisse(null); setSurvol(null) }}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // ── ARBRE ──
  if (vue === 'arbre') {
    const parPrincipal = new Map<string, LigneSite[]>()
    for (const l of lignes) {
      const k = l.site_principal_nom ?? '(sans site principal)'
      parPrincipal.set(k, [...(parPrincipal.get(k) ?? []), l])
    }
    return (
      <ul className="space-y-3">
        {[...parPrincipal.entries()]
          .sort((a, b) => a[0].localeCompare(b[0], 'fr'))
          .map(([titre, items]) => (
          <li key={titre} className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-sm font-semibold text-slate-900">
              {titre}
              <span className="ml-2 text-xs font-normal text-slate-500">
                {items.length} annexe(s) · {items.reduce((n, l) => n + l.agents, 0)} agent(s)
              </span>
            </p>
            <ul className="mt-2 space-y-1 border-l border-slate-200 pl-3">
              {items.map((l) => (
                <li key={l.site_id}>
                  <button
                    onClick={() => onOuvrir(l)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50"
                  >
                    <span className="truncate text-slate-800">{l.nom}</span>
                    <span className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="tabular-nums">{l.agents}</span>
                      <Etat l={l} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    )
  }

  // ── CARTE ──
  if (vue === 'carte') return <VueCarte lignes={lignes} cleMaps={cleMaps} onSituer={onSituer} onOuvrir={onOuvrir} />

  return null
}

/**
 * LES AGENTS D'UNE CARTE DU KANBAN (option « Déplacer entre sites »).
 *
 * Repliés par défaut : on ne lit les fiches d'un site que quand on
 * l'ouvre. Chaque nom se prend à la souris et se dépose sur une autre
 * carte.
 */
function AgentsDeCarte({ site, glisse, onPrendre, onLacher }: {
  site: LigneSite
  glisse: string | null
  onPrendre: (id: string, nom: string) => void
  onLacher: () => void
}) {
  const [ouvert, setOuvert] = useState(false)
  const { data, isLoading } = useSiteEmployesTous(site.site_id, ouvert)
  return (
    <div className="px-1 pt-1">
      <button
        data-testid="kanban-deplier"
        onClick={() => setOuvert(!ouvert)}
        className="text-xs text-slate-500 hover:text-slate-800"
      >
        {ouvert ? '▾' : '▸'} Agents
      </button>
      {ouvert && (
        <ul className="mt-1 space-y-1">
          {isLoading && <li className="text-xs text-slate-400">Chargement…</li>}
          {(data ?? []).map((e) => (
            <li
              key={e.id}
              data-testid="kanban-agent"
              draggable
              onDragStart={(ev) => {
                ev.dataTransfer.effectAllowed = 'move'
                ev.dataTransfer.setData('text/plain', e.id)
                onPrendre(e.id, e.nom_prenom)
              }}
              onDragEnd={onLacher}
              title="Glissez ce nom sur une autre carte pour le déplacer"
              className={`cursor-grab truncate rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:border-slate-400 ${
                glisse === e.id ? 'opacity-40' : ''}`}
            >
              {e.nom_prenom}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * LA CARTE.
 *
 * Sans clé, elle ne charge pas — et elle le DIT, au lieu d'afficher un
 * cadre gris que personne ne sait expliquer. La clé vient des
 * Paramètres Programme, jamais du code : un dépôt public la donnerait
 * à qui la veut.
 */
function VueCarte({ lignes, cleMaps, onSituer, onOuvrir }: {
  lignes: LigneSite[]; cleMaps?: string | null
  onSituer?: (l: LigneSite) => void; onOuvrir: (l: LigneSite) => void
}) {
  const situes = lignes.filter((l) => l.latitude != null && l.longitude != null)
  const sans = lignes.filter((l) => l.latitude == null || l.longitude == null)

  return (
    <div className="space-y-4">
      {!cleMaps ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="font-semibold">La carte n’est pas configurée.</p>
          <p className="mt-1">
            Il manque la clé Google Maps. Un administrateur la pose dans
            <strong> Paramètres → Paramètres Programme</strong>. Elle n’est pas écrite
            dans le logiciel : une clé dans le code finirait sur un dépôt public.
          </p>
        </div>
      ) : situes.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
          Aucun site n’est encore situé. Posez-en un ci-dessous et il apparaîtra ici.
        </div>
      ) : (
        <iframe
          title="Carte des sites"
          className="h-[28rem] w-full rounded-xl border border-slate-200"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          src={`https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(cleMaps)}`
            + `&q=${encodeURIComponent(`${situes[0].latitude},${situes[0].longitude}`)}&zoom=11`}
        />
      )}

      {situes.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {situes.map((l) => (
            <li key={l.site_id} className="rounded-xl border border-slate-200 bg-white p-3">
              <button onClick={() => onOuvrir(l)} className="block w-full text-left">
                <span className="block truncate text-sm font-semibold text-slate-900">{l.nom}</span>
                <span className="mt-0.5 block truncate text-xs text-slate-500">
                  {l.adresse ?? `${l.latitude}, ${l.longitude}`}
                </span>
              </button>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${l.latitude},${l.longitude}`}
                target="_blank" rel="noreferrer"
                className="mt-1 inline-block text-xs text-slate-500 underline decoration-dotted"
              >
                Ouvrir dans Google Maps
              </a>
            </li>
          ))}
        </ul>
      )}

      {sans.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">
            Non localisés <span className="text-slate-400">({sans.length})</span>
          </p>
          <p className="mb-2 text-xs text-slate-500">
            Un site sans point n’est pas un site cassé : il n’est simplement pas
            encore sur la carte. Posez-les quand vous passez par là.
          </p>
          <ul className="flex flex-wrap gap-2">
            {sans.map((l) => (
              <li key={l.site_id}>
                <button
                  onClick={() => onSituer?.(l)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:border-slate-400"
                >
                  {l.nom} <span className="text-slate-400">· situer</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export { Spinner, ErrorNote, messageErreur }
