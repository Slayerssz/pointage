import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { MOIS_FR, formatDateFr } from '../../lib/dates'
import { useSites, useSitesPrincipaux, useSociete } from '../../lib/queries'
import type { LigneFiche } from '../../lib/fichePointage'
import type { FichePourPdf } from '../../lib/fichePointagePdf'
import FichePointagePrint from '../../components/FichePointagePrint'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'

/**
 * LA FICHE DE POINTAGE.
 *
 * Les feuilles vierges qu'on affiche au poste le 1er du mois : une par
 * annexe, tout le mois, à remplir au stylo.
 *
 * Elles ne sont jamais préparées d'avance. On les calcule au moment de
 * les ouvrir, sur les fiches telles qu'elles sont à cet instant : qui
 * est arrivé, qui est parti, qui a été remplacé et à partir de quand.
 * Une feuille imprimée hier et un départ enregistré ce matin ne
 * concordent plus — c'est ce que dit la bande de notifications, qui
 * nomme ce qui a bougé et depuis quand.
 */
export default function FichesPointagePage() {
  const { companyId } = useParams()
  const { data: company } = useSociete(companyId)
  const { data: annexes, isLoading } = useSites(companyId, { pointageOnly: true })
  const { data: principaux } = useSitesPrincipaux(companyId)

  const maintenant = new Date()
  const [{ annee, mois }, setMois] = useState({
    annee: maintenant.getFullYear(), mois: maintenant.getMonth() + 1,
  })
  const [choisies, setChoisies] = useState<Set<string>>(new Set())
  const [aImprimer, setAImprimer] = useState<FichePourPdf[] | null>(null)
  const [recherche, setRecherche] = useState('')

  const decalerMois = (pas: number) => setMois(({ annee: a, mois: m }) => {
    const d = new Date(a, m - 1 + pas, 1)
    return { annee: d.getFullYear(), mois: d.getMonth() + 1 }
  })

  const nomPrincipal = (id: string | null) =>
    id ? ((principaux ?? []).find((p) => p.id === id)?.name ?? null) : null

  const q = recherche.trim().toLowerCase()
  const liste = (annexes ?? []).filter((s) => !q
    || s.name.toLowerCase().includes(q)
    || (nomPrincipal(s.site_principal_id) ?? '').toLowerCase().includes(q))

  // ── Ce qui a bougé depuis une semaine, et qui oblige à réimprimer
  const depuis = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() - 7)
    return d.toISOString()
  }, [])

  const changements = useQuery({
    queryKey: ['changements-fiches', companyId, depuis],
    enabled: Boolean(companyId),
    // Les fiches dépendent de ce que d'autres saisissent : on relit en
    // revenant sur la page plutôt que de montrer un état d'hier.
    refetchOnWindowFocus: true,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('changements_fiches', {
        p_company: companyId, p_depuis: depuis,
      })
      if (error) throw error
      return data as {
        quand: string; quoi: string; qui: string; site: string | null; detail: string
      }[]
    },
  })

  /** Charge les lignes d'une annexe pour le mois, à l'instant même. */
  const chargerFiche = async (siteId: string): Promise<FichePourPdf> => {
    const { data, error } = await supabase.rpc('fiche_pointage_mois', {
      p_site: siteId, p_annee: annee, p_mois: mois,
    })
    if (error) throw error
    const annexe = (annexes ?? []).find((s) => s.id === siteId)
    return {
      societe: company?.name ?? '',
      sitePrincipal: nomPrincipal(annexe?.site_principal_id ?? null),
      annexe: annexe?.name ?? '',
      annee,
      mois,
      lignes: (data ?? []) as LigneFiche[],
    }
  }

  const ouvrir = async (ids: string[]) => {
    const fiches: FichePourPdf[] = []
    for (const id of ids) fiches.push(await chargerFiche(id))
    setAImprimer(fiches)
  }

  const basculer = (id: string) => setChoisies((p) => {
    const n = new Set(p)
    if (n.has(id)) n.delete(id); else n.add(id)
    return n
  })

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Fiche de pointage</h1>
        <p className="text-sm text-slate-500">
          Les feuilles vierges du mois, une par annexe, à afficher au poste et à
          remplir au stylo. Elles se calculent au moment où on les ouvre : entrées,
          sorties et remplacements y sont déjà.
        </p>
      </div>

      {/* ── Ce qui a bougé ── */}
      {(changements.data ?? []).length > 0 && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="mb-1.5 text-sm font-semibold text-amber-900">
            {changements.data!.length} changement(s) cette semaine — les fiches
            concernées sont à réimprimer
          </p>
          <ul className="space-y-1">
            {changements.data!.slice(0, 6).map((c, i) => (
              <li key={i} className="flex flex-wrap gap-x-2 text-xs text-amber-900">
                <span className="font-medium">
                  {c.quoi === 'sortie' ? 'Sortie' : c.quoi === 'arrivee' ? 'Arrivée'
                    : 'Remplacement'} — {c.qui}
                </span>
                <span className="text-amber-800">{c.detail}</span>
                {c.site && <span className="text-amber-700">· {c.site}</span>}
                <span className="text-amber-600">
                  · {formatDateFr(String(c.quand).slice(0, 10))}
                </span>
              </li>
            ))}
          </ul>
          {changements.data!.length > 6 && (
            <p className="mt-1 text-xs text-amber-700">
              … et {changements.data!.length - 6} autre(s).
            </p>
          )}
        </div>
      )}

      {/* ── Le mois, la recherche, l'impression ── */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button
            onClick={() => decalerMois(-1)}
            aria-label="Mois précédent"
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
          >
            ‹
          </button>
          <span className="min-w-36 text-center text-sm font-medium text-slate-700">
            {MOIS_FR[mois - 1]} {annee}
          </span>
          <button
            onClick={() => decalerMois(1)}
            aria-label="Mois suivant"
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
          >
            ›
          </button>
        </div>

        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Chercher un site…"
          className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <button
          onClick={() => ouvrir([...choisies])}
          disabled={choisies.size === 0}
          className="ml-auto rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
        >
          Ouvrir {choisies.size > 0 ? `(${choisies.size})` : 'la sélection'}
        </button>
        <button
          onClick={() => ouvrir(liste.map((s) => s.id))}
          disabled={liste.length === 0}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          Tout le mois ({liste.length})
        </button>
      </div>

      {isLoading && <Spinner label="Chargement des sites…" />}
      {changements.error && (
        <div className="mb-4">
          <ErrorNote>{(changements.error as Error).message}</ErrorNote>
        </div>
      )}
      {!isLoading && liste.length === 0 && (
        <EmptyState>
          {q ? 'Aucun site de ce nom.' : 'Aucun site à pointer pour cette société.'}
        </EmptyState>
      )}

      {liste.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {liste.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-4 py-3">
              <input
                type="checkbox"
                checked={choisies.has(s.id)}
                onChange={() => basculer(s.id)}
                className="size-4 shrink-0"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-900">
                  {s.name}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {nomPrincipal(s.site_principal_id) ?? 'sans site principal'}
                </span>
              </span>
              <button
                onClick={() => ouvrir([s.id])}
                className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Voir la fiche
              </button>
            </li>
          ))}
        </ul>
      )}

      {aImprimer && (
        <FichePointagePrint
          fiches={aImprimer}
          annee={annee}
          mois={mois}
          onClose={() => setAImprimer(null)}
        />
      )}
    </div>
  )
}
