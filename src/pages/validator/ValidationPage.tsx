import { useNavigate } from 'react-router-dom'
import VuesSites, { VUES, useSitesTableau, type LigneSite, type Vue }
  from '../../components/VuesSites'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/erreurBase'
import { adresseDeRetour } from '../../lib/urlEtat'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { usePeutPointer } from '../../lib/queries'
import { useParams, useSearchParams } from 'react-router-dom'
import { useSitesFavoris } from '../../lib/favoris'
import { useSites, useSitesPrincipaux } from '../../lib/queries'
import type { Employee, Site } from '../../lib/types'
import {
  TYPES_ABSENCE,
  TYPES_FERIE,
  TYPES_REPOS,
  TYPES_TRAVAIL,
} from '../../lib/gardes'
import SitesTree from '../../components/SitesTree'
import PointageMois from '../../components/PointageMois'
import { FicheEmployeModal } from './EmployesPage'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import ValidationMois from './ValidationMois'

export default function ValidationPage() {
  const { companyId } = useParams()
  const { profile } = useAuth()
  // Le personnel peut arriver ici par l'adresse : l'écran se referme de
  // lui-même sur une société qu'on ne lui a pas confiée. La base
  // refuserait de toute façon les écritures ; autant le dire ici.
  const { data: peutPointer, isLoading: droitEnCours } = usePeutPointer(companyId)
  const { data: sites, isLoading, error } = useSites(companyId, { pointageOnly: true })
  const { data: principaux } = useSitesPrincipaux(companyId)
  // Ce qu'on a ouvert en plein écran : un site principal avec ses
  // annexes, ou une annexe qui n'en a pas.
  const [ouvert, setOuvert] = useState<
    { titre: string; principalId: string | null; annexes: Site[] } | null
  >(null)
  const [fiche, setFiche] = useState<Employee | null>(null)
  const [recherche, setRecherche] = useState('')

  /* LA VUE CHOISIE RESTE SUR CE POSTE : on ne regarde pas ses sites de
     la même façon au bureau et sur le terrain, et imposer la vue d'un
     autre serait une brimade quotidienne. */
  const [vue, setVue] = useState<Vue>(() => {
    const v = localStorage.getItem('pointage.vue')
    return (VUES.some((x) => x.cle === v) ? v : 'liste') as Vue
  })
  const changerVue = (v: Vue) => { localStorage.setItem('pointage.vue', v); setVue(v) }
  const [aSituer, setASituer] = useState<LigneSite | null>(null)

  const tableau = useSitesTableau(companyId)
  const qcv = useQueryClient()
  const rafraichirGrille = () => {
    for (const cle of ['employes-des-annexes', 'pointages-des-annexes',
                       'remplacements-du-mois', 'agents-automatises', 'parametres-paie',
                       'sites', 'sites-principaux', 'sites-tableau']) {
      void qcv.invalidateQueries({ queryKey: [cle] })
    }
  }
  const situer = useMutation({
    mutationFn: async ({ site, adresse, point }:
      { site: string; adresse: string; point: string }) => {
      // « 35.7595, -5.8340 » — ce que Google Maps met dans le presse-papier.
      const m = point.trim().match(/^\s*(-?\d+(?:[.,]\d+)?)\s*[,;]\s*(-?\d+(?:[.,]\d+)?)\s*$/)
      if (point.trim() && !m) {
        throw new Error('Collez deux nombres séparés d’une virgule, comme « 35.7595, -5.8340 ».')
      }
      const { error } = await supabase.rpc('situer_site', {
        p_site: site,
        p_adresse: adresse || null,
        p_latitude: m ? Number(m[1].replace(',', '.')) : null,
        p_longitude: m ? Number(m[2].replace(',', '.')) : null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setASituer(null)
      qcv.invalidateQueries({ queryKey: ['sites-tableau', companyId] })
    },
  })
  const cleMaps = useQuery({
    queryKey: ['cle-google-maps'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('parametre_programme',
        { p_cle: 'cle_google_maps' })
      if (error) throw error
      return (data as string | null) || null
    },
  })
  const [parametres, setParametres] = useSearchParams()
  const favoris = useSitesFavoris()

  const maintenant = new Date()
  const moisCourant = { annee: maintenant.getFullYear(), mois: maintenant.getMonth() + 1 }

  // Tout ce qui s'ouvre, dans l'ordre de l'écran : chaque site principal
  // avec ses annexes, puis les annexes sans rattachement. C'est la même
  // liste que l'arbre ci-dessous et que le sélecteur de la grille — on
  // ne veut pas deux façons de nommer les mêmes lieux.
  const ouvrables = useMemo(() => {
    const parPrincipal = (principaux ?? []).map((p) => ({
      cle: p.id,
      titre: p.name,
      principalId: p.id as string | null,
      annexes: (sites ?? []).filter((s) => s.site_principal_id === p.id),
    }))
    const seules = (sites ?? [])
      .filter((s) => !s.site_principal_id)
      .map((s) => ({
        cle: s.id, titre: s.name, principalId: null as string | null, annexes: [s],
      }))
    // SITES FAVORIS (option) : épinglés en tête du sélecteur de la grille.
    const fav = (o: { cle: string; annexes: { id: string }[] }) =>
      favoris.actif && (favoris.favoris.has(o.cle) || o.annexes.some((a) => favoris.favoris.has(a.id))) ? 1 : 0
    return [...parPrincipal, ...seules].sort((a, b) => fav(b) - fav(a) || a.titre.localeCompare(b.titre, 'fr'))
  }, [sites, principaux, favoris.actif, favoris.favoris])

  // ── On arrive de La Paie, par un clic sur un nom
  //
  // L'adresse porte alors le site de l'agent et son nom. Le site s'ouvre
  // tout seul ; la grille, elle, ne montrera que lui. Faute de cela le
  // clic retomberait sur l'arbre des sites, et il faudrait retrouver à
  // la main le lieu d'où l'on vient.
  //
  // UNE SEULE FOIS, ET L'ADRESSE SE NETTOIE DERRIÈRE.
  //
  // Sans cela, fermer la grille la rouvrait aussitôt : « site » était
  // toujours dans l'adresse, « ouvert » repassait à nul, et l'effet
  // rouvrait. L'écran paraissait figé — on ne pouvait plus en sortir.
  // Le paramètre est donc consommé : lu, honoré, retiré. Le « replace »
  // évite en outre qu'un Retour ne ramène dans la grille.
  const siteDemande = parametres.get('site')
  const retour = adresseDeRetour()
  const naviguer = useNavigate()
  const dejaOuvert = useRef(false)
  useEffect(() => {
    if (!siteDemande || dejaOuvert.current || ouvrables.length === 0) return
    const cible = ouvrables.find((o) =>
      o.principalId === siteDemande || o.annexes.some((a) => a.id === siteDemande))
    if (!cible) return
    dejaOuvert.current = true
    setOuvert(cible)
    setParametres((p) => {
      const suivant = new URLSearchParams(p)
      suivant.delete('site')
      return suivant
    }, { replace: true })
  }, [siteDemande, ouvrables, setParametres])

  if (droitEnCours) return <Spinner label="Ouverture du pointage…" />
  if (peutPointer === false) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <p className="text-sm font-medium text-slate-700">
          Le pointage de cette société ne vous a pas été confié.
        </p>
        <p className="mt-2 text-sm text-slate-500">
          L’administrateur peut vous y donner accès depuis votre compte, dans
          Utilisateurs.
        </p>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-5xl">
      {/* LE RETOUR, QUAND ON VIENT DE LA PAIE. Il ramène au mois et aux
          filtres qu'on avait, et non sur une Paie remise à zéro. */}
      {retour && (
        <button
          onClick={() => naviguer(retour)}
          className="mb-3 text-sm font-medium text-slate-500 underline decoration-dotted"
        >
          ← Retour à la Paie
        </button>
      )}

      <div className="mb-4">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Pointage</h1>
        <p className="text-sm text-slate-500">
          Ouvrez un site : son mois entier s’affiche, tout le monde et tous les jours.
        </p>
      </div>

      {/* Clôture du mois → bascule vers La Paie */}
      {/* Valider le mois reste au bureau : le personnel pointe, il ne
          clôture pas. Lui montrer le pavé serait lui promettre un geste
          que la base refusera. */}
      {profile?.role !== 'rh' && <ValidationMois companyId={companyId} />}

      {/* Légende */}
      <div className="mb-5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
        {[...TYPES_TRAVAIL, ...TYPES_REPOS, ...TYPES_FERIE, ...TYPES_ABSENCE].map((t) => (
          <LegendItem key={t.code} cls={t.couleur} sym={t.symbole}>
            {t.label}
          </LegendItem>
        ))}
        <LegendItem cls="bg-amber-400 text-white" sym="!">Photo à valider</LegendItem>
        <LegendItem cls="bg-red-500 text-white" sym="✕">Refusé</LegendItem>
        <LegendItem cls="bg-slate-100 text-slate-400" sym="·">Pas encore pointé</LegendItem>
        {/* Le férié ne marque rien : il se voit, et se nomme au survol. */}
        <LegendItem cls="bg-white text-violet-700 ring-2 ring-violet-400" sym="◦">
          Jour férié (survolez pour le nom)
        </LegendItem>
      </div>

      {isLoading && <Spinner label="Chargement des sites…" />}
      {error && <ErrorNote>Impossible de charger les sites : {error.message}</ErrorNote>}
      {sites && sites.length === 0 && <EmptyState>Aucun site pour cette entreprise.</EmptyState>}

      {sites && sites.length > 0 && (
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Chercher un site…"
          className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm sm:max-w-sm"
        />
      )}

      {/* LES SIX VUES. Une liste suffit pour dix sites ; à deux cents
          elle ne dit plus rien. Le choix reste sur ce poste : on ne
          travaille pas de la même façon au bureau et sur le terrain. */}
      {sites && sites.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1">
          {VUES.map((v) => (
            <button
              key={v.cle}
              onClick={() => changerVue(v.cle)}
              title={v.titre}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                vue === v.cle
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
              }`}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
                   strokeWidth="1.8" className="h-4 w-4">
                <path d={v.icone} />
              </svg>
              {v.titre}
            </button>
          ))}
        </div>
      )}

      {vue !== 'liste' && tableau.isLoading && <Spinner label="Chargement des sites…" />}
      {vue !== 'liste' && tableau.error && (
        <ErrorNote>{messageErreur(tableau.error as Error)}</ErrorNote>
      )}

      {vue !== 'liste' && tableau.data && (
        <VuesSites
          vue={vue}
          lignes={tableau.data.filter((l) => !recherche.trim()
            || l.nom.toLowerCase().includes(recherche.trim().toLowerCase())
            || (l.site_principal_nom ?? '').toLowerCase().includes(recherche.trim().toLowerCase()))}
          cleMaps={cleMaps.data ?? null}
          onSituer={(l) => setASituer(l)}
          onOuvrir={(l) => setOuvert({
            titre: l.nom,
            principalId: l.site_principal_id,
            annexes: (sites ?? []).filter((s) => s.id === l.site_id),
          })}
        />
      )}

      {vue === 'liste' && sites && (
        <SitesTree
          sites={sites}
          principaux={principaux ?? []}
          recherche={recherche}
          favoris={favoris.actif ? favoris.favoris : undefined}
          onFavori={favoris.actif ? favoris.basculer : undefined}
          // Les annexes ne s'ouvrent plus une par une : on ouvre le site
          // principal et l'on voit tout son monde. Celles qui n'ont pas
          // de rattachement s'ouvrent seules, comme avant.
          onPrincipalClick={(principal, annexes) =>
            setOuvert({ titre: principal.name, principalId: principal.id, annexes })}
          onSiteClick={(site) =>
            setOuvert({ titre: site.name, principalId: site.site_principal_id, annexes: [site] })}
        />
      )}

      {/* SITUER UN SITE. On accepte l'adresse et le point ; coller
          « 35.7595, -5.8340 » depuis Google Maps suffit, parce que
          c'est ce que les gens font. */}
      {aSituer && (
        <div className="modale fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
             onClick={() => setASituer(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-base font-semibold text-slate-900">
              Situer « {aSituer.nom} »
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Dans Google Maps, clic droit sur le lieu puis clic sur les coordonnées :
              elles sont copiées. Collez-les ci-dessous.
            </p>
            <form
              className="mt-3 space-y-2"
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                situer.mutate({
                  site: aSituer.site_id,
                  adresse: String(f.get('adresse') ?? ''),
                  point: String(f.get('point') ?? ''),
                })
              }}
            >
              <input
                name="adresse" defaultValue={aSituer.adresse ?? ''}
                placeholder="Adresse (facultatif)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                name="point" autoFocus
                placeholder="35.7595, -5.8340"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {situer.error && <ErrorNote>{messageErreur(situer.error as Error)}</ErrorNote>}
              <div className="flex gap-2 pt-1">
                <button className="flex-1 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">
                  Enregistrer
                </button>
                <button type="button" onClick={() => setASituer(null)}
                        className="rounded-lg px-4 py-2 text-sm text-slate-600">
                  Annuler
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {ouvert && (
        <PointageMois
          titre={ouvert.titre}
          principalId={ouvert.principalId}
          annexes={ouvert.annexes}
          moisInitial={moisCourant}
          // Changer de site sans quitter la grille : le mois reste, seule
          // la grille se recharge.
          ouvrables={ouvrables}
          onChangerSite={setOuvert}
          onOuvrirFiche={setFiche}
          onClose={() => setOuvert(null)}
        />
      )}

      {/* La fiche s'ouvre par-dessus la grille : on corrige, on referme,
          et l'on reprend le pointage où on l'avait laissé. */}
      {fiche && companyId && (
        <FicheEmployeModal
          companyId={companyId}
          employee={fiche}
          /* LA GRILLE SE RELIT À LA FERMETURE DE LA FICHE. On y change
             un nom, un site, un mode de paiement, une date de sortie :
             la grille restait sur ce qu'elle savait avant, et il fallait
             la fermer et la rouvrir pour le voir. Les relectures se font
             en fond : la grille ne clignote pas. */
          onClose={() => { setFiche(null); rafraichirGrille() }}
        />
      )}
    </div>
  )
}

function LegendItem({ cls, sym, children }: { cls: string; sym: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`flex h-4 w-6 items-center justify-center rounded text-[10px] font-bold ${cls}`}>
        {sym}
      </span>
      {children}
    </span>
  )
}
