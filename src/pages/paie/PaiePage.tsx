import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import {
  STATUT_PERIODE,
  estVirement,
  formatDH,
  formatNombre,
  formatMontant,
  moisLabel,
  usePaieInvalidation,
  useDettesOuvertes,
  useSortiesDuMois,
  useLignesPaie,
  usePeriodes,
  usePeriodeDuMois,
  useTotauxPeriode,
  heuresAffichees,
  clotureParPaiements,
} from '../../lib/paie'
import { exporterPaieExcel, exporterPaiePdf } from '../../lib/exports'
import { formatDateFr } from '../../lib/dates'
import { useMemoireUrl } from '../../lib/memoire'
import EcartsMoisAvant from '../../components/EcartsMoisAvant'
import CalendrierMois from '../../components/CalendrierMois'
import { useOption } from '../../lib/options'
import OeilMontants from '../../components/MasquerMontants'
import { cleRecherche } from '../../lib/verifications'
import {
  avecRetour, useDrapeauUrl, useParamUrl, usePoserParams, useRetourAuMemeEndroit,
} from '../../lib/urlEtat'
import OrdreVirementPrint, { type OrdreDeSite } from '../../components/OrdreVirementPrint'
import ChoixDansLaPaie from '../../components/ChoixDansLaPaie'
import ChoixAvantImpression from '../../components/ChoixAvantImpression'
import ChoixCompte from '../../components/ChoixCompte'
import { comptesDe, type CompteBancaire } from '../../lib/comptesSociete'
import { exporterOrdreVirementExcel } from '../../lib/ordreVirementExcel'
import { banqueDe, cleDuMode, libelleDuMode, rattachementDe } from '../../lib/regroupementPaie'
import { categorieDe, controlePaie, repartir } from '../../lib/repartitionPaie'
import ListeVersementsPrint from '../../components/ListeVersementsPrint'
import RecusEspecePrint from '../../components/RecusEspecePrint'
import { useDuplicata } from '../../lib/duplicata'
import EtatSalairesPrint from '../../components/EtatSalairesPrint'
import ChoixEtatSalaires from '../../components/ChoixEtatSalaires'
import type { LignePaie, PeriodePaie } from '../../lib/types'
import { ChampDecimal, Chip, Compteur, EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { lireNombre } from '../../lib/nombreSaisi'
import { useModeleSociete } from '../../lib/modeleSociete'
import { useSociete } from '../../lib/queries'
import { estAdministrateur } from '../../lib/roles'
import { useTauxSalaire, type TauxSociete } from '../../lib/tauxSalaire'
import { brutDepuisNet, netDepuisBrut } from '../../lib/brutNet'
import { MiniPhoto, usePhotosListe } from '../../components/PhotosListe'
import { MenuColonnes, PoigneeColonne } from '../../components/ColonnesTableau'
import { useColonnesTableau, type ColonnesTableau } from '../../lib/colonnesTableau'
import { lireTout } from '../../lib/pagination'

export default function PaiePage({ dansSection }: { dansSection?: boolean }) {
  const { companyId } = useParams()
  // Le mois en cours par défaut : sa paie existe toujours et se met à jour
  // avec le pointage. On circule d'un mois à l'autre, jamais vers l'avenir.
  const maintenant = new Date()
  // Le mois affiché vit dans l'adresse (« ?m=2026-11 »). On s'en va voir
  // le pointage de quelqu'un, on revient : le navigateur rend l'adresse,
  // donc le mois. Avant, on retombait toujours sur le mois en cours.
  const [moisUrl, setMoisUrl] = useParamUrl(
    'm',
    `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, '0')}`,
  )
  const [annee, mois] = (() => {
    const [a, m] = moisUrl.split('-').map(Number)
    return Number.isFinite(a) && m >= 1 && m <= 12
      ? [a, m]
      : [maintenant.getFullYear(), maintenant.getMonth() + 1]
  })()
  const allerAu = (a: number, m: number) =>
    setMoisUrl(`${a}-${String(m).padStart(2, '0')}`)
  useRetourAuMemeEndroit(`paie:${companyId}:${moisUrl}`)
  const { data: periode, isLoading, error, isFetching } = usePeriodeDuMois(companyId, annee, mois)
  const { data: periodes } = usePeriodes(companyId)

  const decaler = (pas: number) => {
    const d = new Date(annee, mois - 1 + pas, 1)
    allerAu(d.getFullYear(), d.getMonth() + 1)
  }
  const estMoisCourant =
    annee === maintenant.getFullYear() && mois === maintenant.getMonth() + 1
  const statutDuMois = (a: number, m: number) =>
    periodes?.find((p) => p.annee === a && p.mois === m) ?? null
  // CALENDRIER POUR CHOISIR LE MOIS (option) : seul le libellé change.
  const optCalendrier = useOption('opt_calendrier_mois')
  const pastille = (() => {
    const p = statutDuMois(annee, mois)
    return p ? (
      <span className="ml-2 inline-block h-2 w-2 rounded-full align-middle"
            style={{ backgroundColor: couleurStatut(p) }} />
    ) : null
  })()

  return (
    <div className="mx-auto w-full max-w-none">
      {!dansSection && (
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">La Paie</h1>
        <p className="text-sm text-slate-500">
          La paie du mois est toujours là et suit le pointage au jour le jour. À la fin du mois,
          le bureau demande la validation ; l’administrateur l’accepte et le mois se verrouille.
        </p>
      </div>
      )}

      {/* Le mois, au-dessus de tout le reste */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <button
          onClick={() => decaler(-1)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-50"
          title="Mois précédent"
        >
          ←
        </button>
        {optCalendrier ? (
          <CalendrierMois
            annee={annee}
            mois={mois}
            max={{ annee: maintenant.getFullYear(), mois: maintenant.getMonth() + 1 }}
            onChange={allerAu}
            className="min-w-44 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-center text-sm font-semibold text-slate-900 hover:bg-slate-50"
          >
            {pastille}
          </CalendrierMois>
        ) : (
        <span className="min-w-44 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-center text-sm font-semibold text-slate-900">
          {moisLabel(annee, mois)}
          {pastille}
        </span>
        )}
        <button
          onClick={() => decaler(1)}
          disabled={estMoisCourant}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          title={estMoisCourant ? 'Le mois en cours est le dernier' : 'Mois suivant'}
        >
          →
        </button>
        {!estMoisCourant && (
          <button
            onClick={() => allerAu(maintenant.getFullYear(), maintenant.getMonth() + 1)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Mois en cours
          </button>
        )}
        {isFetching && <span className="text-xs text-slate-400">mise à jour…</span>}
      </div>

      {isLoading && <Spinner label="Ouverture de la paie du mois…" />}
      {error && <ErrorNote>Erreur : {error.message}</ErrorNote>}

      {!isLoading && !error && !periode && (
        <EmptyState>Ce mois n’a pas encore commencé.</EmptyState>
      )}

      {periode && <PeriodeDetail key={periode.id} periode={periode} companyId={companyId} />}
    </div>
  )
}

/** Virement / Versement / Espèces, quelle que soit la façon dont c'est écrit. */
function modeDe(m: string | null | undefined): string {
  const v = (m ?? '').toLowerCase()
  if (v.startsWith('vir')) return 'Virement'
  if (v.startsWith('vers')) return 'Versement'
  if (v.startsWith('esp')) return 'Espèces'
  return m?.trim() || 'Sans mode de règlement'
}
function couleurStatut(p: PeriodePaie): string {
  switch (p.statut) {
    case 'paie_validee': return '#10b981'
    case 'pointage_valide': return '#3b82f6'
    case 'reouverture_demandee': return '#f59e0b'
    default: return '#cbd5e1'
  }
}

/** Le titre de la fenêtre de choix, selon ce qu'on s'apprête à sortir. */
function titreDuChoix(mode: string, ou: string): string {
  const quoi = mode === 'Virement' ? 'Liste des virements'
    : mode === 'Versement' ? 'Liste des versements'
    : mode === 'Espèces' ? 'Reçus d’espèces'
    : 'État de paie'
  return ou ? `${quoi} — ${ou}` : quoi
}

/** Les colonnes de la Paie qu'on peut cacher ou élargir (option). Le nom reste toujours. */
const COLONNES_PAIE = [
  { code: 'annexe', label: 'Annexe' },
  { code: 'brut', label: 'Salaire brut' },
  { code: 'jours', label: 'Jours' },
  { code: 'cm', label: 'C / M' },
  { code: 'payes', label: 'J. payés' },
  { code: 'heures', label: 'Heures' },
  { code: 'hsup', label: 'Heures supplémentaires' },
  { code: 'net', label: 'Salaire net' },
  { code: 'transport', label: 'Transport' },
  { code: 'panier', label: 'Panier' },
  { code: 'prime', label: 'Prime' },
  { code: 'dette', label: 'Dette' },
  { code: 'autres', label: 'Autres' },
  { code: 'netpayer', label: 'Net à payer' },
  { code: 'reglement', label: 'Règlement' },
]

function PeriodeDetail({ periode, companyId }: { periode: PeriodePaie; companyId: string | undefined }) {
  // MENTION DUPLICATA (liste 8) : un talon déjà imprimé le porte.
  const duplicataRecus = useDuplicata('recu', companyId)
  const tauxSalaire = useTauxSalaire(companyId)
  const { profile } = useAuth()
  const { data: lignes, isLoading } = useLignesPaie(periode.id)
  const { data: totaux } = useTotauxPeriode(periode.id)
  const { data: dettes } = useDettesOuvertes(companyId)
  // Les départs du mois : la ligne de paie ne les porte pas, la fiche si.
  const { data: sorties } = useSortiesDuMois(companyId, periode.annee, periode.mois)
  // PHOTOS DANS LA PAIE (option) : la ligne de paie ne porte pas la
  // photo, la fiche si. Les chemins de la société, puis tous les liens
  // d'un seul coup, comme la liste des employés.
  const optPhotosPaie = useOption('opt_paie_photos')
  // ASSISTANT 341 : les reçus d'espèces imprimés sont notés (« espèces sans reçu »).
  const noterRecusEspeces = useOption('opt_asst_especes_sans_recu')
  const { data: cheminsPhotos } = useQuery({
    queryKey: ['paie-photos', periode.company_id],
    enabled: optPhotosPaie,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const rows = await lireTout<{ id: string; photo_path: string }>((de, a) => supabase
        .from('employees')
        .select('id, photo_path')
        .eq('company_id', periode.company_id)
        .not('photo_path', 'is', null)
        .order('id')
        .range(de, a))
      return new Map(rows.map((r) => [r.id, r.photo_path]))
    },
  })
  const { data: photos } = usePhotosListe(
    (lignes ?? []).map((l) => cheminsPhotos?.get(l.employee_id)), optPhotosPaie)
  const photoDe = (l: LignePaie) => {
    if (!optPhotosPaie) return undefined
    const c = cheminsPhotos?.get(l.employee_id)
    return (c ? photos?.get(c) : null) ?? null
  }
  // COLONNES DE LA PAIE (option) : choisir et élargir, comme dans
  // Employés, sur ce poste. Rien ne change aux montants ni aux impressions.
  const optColonnesPaie = useOption('opt_paie_colonnes')
  // LIGNE SURLIGNÉE (option, liste 4) : la ligne sous la souris, en vert pâle.
  const optSurligne = useOption('opt_ligne_paie_surlignee')
  const col = useColonnesTableau('paie', optColonnesPaie, optColonnesPaie)
  const colonnesVisibles = ['employe', ...COLONNES_PAIE.map((c) => c.code).filter(col.visible)]
  /** Un titre de colonne et sa largeur (les titres sont déjà « sticky »). */
  const enTete = (code: string, classe: string) => ({ 'data-col': code, style: col.style(code), className: classe })
  const invalider = usePaieInvalidation(companyId, periode.id)
  // FILTRES MÉMORISÉS (option) : sans filtre dans l'adresse, La Paie
  // reprend ceux de la dernière fois.
  useMemoireUrl(`paie:${companyId}`, ['reg', 'annexe', 'banque', 'site', 'srib', 'sortis'])
  const [recherche, setRecherche] = useParamUrl('q')
  const tolerante = useOption('opt_recherche_tolerante')
  // Le parcours : un mode de règlement, puis un site (virement, espèces)
  // ou une banque (versement). Chaque étape réduit le tableau.
  const [filtreReglement, setFiltreReglement] = useParamUrl('reg')
  const [filtreSite, setFiltreSite] = useParamUrl('annexe')
  const [filtreBanque, setFiltreBanque] = useParamUrl('banque')
  const [filtrePrincipal, setFiltrePrincipal] = useParamUrl('site')
  // Pour les réglages qui vont par deux.
  const poserParams = usePoserParams()
  // Le virement sans R.I.B. ne part pas. On veut pouvoir sortir la
  // liste de ceux qu'il bloque, le mois où la banque les renvoie.
  const [sansRib, setSansRib] = useDrapeauUrl('srib')
  // Le filtre suit la même règle que le compte : les espèces n'ont pas
  // de R.I.B. à manquer.
  // Les sortants du mois : mois incomplet, solde de tout compte, payés
  // en espèces le plus souvent. On les sort à part.
  const [filtreSortie, setFiltreSortie] = useDrapeauUrl('sortis')
  const [motifReouverture, setMotifReouverture] = useState('')
  const [exportEnCours, setExportEnCours] = useState<string | null>(null)
  const [erreurExport, setErreurExport] = useState<string | null>(null)
  // Vient d'être validée → on met les exports en avant
  const [vientDeValider, setVientDeValider] = useState(false)

  const { data: company } = useSociete(companyId)

  // Le bureau couvre la paie : il modifie les lignes comme le service paie.
  const estPaie =
    profile?.role === 'paie' || estAdministrateur(profile?.role) || profile?.role === 'validator'
  const estAdmin = estAdministrateur(profile?.role)
  const verrouille = periode.statut === 'paie_validee'
  const enDemande = periode.statut === 'reouverture_demandee'
  const attendAdmin = periode.statut === 'validation_demandee'
  // Rien ne se saisit tant que l'administrateur n'a pas répondu.
  const modifiable = estPaie && !verrouille && !enDemande && !attendAdmin
  /* BLOC 112 : à partir de décembre 2026, le mois ne se clôture qu'en
     validant ses paiements. */
  const parPaiements = clotureParPaiements(periode.annee, periode.mois)
  const etapePaiements = parPaiements && verrouille
  const [, setVue] = useParamUrl('vue', 'paie')
  const etatPaiements = useQuery({
    queryKey: ['etat-paiement', periode.id],
    enabled: etapePaiements,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('etat_cloture_paiements', {
        p_periode: periode.id,
      })
      if (error) throw error
      const l = Array.isArray(data) ? data[0] : data
      return l as {
        statut: string; validee_par_nom: string | null; mois_cloture?: boolean
        payes: number; non_payes: number
      }
    },
  })
  // La validation ne s'ouvre qu'une fois le mois terminé.
  const dernierJour = new Date(periode.annee, periode.mois, 0)
  const moisTermine = new Date() >= new Date(
    dernierJour.getFullYear(), dernierJour.getMonth(), dernierJour.getDate(), 0, 0, 0,
  )

  /**
   * RECALCULER — ET DIRE QUEL MOIS ON VIENT DE RECALCULER.
   *
   * « Je rouvre novembre, je corrige le pointage, je clique Recalculer,
   * et la paie de novembre ne change pas. » La fonction de base, elle,
   * est juste : un test la met à l'épreuve sur trois mois d'affilée.
   * Ce qui manquait était à l'écran — La Paie repartait toujours sur le
   * MOIS EN COURS, si bien qu'on recalculait décembre en croyant
   * recalculer novembre, et novembre ne bougeait pas.
   *
   * Le mois vit désormais dans l'adresse (il ne se perd plus), et le
   * bouton le nomme : on ne peut plus se tromper de mois sans le voir.
   */
  const [recalcule, setRecalcule] = useState<number | null>(null)
  const recalculer = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('generer_lignes_paie', {
        p_periode: periode.id,
      })
      if (error) throw error
      return Number(data ?? 0)
    },
    onSuccess: (n) => {
      setRecalcule(n)
      window.setTimeout(() => setRecalcule(null), 6000)
      invalider()
    },
  })

  /* UN MOIS OUVERT SE TIENT À JOUR TOUT SEUL. La paie d'un mois ouvert
     suivait le pointage et les Paramètres seulement quand on pensait à
     cliquer « Recalculer » : on voyait encore les heures d'il y a dix
     jours. Elle se recalcule désormais à l'ouverture, une fois, sans
     bruit. Un mois validé n'est jamais touché. */
  const [aJour, setAJour] = useState<string | null>(null)
  useEffect(() => {
    if (periode.statut !== 'ouvert' || !modifiable || aJour === periode.id) return
    setAJour(periode.id)
    void supabase.rpc('generer_lignes_paie', { p_periode: periode.id })
      .then(({ error }) => { if (!error) invalider() })
  }, [periode.id, periode.statut, modifiable, aJour, invalider])

  /**
   * L'ADMINISTRATEUR N'A PERSONNE À QUI DEMANDER.
   *
   * La fonction tranche elle-même : pour un administrateur elle valide
   * le mois et répond « validee » ; pour les autres elle envoie la
   * demande et répond « demandee ». L'écran suit ce qu'elle a fait
   * plutôt que de le supposer.
   */
  const demanderValidation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('demander_validation_paie', {
        p_periode: periode.id,
      })
      if (error) throw error
      return data as string
    },
    onSuccess: (resultat) => {
      invalider()
      if (resultat === 'validee') setVientDeValider(true)
    },
  })

  const annulerDemande = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('annuler_demande_validation', { p_periode: periode.id })
      if (error) throw error
    },
    onSuccess: invalider,
  })

  const repondreValidation = useMutation({
    mutationFn: async (accepter: boolean) => {
      const { error } = await supabase.rpc('repondre_validation_paie', {
        p_periode: periode.id, p_accepter: accepter,
      })
      if (error) throw error
    },
    onSuccess: (_d, accepter) => {
      invalider()
      if (accepter) setVientDeValider(true)
    },
  })

  const demanderReouverture = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('demander_reouverture', {
        p_periode: periode.id,
        p_motif: motifReouverture,
      })
      if (error) throw error
    },
    onSuccess: () => {
      invalider()
      setMotifReouverture('')
    },
  })

  const repondre = useMutation({
    mutationFn: async (approuver: boolean) => {
      const { error } = await supabase.rpc('repondre_reouverture', {
        p_periode: periode.id,
        p_approuver: approuver,
      })
      if (error) throw error
    },
    onSuccess: invalider,
  })

  const filtrees = useMemo(() => {
    const q = recherche.trim().toLowerCase()
    return (lignes ?? []).filter((l) => {
      if (filtreReglement && modeDe(l.mode_reglement) !== filtreReglement) return false
      if (filtreSite && (l.site_nom ?? '') !== filtreSite) return false
      if (filtreBanque && banqueDe(l) !== filtreBanque) return false
      // Le rattachement, et non le seul site principal : sinon une annexe
      // isolée, choisie sous son propre nom, ne ramènerait personne.
      if (filtrePrincipal && rattachementDe(l) !== filtrePrincipal) return false
      if (sansRib && !(String(l.rib ?? '').trim() === ''
        && categorieDe(l) !== 'especes')) return false
      if (filtreSortie && !sorties?.has(l.employee_id)) return false
      if (!q) return true
      if (tolerante) {
        // RECHERCHE TOLÉRANTE (option) : accents, lettres doublées, ordre des mots.
        const cle = cleRecherche(l.nom_prenom)
        if (cleRecherche(q).split(' ').filter(Boolean).every((m) => cle.includes(m))) return true
      }
      return (
        l.nom_prenom.toLowerCase().includes(q) ||
        String(l.matricule ?? '').includes(q) ||
        (l.site_nom ?? '').toLowerCase().includes(q)
      )
    })
  }, [tolerante, lignes, recherche, filtreReglement, filtreSite, filtreBanque, filtrePrincipal,
      sansRib, filtreSortie, sorties])

  const filtreActif = Boolean(
    filtreReglement || filtreSite || filtreBanque || filtrePrincipal || sansRib
      || filtreSortie || recherche.trim(),
  )

  // Les étapes du parcours, comptées sur le mois entier (pas sur ce qui
  // est déjà filtré) : on voit toujours tous les sites, toutes les banques.
  const etapes = useMemo(() => {
    const somme = (liste: LignePaie[]) => liste.reduce((s, l) => s + Number(l.net_a_payer), 0)
    const modes = new Map<string, LignePaie[]>()
    for (const l of lignes ?? []) {
      const k = modeDe(l.mode_reglement)
      modes.set(k, [...(modes.get(k) ?? []), l])
    }
    const ORDRE = ['Virement', 'Versement', 'Espèces']
    const listeModes = [...modes.entries()]
      .sort(([a], [b]) => {
        const ia = ORDRE.indexOf(a), ib = ORDRE.indexOf(b)
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'fr')
      })
      .map(([mode, liste]) => ({ mode, n: liste.length, total: somme(liste) }))

    const duMode = filtreReglement ? (modes.get(filtreReglement) ?? []) : []
    const par = (cle: (l: LignePaie) => string) => {
      const m = new Map<string, LignePaie[]>()
      for (const l of duMode) m.set(cle(l), [...(m.get(cle(l)) ?? []), l])
      return [...m.entries()]
        .sort(([a], [b]) => a.localeCompare(b, 'fr'))
        .map(([nom, liste]) => ({ nom, n: liste.length, total: somme(liste) }))
    }
    return {
      modes: listeModes,
      // Le versement se range par banque — c'est au guichet qu'on porte
      // l'argent. Le virement se range par site principal : un ordre part
      // pour un site et toutes ses annexes à la fois, et non annexe par
      // annexe. Le reste, s'il se range, se range par annexe.
      secondes: par(cleDuMode(filtreReglement)),
      totalDuMode: somme(duMode),
      nDuMode: duMode.length,
    }
  }, [lignes, filtreReglement])

  const choisirMode = (m: string) => {
    // Le lieu SURVIT au changement de mode : on regarde « l'ANP », puis
    // les espèces de l'ANP, puis ses virements, sans rechoisir le site
    // trois fois. Seule la banque s'efface — elle n'a de sens que pour
    // un versement. Les deux ensemble, sinon l'une annule l'autre.
    poserParams({ reg: m === filtreReglement ? '' : m, banque: '' })
  }
  const choisirSeconde = (v: string) => {
    if (filtreReglement === 'Versement') setFiltreBanque(v)
    else if (filtreReglement === 'Virement') setFiltrePrincipal(v)
    else setFiltreSite(v)
  }
  const secondeActive =
    filtreReglement === 'Versement' ? filtreBanque
    : filtreReglement === 'Virement' ? filtrePrincipal
    : filtreSite

  // Cliquer sur Virement ou Versement ouvre la fenêtre du second choix :
  // on y lit les montants avant de décider, ce qu'un menu ne montre pas.
  const [choixOuvert, setChoixOuvert] = useState<string | null>(null)
  const ouvrirMode = (m: string) => {
    if (m === filtreReglement && m !== '') { setChoixOuvert(m); return }
    choisirMode(m)
    if (m === 'Virement' || m === 'Versement') setChoixOuvert(m)
  }

  // Les valeurs proposées viennent des lignes du mois : on ne propose que
  // ce qui existe réellement dans cette paie.
  const valeurs = useMemo(() => {
    const uniq = (f: (l: LignePaie) => string | null, source = lignes ?? []) =>
      [...new Set(source.map(f).filter((v): v is string => Boolean(v)))].sort()
    // Les annexes proposées sont celles du site choisi : proposer les
    // cent annexes de la société quand on en regarde une seule
    // reviendrait à ne rien proposer du tout.
    const duPrincipal = filtrePrincipal
      ? (lignes ?? []).filter((l) => rattachementDe(l) === filtrePrincipal)
      : (lignes ?? [])
    return {
      // LA MÊME CLÉ QUE LE FILTRE, et non la colonne brute.
      //
      // Le filtre compare « rattachementDe » — le site principal, ou
      // l'annexe quand elle n'est rattachée à rien, et débarrassé des
      // espaces de bord. Proposer ici la colonne telle quelle donnait
      // deux listes qui ne se recouvraient pas : un nom suivi d'un
      // espace ne correspondait à rien, et les annexes sans site
      // principal étaient introuvables.
      principaux: [...new Set((lignes ?? []).map(rattachementDe))]
        .filter((v) => v && v !== '(sans site)').sort(),
      annexes: uniq((l) => l.site_nom?.trim() ?? null, duPrincipal),
    }
  }, [lignes, filtrePrincipal])

  /** Les totaux d'une liste de lignes — c'est ce que le patron veut lire. */
  const totauxDe = (liste: LignePaie[]) => {
    const somme = (f: (l: LignePaie) => number) =>
      liste.reduce((s, l) => s + Number(f(l)), 0)
    return {
      employes: liste.length,
      total_brut: somme((l) => l.salaire_brut),
      total_primes: somme((l) => l.prime),
      total_dettes: somme((l) => l.retenue_dette),
      total_autres_retenues: somme((l) => l.autres_retenues),
      total_net: somme((l) => l.net_a_payer),
      total_virement: liste.filter((l) => estVirement(l.mode_reglement))
        .reduce((s, l) => s + Number(l.net_a_payer), 0),
      total_especes: liste.filter((l) => !estVirement(l.mode_reglement))
        .reduce((s, l) => s + Number(l.net_a_payer), 0),
      par_banque: Object.entries(
        liste.filter((l) => estVirement(l.mode_reglement)).reduce((acc, l) => {
          const b = (l.banque ?? '').trim() || '(non renseignée)'
          acc[b] = acc[b] ?? { n: 0, montant: 0 }
          acc[b].n += 1
          acc[b].montant += Number(l.net_a_payer)
          return acc
        }, {} as Record<string, { n: number; montant: number }>),
      ).map(([banque, v]) => ({ banque, ...v })).sort((a, b) => b.montant - a.montant),
    }
  }


  const totauxFiltres = useMemo(() => totauxDe(filtrees), [filtrees])

  // Les lignes, un mode de règlement après l'autre : les virements
  // ensemble, les versements ensemble, les espèces ensemble. Chacun se
  // lit et s'imprime seul — l'espèce se compte en caisse, le virement
  // part à la banque, ce ne sont pas les mêmes gens qui les traitent.
  const [ordres, setOrdres] = useState<OrdreDeSite[] | null>(null)
  // Une société peut avoir deux banques. L'ordre ne part que d'un
  // compte : on demande lequel, et on retient la réponse le temps de
  // l'impression.
  const comptes = useMemo(() => comptesDe(company?.rib_ordinateur), [company?.rib_ordinateur])
  const [compte, setCompte] = useState<CompteBancaire | null>(null)
  const [ordresEnAttente, setOrdresEnAttente] = useState<OrdreDeSite[] | null>(null)
  // Ce qui part à l'impression : les lignes affichées, et le site choisi.
  const [versements, setVersements] = useState<{ lignes: LignePaie[]; precision: string | null } | null>(null)
  const [recus, setRecus] = useState<LignePaie[] | null>(null)
  // Le choix des lignes, posé avant toute impression de liste.
  const [aChoisir, setAChoisir] = useState<{ mode: string; liste: LignePaie[] } | null>(null)

  /**
   * Ce qu'on imprime est ce qu'on a sous les yeux : la sélection courante.
   * Sans second choix, le tout se scinde par groupe — une feuille par
   * banque pour les virements, une liste par site pour les versements.
   */
  /** Le document du mode affiché, dans son modèle. */
  /**
   * IMPRIMER ATTEND LA VALIDATION DU MOIS — à partir de décembre 2026.
   *
   * Un état sorti d'un mois non validé circule, et l'on corrige ensuite
   * le mois : deux papiers différents pour le même mois, et personne ne
   * sait lequel fait foi. La base tranche (peut_imprimer_paie), l'écran
   * n'en est que le reflet ; les mois d'avant décembre gardent leur
   * règle d'avant, on ne va pas rendre novembre inimprimable.
   */
  const impression = useQuery({
    queryKey: ['peut-imprimer', periode.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('peut_imprimer_paie', {
        p_periode: periode.id,
      })
      if (error) throw error
      const ligne = Array.isArray(data) ? data[0] : data
      return (ligne ?? { autorise: true, motif: null }) as {
        autorise: boolean; motif: string | null
      }
    },
  })
  const impressionBloquee = impression.data?.autorise === false
  const motifImpression = impression.data?.motif ?? null

  /**
   * ON DEMANDE D'ABORD QUI PART SUR LA FEUILLE.
   *
   * La liste proposée est celle qu'on a sous les yeux — mode de
   * règlement, site, annexe — tout coché. On décoche les deux qui ne
   * doivent pas y figurer, et c'est seulement après que le document
   * sort, avec son papier à en-tête et sa mise en page habituelle.
   */
  const imprimerPour = (mode: string, liste: LignePaie[]) => {
    if (impressionBloquee) return
    if (liste.length === 0) return
    setAChoisir({ mode, liste })
  }

  const lancerImpression = (mode: string, liste: LignePaie[]) => {
    if (impressionBloquee) return
    if (mode === 'Virement') {
      const prets = aImprimer(liste, cleDuMode('Virement'), filtrePrincipal, 'TOUS LES VIREMENTS')
      // Deux comptes et aucun choisi : la question passe d'abord.
      if (comptes.length > 1 && !compte) setOrdresEnAttente(prets)
      else setOrdres(prets)
    } else if (mode === 'Versement') {
      setVersements({ lignes: liste, precision: filtreBanque || null })
    } else if (mode === 'Espèces') {
      setRecus(liste)
      if (noterRecusEspeces && companyId) void supabase.from('assistant_partage').insert({ company_id: companyId, genre: 'impression',
        contenu: { quoi: 'recus_especes', annee: periode.annee, mois: periode.mois, employes: liste.map((l) => l.employee_id) } })
    }
  }
  const imprimerLaSelection = () => imprimerPour(filtreReglement, filtrees)

  // Imprimer demande d'abord laquelle des deux : la liste de travail du
  // bureau, ou la pièce officielle du mode affiché. Les deux portent sur
  // ce que la paie affiche.
  const [aImprimerChoisir, setAImprimerChoisir] = useState(false)
  const [etat, setEtat] = useState(false)

  const aImprimer = (
    lignes: LignePaie[],
    cle: (l: LignePaie) => string,
    choix: string,
    toutLabel: string,
  ): { intitule: string; lignes: LignePaie[] }[] => {
    if (choix) return [{ intitule: choix, lignes }]
    const par = new Map<string, LignePaie[]>()
    for (const l of lignes) par.set(cle(l), [...(par.get(cle(l)) ?? []), l])
    if (par.size <= 1) return [{ intitule: [...par.keys()][0] ?? toutLabel, lignes }]
    return [...par.entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'fr'))
      .map(([intitule, l]) => ({ intitule, lignes: l }))
  }
  // La clé de modèle prime sur le nom : une société renommée garde son siège.
  const { data: cleModele } = useModeleSociete(companyId)

  /**
   * LES GROUPES, D'APRÈS LA PARTITION — ET NON D'APRÈS TROIS MODES.
   *
   * C'est ici qu'était le bug qui a coûté de l'argent. Les groupes se
   * faisaient sur le texte de « mode_reglement », et seuls trois
   * d'entre eux avaient un bouton d'impression. Une fiche au mode vide
   * formait un quatrième groupe : il s'affichait, il comptait dans les
   * totaux, et RIEN NE L'IMPRIMAIT. Ce qui ne s'imprime pas ne se paie
   * pas.
   *
   * « repartir » rend une partition : chacun dans une catégorie et une
   * seule, et les quatre catégories s'impriment. Des tests l'exigent.
   */
  const groupes = useMemo(
    () => repartir(filtrees).map((c) => ({
      mode: c.mode,
      cle: c.cle,
      libelle: c.libelle,
      liste: c.lignes,
      totaux: totauxDe(c.lignes),
    })),
    [filtrees],
  )

  /**
   * LE RAPPROCHEMENT DU MOIS.
   *
   * Sur le mois ENTIER, filtres ignorés : on veut savoir si quelqu'un
   * n'est sur aucune liste, et un filtre actif cacherait justement
   * celui-là.
   */
  const controle = useMemo(
    () => {
      const tout = lignes ?? []
      return controlePaie(tout, repartir(tout))
    },
    [lignes],
  )

  /**
   * UN R.I.B. NE MANQUE QUE QUAND IL SERT.
   *
   * Le compte additionnait tout le monde sans R.I.B., les agents payés
   * EN ESPÈCES compris — et ceux-là n'en ont pas besoin : on leur
   * remet l'argent en main propre. Sur cette société, le bouton
   * annonçait « 36 » alors que le rapprochement, lui, ne voyait aucun
   * problème : trente-six agents payés en liquide. Deux comptes pour
   * la même chose, et celui qui alarmait avait tort.
   *
   * C'est donc la même règle des deux côtés, celle du rapprochement :
   * un virement ou un versement sans R.I.B. ne partira pas de la
   * banque ; les espèces s'en passent.
   */
  const sansRibCompte = controle.sansRib.length

  // L'export est une impression comme une autre : il suit la même règle.
  const exporter = async (
    format: 'excel' | 'pdf',
    sousEnsemble?: { lignes: LignePaie[]; libelle: string },
  ) => {
    if (!lignes) return
    // Avant tout : un mois non validé ne sort pas, même en tableur.
    if (impressionBloquee) {
      setErreurExport(motifImpression
        ?? 'Ce mois n’est pas encore validé : les états s’impriment après la validation.')
      return
    }
    setExportEnCours(format)
    setErreurExport(null)
    try {
      // L'export reprend exactement ce qui est affiché : si un filtre est
      // actif, on n'exporte que cette sélection, avec ses propres totaux.
      // Un mode de règlement seul s'exporte de la même façon, à son nom.
      const selection = sousEnsemble?.lignes ?? filtrees
      const libelleFiltre = [filtrePrincipal, filtreSite, filtreBanque, filtreReglement,
        filtreSortie ? 'sortants du mois' : '', sansRib ? 'sans R.I.B.' : '',
        sousEnsemble?.libelle]
        .filter(Boolean).join(' · ')
      const opts = {
        entreprise: company?.name ?? 'Entreprise',
        annee: periode.annee,
        mois: periode.mois,
        lignes: selection,
        totaux: sousEnsemble ? totauxDe(selection) : filtreActif ? totauxFiltres : totaux,
        filtre: libelleFiltre || undefined,
      }
      // Un virement ne s'exporte pas comme une paie : la banque attend
      // son ordre — cartouche et trois colonnes — pas vingt colonnes de
      // salaires. Le tableur reprend donc la forme du PDF.
      const versLaBanque = (sousEnsemble?.libelle ?? filtreReglement) === 'Virement'
      if (format === 'excel' && versLaBanque) {
        await exporterOrdreVirementExcel({
          ordres: aImprimer(selection, cleDuMode('Virement'), filtrePrincipal, 'TOUS LES VIREMENTS'),
          entreprise: opts.entreprise,
          modeleDocument: cleModele,
          ribOrdinateur: compte?.rib ?? comptes[0]?.rib ?? null,
          annee: periode.annee,
          mois: periode.mois,
        })
      } else if (format === 'excel') await exporterPaieExcel(opts)
      else await exporterPaiePdf(opts)
    } catch (e) {
      setErreurExport(e instanceof Error ? e.message : String(e))
    } finally {
      setExportEnCours(null)
    }
  }

  const statut = STATUT_PERIODE[periode.statut]
  const erreur =
    recalculer.error ?? demanderValidation.error ?? annulerDemande.error ??
    repondreValidation.error ?? demanderReouverture.error ?? repondre.error

  if (isLoading) return <Spinner label="Chargement de la paie…" />

  return (
    <div>
      {/* En-tête de période */}
      <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              {moisLabel(periode.annee, periode.mois)}
              <Chip tone={statut.tone}>{statut.label}</Chip>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Base {formatNombre(periode.jours_base)} jours = salaire complet ·{' '}
              Malade {periode.maladie_payee ? 'payé' : 'non payé'} ·{' '}
              Congé {periode.conge_paye ? 'payé' : 'non payé'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <OeilMontants />
            <button
              onClick={() => exporter('excel')}
              disabled={exportEnCours !== null || !lignes?.length}
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
            >
              {exportEnCours === 'excel' ? 'Export…' : 'Excel'}
            </button>
            <button
              onClick={() => exporter('pdf')}
              disabled={exportEnCours !== null || !lignes?.length}
              className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40"
            >
              {exportEnCours === 'pdf' ? 'Export…' : 'PDF'}
            </button>
            {/* Imprimer ouvre le document du mode choisi — l'ordre de
                virement, la liste des versements, les reçus d'espèces —
                dans le modèle papier qui lui revient. */}
            <button
              onClick={() => setAImprimerChoisir(true)}
              disabled={filtrees.length === 0}
              title="La liste du bureau, ou la pièce officielle du mode affiché"
              className="rounded-lg border border-slate-800 bg-slate-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-40"
            >
              Imprimer
            </button>
            {modifiable && (
              <button
                onClick={() => recalculer.mutate()}
                disabled={recalculer.isPending}
                title={`Refait la paie de ${moisLabel(periode.annee, periode.mois)} `
                  + 'à partir du pointage de ce mois-là, et de lui seul'}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                {recalculer.isPending
                  ? 'Recalcul…'
                  : `Recalculer ${moisLabel(periode.annee, periode.mois)}`}
              </button>
            )}
          </div>
        </div>

      </div>

      {/* ── LE RAPPROCHEMENT DU MOIS ──
          Des agents n'ont pas été payés parce qu'ils ne figuraient sur
          aucune liste imprimée. Ce pavé ne corrige rien : il NOMME.
          Un agent nommé finit payé. */}
      <RapprochementPaie
        controle={controle}
        onVoirSansRib={() => {
          setFiltreReglement(''); setFiltreSite(''); setFiltreBanque('')
          setFiltrePrincipal(''); setRecherche(''); setSansRib(true)
        }}
      />

      {/* Ce que le recalcul a refait, et pour quel mois : sans cela on
          ne sait pas s'il s'est passé quelque chose. */}
      {recalcule !== null && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {moisLabel(periode.annee, periode.mois)} recalculé d’après son pointage :{' '}
          <strong className="tabular-nums">{recalcule}</strong> ligne{recalcule > 1 ? 's' : ''}
          {' '}refaite{recalcule > 1 ? 's' : ''}. Les autres mois n’ont pas été touchés.
        </div>
      )}

      {erreurExport && (
        <div className="mb-4">
          <ErrorNote>Export impossible : {erreurExport}</ErrorNote>
        </div>
      )}
      {erreur && (
        <div className="mb-4">
          <ErrorNote>{erreur.message}</ErrorNote>
        </div>
      )}

      {/* Demande de réouverture en attente : seul l'admin tranche */}
      {enDemande && (
        <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">Demande de réouverture</p>
          <p className="mt-1 text-sm text-amber-800">
            Motif : « {periode.reouverture_motif} »
          </p>
          {estAdmin ? (
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => repondre.mutate(false)}
                disabled={repondre.isPending}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
              >
                Refuser
              </button>
              <button
                onClick={() => repondre.mutate(true)}
                disabled={repondre.isPending}
                className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {repondre.isPending ? '…' : 'Approuver et rouvrir le mois'}
              </button>
            </div>
          ) : (
            <p className="mt-2 text-sm text-amber-700">
              En attente de la décision de l’administrateur.
            </p>
          )}
        </div>
      )}

      {/* Juste après la validation : récupérer l'Excel et le PDF */}
      {vientDeValider && verrouille && (
        <div className="mb-4 rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
          <p className="text-sm font-semibold text-emerald-900">
            Paie de {moisLabel(periode.annee, periode.mois)} validée ✓
          </p>
          <p className="mt-1 text-sm text-emerald-800">
            Récupérez l’état de paie complet — tous les employés, les totaux, et la répartition
            virement / espèces par banque.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => exporter('excel')}
              disabled={exportEnCours !== null}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {exportEnCours === 'excel' ? 'Export…' : 'Télécharger l’Excel'}
            </button>
            <button
              onClick={() => exporter('pdf')}
              disabled={exportEnCours !== null}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {exportEnCours === 'pdf' ? 'Export…' : 'Télécharger le PDF'}
            </button>
            <button
              onClick={() => setVientDeValider(false)}
              className="rounded-lg border border-emerald-300 px-4 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100"
            >
              Plus tard
            </button>
          </div>
        </div>
      )}

      {/* Paie validée : demander la réouverture */}
      {verrouille && !vientDeValider && (
        <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-semibold text-slate-900">Paie validée — verrouillée</p>
          <p className="mt-1 text-sm text-slate-600">
            Pour corriger ce mois, demandez la réouverture : un administrateur devra l’approuver.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              type="text"
              value={motifReouverture}
              onChange={(e) => setMotifReouverture(e.target.value)}
              placeholder="Motif de la demande…"
              className="min-w-64 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              onClick={() => demanderReouverture.mutate()}
              disabled={demanderReouverture.isPending || !motifReouverture.trim()}
              className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-40"
            >
              {demanderReouverture.isPending ? '…' : 'Demander la réouverture'}
            </button>
          </div>
        </div>
      )}

      {/* Le parcours. D'abord quatre cartes : tout, espèces, virement,
          versement. Puis, selon la carte, le site ou la banque. Chaque
          choix réduit le tableau ; on en change quand on veut. */}
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[{ mode: '', n: lignes?.length ?? 0, total: etapes.modes.reduce((t, m) => t + m.total, 0) }, ...['Espèces', 'Virement', 'Versement']
          .map((m) => etapes.modes.find((x) => x.mode === m) ?? { mode: m, n: 0, total: 0 })]
          .map((c) => {
            const actif = filtreReglement === c.mode
            return (
              <button
                key={c.mode || 'tout'}
                onClick={() => ouvrirMode(c.mode)}
                disabled={!c.mode ? false : c.n === 0}
                className={`rounded-xl border p-3 text-left transition disabled:opacity-40 ${
                  actif
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white hover:border-slate-400'
                }`}
              >
                <span className="block text-xs font-semibold tracking-wide uppercase">
                  {c.mode || 'Tout'}
                </span>
                <span data-montant className={`mt-1 block text-lg font-semibold tabular-nums ${actif ? '' : 'text-slate-900'}`}>
                  {formatDH(c.total)}
                </span>
                <span className={`block text-xs ${actif ? 'text-slate-300' : 'text-slate-500'}`}>
                  {c.n} employé{c.n > 1 ? 's' : ''}
                </span>
              </button>
            )
          })}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {filtreReglement === 'Versement' && (
          <button
            onClick={() => setChoixOuvert(filtreReglement)}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:border-slate-400"
          >
            {libelleDuMode(filtreReglement)} :{' '}
            <span className="font-semibold">
              {secondeActive || `Tout (${etapes.secondes.length})`}
            </span>
            <span className="ml-2 text-slate-400">changer</span>
          </button>
        )}

        {valeurs.principaux.length > 0 && (
          <select
            value={filtrePrincipal}
            onChange={(e) => {
              // Changer de site remet l'annexe à zéro : celle d'avant
              // n'appartient pas forcément au nouveau. LES DEUX D'UN
              // SEUL GESTE — écrites l'une après l'autre, la seconde
              // effaçait la première, et le filtre ne faisait rien.
              poserParams({ site: e.target.value, annexe: '' })
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Tous les sites principaux</option>
            {valeurs.principaux.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        )}

        {valeurs.annexes.length > 0 && (
          <select
            value={filtreSite}
            onChange={(e) => setFiltreSite(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">
              {filtrePrincipal ? 'Toutes ses annexes' : 'Toutes les annexes'}
            </option>
            {valeurs.annexes.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        )}

        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Rechercher un nom, un matricule…"
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:w-52"
        />

        <button
          onClick={() => setFiltreSortie(!filtreSortie)}
          title="Ceux qui ont quitté la société dans le mois : mois incomplet, solde de tout compte"
          className={`rounded-lg border px-3 py-2 text-sm font-medium ${
            filtreSortie
              ? 'border-red-300 bg-red-100 text-red-900'
              : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          Sortis du mois
          {(sorties?.size ?? 0) > 0 && (
            <span className="ml-1.5 tabular-nums opacity-70">{sorties!.size}</span>
          )}
        </button>

        <button
          onClick={() => setSansRib(!sansRib)}
          title={'Un virement ou un versement sans R.I.B. : la banque ne le passera '
            + 'pas. Les espèces n’en ont pas besoin.'}
          className={`rounded-lg border px-3 py-2 text-sm font-medium ${
            sansRib
              ? 'border-amber-300 bg-amber-100 text-amber-900'
              : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          Sans R.I.B.
          {sansRibCompte > 0 && (
            <span className="ml-1.5 tabular-nums opacity-70">{sansRibCompte}</span>
          )}
        </button>

        {filtreActif && (
          <button
            onClick={() => {
              poserParams({
                q: '', reg: '', annexe: '', banque: '', site: '',
                srib: '', sortis: '',
              })
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Tout afficher
          </button>
        )}
        <p className="ml-auto text-sm text-slate-500">{filtrees.length} ligne(s)</p>
        {optColonnesPaie && (
          <span className="hidden md:block">
            <MenuColonnes col={col} colonnes={COLONNES_PAIE} toujours="Employé" />
          </span>
        )}
        <Compteur n={filtrees.length} sur={(lignes ?? []).length} singulier="agent" pluriel="agents" />
      </div>

      {/* Sur téléphone, une carte par employé : quinze colonnes ne tiennent
          pas dans une main. Les mêmes montants s'y saisissent. */}
      <div className="space-y-4 md:hidden">
        {groupes.map((g) => (
          <div key={g.mode}>
            <div className="mb-2 rounded-xl bg-slate-100 px-3 py-2">
              <p className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
                {g.mode}
                <span className="ml-2 font-normal normal-case text-slate-500">
                  {g.liste.length} employé{g.liste.length > 1 ? 's' : ''} ·{' '}
                  <span data-montant>{formatDH(g.totaux.total_net)}</span>
                </span>
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {g.mode === 'Espèces' && (
                  <button
                    onClick={() => imprimerPour('Espèces', g.liste)}
                    disabled={impressionBloquee}
                    title={impressionBloquee ? (motifImpression ?? '') : undefined}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    Reçus
                  </button>
                )}
                {g.mode === 'Versement' && (
                  <button
                    onClick={() => imprimerPour('Versement', g.liste)}
                    disabled={impressionBloquee}
                    title={impressionBloquee ? (motifImpression ?? '') : undefined}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    Liste des versements
                  </button>
                )}
                {g.mode === 'Virement' && (
                  <button
                    onClick={() => imprimerPour('Virement', g.liste)}
                    disabled={impressionBloquee}
                    title={impressionBloquee ? (motifImpression ?? '') : undefined}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    Ordre de virement
                  </button>
                )}
                {/* LA CATÉGORIE QUI N'AVAIT PAS DE BOUTON.
                    Sans coordonnées bancaires, la seule façon de payer
                    quelqu'un est de la main à la main : on sort donc un
                    reçu d'espèces. Et l'on dit que la fiche est à
                    corriger, parce qu'elle l'est. */}
                {g.cle === 'sans_mode' && (
                  <button
                    onClick={() => imprimerPour('Espèces', g.liste)}
                    disabled={impressionBloquee}
                    title={'Aucun mode de règlement sur leur fiche : un reçu d’espèces, '
                      + 'en attendant de corriger les fiches'}
                    className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    Reçus d’espèces (fiches à corriger)
                  </button>
                )}
                {groupes.length > 1 && (
                  <>
                    <button
                      onClick={() => exporter('pdf', { lignes: g.liste, libelle: g.mode })}
                      disabled={exportEnCours != null}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
                    >
                      PDF {g.mode.toLowerCase()}
                    </button>
                    <button
                      onClick={() => exporter('excel', { lignes: g.liste, libelle: g.mode })}
                      disabled={exportEnCours != null}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
                    >
                      Excel
                    </button>
                  </>
                )}
              </div>
            </div>
            <ul className="space-y-2">
              {g.liste.map((l) => (
                <CartePaie
                  key={l.id}
                  ligne={l}
                  photo={photoDe(l)}
                  taux={tauxSalaire}
                  dateSortie={sorties?.get(l.employee_id) ?? null}
                  modifiable={modifiable}
                  resteDette={dettes?.get(l.employee_id) ?? 0}
                  onSaved={invalider}
                />
              ))}
            </ul>
          </div>
        ))}
      </div>

      {/* Tableau de paie */}
      <div className="tableau-large hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
        <table
          className={`${col.fixe ? 'table-fixed [&_td]:overflow-hidden' : 'w-full min-w-[1500px]'} text-left text-sm${
            optSurligne ? ' paie-surlignee' : ''}`}
          style={col.fixe ? { width: col.largeurTableau(colonnesVisibles) } : undefined}
        >
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th {...enTete('employe', 'fige-gauche px-3 py-3 font-medium')}>Employé<PoigneeColonne col={col} code="employe" /></th>
              {col.visible('annexe') && <th {...enTete('annexe', 'px-3 py-3 font-medium')}>Annexe<PoigneeColonne col={col} code="annexe" /></th>}
              {/* Le brut et le net de la fiche employé, chacun à sa place :
                  la colonne « Salaire Brut » montrait le net des agents
                  au mois. */}
              {col.visible('brut') && <th {...enTete('brut', 'px-3 py-3 text-right font-medium')}>Salaire brut<PoigneeColonne col={col} code="brut" /></th>}
              {col.visible('jours') && <th {...enTete('jours', 'px-3 py-3 text-center font-medium')}>Jours<PoigneeColonne col={col} code="jours" /></th>}
              {col.visible('cm') && <th {...enTete('cm', 'px-3 py-3 text-center font-medium')}>C / M<PoigneeColonne col={col} code="cm" /></th>}
              {col.visible('payes') && <th {...enTete('payes', 'px-3 py-3 text-center font-medium')}>J. payés<PoigneeColonne col={col} code="payes" /></th>}
              {col.visible('heures') && <th {...enTete('heures', 'px-3 py-3 text-right font-medium')}>Heures<PoigneeColonne col={col} code="heures" /></th>}
              {/* À PART des heures normales : mêlées, on ne saurait
                  plus lesquelles sont plafonnées. */}
              {col.visible('hsup') && <th {...enTete('hsup', 'px-3 py-3 text-right font-medium')}>Heures supplémentaires<PoigneeColonne col={col} code="hsup" /></th>}
              {col.visible('net') && <th {...enTete('net', 'px-3 py-3 text-right font-medium')}>Salaire net<PoigneeColonne col={col} code="net" /></th>}
              {col.visible('transport') && <th {...enTete('transport', 'px-3 py-3 text-right font-medium')}>Transport<PoigneeColonne col={col} code="transport" /></th>}
              {col.visible('panier') && <th {...enTete('panier', 'px-3 py-3 text-right font-medium')}>Panier<PoigneeColonne col={col} code="panier" /></th>}
              {col.visible('prime') && <th {...enTete('prime', 'px-3 py-3 text-right font-medium')}>Prime<PoigneeColonne col={col} code="prime" /></th>}
              {col.visible('dette') && <th {...enTete('dette', 'px-3 py-3 text-right font-medium')}>Dette<PoigneeColonne col={col} code="dette" /></th>}
              {col.visible('autres') && <th {...enTete('autres', 'px-3 py-3 text-right font-medium')}>Autres<PoigneeColonne col={col} code="autres" /></th>}
              {col.visible('netpayer') && <th {...enTete('netpayer', 'px-3 py-3 text-right font-medium')}>Net à payer<PoigneeColonne col={col} code="netpayer" /></th>}
              {col.visible('reglement') && <th {...enTete('reglement', 'px-3 py-3 font-medium')}>Règlement<PoigneeColonne col={col} code="reglement" /></th>}
            </tr>
          </thead>
          {groupes.map((g) => (
            <tbody key={g.mode} className="divide-y divide-slate-100">
              <tr className="bg-slate-100">
                <td colSpan={99} className="px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
                      {g.mode}
                      <span className="ml-2 font-normal normal-case text-slate-500">
                        {g.liste.length} employé{g.liste.length > 1 ? 's' : ''} ·{' '}
                        <span data-montant>{formatDH(g.totaux.total_net)}</span>
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      {g.mode === 'Espèces' && (
                        <button
                          onClick={() => imprimerPour('Espèces', g.liste)}
                          className="rounded-md border border-slate-900 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                          title="Les talons à faire signer, trois par feuille"
                        >
                          Reçus
                        </button>
                      )}
                      {g.mode === 'Versement' && (
                        <button
                          onClick={() => imprimerPour('Versement', g.liste)}
                          className="rounded-md border border-slate-900 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                          title="La liste de ce qui est affiché — un site par liste si aucun n’est choisi"
                        >
                          Liste des versements
                        </button>
                      )}
                      {g.mode === 'Virement' && (
                        <button
                          onClick={() => imprimerPour('Virement', g.liste)}
                          className="rounded-md border border-slate-900 bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                          title="Le formulaire pour la banque — une feuille par banque si aucune n’est choisie"
                        >
                          Ordre de virement
                        </button>
                      )}
                    {groupes.length > 1 && (
                      <>
                        <button
                          onClick={() => exporter('pdf', { lignes: g.liste, libelle: g.mode })}
                          disabled={exportEnCours != null}
                          className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          title={`Imprimer uniquement les ${g.mode.toLowerCase()}`}
                        >
                          PDF {g.mode.toLowerCase()}
                        </button>
                        <button
                          onClick={() => exporter('excel', { lignes: g.liste, libelle: g.mode })}
                          disabled={exportEnCours != null}
                          className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          Excel
                        </button>
                      </>
                    )}
                    </span>
                  </div>
                </td>
              </tr>
              {g.liste.map((l) => (
                <LigneRow
                  key={l.id}
                  ligne={l}
                  col={col}
                  photo={photoDe(l)}
                  taux={tauxSalaire}
                  dateSortie={sorties?.get(l.employee_id) ?? null}
                  modifiable={modifiable}
                  resteDette={dettes?.get(l.employee_id) ?? 0}
                  onSaved={invalider}
                  />
              ))}
            </tbody>
          ))}
        </table>
      </div>

      {aChoisir && (
        <ChoixAvantImpression
          titre={titreDuChoix(aChoisir.mode,
                              filtreSite || filtrePrincipal || filtreBanque || '')}
          lignes={aChoisir.liste}
          onClose={() => setAChoisir(null)}
          onValider={(choisies) => {
            const { mode } = aChoisir
            setAChoisir(null)
            lancerImpression(mode, choisies)
          }}
        />
      )}

      {versements && (
        <ListeVersementsPrint
          lignes={versements.lignes}
          precision={versements.precision}
          entreprise={company?.name ?? ''}
          modeleDocument={cleModele}
          annee={periode.annee}
          mois={periode.mois}
          onClose={() => setVersements(null)}
        />
      )}

      {ordresEnAttente && (
        <ChoixCompte
          entreprise={company?.name ?? ''}
          comptes={comptes}
          onChoisir={(c) => { setCompte(c); setOrdres(ordresEnAttente); setOrdresEnAttente(null) }}
          onClose={() => setOrdresEnAttente(null)}
        />
      )}

      {choixOuvert && (
        <ChoixDansLaPaie
          titre={choixOuvert === 'Virement' ? 'Virements' : 'Versements'}
          question={
            choixOuvert === 'Versement'
              ? 'Quelle banque voulez-vous voir ?'
              : 'Quel site principal voulez-vous voir ? Ses annexes suivent.'
          }
          options={etapes.secondes}
          choisi={secondeActive}
          totalGeneral={etapes.totalDuMode}
          nGeneral={etapes.nDuMode}
          onChoisir={choisirSeconde}
          onClose={() => setChoixOuvert(null)}
        />
      )}

      {aImprimerChoisir && (
        <ChoixEtatSalaires
          periode={moisLabel(periode.annee, periode.mois)}
          nombre={filtrees.length}
          mode={filtreReglement || null}
          onSimple={() => { setEtat(true); setAImprimerChoisir(false) }}
          onDetaillee={() => { imprimerLaSelection(); setAImprimerChoisir(false) }}
          onClose={() => setAImprimerChoisir(false)}
        />
      )}

      {etat && (
        <EtatSalairesPrint
          lignes={filtrees}
          entreprise={company?.name ?? ''}
          annee={periode.annee}
          mois={periode.mois}
          mode={filtreReglement || null}
          onClose={() => setEtat(false)}
        />
      )}

      {recus && (
        <RecusEspecePrint
          lignes={recus}
          entreprise={company?.name ?? ''}
          modeleDocument={cleModele}
          annee={periode.annee}
          mois={periode.mois}
          duplicata={duplicataRecus}
          onClose={() => setRecus(null)}
        />
      )}

      {ordres && (
        <OrdreVirementPrint
          ordres={ordres}
          entreprise={company?.name ?? ''}
          modeleDocument={cleModele}
          ribOrdinateur={compte?.rib ?? comptes[0]?.rib ?? null}
          annee={periode.annee}
          mois={periode.mois}
          onClose={() => { setOrdres(null); setCompte(null) }}
        />
      )}

      {/* ÉCARTS AVEC LE MOIS D'AVANT (option) : à regarder avant de valider. */}
      {!verrouille && lignes && lignes.length > 0 && <EcartsMoisAvant periode={periode} lignes={lignes} />}

      {/* La clôture, à deux mains : le bureau demande, l'administrateur
          accepte. Tant que le mois court, rien à valider — la paie se
          contente de suivre le pointage. */}
      {estPaie && !verrouille && !enDemande && !attendAdmin && lignes && lignes.length > 0 && (
        moisTermine ? (
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-sm font-semibold text-emerald-900">
              Clôturer {moisLabel(periode.annee, periode.mois)}
            </p>
            {/* L'administrateur valide seul : lui dire « demandez la
                validation » revenait à lui dire de se la demander à
                lui-même. Le geste n'est pas le même, le mot ne l'est
                pas non plus. */}
            <p className="mt-1 text-sm text-emerald-800">
              {estAdmin
                ? 'Le mois est terminé. En le validant, vous figez la paie pour de bon : '
                  + 'plus de pointage ni de saisie dessus, et les bulletins deviennent '
                  + 'imprimables.'
                : 'Le mois est terminé. En demandant la validation, vous figez la paie : '
                  + 'plus de pointage ni de saisie dessus, le temps que l’administrateur '
                  + 'l’examine. C’est lui qui la valide pour de bon.'}
            </p>
            {parPaiements && (
              <p className="mt-1 text-sm text-emerald-800">
                Ensuite vient la validation des paiements : le mois n’est clôturé qu’une fois
                les paiements validés par un administrateur.
              </p>
            )}
            <button
              onClick={() => demanderValidation.mutate()}
              disabled={demanderValidation.isPending}
              className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {demanderValidation.isPending
                ? (estAdmin ? 'Validation…' : 'Envoi…')
                : (estAdmin ? 'Valider le mois' : 'Demander la validation')}
            </button>
          </div>
        ) : (
          <p className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            Le mois est en cours : cette paie se met à jour à chaque pointage. La validation
            s’ouvrira le {new Intl.DateTimeFormat('fr-FR').format(dernierJour)}.
          </p>
        )
      )}

      {impressionBloquee && (
        <div className="mt-4 rounded-2xl border border-slate-300 bg-slate-50 p-4">
          <p className="text-sm font-semibold text-slate-800">
            Les états s’impriment après la validation du mois
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {motifImpression}
          </p>
        </div>
      )}

      {/* Demandé : le bureau attend, l'administrateur tranche. */}
      {attendAdmin && (
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">
            Validation demandée pour {moisLabel(periode.annee, periode.mois)}
          </p>
          <p className="mt-1 text-sm text-amber-800">
            {estAdmin
              ? 'Accepter impute les retenues de dette et verrouille le mois. Refuser le rouvre : le bureau pourra le corriger.'
              : 'La paie est figée en attendant la réponse de l’administrateur. Vous pouvez encore retirer la demande.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {estAdmin && (
              <>
                <button
                  onClick={() => repondreValidation.mutate(true)}
                  disabled={repondreValidation.isPending}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {repondreValidation.isPending ? '…' : 'Accepter et verrouiller le mois'}
                </button>
                <button
                  onClick={() => repondreValidation.mutate(false)}
                  disabled={repondreValidation.isPending}
                  className="rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                >
                  Refuser et rouvrir
                </button>
              </>
            )}
            {!estAdmin && (
              <button
                onClick={() => annulerDemande.mutate()}
                disabled={annulerDemande.isPending}
                className="rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
              >
                {annulerDemande.isPending ? '…' : 'Retirer la demande'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* BLOC 112 : l'étape obligatoire qui clôture le mois. */}
      {etapePaiements && etatPaiements.data && (
        <EtapePaiements
          mois={moisLabel(periode.annee, periode.mois)}
          estAdmin={estAdmin}
          etat={etatPaiements.data}
          onOuvrir={() => setVue('paiements')}
        />
      )}

   </div>
  )
}

/**
 * LA VALIDATION DES PAIEMENTS, ÉTAPE OBLIGATOIRE (à partir de décembre
 * 2026). Le mois n'est clôturé qu'une fois ses paiements validés par un
 * administrateur ; tant que ce n'est pas le cas, le mois suivant ne peut
 * pas se clôturer.
 */
function EtapePaiements({ mois, estAdmin, etat, onOuvrir }: {
  mois: string
  estAdmin: boolean
  etat: { statut: string; validee_par_nom: string | null; mois_cloture?: boolean
          payes: number; non_payes: number }
  onOuvrir: () => void
}) {
  const cloture = Boolean(etat.mois_cloture)
  return (
    <div className={`mt-4 rounded-2xl border p-4 ${
      cloture ? 'border-emerald-200 bg-emerald-50' : 'border-sky-200 bg-sky-50'
    }`}>
      <p className={`text-sm font-semibold ${cloture ? 'text-emerald-900' : 'text-sky-900'}`}>
        {cloture
          ? `${mois} est clôturé`
          : 'Étape obligatoire : la validation des paiements'}
      </p>
      <p className={`mt-1 text-sm ${cloture ? 'text-emerald-800' : 'text-sky-800'}`}>
        {cloture
          ? `Paiements validés${etat.validee_par_nom ? ` par ${etat.validee_par_nom}` : ''}`
            + ` : ${etat.payes} payé(s), ${etat.non_payes} non payé(s).`
          : etat.statut === 'demandee'
            ? (estAdmin
              ? 'La validation des paiements est demandée : vérifiez-la, puis validez pour clôturer le mois.'
              : 'La validation des paiements est demandée : elle attend l’administrateur.')
            : (estAdmin
              ? 'Une fois les agents payés et cochés, validez les paiements : c’est ce qui '
                + 'clôture le mois, même s’il reste des agents non cochés.'
              : 'Cochez les agents payés au fur et à mesure, puis demandez la validation des '
                + 'paiements. L’administrateur clôturera le mois.')}
      </p>
      <button
        onClick={onOuvrir}
        className={`mt-3 rounded-lg px-4 py-2 text-sm font-semibold text-white ${
          cloture ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-sky-600 hover:bg-sky-700'
        }`}
      >
        Aller à la validation de paiement
      </button>
    </div>
  )
}


/** Une ligne de paie : les montants ajustables sont éditables sur place. */
/**
 * Les cinq montants qu'on saisit sur une ligne de paie, et leur
 * enregistrement. Le tableau (sur ordinateur) et la carte (sur
 * téléphone) montrent les mêmes champs : ils partagent donc leur
 * mécanique, pour qu'aucune des deux vues ne prenne du retard.
 */
function useSaisieLigne(ligne: LignePaie, modifiable: boolean, onSaved: () => void) {
  const [prime, setPrime] = useState(String(ligne.prime ?? 0))
  const [dette, setDette] = useState(String(ligne.retenue_dette ?? 0))
  const [autres, setAutres] = useState(String(ligne.autres_retenues ?? 0))
  // Le montant change d'un mois à l'autre : il se saisit ici, pas sur la fiche.
  const [transport, setTransport] = useState(String(ligne.frais_transport ?? 0))
  const [panier, setPanier] = useState(String(ligne.frais_panier ?? 0))

  useEffect(() => {
    setPrime(String(ligne.prime ?? 0))
    setDette(String(ligne.retenue_dette ?? 0))
    setAutres(String(ligne.autres_retenues ?? 0))
    setTransport(String(ligne.frais_transport ?? 0))
    setPanier(String(ligne.frais_panier ?? 0))
  }, [ligne.prime, ligne.retenue_dette, ligne.autres_retenues,
      ligne.frais_transport, ligne.frais_panier])

  const enregistrer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('maj_ligne_paie', {
        p_ligne: ligne.id,
        p_prime: lireNombre(prime) ?? 0,
        p_retenue_dette: lireNombre(dette) ?? 0,
        p_autres_retenues: lireNombre(autres) ?? 0,
        p_observations: null,
        p_frais_transport: lireNombre(transport) ?? 0,
        p_frais_panier: lireNombre(panier) ?? 0,
      })
      if (error) throw error
    },
    onSuccess: onSaved,
  })

  const modifie =
    (lireNombre(prime) ?? 0) !== Number(ligne.prime) ||
    (lireNombre(dette) ?? 0) !== Number(ligne.retenue_dette) ||
    (lireNombre(autres) ?? 0) !== Number(ligne.autres_retenues) ||
    (lireNombre(transport) ?? 0) !== Number(ligne.frais_transport) ||
    (lireNombre(panier) ?? 0) !== Number(ligne.frais_panier)

  // Du texte, pas un champ « number » : celui-ci escamotait la virgule
  // et transformait 100,50 en 10050.
  /* LES HEURES DU MOIS, pour un agent à l'heure. Le serveur les
     ramène au plafond et garde une trace : corriger une paie est un
     geste, pas une rature. */
  const [heures, setHeures] = useState(
    ligne.heures_saisies != null ? String(ligne.heures_saisies)
      : ligne.heures_effectuees != null
        ? String(heuresAffichees(ligne.heures_effectuees)) : '')
  const heuresDepart = ligne.heures_saisies != null ? String(ligne.heures_saisies)
    : ligne.heures_effectuees != null
      ? String(heuresAffichees(ligne.heures_effectuees)) : ''
  const heuresModifiees = heures !== heuresDepart
  const enregistrerHeures = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('saisir_heures_du_mois', {
        p_periode: ligne.periode_id, p_employee: ligne.employee_id,
        p_heures: heures.trim() === '' ? null : lireNombre(heures),
      })
      if (error) throw error
      const { error: e2 } = await supabase.rpc('generer_lignes_paie',
        { p_periode: ligne.periode_id })
      if (e2) throw e2
    },
    onSuccess: onSaved,
  })

  const champ = (v: string, set: (s: string) => void, max?: number) => (
    <ChampDecimal
      value={v}
      disabled={!modifiable}
      onChange={set}
      onBlur={() => {
        // La retenue de dette ne peut pas dépasser ce qui reste dû :
        // on ramène au plafond plutôt que de laisser passer.
        const n = lireNombre(v)
        if (max != null && n != null && n > max) { set(String(max)); return }
        if (modifie) enregistrer.mutate()
      }}
      className="w-full rounded border border-slate-300 px-2 py-1 text-right text-sm tabular-nums disabled:border-transparent disabled:bg-transparent md:w-24"
    />
  )

  return {
    prime, setPrime, dette, setDette, autres, setAutres,
    transport, setTransport, panier, setPanier,
    champ, enregistrer,
    heures, setHeures, heuresModifiees, enregistrerHeures,
    complet: Number(ligne.jours_payes) >= Number(ligne.jours_base),
  }
}

/**
 * LE NOM, ET CE QU'IL Y A DERRIÈRE.
 *
 * On lit une paie et quelque chose cloche — vingt-deux jours alors qu'on
 * en attendait vingt-six. La question suivante est toujours la même :
 * qu'a-t-il fait, jour par jour ? Le nom y mène, sur son site et sur lui
 * seul, au lieu de rouvrir le pointage et d'y retrouver le lieu à la main.
 */
/**
 * LE SALAIRE BRUT ET LE SALAIRE NET, COMME SUR LA FICHE EMPLOYÉ.
 * Au mois, le salaire de la fiche est le net et le brut en est tiré ;
 * à l'heure, c'est l'inverse. Mêmes règles que la fiche (brutNet.ts).
 */
function salairesDeLaFiche(l: LignePaie, taux: TauxSociete | null) {
  const base = Number(l.salaire_base ?? 0)
  if (l.mode_paiement === 'heure') {
    return { brut: base, net: taux ? netDepuisBrut(base, taux).net : null }
  }
  return { brut: taux ? brutDepuisNet(base, taux).brut : null, net: base }
}

function NomVersPointage({ ligne }: { ligne: LignePaie }) {
  /* L'ADRESSE DE DÉPART VOYAGE AVEC LE LIEN : on revient sur le mois
     et les filtres qu'on avait, pas sur une Paie remise à zéro. */
  const cible = avecRetour(`../validation?agent=${encodeURIComponent(ligne.nom_prenom)}${
    ligne.site_id ? `&site=${encodeURIComponent(ligne.site_id)}` : ''}`)
  return (
    <Link
      to={cible}
      title="Voir son pointage du mois"
      className="truncate font-medium text-slate-900 underline decoration-slate-300 decoration-dotted underline-offset-2 hover:text-emerald-700 hover:decoration-emerald-500"
    >
      {ligne.nom_prenom}
    </Link>
  )
}

function LigneRow({
  ligne, col, photo, taux, dateSortie, modifiable, resteDette, onSaved,
}: {
  ligne: LignePaie
  /** Les colonnes affichées (option « Colonnes de la Paie »). */
  col: ColonnesTableau
  /** La photo de l'agent (option) : undefined quand l'option est éteinte. */
  photo?: string | null
  /** Les taux de la société : le brut et le net de la fiche employé. */
  taux: TauxSociete | null
  /** Le jour où il a quitté la société, s'il est parti dans ce mois. */
  dateSortie?: string | null
  modifiable: boolean
  resteDette: number
  onSaved: () => void
}) {
  const {
    prime, setPrime, dette, setDette, autres, setAutres,
    transport, setTransport, panier, setPanier, champ, enregistrer, complet,
    heures, setHeures, heuresModifiees, enregistrerHeures,
  } = useSaisieLigne(ligne, modifiable, onSaved)
  const fiche = useMemo(() => salairesDeLaFiche(ligne, taux), [ligne, taux])

  return (
    <tr className={enregistrer.isError ? 'bg-red-50' : 'bg-white'}>
      <td className="fige-gauche px-3 py-2">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-600">
            {ligne.matricule ?? '—'}
          </span>
          {photo !== undefined && <MiniPhoto url={photo} nom={ligne.nom_prenom} />}
          <div className="min-w-0">
            <p className="min-w-0"><NomVersPointage ligne={ligne} /></p>
            {dateSortie && (
              <p className="text-xs font-medium text-red-600">
                Sorti le {formatDateFr(dateSortie)} — solde de tout compte
              </p>
            )}
            {ligne.qualification && (
              <p className="truncate text-xs text-slate-500">{ligne.qualification}</p>
            )}
            {enregistrer.isError && (
              <p className="text-xs text-red-600">{(enregistrer.error as Error).message}</p>
            )}
          </div>
        </div>
      </td>
      {col.visible('annexe') && (
      <td className="max-w-40 px-3 py-2 text-slate-600">
        <p className="truncate">{ligne.site_nom ?? '—'}</p>
        {ligne.site_principal_nom && (
          <p className="truncate text-xs text-slate-400">{ligne.site_principal_nom}</p>
        )}
      </td>)}
      {col.visible('brut') && (
      <td data-montant className="px-3 py-2 text-right tabular-nums text-slate-600">
        {fiche.brut == null ? '—' : formatDH(fiche.brut)}
      </td>)}
      {col.visible('jours') && (
      <td className="px-3 py-2 text-center tabular-nums text-slate-700">
        {formatNombre(ligne.gardes_travaillees)}
      </td>)}
      {col.visible('cm') && (
      <td className="px-3 py-2 text-center text-xs tabular-nums text-slate-500">
        {formatNombre(ligne.jours_conge)} / {formatNombre(ligne.jours_maladie)}
      </td>)}
      {col.visible('payes') && (
      <td className="px-3 py-2 text-center">
        <span
          className={`inline-block rounded px-2 py-0.5 text-sm font-semibold tabular-nums ${
            complet ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
          }`}
          title={complet ? 'Mois complet — salaire entier' : `Sur ${formatNombre(ligne.jours_base)} jours`}
        >
          {formatNombre(ligne.jours_payes)}
        </span>
      </td>)}
      {/* LES HEURES, CORRIGEABLES POUR CE MOIS. Pour un agent à
          l'heure, c'est ce chiffre qui fait sa paie : il doit pouvoir
          se reprendre sans qu'on retouche le pointage du mois. Au
          mois, il n'y a rien à corriger — on affiche seulement. */}
      {col.visible('heures') && (
      <td className="px-3 py-2 text-right tabular-nums text-slate-600">
        {ligne.mode_paiement === 'heure' ? (
          <ChampDecimal
            value={heures}
            disabled={!modifiable}
            onChange={setHeures}
            onBlur={() => { if (heuresModifiees) enregistrerHeures.mutate() }}
            className="w-full rounded border border-slate-300 px-2 py-1 text-right text-sm tabular-nums disabled:border-transparent disabled:bg-transparent md:w-20"
          />
        ) : heuresAffichees(ligne.heures_effectuees) == null ? '—'
          : `${formatNombre(heuresAffichees(ligne.heures_effectuees)!)} h`}
      </td>)}
      {col.visible('hsup') && (
      <td className="px-3 py-2 text-right tabular-nums text-slate-600">
        {Number(ligne.heures_sup ?? 0) === 0 ? (
          <span className="text-slate-300">—</span>
        ) : (
          <span title="Gardes doubles et repos travaillés">
            {formatNombre(Number(ligne.heures_sup))} h
            <span data-montant className="ml-1 text-xs text-slate-500">
              ({formatDH(Number(ligne.montant_heures_sup ?? 0))})
            </span>
          </span>
        )}
      </td>)}
      {col.visible('net') && (
      <td data-montant className="px-3 py-2 text-right tabular-nums text-slate-700">
        {fiche.net == null ? '—' : formatDH(fiche.net)}
      </td>)}
      {col.visible('transport') && <td data-montant className="px-3 py-2 text-right">{champ(transport, setTransport)}</td>}
      {col.visible('panier') && <td data-montant className="px-3 py-2 text-right">{champ(panier, setPanier)}</td>}
      {col.visible('prime') && <td data-montant className="px-3 py-2 text-right">{champ(prime, setPrime)}</td>}
      {col.visible('dette') && (
      <td data-montant className="px-3 py-2 text-right">
        {champ(dette, setDette, resteDette || undefined)}
        {resteDette > 0 && (
          <p className="mt-0.5 text-[10px] text-amber-700">reste <span data-montant>{formatDH(resteDette)}</span></p>
        )}
      </td>)}
      {col.visible('autres') && <td data-montant className="px-3 py-2 text-right">{champ(autres, setAutres)}</td>}
      {col.visible('netpayer') && (
      <td data-montant className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
        {formatDH(ligne.net_a_payer)}
      </td>)}
      {col.visible('reglement') && (
      <td className="px-3 py-2">
        <p className="text-xs text-slate-700">{ligne.mode_reglement ?? '—'}</p>
        {estVirement(ligne.mode_reglement) && (
          <p className="truncate text-[10px] text-slate-500" title={ligne.rib ?? undefined}>
            {ligne.banque ?? 'banque ?'} · {ligne.rib ?? 'RIB manquant'}
          </p>
        )}
      </td>)}
    </tr>
  )
}

/**
 * La même ligne de paie, sur un téléphone : quinze colonnes deviennent
 * une carte. Les cinq montants se saisissent côte à côte, et ce qui est
 * seulement lu — jours, brut, net — se lit au-dessus.
 */
function CartePaie({
  ligne, photo, taux, dateSortie, modifiable, resteDette, onSaved,
}: {
  ligne: LignePaie
  /** La photo de l'agent (option) : undefined quand l'option est éteinte. */
  photo?: string | null
  /** Les taux de la société : le brut et le net de la fiche employé. */
  taux: TauxSociete | null
  /** Le jour où il a quitté la société, s'il est parti dans ce mois. */
  dateSortie?: string | null
  modifiable: boolean
  resteDette: number
  onSaved: () => void
}) {
  const {
    prime, setPrime, dette, setDette, autres, setAutres,
    transport, setTransport, panier, setPanier, champ, enregistrer, complet,
  } = useSaisieLigne(ligne, modifiable, onSaved)
  const fiche = useMemo(() => salairesDeLaFiche(ligne, taux), [ligne, taux])

  const chiffre = (etiquette: string, valeur: React.ReactNode) => (
    <div>
      <dt className="text-[11px] text-slate-400">{etiquette}</dt>
      <dd className="whitespace-nowrap text-sm tabular-nums text-slate-800">{valeur}</dd>
    </div>
  )
  const saisie = (etiquette: string, noeud: React.ReactNode, sous?: React.ReactNode) => (
    <label className="block">
      <span className="mb-0.5 block text-[11px] text-slate-500">{etiquette}</span>
      <span data-montant className="block">{noeud}{sous}</span>
    </label>
  )

  return (
    <li className={`rounded-2xl border p-3 shadow-sm ${
      enregistrer.isError ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'
    }`}>
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-600">
          {ligne.matricule ?? '—'}
        </span>
        {photo !== undefined && <MiniPhoto url={photo} nom={ligne.nom_prenom} />}
        <div className="min-w-0 flex-1">
          <p className="min-w-0"><NomVersPointage ligne={ligne} /></p>
          {dateSortie && (
            <p className="text-xs font-medium text-red-600">
              Sorti le {formatDateFr(dateSortie)} — solde de tout compte
            </p>
          )}
          <p className="truncate text-xs text-slate-500">
            {ligne.site_nom ?? '—'}
            {ligne.qualification ? ` · ${ligne.qualification}` : ''}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[11px] text-slate-400">Net à payer</p>
          <p data-montant className="font-semibold tabular-nums text-slate-900">{formatDH(ligne.net_a_payer)}</p>
        </div>
      </div>

      <dl className="mt-2.5 grid grid-cols-4 gap-2 border-y border-slate-100 py-2">
        {chiffre('Salaire brut', fiche.brut == null ? '—' : <span data-montant>{formatMontant(fiche.brut)}</span>)}
        {chiffre('Jours', formatNombre(ligne.gardes_travaillees))}
        {chiffre('Payés', (
          <span className={`inline-block rounded px-1.5 font-semibold ${
            complet ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
          }`}>
            {formatNombre(ligne.jours_payes)}
          </span>
        ))}
        {chiffre('Salaire net', fiche.net == null ? '—' : <span data-montant>{formatMontant(fiche.net)}</span>)}
      </dl>

      <div className="mt-2 grid grid-cols-2 gap-2">
        {saisie('Transport', champ(transport, setTransport))}
        {saisie('Panier', champ(panier, setPanier))}
        {saisie('Prime', champ(prime, setPrime))}
        {saisie('Autres retenues', champ(autres, setAutres))}
        {saisie(
          'Dette',
          champ(dette, setDette, resteDette || undefined),
          resteDette > 0 && (
            <span className="mt-0.5 block text-[10px] text-amber-700">
              reste {formatDH(resteDette)}
            </span>
          ),
        )}
      </div>

      <p className="mt-2 text-xs text-slate-500">
        {ligne.mode_reglement ?? '—'}
        {estVirement(ligne.mode_reglement) && (
          <span className="block truncate text-[10px]">
            {ligne.banque ?? 'banque ?'} · {ligne.rib ?? 'RIB manquant'}
          </span>
        )}
      </p>

      {enregistrer.isError && (
        <p className="mt-1 text-xs text-red-600">{(enregistrer.error as Error).message}</p>
      )}
    </li>
  )
}

/**
 * CE QUE LES LISTES PORTENT, FACE À CE QUE LE MOIS DOIT.
 *
 * Trois choses, dans cet ordre de gravité :
 *
 *   • quelqu'un n'est sur AUCUNE liste — c'est le bug qui a coûté de
 *     l'argent, et il est maintenant impossible par construction ; le
 *     pavé reste au cas où une catégorie viendrait à manquer ;
 *   • une fiche sans mode de règlement : payable, mais à corriger ;
 *   • un virement ou un versement sans R.I.B. : la banque ne le
 *     passera pas, et l'agent attendra sans que personne le sache.
 *
 * Le pavé se tait quand tout va bien. Un avertissement permanent n'est
 * plus un avertissement.
 */
function RapprochementPaie({
  controle, onVoirSansRib,
}: {
  controle: ReturnType<typeof controlePaie>
  onVoirSansRib: () => void
}) {
  const { manquants, doublons, sansMode, sansRib } = controle
  if (manquants.length === 0 && doublons.length === 0
      && sansMode.length === 0 && sansRib.length === 0) {
    return (
      <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
        <strong className="tabular-nums">{controle.agents}</strong> agent(s) ·{' '}
        <strong data-montant className="tabular-nums">{formatDH(controle.total)}</strong> — tout le
        monde figure sur une liste, une seule fois.
      </div>
    )
  }

  const noms = (xs: LignePaie[]) => xs.slice(0, 8).map((l) => l.nom_prenom).join(', ')
  const reste = (xs: LignePaie[]) => (xs.length > 8 ? ` … et ${xs.length - 8} autre(s)` : '')

  return (
    <div className="mb-4 space-y-2">
      {manquants.length > 0 && (
        <div className="rounded-2xl border-2 border-red-400 bg-red-50 px-4 py-3">
          <p className="text-sm font-bold text-red-900">
            {manquants.length} agent(s) ne figurent sur AUCUNE liste — ils ne seront
            pas payés
          </p>
          <p className="mt-1 text-sm text-red-800">{noms(manquants)}{reste(manquants)}</p>
          <p className="mt-1 text-xs text-red-700">
            Manque à payer : <span data-montant>{formatDH(controle.total - controle.totalImprime)}</span>
          </p>
        </div>
      )}

      {doublons.length > 0 && (
        <div className="rounded-2xl border-2 border-red-400 bg-red-50 px-4 py-3">
          <p className="text-sm font-bold text-red-900">
            {doublons.length} agent(s) sur deux listes — ils seraient payés deux fois
          </p>
          <p className="mt-1 text-sm text-red-800">{noms(doublons)}{reste(doublons)}</p>
        </div>
      )}

      {sansMode.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3">
          <p className="text-sm font-semibold text-amber-900">
            {sansMode.length} fiche(s) sans mode de règlement
          </p>
          <p className="mt-1 text-sm text-amber-800">{noms(sansMode)}{reste(sansMode)}</p>
          <p className="mt-1 text-xs text-amber-700">
            Elles sont payables — un reçu d’espèces — mais leur fiche est à corriger
            dans Employés. C’est ce trou qui faisait disparaître des agents des listes
            imprimées.
          </p>
        </div>
      )}

      {sansRib.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3">
          <p className="text-sm font-semibold text-amber-900">
            {sansRib.length} virement(s) ou versement(s) sans R.I.B. — la banque ne
            les passera pas
          </p>
          <p className="mt-1 text-sm text-amber-800">{noms(sansRib)}{reste(sansRib)}</p>
          <button
            onClick={onVoirSansRib}
            className="mt-1.5 rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            Les voir (filtre « Sans R.I.B. »)
          </button>
        </div>
      )}

      <p className="px-1 text-xs text-slate-500">
        Le mois : <strong className="tabular-nums">{controle.agents}</strong> agent(s),{' '}
        <strong data-montant className="tabular-nums">{formatDH(controle.total)}</strong>. Les listes :{' '}
        <strong className="tabular-nums">{controle.agentsImprimes}</strong> agent(s),{' '}
        <strong data-montant className="tabular-nums">{formatDH(controle.totalImprime)}</strong>.
      </p>
    </div>
  )
}
