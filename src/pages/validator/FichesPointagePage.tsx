import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { MOIS_FR, formatDateFr } from '../../lib/dates'
import { useSites, useSitesPrincipaux, useSociete } from '../../lib/queries'
import {
  jourEnToutesLettres, joursDuMoisIso, type LigneFiche,
} from '../../lib/fichePointage'
import type { FicheDuJour } from '../../lib/fichePointagePdf'
import FichePointagePrint from '../../components/FichePointagePrint'
import type { LangueFiche } from '../../lib/fichePointageLangue'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { useOption } from '../../lib/options'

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
  // Le jour affiché : celui d'aujourd'hui tant qu'on ne change pas de mois.
  const [jour, setJour] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${
      String(d.getDate()).padStart(2, '0')}`
  })
  const [choisies, setChoisies] = useState<Set<string>>(new Set())
  // ── AR / FR
  //
  // Les intitulés du tableau seulement. Les noms des agents, celui du
  // site, le logo et la date restent tels quels : ce sont des noms
  // propres et une date, ils ne se traduisent pas.
  const [langue, setLangue] = useState<LangueFiche>('fr')
  // ── LES ANNEXES À PART
  //
  // Une société a quatre sites principaux et quarante annexes. Mêlées,
  // on ne trouve plus rien : « ANP » et « ANP PORT 2 » se suivent dans
  // la liste sans qu'on voie lequel est lequel.
  const [vue, setVue] = useState<'tous' | 'principaux' | 'annexes'>('tous')
  const [aImprimer, setAImprimer] = useState<FicheDuJour[] | null>(null)
  const [recherche, setRecherche] = useState('')

  const decalerMois = (pas: number) => setMois(({ annee: a, mois: m }) => {
    const d = new Date(a, m - 1 + pas, 1)
    const suivant = { annee: d.getFullYear(), mois: d.getMonth() + 1 }
    // Le jour choisi suit le mois : sinon on imprimerait la feuille
    // d'un jour qui n'est pas dans le mois affiché.
    setJour(`${suivant.annee}-${String(suivant.mois).padStart(2, '0')}-01`)
    return suivant
  })

  const nomPrincipal = (id: string | null) =>
    id ? ((principaux ?? []).find((p) => p.id === id)?.name ?? null) : null

  const q = recherche.trim().toLowerCase()
  const liste = (annexes ?? [])
    // Une annexe RATTACHÉE à un site principal n'est pas un site : le
    // distinguo est celui du rattachement, pas celui du nom.
    .filter((s) => vue === 'tous'
      || (vue === 'annexes' ? Boolean(s.site_principal_id) : !s.site_principal_id))
    .filter((s) => !q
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

  /**
   * Les lignes d'une annexe pour le mois, lues à l'instant même. Une
   * seule lecture sert les trente feuilles : chaque jour n'en retient
   * que les gens dont la période le couvre.
   */
  const chargerLignes = async (
    siteId: string, a: number = annee, m: number = mois,
  ): Promise<LigneFiche[]> => {
    const { data, error } = await supabase.rpc('fiche_pointage_mois', {
      p_site: siteId, p_annee: a, p_mois: m,
    })
    if (error) throw error
    return (data ?? []) as LigneFiche[]
  }

  const feuille = (siteId: string, lignes: LigneFiche[], leJour: string): FicheDuJour => {
    const annexe = (annexes ?? []).find((s) => s.id === siteId)
    return {
      societe: company?.name ?? '',
      sitePrincipal: nomPrincipal(annexe?.site_principal_id ?? null),
      annexe: annexe?.name ?? '',
      jour: leJour,
      lignes,
    }
  }

  const [chargement, setChargement] = useState(false)

  /** Les feuilles demandées : un jour, ou tout le mois. */
  const ouvrir = async (ids: string[], jours: string[]) => {
    setChargement(true)
    try {
      const fiches: FicheDuJour[] = []
      for (const id of ids) {
        const lignes = await chargerLignes(id)
        for (const j of jours) fiches.push(feuille(id, lignes, j))
      }
      setAImprimer(fiches)
    } finally {
      setChargement(false)
    }
  }

  /* ── UNE PÉRIODE CHOISIE (option « Impression sur une période »)
     Du 25 au 5, à cheval sur deux mois : chaque jour prend les gens de
     SON mois. On lit donc les lignes une fois par site et par mois. */
  const optionPeriode = useOption('opt_impression_periode')
  const [du, setDu] = useState(jour)
  const [au, setAu] = useState(jour)
  const joursPeriode = useMemo(() => {
    if (!du || !au || au < du) return []
    const liste: string[] = []
    const d = new Date(`${du}T12:00:00`)
    const fin = new Date(`${au}T12:00:00`)
    while (d <= fin && liste.length <= 62) {
      liste.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${
        String(d.getDate()).padStart(2, '0')}`)
      d.setDate(d.getDate() + 1)
    }
    return liste
  }, [du, au])
  const periodeTropLongue = joursPeriode.length > 62
  const ouvrirPeriode = async (ids: string[]) => {
    setChargement(true)
    try {
      const fiches: FicheDuJour[] = []
      for (const id of ids) {
        const parMois = new Map<string, LigneFiche[]>()
        for (const j of joursPeriode) {
          const cle = j.slice(0, 7)
          if (!parMois.has(cle)) {
            parMois.set(cle, await chargerLignes(id, Number(j.slice(0, 4)), Number(j.slice(5, 7))))
          }
          fiches.push(feuille(id, parMois.get(cle)!, j))
        }
      }
      setAImprimer(fiches)
    } finally {
      setChargement(false)
    }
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
          La feuille du jour, une par site, à afficher au poste et à remplir au
          stylo — heure, signature, remarque. En début de mois, sortez les trente
          d’un coup. Elles se calculent à l’ouverture : entrées, sorties et
          remplacements y sont déjà.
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
          type="date"
          value={jour}
          min={`${annee}-${String(mois).padStart(2, '0')}-01`}
          max={joursDuMoisIso(annee, mois).at(-1)}
          onChange={(e) => e.target.value && setJour(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Chercher un site…"
          className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <div className="flex overflow-hidden rounded-lg border border-slate-300">
          {([
            ['tous', 'Tout'],
            ['principaux', 'Sites principaux'],
            ['annexes', 'Annexes'],
          ] as const).map(([v, libelle]) => (
            <button
              key={v}
              onClick={() => { setVue(v); setChoisies(new Set()) }}
              className={`px-3 py-2 text-sm font-medium ${
                vue === v ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {libelle}
            </button>
          ))}
        </div>

        {/* La langue des intitulés du tableau. */}
        <div className="flex overflow-hidden rounded-lg border border-slate-300">
          {([['fr', 'FR'], ['ar', 'AR']] as const).map(([v, libelle]) => (
            <button
              key={v}
              onClick={() => setLangue(v)}
              title={v === 'ar'
                ? 'Intitulés en arabe. Noms, site, logo et date inchangés.'
                : 'Intitulés en français'}
              className={`px-3.5 py-2 text-sm font-semibold ${
                langue === v ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {libelle}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-600">
          {choisies.size > 0
            ? `${choisies.size} site(s) choisi(s)`
            : `${liste.length} site(s) — cochez-en, ou sortez-les tous`}
        </span>
        <button
          onClick={() => ouvrir(choisies.size ? [...choisies] : liste.map((s) => s.id),
                                [jour])}
          disabled={liste.length === 0 || chargement}
          className="ml-auto rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
        >
          {chargement ? '…' : `La feuille du ${jourEnToutesLettres(jour).toLowerCase()}`}
        </button>
        {/* Le geste du 1er du mois : les trente feuilles d'un coup. */}
        <button
          onClick={() => ouvrir(choisies.size ? [...choisies] : liste.map((s) => s.id),
                                joursDuMoisIso(annee, mois))}
          disabled={liste.length === 0 || chargement}
          title="Une feuille par jour, pour tout le mois"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          {chargement ? '…' : `Tout le mois (${joursDuMoisIso(annee, mois).length} feuilles)`}
        </button>
      </div>

      {optionPeriode && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <span className="text-sm font-medium text-slate-700">Période :</span>
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            du
            <input type="date" value={du} onChange={(e) => e.target.value && setDu(e.target.value)}
                   className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          </label>
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            au
            <input type="date" value={au} min={du}
                   onChange={(e) => e.target.value && setAu(e.target.value)}
                   className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          </label>
          <button
            onClick={() => ouvrirPeriode(choisies.size ? [...choisies] : liste.map((s) => s.id))}
            disabled={liste.length === 0 || chargement || joursPeriode.length === 0
              || periodeTropLongue}
            className="ml-auto rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {chargement ? '…' : `Imprimer la période (${joursPeriode.length} jour${
              joursPeriode.length > 1 ? 's' : ''})`}
          </button>
          {au < du && (
            <p className="w-full text-xs text-red-700">La date de fin est avant la date de début.</p>
          )}
          {periodeTropLongue && (
            <p className="w-full text-xs text-red-700">Deux mois au plus : choisissez une période plus courte.</p>
          )}
        </div>
      )}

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
                onClick={() => ouvrir([s.id], [jour])}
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
          langue={langue}
          onClose={() => setAImprimer(null)}
        />
      )}
    </div>
  )
}
