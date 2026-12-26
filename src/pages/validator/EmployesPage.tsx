import { COLONNES_EMPLOYE, colonneManquante, lireEmployesAvecRepli } from '../../lib/colonnesEmploye'
import SalaireBrutNet from '../../components/SalaireBrutNet'
import FicheHistoriquePrint from '../../components/FicheHistoriquePrint'
import { useTauxSalaire } from '../../lib/tauxSalaire'
import { useOption } from '../../lib/options'
import Explication from '../../components/Explication'
import { refusCinExpiree, refusMineur, telephoneMarocain } from '../../lib/maroc'
import {
  banqueAccordeAuRib, banqueDuRib, chiffresSeuls, clausesRecherche, cinRangee, espacerEnTapant, nomNettoye,
  refusCin, refusCnss, refusRib, refusCleRib, refusTelephone, telephoneEspace, nomEnMajuscules,
} from '../../lib/verifications'
import { useBrouillon } from '../../lib/brouillon'
import { useDoublons, texteDoublon, type ChampDoublon, type Doublon } from '../../lib/doublons'
import ReprendreEmploye from '../../components/ReprendreEmploye'
import NotesAgent from '../../components/NotesAgent'
import { useEtatMemorise } from '../../lib/memoire'
import { CarteSurvol, MiniPhoto, usePhotosListe } from '../../components/PhotosListe'
import { useClavierFiche } from '../../lib/clavierFiche'
import { useAlerteQuitter } from '../../lib/alerteQuitter'
import { usePublierContexte } from '../../lib/contexteEcran'
import { useColonnesTableau } from '../../lib/colonnesTableau'
import { MenuColonnes, PoigneeColonne } from '../../components/ColonnesTableau'
import { ListeCinPrint, RapportACorrigerPrint } from '../../components/RapportsEmployes'
import ChoixVille from '../../components/ChoixVille'
import SimulateurPaie from '../../components/SimulateurPaie'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import {
  formatDateFr,
  retirementStatus,
} from '../../lib/dates'
import { useEmployeFiltres, useSites, useSitesPrincipaux, useSociete, useTousLesSites } from '../../lib/queries'
import { BANQUES, normaliserBanque } from '../../lib/banques'
import { useAuth } from '../../contexts/AuthContext'
import { formatGardes } from '../../lib/gardes'
import { MOIS_FR, useContratsCourants, formatDH } from '../../lib/paie'
import { contratAffichage } from '../../lib/contrats'
import type { Contrat, Employee, SituationFamiliale } from '../../lib/types'
import { HORAIRES, SITUATIONS_AVEC_ENFANTS, SITUATIONS_FAMILIALES } from '../../lib/types'
import PhotoProfil from '../../components/PhotoProfil'
import FichePrint from '../../components/FichePrint'
import ChoixFiche from '../../components/ChoixFiche'
import DemanderDateSortie from '../../components/DemanderDateSortie'
import type { Piece } from '../../lib/pieces'
import ApercuEmploye from '../../components/ApercuEmploye'
import TransfertSociete from '../../components/TransfertSociete'
import { lireTout } from '../../lib/pagination'
import type { Candidat } from '../../components/CandidatsBureau'
import FlechesAgent from '../../components/FlechesAgent'
import ListeSimplifieeDialogue from '../../components/ListeSimplifieeDialogue'
import ChoixImpression from '../../components/ChoixImpression'
import ListePrint from '../../components/ListePrint'
import { ChampDecimal, Chip, Compteur, DateInputFr, EmptyState, ErrorNote, Pagination, Spinner } from '../../components/ui'
import EmployeDetail from './EmployeDetail'
import ContratRedaction from '../../components/ContratRedaction'
import { estAdministrateur } from '../../lib/roles'
import { champsManquants } from '../../lib/ficheIncomplete'
import { lireNombre } from '../../lib/nombreSaisi'
import { netDepuisBrut } from '../../lib/brutNet'

const PAGE_SIZE = 50

const MODES_REGLEMENT = ['Virement', 'Versement', 'Espece']
/*
 * « AGENT » tout court est retiré du choix : il ne dit pas le métier,
 * et sur un contrat ou une déclaration il ne veut rien dire. Les
 * fiches qui le portent déjà le gardent et continuent de s'ouvrir —
 * l'écran demande seulement de les reclasser au prochain passage.
 */
const QUALIFICATIONS = [
  'AGENT DE SECURITE',
  'AGENT DE NETTOYAGE',
  'AGENT DE JARDINAGE',
  "AGENT D'ACCUEIL",
  "AGENT D'ORIENTATION",
  'AGENT ADMINISTRATIF',
  'SUPERVISEUR',
]

/** Les qualifications retirées, encore lisibles sur les fiches d'avant. */
const QUALIFICATIONS_RETIREES = ['AGENT']

/** Ce qu'un contrat déjà enregistré dicte à son document imprimé. */
function valeursDuContrat(c: Contrat): Record<string, string> {
  return {
    debut: c.date_debut ? formatDateFr(c.date_debut) : '',
    fin: c.date_fin ? formatDateFr(c.date_fin) : '',
    salaire: c.salaire_mensuel != null ? String(c.salaire_mensuel) : '',
    fonction: c.poste ?? '',
    fait_a: c.signe_a ?? '',
    fait_le: c.signe_le ? formatDateFr(c.signe_le) : '',
    ...(c.champs_document ?? {}),
  }
}

/**
 * Les trois volets de la fiche. Vingt champs à la file ne se lisaient
 * plus, surtout sur un téléphone : on les range par sujet — qui est la
 * personne, où elle travaille, comment on la paie.
 *
 * Le registre dit aussi où se trouve chaque champ obligatoire : quand
 * l'enregistrement bute sur l'un d'eux, c'est son onglet qui s'ouvre.
 */
const ONGLETS_FICHE = [
  { code: 'identite', label: 'Identité' },
  { code: 'poste', label: 'Poste' },
  { code: 'paie', label: 'Paie & banque' },
] as const

type OngletFiche = (typeof ONGLETS_FICHE)[number]['code']

export default function EmployesPage() {
  const { companyId } = useParams()
  const { profile } = useAuth()
  const estAdmin = estAdministrateur(profile?.role)
  // Le rôle « personnel » se limite aux fiches : ni dossier, ni suppression.
  const estRH = profile?.role === 'rh'
  // L'admin peut voir le personnel de TOUTES les entreprises d'un coup.
  const [toutesEntreprises, setToutesEntreprises] = useState(false)
  const { data: sites } = useSites(companyId)
  const { data: filtres } = useEmployeFiltres(companyId)
  const { data: contrats } = useContratsCourants(companyId)
  const { data: principaux } = useSitesPrincipaux(companyId)
  // En vue « toutes les entreprises », l'employé imprimé peut appartenir à
  // une autre société : il faut alors ses sites et son en-tête à elle.
  const { data: tousLesSites } = useTousLesSites(Boolean(estAdmin && toutesEntreprises))
  const sitesImpression = estAdmin && toutesEntreprises ? (tousLesSites ?? sites ?? []) : (sites ?? [])
  const entrepriseDe = (emp: Employee) =>
    entreprises?.find((c) => c.id === emp.company_id)?.name ?? company?.name ?? ''
  const { data: company } = useSociete(companyId)
  // La colonne « Jours » montre un mois, pas un cumul depuis toujours.
  const maintenant = new Date()
  const [filtresOuverts, setFiltresOuverts] = useState(false)
  const [moisJours, setMoisJours] = useState(
    `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, '0')}`,
  )
  const [anneeJ, moisJ] = moisJours.split('-').map(Number)
  const moisAujourdhui =
    `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, '0')}`

  /** Reculer ou avancer d'un mois, en passant l'année quand il le faut. */
  const decalerMois = (pas: number) => {
    const d = new Date(anneeJ, moisJ - 1 + pas, 1)
    setMoisJours(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  const { data: joursDuMois } = useQuery({
    queryKey: ['jours-du-mois', companyId, anneeJ, moisJ],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<Record<string, { travailles: number; conge: number; maladie: number }>> => {
      const { data, error } = await supabase.rpc('jours_du_mois', {
        p_company: companyId, p_annee: anneeJ, p_mois: moisJ,
      })
      if (error) throw error
      return (data ?? {}) as Record<string, { travailles: number; conge: number; maladie: number }>
    },
  })

  const [impression, setImpression] = useState<{ contrat: Contrat; employee: Employee } | null>(null)
  // Fiche individuelle (une personne) et liste du personnel (la sélection)
  // Cliquer « Fiche » ouvre d'abord le choix simple / détaillée.
  // Une personne ou tout un lot : c'est la même question qu'on pose.
  const [ficheAChoisir, setFicheAChoisir] = useState<Employee[] | null>(null)
  const [fiche, setFiche] = useState<
    { employes: Employee[]; variante: 'simple' | 'detaillee'; pieces?: Piece[] } | null
  >(null)
  // Cliquer la ligne (hors boutons) ouvre l'aperçu en lecture seule.
  const [apercu, setApercu] = useState<Employee | null>(null)
  /* OUVERT PAR L'ASSISTANT — « ?agent=… » montre l'aperçu de sa fiche. */
  const [params, setParams] = useSearchParams()
  const agentDemande = params.get('agent')
  useEffect(() => {
    if (!agentDemande) return
    setParams((p) => { const n = new URLSearchParams(p); n.delete('agent'); return n }, { replace: true })
    void supabase.from('employees').select('*').eq('id', agentDemande).maybeSingle()
      .then(({ data }) => { if (data) setApercu(data as Employee) })
  }, [agentDemande, setParams])
  /* UN CANDIDAT ACCEPTÉ (option, liste 5) — « ?candidat=… » ouvre « Ajouter
     un employé » rempli de ce que le superviseur a envoyé. Rien n'est créé
     tant que la fiche n'est pas enregistrée. */
  const candidatDemande = params.get('candidat')
  const [prerempli, setPrerempli] = useState<Prerempli | null>(null)
  useEffect(() => {
    if (!candidatDemande || !companyId) return
    setParams((p) => { const n = new URLSearchParams(p); n.delete('candidat'); return n }, { replace: true })
    void supabase.rpc('candidats_societe', { p_company: companyId }).then(({ data }) => {
      const c = ((data ?? []) as Candidat[]).find((x) => x.id === candidatDemande)
      if (!c) return
      setPrerempli({ nom_prenom: c.nom_prenom, cin: c.cin ?? '', telephone: c.telephone ?? '', site_id: c.site_id ?? '' })
      setAdding(true)
    })
  }, [candidatDemande, companyId, setParams])
  const [liste, setListe] = useState<Employee[] | null>(null)
  // La sélection chargée, en attente du choix « complète ou simplifiée ».
  const [aImprimer, setAImprimer] = useState<Employee[] | null>(null)
  /**
   * Les employés cochés. On garde la fiche entière, et non le seul
   * identifiant : la sélection traverse les pages de la liste, et on ne
   * retrouverait plus les gens restés sur une page qu'on a quittée.
   */
  const [choisis, setChoisis] = useState<Map<string, Employee>>(new Map())
  const cocher = (emp: Employee) =>
    setChoisis((m) => {
      const n = new Map(m)
      if (n.has(emp.id)) n.delete(emp.id)
      else n.set(emp.id, emp)
      return n
    })
  // La liste courte remise au client : nom, C.I.N., n° C.N.S.S., rien d'autre.
  const [listeSimple, setListeSimple] = useState<Employee[] | null>(null)
  const [chargementListe, setChargementListe] = useState(false)
  /* Retenu une fois pour toutes : inutile de refaire l'aller-retour
     à chaque impression tant que le bloc n'est pas lancé. */
  // Les colonnes que la base a acceptées : la liste imprimée demande les mêmes.
  const [colonnesLues, setColonnesLues] = useState(COLONNES_EMPLOYE)
  const { data: entreprises } = useQuery({
    queryKey: ['companies'],
    queryFn: async () => {
      const { data, error } = await supabase.from('companies').select('id, name').order('name')
      if (error) throw error
      return data as { id: string; name: string }[]
    },
  })
  const [page, setPage] = useState(1)
  // LISTE DES EMPLOYÉS PAR PAQUETS (option, liste 6) : 50 à la fois, la suite en descendant.
  const optPaquets = useOption('opt_employes_paquets')
  const optTolerante = useOption('opt_recherche_tolerante')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  // FILTRES MÉMORISÉS (option) : l'écran rouvre avec ceux de la dernière fois.
  const memo = (n: string) => `employes:${companyId}:${n}`
  const [siteFilter, setSiteFilter] = useEtatMemorise(memo('annexe'), '')
  const [villeFilter, setVilleFilter] = useEtatMemorise(memo('ville'), '')
  const [modeFilter, setModeFilter] = useEtatMemorise(memo('mode'), '')
  const [qualifFilter, setQualifFilter] = useEtatMemorise(memo('qualif'), '')
  const [statutFilter, setStatutFilter] = useEtatMemorise(memo('statut'), 'actif')
  const [contratFilter, setContratFilter] = useEtatMemorise(memo('contrat'), '')
  // Ne montrer que les fiches à trous : on remplit la liste d'un coup.
  const [incompletSeul, setIncompletSeul] = useEtatMemorise(memo('incomplet'), false)
  const [principalFilter, setPrincipalFilter] = useEtatMemorise(memo('site'), '')

  const [editing, setEditing] = useState<Employee | null>(null)
  const [adding, setAdding] = useState(false)
  // L'assistant sait quelle fiche est ouverte (« cet agent », « lui »).
  const ficheOuverte = editing ?? apercu
  usePublierContexte(ficheOuverte ? { agent: { id: ficheOuverte.id, nom: ficheOuverte.nom_prenom } } : null)

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  const { data, isLoading, error, isPlaceholderData } = useQuery({
    queryKey: [
      'employees', companyId, page, optPaquets, debouncedSearch, optTolerante,
      siteFilter, villeFilter, modeFilter, qualifFilter, statutFilter, toutesEntreprises,
      principalFilter,
    ],
    enabled: Boolean(companyId),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      /* LE LOGICIEL EST DÉPLOYÉ AVANT QUE LE BLOC SQL NE SOIT LANCÉ.
         Demander une colonne que la base n'a pas encore ne rend pas
         un champ vide : la requête ENTIÈRE échoue, et c'est la liste
         des employés qui disparaît. On redemande donc sans. */
      const bati = (colonnes: string) => {
      let query = supabase
        .from('employees')
        .select(
          colonnes,
          { count: 'exact' },
        )
        .is('archive_le', null)
        .order('matricule', { ascending: true, nullsFirst: false })
        // PAR PAQUETS (option) : « page » compte alors les paquets déjà descendus.
        .range(optPaquets ? 0 : (page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
      // Vue « toutes les entreprises » : réservée à l'administrateur
      if (!(estAdmin && toutesEntreprises)) query = query.eq('company_id', companyId!)
      if (siteFilter) query = query.eq('site_id', siteFilter)
      // Filtrer sur un site principal = filtrer sur toutes ses annexes
      if (principalFilter) {
        const ids = (sites ?? [])
          .filter((s) => s.site_principal_id === principalFilter)
          .map((s) => s.id)
        query = query.in('site_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])
      }
      if (villeFilter) query = query.eq('ville', villeFilter)
      if (modeFilter) query = query.eq('mode_reglement', modeFilter)
      if (qualifFilter) query = query.eq('qualification', qualifFilter)
      if (statutFilter === 'actif') query = query.eq('actif', true)
      else if (statutFilter === 'sorti') query = query.eq('actif', false)
      if (debouncedSearch) {
        // RECHERCHE TOLÉRANTE (option) : Mohamed trouve aussi Mohammed.
        query = query.or(clausesRecherche(debouncedSearch, optTolerante))
      }
      return query
      }

      const { data, error, count, colonnes } = await lireEmployesAvecRepli(bati)
      setColonnesLues(colonnes)
      if (error) throw error
      return { rows: data as unknown as Employee[], count: count ?? 0 }
    },
  })

  const pageCount = Math.max(1, Math.ceil((data?.count ?? 0) / PAGE_SIZE))
  // PAR PAQUETS (option) : le bas de la liste en vue, le paquet suivant arrive.
  useEffect(() => {
    if (!optPaquets || isPlaceholderData || page >= pageCount) return
    // Sur ordinateur, le tableau défile dans son cadre ; sur téléphone, c'est la page.
    const cadre = document.querySelector<HTMLElement>('.tableau-large')
    const surOrdi = Boolean(cadre && cadre.offsetParent !== null)
    const derniere = surOrdi
      ? cadre!.querySelector('tbody tr:last-child')
      : [...document.querySelectorAll('li[data-emp]')].pop()
    if (!derniere) return
    const obs = new IntersectionObserver((e) => { if (e[0]?.isIntersecting) setPage((p) => p + 1) },
      { root: surOrdi ? cadre : null, rootMargin: '300px' })
    obs.observe(derniere)
    return () => obs.disconnect()
  }, [optPaquets, page, pageCount, isPlaceholderData, data])
  // PHOTOS DANS LA LISTE et CARTE AU SURVOL (options) : les photos de la
  // page arrivent d'un seul coup.
  const optPhotos = useOption('opt_photos_listes')
  const optCarte = useOption('opt_carte_survol')
  const optTelEspaceListe = useOption('opt_telephone_espace')
  // CHOISIR LES COLONNES et COLONNES REDIMENSIONNABLES (options), sur ce poste.
  const optChoixColonnes = useOption('opt_colonnes_choix')
  const col = useColonnesTableau('employes', optChoixColonnes, useOption('opt_colonnes_largeur'))
  const colonnesAuChoix = [
    ...(estAdmin && toutesEntreprises ? [{ code: 'entreprise', label: 'Entreprise' }] : []),
    { code: 'annexe', label: 'Annexe' },
    { code: 'identite', label: 'Identité' },
    { code: 'contact', label: 'Contact' },
    { code: 'dates', label: 'Dates' },
    { code: 'contrat', label: 'Contrat' },
    { code: 'reglement', label: 'Règlement' },
    { code: 'salaire', label: 'Salaire' },
    { code: 'jours', label: 'Jours' },
  ]
  const colonnesVisibles = ['case', 'employe', ...colonnesAuChoix.map((c) => c.code).filter(col.visible), 'actions']
  /** Un titre de colonne et sa largeur. Le titre est déjà « sticky » :
      il sert de repère à la poignée, sans rien ajouter. */
  const enTete = (code: string, classe: string) => ({ 'data-col': code, style: col.style(code), className: classe })
  const { data: photos } = usePhotosListe((data?.rows ?? []).map((e) => e.photo_path), optPhotos || optCarte)
  const photoDe = (emp: Employee) => (emp.photo_path ? photos?.get(emp.photo_path) : null) ?? null
  const carteDe = (emp: Employee) => ({
    nom: emp.nom_prenom, cin: emp.cin, telephone: emp.telephone,
    site: siteCell(emp.site_id), photo: photoDe(emp), qualification: emp.qualification,
  })
  const siteName = (id: string) => sites?.find((s) => s.id === id)?.name ?? '—'
  // En vue « toutes les entreprises », les sites des autres sociétés ne sont
  // pas chargés : on n'affiche donc pas de nom de site trompeur.
  const siteCell = (id: string) => (toutesEntreprises ? '—' : siteName(id))

  // Le filtre « contrat » s'applique sur la page affichée (les statuts de
  // contrat sont calculés à partir de la vue contrats_courants).
  const lignes = (data?.rows ?? []).filter((emp) => {
    if (incompletSeul && champsManquants(emp).length === 0) return false
    if (!contratFilter) return true
    const c = contrats?.get(emp.id)
    if (contratFilter === 'sans') return !c
    return c?.statut === contratFilter
  })

  /* AGENTS SANS CONTRAT EN COURS (option, liste 5) : en poste, et aucun
     contrat signé en cours (ni « bientôt fini »). */
  const optSansContrat = useOption('opt_sans_contrat_en_cours')
  const sansContrat = useQuery({
    queryKey: ['sans-contrat-en-cours', companyId, contrats?.size ?? -1],
    enabled: optSansContrat && Boolean(companyId) && Boolean(contrats),
    queryFn: async () => {
      const lus = await lireTout<{ id: string; nom_prenom: string }>((de, a) => supabase
        .from('employees').select('id, nom_prenom')
        .eq('company_id', companyId!).eq('actif', true).is('date_sortie', null).is('archive_le', null)
        .order('nom_prenom').order('id').range(de, a))
      return lus.filter((e) => {
        const st = contrats?.get(e.id)?.statut
        return st !== 'actif' && st !== 'bientot'
      })
    },
  })

  /* LA QUATRIÈME LISTE (BLOC 132) — chacune éteinte, rien ne change. */
  const optAgentSuivant = useOption('opt_agent_suivant')
  // LISTES 6 ET 7 (BLOC 135) : retour à sa place, animations coupées (par paquets : plus haut).
  const optRetour = useOption('opt_retour_place')
  const optAnimations = useOption('opt_animations_coupees')
  const [surligne, setSurligne] = useState<string | null>(null)
  /** RETOUR À SA PLACE : la fiche refermée, la liste revient sur l'agent qu'on regardait. */
  const revenirSur = (id: string | undefined) => {
    if (!optRetour || !id) return
    window.setTimeout(() => {
      const ligne = [...document.querySelectorAll<HTMLElement>(`[data-emp="${id}"]`)]
        .find((el) => el.offsetParent !== null)
      if (!ligne) return
      ligne.scrollIntoView({ block: 'center' })
      setSurligne(id)
      window.setTimeout(() => setSurligne((x) => (x === id ? null : x)), 1600)
    }, 50)
  }
  const optClicDroit = useOption('opt_clic_droit_agent')
  const optNouveau = useOption('opt_etiquette_nouveau')
  const naviguer = useNavigate()
  const [menuAgent, setMenuAgent] = useState<{ emp: Employee; x: number; y: number } | null>(null)
  useEffect(() => {
    if (!menuAgent) return
    const fermer = () => setMenuAgent(null)
    window.addEventListener('click', fermer)
    window.addEventListener('scroll', fermer, true)
    return () => { window.removeEventListener('click', fermer); window.removeEventListener('scroll', fermer, true) }
  }, [menuAgent])
  /** L'agent d'à côté dans la liste affichée (flèches de la fiche). */
  const voisin = (emp: Employee | null, pas: number) => {
    const i = emp ? lignes.findIndex((e) => e.id === emp.id) : -1
    return i >= 0 ? lignes[i + pas] : undefined
  }
  const aller = (emp: Employee | null, pas: number, poser: (e: Employee) => void) => {
    const v = voisin(emp, pas)
    return v ? () => poser(v) : undefined
  }
  /** Embauché depuis moins de 30 jours. */
  const estNouveau = (emp: Employee) => {
    if (!emp.date_embauche || !emp.actif) return false
    const jours = (Date.now() - new Date(`${emp.date_embauche}T00:00:00`).getTime()) / 86_400_000
    return jours >= 0 && jours < 30
  }

  /** Liste du personnel : tous les employés correspondant aux filtres
   *  actuels, et pas seulement ceux de la page affichée. */
  const imprimerSelection = async (cible = setListe) => {
    setChargementListe(true)
    /* Même précaution qu'au-dessus : si le bloc n'est pas lancé, on
       imprime sans les colonnes neuves plutôt que rien du tout. */
    const colonnesListe = colonnesLues
    try {
      let q = supabase
        .from('employees')
        .select(
          colonnesListe,
        )
        .is('archive_le', null)
        .order('matricule', { ascending: true, nullsFirst: false })
        .limit(500)
      if (!(estAdmin && toutesEntreprises)) q = q.eq('company_id', companyId!)
      if (siteFilter) q = q.eq('site_id', siteFilter)
      if (principalFilter) {
        const ids = (sites ?? [])
          .filter((s) => s.site_principal_id === principalFilter)
          .map((s) => s.id)
        q = q.in('site_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])
      }
      if (villeFilter) q = q.eq('ville', villeFilter)
      if (modeFilter) q = q.eq('mode_reglement', modeFilter)
      if (qualifFilter) q = q.eq('qualification', qualifFilter)
      if (statutFilter === 'actif') q = q.eq('actif', true)
      else if (statutFilter === 'sorti') q = q.eq('actif', false)
      const { data: rows, error } = await q
      if (error) throw error
      cible(rows as unknown as Employee[])
    } finally {
      setChargementListe(false)
    }
  }

  /* RAPPORT « À CORRIGER » et C.I.N. QUI EXPIRENT (options) : tous les
     agents en poste de l'entreprise, quels que soient les filtres. */
  const optRapport = useOption('opt_rapport_a_corriger')
  const optListeCin = useOption('opt_liste_cin')
  const [rapport, setRapport] = useState<{ genre: 'corriger' | 'cin'; employes: Employee[] } | null>(null)
  const [chargementRapport, setChargementRapport] = useState<'corriger' | 'cin' | null>(null)
  const [erreurRapport, setErreurRapport] = useState<string | null>(null)
  const ouvrirRapport = async (genre: 'corriger' | 'cin') => {
    setChargementRapport(genre)
    setErreurRapport(null)
    try {
      const { data: rows, error } = await supabase
        .from('employees')
        .select(colonnesLues)
        .is('archive_le', null)
        .eq('company_id', companyId!)
        .eq('actif', true)
        .limit(1000)
      if (error) throw error
      setRapport({ genre, employes: rows as unknown as Employee[] })
    } catch (e) {
      setErreurRapport(e instanceof Error ? e.message : String(e))
    } finally {
      setChargementRapport(null)
    }
  }

  /** Ce qui a été filtré, pour le rappeler en tête de la liste imprimée. */
  const intituleListe = [
    principalFilter ? principaux?.find((p) => p.id === principalFilter)?.name : null,
    siteFilter ? sites?.find((s) => s.id === siteFilter)?.name : null,
    qualifFilter || null,
    villeFilter || null,
    modeFilter || null,
    statutFilter === 'sorti' ? 'Employés sortis' : null,
  ].filter(Boolean).join(' · ')

  const resetPage = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v)
    setPage(1)
  }

  const nbFiltres = [principalFilter, siteFilter, villeFilter, modeFilter,
                     qualifFilter, contratFilter].filter(Boolean).length
                    + (statutFilter === 'actif' ? 0 : 1)
                    + (toutesEntreprises ? 1 : 0)
                    + (incompletSeul ? 1 : 0)
  const effacerFiltres = () => {
    setPrincipalFilter(''); setSiteFilter(''); setVilleFilter(''); setModeFilter('')
    setQualifFilter(''); setStatutFilter('actif'); setContratFilter('')
    setToutesEntreprises(false); setIncompletSeul(false); setPage(1)
  }

  const filterSelect = (
    value: string,
    onChange: (v: string) => void,
    allLabel: string,
    options: { value: string; label: string }[],
  ) => (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
    >
      <option value="">{allLabel}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mb-1 text-xl font-semibold text-slate-900">Employés</h1>
          <p className="text-sm text-slate-500">
            {data
              ? `${data.count} employé(s)${estAdmin && toutesEntreprises ? ' — toutes entreprises' : ''}`
              : 'Liste du personnel'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {optRapport && (
            <button
              data-testid="bouton-rapport-a-corriger"
              onClick={() => ouvrirRapport('corriger')}
              disabled={chargementRapport !== null}
              title="Les agents en poste dont la fiche est incomplète ou à corriger"
              className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-40"
            >
              {chargementRapport === 'corriger' ? 'Préparation…' : 'Rapport « À corriger »'}
            </button>
          )}
          {optListeCin && (
            <button
              data-testid="bouton-liste-cin"
              onClick={() => ouvrirRapport('cin')}
              disabled={chargementRapport !== null}
              title="C.I.N. expirées ou qui expirent dans les 60 jours"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              {chargementRapport === 'cin' ? 'Préparation…' : 'C.I.N. qui expirent'}
            </button>
          )}
          <button
            onClick={() => imprimerSelection(setAImprimer)}
            disabled={chargementListe || !data?.count}
            title="Choix du niveau de détail à l’étape suivante"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {chargementListe ? 'Préparation…' : `Imprimer la liste${data ? ` (${data.count})` : ''}`}
          </button>
          <button
            onClick={() => setAdding(true)}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            + Ajouter un employé
          </button>
        </div>
      </div>

      {/* AGENTS SANS CONTRAT EN COURS (option, liste 5) : mis en avant. */}
      {optSansContrat && (sansContrat.data ?? []).length > 0 && (
        <div data-testid="sans-contrat-en-cours" className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-sm font-semibold text-amber-900">
            {sansContrat.data!.length} agent(s) en poste sans contrat en cours
          </p>
          <p className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-sm">
            {sansContrat.data!.slice(0, 12).map((e) => (
              <button key={e.id} type="button"
                onClick={() => void supabase.from('employees').select('*').eq('id', e.id).maybeSingle()
                  .then(({ data }) => { if (data) setApercu(data as Employee) })}
                className="rounded-md bg-white px-2 py-0.5 text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">
                {e.nom_prenom}
              </button>
            ))}
            {sansContrat.data!.length > 12 && (
              <span className="px-1 py-0.5 text-amber-800">… et {sansContrat.data!.length - 12} autre(s)</span>
            )}
          </p>
        </div>
      )}

      {/* Le mois commande la colonne « Jours » : il reste sous les yeux,
          jamais rangé derrière un bouton. */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white p-1">
          <button
            onClick={() => decalerMois(-1)}
            aria-label="Mois précédent"
            className="rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-slate-100"
          >
            ‹
          </button>
          <span className="min-w-44 text-center text-sm font-semibold text-slate-900">
            {MOIS_FR[moisJ - 1]} {anneeJ}
          </span>
          <button
            onClick={() => decalerMois(1)}
            aria-label="Mois suivant"
            className="rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-slate-100"
          >
            ›
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {moisJours !== moisAujourdhui && (
            <button
              onClick={() => setMoisJours(moisAujourdhui)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Ce mois-ci
            </button>
          )}
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher (nom, matricule, CIN)…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none sm:w-60"
          />
          <Compteur n={data?.count} singulier="agent" pluriel="agents" />
          <button
            onClick={() => setFiltresOuverts((x) => !x)}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${
              nbFiltres > 0
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Filtres
            {nbFiltres > 0 && (
              <span className="rounded-full bg-emerald-600 px-1.5 text-xs font-semibold text-white">
                {nbFiltres}
              </span>
            )}
          </button>
          {optChoixColonnes && (
            <span className="hidden md:block">
              <MenuColonnes col={col} colonnes={colonnesAuChoix} toujours="Employé" />
            </span>
          )}
        </div>
      </div>

      {filtresOuverts && (
        <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap gap-2">
            {!toutesEntreprises && (principaux ?? []).length > 0 &&
              filterSelect(principalFilter, resetPage(setPrincipalFilter), 'Tous les sites principaux',
                (principaux ?? []).map((p) => ({ value: p.id, label: p.name })))}
            {!toutesEntreprises && filterSelect(siteFilter, resetPage(setSiteFilter), 'Toutes les annexes',
              (sites ?? [])
                .filter((s) => !principalFilter || s.site_principal_id === principalFilter)
                .map((s) => ({ value: s.id, label: s.name })))}
            {filterSelect(villeFilter, resetPage(setVilleFilter), 'Toutes les villes',
              (filtres?.villes ?? []).map((v) => ({ value: v, label: v })))}
            {filterSelect(modeFilter, resetPage(setModeFilter), 'Tous les règlements',
              (filtres?.modes_reglement ?? []).map((v) => ({ value: v, label: v })))}
            {filterSelect(qualifFilter, resetPage(setQualifFilter), 'Toutes les qualifications',
              (filtres?.qualifications ?? []).map((v) => ({ value: v, label: v })))}
            {filterSelect(statutFilter, resetPage(setStatutFilter), 'Tous les statuts', [
              { value: 'actif', label: 'En poste' },
              { value: 'sorti', label: 'Sortis' },
            ])}
            {filterSelect(contratFilter, resetPage(setContratFilter), 'Tous les contrats', [
              { value: 'bientot', label: 'Contrat bientôt terminé (≤ 10 j)' },
              { value: 'termine', label: 'Contrat terminé' },
              { value: 'actif', label: 'Contrat en cours' },
              { value: 'sans', label: 'Sans contrat' },
            ])}
            {estAdmin && (
              <label className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={toutesEntreprises}
                  onChange={(e) => { setToutesEntreprises(e.target.checked); setPage(1) }}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Toutes les entreprises
              </label>
            )}
          </div>

          {/* Les fiches à trous : on les remplit d'une traite plutôt que
              de tomber dessus un mois plus tard, au moment de déclarer. */}
          <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={incompletSeul}
              onChange={(e) => { setIncompletSeul(e.target.checked); setPage(1) }}
              className="h-4 w-4 rounded border-slate-300"
            />
            Seulement les fiches incomplètes
          </label>

          {nbFiltres > 0 && (
            <button
              onClick={effacerFiltres}
              className="mt-2 text-xs font-medium text-slate-500 underline hover:text-slate-800"
            >
              Tout effacer
            </button>
          )}
        </div>
      )}

      {choisis.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3">
          <span className="text-sm font-semibold text-emerald-900">
            {choisis.size} employé{choisis.size > 1 ? 's' : ''} choisi
            {choisis.size > 1 ? 's' : ''}
          </span>
          <button
            onClick={() => setAImprimer([...choisis.values()])}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Imprimer
          </button>
          <button
            onClick={() => setChoisis(new Map())}
            className="text-sm font-medium text-emerald-800 underline hover:text-emerald-900"
          >
            Tout décocher
          </button>
          <span className="text-xs text-emerald-700">
            La sélection vous suit d’une page à l’autre.
          </span>
        </div>
      )}

      {erreurRapport && <ErrorNote>Rapport impossible : {erreurRapport}</ErrorNote>}
      {isLoading && <Spinner label="Chargement des employés…" />}
      {error && <ErrorNote>Erreur : {error.message}</ErrorNote>}
      {data && lignes.length === 0 && <EmptyState>Aucun employé trouvé.</EmptyState>}

      {/* Sur téléphone, la liste s'en tient aux noms : le détail tient
          dans la fiche, qui s'ouvre d'une touche — comme la ligne du
          tableau l'ouvre sur ordinateur. */}
      {data && lignes.length > 0 && (
        <ul className={`divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white md:hidden ${
          isPlaceholderData ? 'opacity-60' : ''
        }`}>
          {lignes.map((emp) => {
            const retirement = retirementStatus(emp.date_naissance)
            const isRetired = retirement?.kind === 'retired'
            const isGone = !emp.actif
            const manquants = champsManquants(emp)
            const aff = contratAffichage(
              contrats?.get(emp.id)?.statut ?? null,
              contrats?.get(emp.id)?.jours_restants ?? null,
            )
            return (
              <li key={emp.id} data-emp={emp.id} className={`flex items-center ${
                surligne === emp.id ? 'bg-emerald-100' :
                isGone ? 'bg-slate-50' : isRetired ? 'bg-red-50' : (aff?.ligne || '')
              }`}>
                <label className="flex shrink-0 items-center py-3 pl-3 pr-1">
                  <input
                    type="checkbox"
                    aria-label={`Choisir ${emp.nom_prenom}`}
                    className="h-5 w-5 rounded border-slate-300"
                    checked={choisis.has(emp.id)}
                    onChange={() => cocher(emp)}
                  />
                </label>
                <button
                  onClick={() => setApercu(emp)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 py-3 pr-3 pl-1 text-left"
                >
                  <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-600">
                    {emp.matricule ?? '—'}
                  </span>
                  {optPhotos && <MiniPhoto url={photoDe(emp)} nom={emp.nom_prenom} />}
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-medium ${
                      isGone ? 'text-slate-500' : isRetired ? 'text-red-700' : 'text-slate-900'
                    }`}>
                      {emp.nom_prenom}
                    </span>
                    {manquants.length > 0 && (
                      <span className="block truncate text-xs font-medium text-red-600">
                        {manquants.length} information{manquants.length > 1 ? 's' : ''} à remplir
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-slate-300">›</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {data && lignes.length > 0 && (
        <div
          className={`tableau-large hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block ${
            isPlaceholderData ? 'opacity-60' : ''
          }`}
        >
          <table
            className={`${col.fixe ? 'table-fixed [&_td]:overflow-hidden' : 'w-full min-w-[1500px]'} text-left text-sm`}
            style={col.fixe ? { width: col.largeurTableau(colonnesVisibles) } : undefined}
          >
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th data-col="case" style={col.style('case')} className="fige-gauche px-3 py-3.5 font-medium">
                  <input
                    type="checkbox"
                    aria-label="Tout cocher sur cette page"
                    title="Tout cocher sur cette page"
                    className="h-4 w-4 rounded border-slate-300"
                    checked={lignes.length > 0 && lignes.every((e) => choisis.has(e.id))}
                    onChange={(ev) =>
                      setChoisis((m) => {
                        const n = new Map(m)
                        for (const e of lignes) {
                          if (ev.target.checked) n.set(e.id, e)
                          else n.delete(e.id)
                        }
                        return n
                      })
                    }
                  />
                </th>
                <th {...enTete('employe', 'px-4 py-3.5 font-medium')}>Employé<PoigneeColonne col={col} code="employe" /></th>
                {estAdmin && toutesEntreprises && col.visible('entreprise') && (
                  <th {...enTete('entreprise', 'px-4 py-3.5 font-medium')}>Entreprise<PoigneeColonne col={col} code="entreprise" /></th>
                )}
                {col.visible('annexe') && <th {...enTete('annexe', 'px-4 py-3.5 font-medium')}>Annexe<PoigneeColonne col={col} code="annexe" /></th>}
                {col.visible('identite') && <th {...enTete('identite', 'px-4 py-3.5 font-medium')}>Identité<PoigneeColonne col={col} code="identite" /></th>}
                {col.visible('contact') && <th {...enTete('contact', 'px-4 py-3.5 font-medium')}>Contact<PoigneeColonne col={col} code="contact" /></th>}
                {col.visible('dates') && <th {...enTete('dates', 'px-4 py-3.5 font-medium')}>Dates<PoigneeColonne col={col} code="dates" /></th>}
                {col.visible('contrat') && <th {...enTete('contrat', 'px-4 py-3.5 font-medium')}>Contrat<PoigneeColonne col={col} code="contrat" /></th>}
                {col.visible('reglement') && <th {...enTete('reglement', 'px-4 py-3.5 font-medium')}>Règlement<PoigneeColonne col={col} code="reglement" /></th>}
                {col.visible('salaire') && <th {...enTete('salaire', 'px-4 py-3.5 text-right font-medium')}>Salaire<PoigneeColonne col={col} code="salaire" /></th>}
                {col.visible('jours') && (
                  <th {...enTete('jours', 'px-4 py-3.5 text-right font-medium')}
                      title={`Jours travaillés en ${MOIS_FR[moisJ - 1]} ${anneeJ}`}>
                    Jours<PoigneeColonne col={col} code="jours" />
                  </th>
                )}
                <th data-col="actions" style={col.style('actions')} className="fige-droite px-4 py-3.5" />
              </tr>
            </thead>
            <tbody className={`divide-y divide-slate-100 ${
              optAnimations && lignes.length > 200 ? 'sans-animations' : ''}`}>
              {lignes.map((emp) => {
                const retirement = retirementStatus(emp.date_naissance)
                const isRetired = retirement?.kind === 'retired'
                const isGone = !emp.actif
            const manquants = champsManquants(emp)
                const contrat = contrats?.get(emp.id)
                const aff = contratAffichage(contrat?.statut ?? null, contrat?.jours_restants ?? null)
                // Contrat bientôt fini → ligne BLEUE · contrat terminé → ligne JAUNE
                const fondContrat = isGone || isRetired ? '' : (aff?.ligne ?? '')
                return (
                  <tr
                    key={emp.id}
                    data-emp={emp.id}
                    onClick={() => setApercu(emp)}
                    onContextMenu={optClicDroit ? (ev) => {
                      ev.preventDefault()
                      setMenuAgent({ emp, x: ev.clientX, y: ev.clientY })
                    } : undefined}
                    title="Voir toutes ses informations"
                    className={`cursor-pointer transition hover:brightness-[0.97] ${
                      surligne === emp.id ? 'bg-emerald-100' :
                      isGone
                        ? 'bg-slate-50 text-slate-400'
                        : isRetired
                          ? 'bg-red-50'
                          : fondContrat || 'bg-white'
                    }`}
                  >
                    <td
                      className="fige-gauche px-3 py-3.5"
                      onClick={(ev) => ev.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Choisir ${emp.nom_prenom}`}
                        className="h-4 w-4 rounded border-slate-300"
                        checked={choisis.has(emp.id)}
                        onChange={() => cocher(emp)}
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-600">
                          {emp.matricule ?? '—'}
                        </span>
                        {optPhotos && <MiniPhoto url={photoDe(emp)} nom={emp.nom_prenom} taille={36} />}
                        <div className="min-w-0">
                          <p className={`truncate font-medium ${isGone ? 'text-slate-500' : isRetired ? 'text-red-700' : 'text-slate-900'}`}>
                            <CarteSurvol actif={optCarte} infos={carteDe(emp)}>{emp.nom_prenom}</CarteSurvol>
                          </p>
                          {/* Ce qui manque se lit au survol : le rouge dit
                              qu'il y a un trou, l'infobulle dit lequel. */}
                          {manquants.length > 0 && (
                            <p
                              className="truncate text-xs font-medium text-red-600"
                              title={`À remplir : ${manquants.join(', ')}`}
                            >
                              {manquants.length} information{manquants.length > 1 ? 's' : ''} à remplir
                            </p>
                          )}
                          {emp.qualification && (
                            <p className="truncate text-xs text-slate-500">{emp.qualification}</p>
                          )}
                          <div className="mt-1 flex flex-wrap gap-1">
                            {optNouveau && estNouveau(emp) && (
                              <Chip tone="green" title={`Embauché le ${formatDateFr(emp.date_embauche)}`}>Nouveau</Chip>
                            )}
                            {isGone && (
                              <Chip tone="slate" title={emp.date_sortie ? `Sorti le ${formatDateFr(emp.date_sortie)}` : 'Sorti'}>
                                Sorti{emp.date_sortie ? ` — ${formatDateFr(emp.date_sortie)}` : ''}
                              </Chip>
                            )}
                            {retirement?.kind === 'retired' && (
                              <Chip tone="red" title={`Né(e) le ${formatDateFr(emp.date_naissance)} — ${retirement.age} ans`}>
                                Retraite atteinte
                              </Chip>
                            )}
                            {retirement?.kind === 'approaching' && (
                              <Chip tone={retirement.daysLeft <= 7 ? 'red' : 'amber'}>
                                {retirement.daysLeft === 0
                                  ? 'Retraite aujourd’hui'
                                  : `Retraite dans ${retirement.daysLeft} j`}
                              </Chip>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {estAdmin && toutesEntreprises && col.visible('entreprise') && (
                      <td className="max-w-40 truncate px-4 py-3.5 font-medium text-slate-700">
                        {entreprises?.find((c) => c.id === emp.company_id)?.name ?? '—'}
                      </td>
                    )}

                    {col.visible('annexe') && (<td className="max-w-44 truncate px-4 py-3.5 text-slate-600">{siteCell(emp.site_id)}</td>)}

                    {/* Identité : CIN et CNSS ensemble */}
                    {col.visible('identite') && (<td className="px-4 py-3.5">
                      <p className="text-slate-700">{emp.cin ?? '—'}</p>
                      <p className="text-xs text-slate-500">
                        {emp.cnss ? `CNSS ${emp.cnss}` : 'CNSS —'}
                      </p>
                    </td>)}

                    {/* Contact : téléphone, puis ville et adresse */}
                    {col.visible('contact') && (<td className="max-w-52 px-4 py-3.5">
                      <p className="chiffres-ltr truncate tabular-nums text-slate-700">
                        {(optTelEspaceListe ? telephoneEspace(emp.telephone) : emp.telephone) || '—'}
                      </p>
                      <p className="truncate text-xs text-slate-500" title={emp.adresse ?? undefined}>
                        {[emp.ville, emp.adresse].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </td>)}

                    {/* Dates : naissance avec l'âge, puis embauche */}
                    {col.visible('dates') && (<td className="whitespace-nowrap px-4 py-3.5">
                      <p className="text-slate-700">
                        {formatDateFr(emp.date_naissance)}
                        {retirement && (
                          <span className="ml-1 text-xs text-slate-500">({retirement.age} ans)</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        Embauche {formatDateFr(emp.date_embauche)}
                      </p>
                    </td>)}

                    {col.visible('contrat') && (<td className="px-4 py-3.5">
                      {contrat ? (
                        <div>
                          <p className="whitespace-nowrap text-xs font-medium text-slate-700">
                            {contrat.type_contrat}
                            {contrat.date_fin && (
                              <span className="font-normal text-slate-500">
                                {' '}· fin {formatDateFr(contrat.date_fin)}
                              </span>
                            )}
                          </p>
                          {aff && (aff.chip === 'blue' || aff.chip === 'amber') && (
                            <Chip tone={aff.chip}>{aff.label}</Chip>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Aucun contrat</span>
                      )}
                    </td>)}

                    {/* Règlement : mode, puis banque et RIB */}
                    {col.visible('reglement') && (<td className="max-w-48 px-4 py-3.5">
                      <p className="text-slate-700">{emp.mode_reglement ?? '—'}</p>
                      {(emp.banque || emp.rib) && (
                        <p className="truncate font-mono text-[11px] text-slate-500" title={emp.rib ?? undefined}>
                          {[emp.banque, emp.rib].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </td>)}

                    {/* Salaire, avec les heures par jour en dessous */}
                    {col.visible('salaire') && (<td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <p className="font-medium tabular-nums text-slate-900">
                        {emp.salaire != null ? formatDH(emp.salaire) : '—'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {emp.heures_par_jour != null ? `${formatGardes(emp.heures_par_jour)} h / jour` : '— h'}
                      </p>
                      {Number(emp.dette) > 0 && (
                        <p className="text-xs font-medium text-amber-700">
                          dette {formatDH(emp.dette)}
                        </p>
                      )}
                    </td>)}

                    {col.visible('jours') && (<td className="px-4 py-3.5 text-right font-medium tabular-nums text-slate-900">
                      {(() => {
                        const j = joursDuMois?.[emp.id]
                        if (!j) return <span className="text-slate-300">0</span>
                        return (
                          <>
                            {formatGardes(j.travailles)}
                            {(j.conge > 0 || j.maladie > 0) && (
                              <span className="block text-[11px] font-normal text-slate-400">
                                {j.conge > 0 && `${formatGardes(j.conge)} C`}
                                {j.conge > 0 && j.maladie > 0 && ' · '}
                                {j.maladie > 0 && `${formatGardes(j.maladie)} M`}
                              </span>
                            )}
                          </>
                        )
                      })()}
                    </td>)}

                    <td
                      className="fige-droite px-4 py-3.5 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex justify-end gap-1.5">
                        <button
                          onClick={() => setFicheAChoisir([emp])}
                          title="Imprimer la fiche de cet employé"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 shadow-sm hover:bg-slate-50"
                        >
                          Fiche
                        </button>
                        <button
                          onClick={() => setEditing(emp)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 shadow-sm hover:bg-slate-50"
                        >
                          Modifier
                        </button>

                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {optPaquets ? (
        <div data-testid="suite-employes" className="py-4 text-center text-xs text-slate-500">
          {data ? (page < pageCount
            ? `${(data.rows ?? []).length} sur ${data.count} — la suite arrive en descendant…`
            : `${data.count} employé(s), tout est affiché.`) : null}
        </div>
      ) : (
        <Pagination page={page} pageCount={pageCount} onPage={setPage} />
      )}

      {/* CLIC DROIT SUR UN AGENT (option) : les gestes de la ligne, sans viser un bouton. */}
      {menuAgent && (
        <ul role="menu" data-testid="menu-agent"
            className="fixed z-[60] w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-xl"
            style={{ left: Math.min(menuAgent.x, window.innerWidth - 232), top: Math.min(menuAgent.y, window.innerHeight - 220) }}>
          <li className="truncate border-b border-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-500">
            {menuAgent.emp.nom_prenom}
          </li>
          {([
            ['Ouvrir la fiche', () => setApercu(menuAgent.emp)],
            ['Modifier', () => setEditing(menuAgent.emp)],
            ['Imprimer la fiche', () => setFicheAChoisir([menuAgent.emp])],
            ['Préparer une sortie', () => naviguer(`/c/${companyId}/sortie?vue=sorties&agent=${menuAgent.emp.id}`)],
            ['Document RH', () => naviguer(`/c/${companyId}/documents?agent=${menuAgent.emp.id}`)],
          ] as const).map(([libelle, agir]) => (
            <li key={libelle}>
              <button type="button" role="menuitem" onClick={() => { setMenuAgent(null); agir() }}
                      className="block w-full px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50">
                {libelle}
              </button>
            </li>
          ))}
        </ul>
      )}

      {(editing || adding) && companyId && (
        <EmployeeFormModal
          key={editing?.id ?? 'nouveau'}
          companyId={companyId}
          fleches={optAgentSuivant && Boolean(editing)}
          onPrecedent={aller(editing, -1, setEditing)}
          onSuivant={aller(editing, 1, setEditing)}
          employee={editing}
          prerempli={editing ? undefined : (prerempli ?? undefined)}
          entreprise={editing ? entrepriseDe(editing) : (company?.name ?? '')}
          ficheSeule={estRH}
          onImprimerContrat={(contrat, employee) => setImpression({ contrat, employee })}
          onClose={() => {
            revenirSur(editing?.id)
            setEditing(null)
            setAdding(false)
            setPrerempli(null)
          }}
        />
      )}

      {apercu && (
        <ApercuEmploye
          employee={apercu}
          entreprise={entrepriseDe(apercu)}
          siteNom={sitesImpression.find((s) => s.id === apercu.site_id)?.name ?? null}
          contratCourant={contrats?.get(apercu.id) ?? null}
          sitePrincipalNom={(() => {
            const sp = sitesImpression.find((s) => s.id === apercu.site_id)?.site_principal_id
            return sp ? (principaux?.find((p) => p.id === sp)?.name ?? null) : null
          })()}
          onFiche={() => { setFicheAChoisir([apercu]); setApercu(null) }}
          onModifier={() => { setEditing(apercu); setApercu(null) }}
          onClose={() => { revenirSur(apercu.id); setApercu(null) }}
          fleches={optAgentSuivant}
          onPrecedent={aller(apercu, -1, setApercu)}
          onSuivant={aller(apercu, 1, setApercu)}
        />
      )}

      {ficheAChoisir && (
        <ChoixFiche
          nom={
            ficheAChoisir.length === 1
              ? ficheAChoisir[0].nom_prenom
              : `${ficheAChoisir.length} employés`
          }
          onSimple={(pieces) => {
            setFiche({ employes: ficheAChoisir, variante: 'simple', pieces })
            setFicheAChoisir(null)
          }}
          onDetaillee={() => {
            setFiche({ employes: ficheAChoisir, variante: 'detaillee' })
            setFicheAChoisir(null)
          }}
          onClose={() => setFicheAChoisir(null)}
        />
      )}

      {fiche && (
        <FichePrint
          employees={fiche.employes}
          entreprise={entrepriseDe(fiche.employes[0])}
          entrepriseDe={entrepriseDe}
          sites={sitesImpression}
          variante={fiche.variante}
          pieces={fiche.pieces}
          sitePrincipalNom={(e) => {
            const sp = sitesImpression.find((s) => s.id === e.site_id)?.site_principal_id
            return sp ? (principaux?.find((p) => p.id === sp)?.name ?? null) : null
          }}
          onClose={() => setFiche(null)}
        />
      )}

      {aImprimer && aImprimer.length > 0 && (
        <ChoixImpression
          nombre={aImprimer.length}
          siteNom={siteFilter ? (sites?.find((s) => s.id === siteFilter)?.name ?? null) : null}
          onComplete={() => { setListe(aImprimer); setAImprimer(null) }}
          onSimplifiee={() => { setListeSimple(aImprimer); setAImprimer(null) }}
          onFiches={() => { setFicheAChoisir(aImprimer); setAImprimer(null) }}
          onClose={() => setAImprimer(null)}
        />
      )}

      {listeSimple && listeSimple.length > 0 && (
        <ListeSimplifieeDialogue
          employees={listeSimple}
          entreprise={entrepriseDe(listeSimple[0])}
          siteNom={siteFilter ? (sites?.find((s) => s.id === siteFilter)?.name ?? null) : null}
          onClose={() => setListeSimple(null)}
        />
      )}

      {liste && liste.length > 0 && (
        <ListePrint
          employees={liste}
          entreprise={company?.name ?? ''}
          sites={sitesImpression}
          principaux={principaux ?? []}
          entreprises={estAdmin && toutesEntreprises ? (entreprises ?? []) : undefined}
          intitule={intituleListe || undefined}
          onClose={() => setListe(null)}
        />
      )}

      {rapport?.genre === 'corriger' && (
        <RapportACorrigerPrint employes={rapport.employes} entreprise={company?.name ?? ''}
                               nomSite={siteName} onClose={() => setRapport(null)} />
      )}
      {rapport?.genre === 'cin' && (
        <ListeCinPrint employes={rapport.employes} entreprise={company?.name ?? ''}
                       nomSite={siteName} onClose={() => setRapport(null)} />
      )}

      {impression && (
        <ContratRedaction
          employee={impression.employee}
          entreprise={entrepriseDe(impression.employee)}
          valeursContrat={valeursDuContrat(impression.contrat)}
          onClose={() => setImpression(null)}
        />
      )}

    </div>
  )
}

/** Formulaire complet — création (employee=null) ou modification. */
/**
 * LA FICHE SEULE, OUVERTE D'AILLEURS.
 *
 * Le pointage ouvre la fiche d'un agent d'un clic sur son nom : on la
 * lit et on la corrige sans quitter la grille. C'est le même
 * formulaire que dans l'onglet Employés — un seul, pour qu'il n'y ait
 * pas deux façons de modifier quelqu'un.
 *
 * Sans le dossier (contrats, congés, dettes) ni la suppression : on
 * passe par l'onglet Employés pour cela.
 */
export function FicheEmployeModal({
  companyId,
  employee,
  onClose,
}: {
  companyId: string
  employee: Employee
  onClose: () => void
}) {
  return (
    <EmployeeFormModal
      companyId={companyId}
      employee={employee}
      entreprise=""
      ficheSeule
      onImprimerContrat={() => {}}
      onClose={onClose}
    />
  )
}

/**
 * UN AGENT DE PLUS, DEPUIS LA GRILLE DE POINTAGE.
 *
 * Quelqu'un arrive en cours de mois et il faut le pointer tout de suite.
 * Jusqu'ici il fallait quitter la grille, passer par Employés, créer la
 * fiche, revenir, retrouver le site. C'est la même fiche, ouverte sur
 * place et déjà posée sur l'annexe qu'on regarde ; à l'enregistrement,
 * « pointer_depuis_embauche » remplit ses journées et il apparaît dans
 * la grille.
 */
export function NouvelEmployeModal({
  companyId, siteId, onClose,
}: { companyId: string; siteId?: string | null; onClose: () => void }) {
  return (
    <EmployeeFormModal
      companyId={companyId}
      employee={null}
      siteParDefaut={siteId ?? ''}
      entreprise=""
      ficheSeule
      onImprimerContrat={() => {}}
      onClose={onClose}
    />
  )
}

/** Ce qu'un candidat accepté apporte à une fiche neuve (option, liste 5). */
interface Prerempli { nom_prenom: string; cin: string; telephone: string; site_id: string }

function EmployeeFormModal({
  companyId,
  employee,
  prerempli,
  entreprise,
  ficheSeule,
  siteParDefaut,
  onImprimerContrat,
  onClose,
  fleches,
  onPrecedent,
  onSuivant,
}: {
  companyId: string
  /** Agent précédent / suivant (option, liste 4). */
  fleches?: boolean
  onPrecedent?: () => void
  onSuivant?: () => void
  employee: Employee | null
  /** Un candidat accepté : nom, C.I.N., téléphone et site déjà posés. */
  prerempli?: Prerempli
  entreprise: string
  /** Rôle « personnel » : la fiche seule, sans dossier ni suppression. */
  ficheSeule?: boolean
  /** L'annexe d'où l'on vient, pour une fiche neuve. */
  siteParDefaut?: string
  onImprimerContrat: (contrat: Contrat, employee: Employee) => void
  onClose: () => void
}) {
  const { data: sites } = useSites(companyId)
  const { data: principaux } = useSitesPrincipaux(companyId)
  const queryClient = useQueryClient()
  // « Fiche » = les informations de l'employé ; « Dossier » = contrats,
  // congés et dettes (uniquement pour un employé déjà enregistré).
  const [vue, setVue] = useState<'fiche' | 'dossier'>('fiche')
  const [onglet, setOnglet] = useState<OngletFiche>('identite')

  // La question posée quand on passe quelqu'un à « Sorti ».
  const [dateSortieADemander, setDateSortieADemander] = useState(false)
  // Le site d'abord, l'annexe ensuite. En base, l'employé est rattaché à
  // une ANNEXE (employees.site_id) ; le site principal se déduit d'elle.
  // On s'en souvient ici pour que les deux listes se suivent.
  const [principalChoisi, setPrincipalChoisi] = useState<string>('')
  // NOUVELLES IDÉES (22 déc.) — chacune derrière son interrupteur.
  const optRib = useOption('opt_rib_verifie')
  const optTel = useOption('opt_telephone_verifie')
  const optTelEspace = useOption('opt_telephone_espace')
  const optCnss = useOption('opt_cnss_verifie')
  const optCin = useOption('opt_cin_format')
  const optNoms = useOption('opt_noms_nettoyes')
  const optChampManquant = useOption('opt_champ_manquant')
  const optBrouillon = useOption('opt_brouillon_fiche')
  const optQuitter = useOption('opt_alerte_quitter')
  const optTransfert = useOption('opt_transfert_societes')
  // LISTE 8 (26 déc.) — chacune derrière son interrupteur.
  const optRibCle = useOption('opt_rib_cle')
  const optCinConnue = useOption('opt_cin_connue')
  const optRibTelPris = useOption('opt_rib_tel_pris')
  const optCnssPris = useOption('opt_cnss_pris')
  const optNomArabe = useOption('opt_nom_arabe')
  const optResume = useOption('opt_resume_changements')
  const optNotesFiche = useOption('opt_notes_sur_fiche')
  const nouveauTelephone = optTel || optTelEspace
  const [formInitial] = useState(() => ({
    site_id: employee?.site_id ?? (siteParDefaut || prerempli?.site_id) ?? '',
    matricule: employee?.matricule?.toString() ?? '',
    nom_prenom: employee?.nom_prenom ?? prerempli?.nom_prenom ?? '',
    cin: employee?.cin ?? prerempli?.cin ?? '',
    cnss: employee?.cnss ?? '',
    date_naissance: employee?.date_naissance ?? '',
    date_embauche: employee?.date_embauche ?? '',
    // « Sorti » pose une date de sortie, et la fiche quitte le pointage.
    statut: employee?.date_sortie ? 'sorti' : 'en_poste',
    date_sortie: employee?.date_sortie ?? '',
    qualification: employee?.qualification ?? 'AGENT DE SECURITE',
    departement: employee?.departement ?? '',
    telephone: employee?.telephone ?? prerempli?.telephone ?? '',
    adresse: employee?.adresse ?? '',
    ville: employee?.ville ?? '',
    mode_reglement: employee?.mode_reglement ?? 'Virement',
    horaire: employee?.horaire ?? '',
    rib: employee?.rib ?? '',
    banque: employee?.banque ?? '',
    salaire: employee?.salaire?.toString() ?? '',
    heures_par_jour: employee?.heures_par_jour?.toString() ?? '8',
    mode_paiement: employee?.mode_paiement ?? 'mois',
    jours_par_semaine: employee?.jours_par_semaine?.toString() ?? '',
    heures_mensuelles_agent: employee?.heures_mensuelles_agent?.toString() ?? '',
    salaire_net: employee?.salaire_net?.toString() ?? '',
    // BLOC 104 — le brut d'un agent au mois, et la validité de sa C.I.N.
    salaire_brut_mois: employee?.salaire_brut_mois?.toString() ?? '',
    cin_valide_jusqu_au: employee?.cin_valide_jusqu_au ?? '',
    personnes_a_charge: String(employee?.personnes_a_charge ?? 0),
    jours_travail: employee?.jours_travail?.toString() ?? '',
    situation_familiale: employee?.situation_familiale ?? '',
    nombre_enfants: employee?.nombre_enfants?.toString() ?? '0',
    nom_arabe: employee?.nom_arabe ?? '',
  }))
  const [form, setForm] = useState(formInitial)
  const modifiee = JSON.stringify(form) !== JSON.stringify(formInitial)
  /* LES DOUBLONS (liste 8, idées 462, 463, 501) : une C.I.N. (à la
     création), un R.I.B., un téléphone ou un numéro C.N.S.S. déjà portés
     par une autre fiche. Dans la même société, ils bloquent la création
     d'un nouvel agent ; ailleurs, et pour un agent déjà enregistré, ils
     préviennent seulement. */
  const doublons = useDoublons({
    cin: optCinConnue && !employee ? form.cin : null,
    rib: optRibTelPris ? form.rib : null,
    telephone: optRibTelPris ? form.telephone : null,
    cnss: optCnssPris ? form.cnss : null,
  }, employee?.id)
  const bloquant = (champ: ChampDoublon) => !employee && champ !== 'telephone'
    ? doublons[champ].find((d) => d.company_id === companyId) ?? null : null
  const [aReprendre, setAReprendre] = useState<Doublon | null>(null)
  const reprendre = useMutation({
    mutationFn: async (v: { id: string; date: string; siteId: string }) => {
      const { error } = await supabase.rpc('reprendre_employe', { p_employee: v.id, p_date: v.date, p_site: v.siteId })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] })
      queryClient.invalidateQueries({ queryKey: ['employe-filtres'] })
      setAReprendre(null)
      onClose()
    },
  })
  const messagesDoublon = (champ: ChampDoublon) => doublons[champ].length === 0 ? null : (
    <div data-testid={`doublon-${champ}`}>
      {doublons[champ].map((d) => (
        <p key={d.id} className={`mt-1 text-xs ${bloquant(champ)?.id === d.id ? 'text-red-600' : 'text-amber-700'}`}>
          {texteDoublon(champ, d, companyId)}
          {champ === 'cin' && d.date_sortie && d.company_id === companyId && (
            <button type="button" onClick={() => setAReprendre(d)}
              className="ml-2 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800 hover:bg-emerald-100">
              Reprendre
            </button>
          )}
        </p>
      ))}
    </div>
  )
  /* ALERTE AVANT DE QUITTER (option) : l'onglet ne se ferme pas, ni la
     fiche, sans qu'on ait confirmé la perte de la saisie. */
  useAlerteQuitter(optQuitter && modifiee)
  const fermer = () => {
    if (optQuitter && modifiee && !window.confirm(
      'Des changements ne sont pas enregistrés dans cette fiche. Fermer quand même ?')) return
    onClose()
  }
  /* LE BROUILLON (option) : ce qui est tapé se garde sur ce poste, et
     revient si la fenêtre se ferme avant l'enregistrement. */
  const brouillon = useBrouillon(
    optBrouillon, `fiche:${companyId}:${employee?.id ?? 'nouvelle'}`, form, formInitial, setForm,
  )
  /* ALLER AU CHAMP MANQUANT (option) : quand l'enregistrement est refusé,
     le curseur se pose sur le champ en cause, une fois l'onglet ouvert. */
  const [champAViser, setChampAViser] = useState<{ nom: string; n: number } | null>(null)
  const panneauRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!champAViser || !optChampManquant) return
    const t = setTimeout(() => {
      const el = panneauRef.current?.querySelector<HTMLElement>(
        `[data-champ="${champAViser.nom}"] input, [data-champ="${champAViser.nom}"] select`)
      if (el) { el.focus(); el.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
    }, 30)
    return () => clearTimeout(t)
  }, [champAViser, optChampManquant])

  const optMajuscules = useOption('opt_majuscules_auto')
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }))
  // Le brut et le net se répondent : un seul changement pose les deux.
  const changerSalaire = useCallback((v: Partial<typeof form>) =>
    setForm((f) => ({ ...f, ...v })), [])
  const tauxSalaire = useTauxSalaire(companyId)
  /* BLOC 108 : taper le total d'heures de l'agent (son plafond) pose le
     brut et le net qui vont avec : heures × taux horaire, puis les
     retenues des Paramètres de paie. */
  const changerPlafond = useCallback((v: string) => {
    const h = lireNombre(v)
    if (!tauxSalaire || h == null || !(h > 0)) {
      setForm((f) => ({ ...f, heures_mensuelles_agent: v }))
      return
    }
    const texte = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')
    const heures = Math.min(h, tauxSalaire.plafond_heures)
    const brut = Math.round(heures * tauxSalaire.smig_horaire * 100) / 100
    setForm((f) => ({
      ...f,
      heures_mensuelles_agent: v,
      salaire: texte(brut),
      salaire_net: texte(netDepuisBrut(brut, { ...tauxSalaire,
        personnes: Math.max(0, Math.floor(Number(f.personnes_a_charge) || 0)) }).net),
    }))
  }, [tauxSalaire])
  const aidePlafond = (() => {
    const cap = lireNombre(form.heures_mensuelles_agent)
    if (cap == null || !(cap > 0)) return 'Vide : pas de plafond à lui, le plafond de la société compte.'
    const legal = tauxSalaire?.plafond_heures ?? 191
    if (cap > legal) return `Au-dessus du plafond légal (${legal} h) : c’est ${legal} h qui comptent.`
    const parJour = lireNombre(form.heures_par_jour) ?? 8
    const fr = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
    return `Un mois pointé en entier (repos marqués « R ») donne pile ${fr(cap)} h, `
      + 'quel que soit le nombre de dimanches. Une garde double (XX), un repos travaillé (RT) '
      + `ou un férié travaillé (XF) ajoutent ${fr(parJour)} h d’heures supplémentaires chacun.`
  })()
  const optionCin = useOption('opt_cin_validite')
  const optionHistorique = useOption('opt_fiche_historique')
  const [historique, setHistorique] = useState(false)

  // Les sites arrivent après le premier rendu : on retrouve alors le
  // site principal de l'annexe déjà enregistrée.
  useEffect(() => {
    if (principalChoisi || !form.site_id || !sites) return
    const annexe = sites.find((s) => s.id === form.site_id)
    if (annexe?.site_principal_id) setPrincipalChoisi(annexe.site_principal_id)
    else if (annexe) setPrincipalChoisi(`seule:${annexe.id}`)
  }, [sites, form.site_id, principalChoisi])

  // Les annexes du site choisi, et rien d'autre.
  const annexesDuSite = (sites ?? []).filter((s) =>
    principalChoisi.startsWith('seule:')
      ? s.id === principalChoisi.slice(6)
      : s.site_principal_id === principalChoisi)

  // Les lieux qu'on peut choisir comme « site » : les sites principaux,
  // et les annexes qui n'en ont pas — elles se pointent seules.
  const lieux = [
    ...(principaux ?? []).map((p) => ({ valeur: p.id, nom: p.name })),
    ...(sites ?? []).filter((s) => !s.site_principal_id)
      .map((s) => ({ valeur: `seule:${s.id}`, nom: s.name })),
  ].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))

  // Changer de site remet l'annexe à zéro — sauf quand le site n'en a
  // qu'une : on la pose alors d'office, il n'y a rien à choisir.
  const choisirPrincipal = (valeur: string) => {
    setPrincipalChoisi(valeur)
    const dessous = (sites ?? []).filter((s) =>
      valeur.startsWith('seule:') ? s.id === valeur.slice(6) : s.site_principal_id === valeur)
    setForm((f) => ({ ...f, site_id: dessous.length === 1 ? dessous[0].id : '' }))
  }

  /* Le mode de paiement est l'affaire de l'administrateur : le serveur
     le refuse aux autres, l'écran le grise. */
  const { profile: profilFiche } = useAuth()
  const estAdmin = estAdministrateur(profilFiche?.role)

  const exigeTout = useQuery({
    queryKey: ['champs-obligatoires'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('champs_obligatoires_actifs')
      if (error) throw error
      return Boolean(data)
    },
  })

  const save = useMutation({
    mutationFn: async () => {
      // Un champ manquant peut être sur un autre onglet que celui qu'on
      // regarde : on l'ouvre, sans quoi le message désignerait un champ
      // invisible.
      const refuser = (onglet: OngletFiche, message: string, champ?: string) => {
        setOnglet(onglet)
        if (champ) setChampAViser({ nom: champ, n: Date.now() })
        throw new Error(message)
      }
      if (!form.nom_prenom.trim()) refuser('identite', 'Le nom est obligatoire.', 'nom_prenom')
      // UN MINEUR NE S'ENREGISTRE PAS. Une fiche enregistrée est une
      // preuve écrite : mieux vaut un refus net à la saisie qu'une
      // régularisation après un contrôle. Vaut à la création comme à
      // la modification.
      const mineur = refusMineur(form.date_naissance)
      if (mineur) refuser('identite', mineur, 'date_naissance')
      // UNE C.I.N. DÉJÀ EXPIRÉE ne s'enregistre pas (21 déc.). Seulement
      // quand on la tape : la date qu'une fiche porte déjà, et qui a
      // passé depuis, s'affiche en rouge sans bloquer le reste de la
      // fiche — la base suit la même règle.
      if (form.cin_valide_jusqu_au !== (employee?.cin_valide_jusqu_au ?? '')) {
        const cin = refusCinExpiree(form.cin_valide_jusqu_au)
        if (cin) refuser('identite', cin, 'cin_valide_jusqu_au')
      }

      // L'exigence ne vaut QUE pour une fiche qu'on crée.
      if (toutObligatoire) {
        const manquants: [OngletFiche, string, string, string][] = [
          ['identite', 'la C.I.N.', form.cin, 'cin'],
          ['identite', 'le numéro C.N.S.S.', form.cnss, 'cnss'],
          ['identite', 'la date de naissance', form.date_naissance, 'date_naissance'],
          ['identite', 'le téléphone', form.telephone, 'telephone'],
          ['identite', 'la ville', form.ville, 'ville'],
          ['identite', 'l’adresse', form.adresse, 'adresse'],
          ['poste', 'la qualification', form.qualification, 'qualification'],
          ['poste', 'la date d’embauche', form.date_embauche, 'date_embauche'],
          ['paie', 'le salaire', form.salaire, 'salaire'],
          ['paie', 'le mode de règlement', form.mode_reglement, 'mode_reglement'],
        ]
        const vide = manquants.find(([, , v]) => !String(v ?? '').trim())
        if (vide) {
          refuser(vide[0],
            `Tous les champs sont obligatoires pour un nouvel agent : ${vide[1]} manque.`, vide[3])
        }
      }
      // LES VÉRIFICATIONS À LA SAISIE (options). Chacune ne regarde que
      // le champ rempli ; un champ vide reste libre. Elles ne BLOQUENT que
      // la création d'un nouvel agent (AYOUB, 22 déc.) : un agent déjà
      // enregistré s'enregistre comme avant, le défaut reste seulement
      // signalé sous le champ, le temps qu'on corrige sa fiche.
      if (optCin && !employee) {
        const m = refusCin(form.cin)
        if (m) refuser('identite', m, 'cin')
      }
      if (optCnss && !employee) {
        const m = refusCnss(form.cnss)
        if (m) refuser('identite', m, 'cnss')
      }
      if (optTel && !employee) {
        const m = refusTelephone(form.telephone)
        if (m) refuser('identite', m, 'telephone')
      }
      if (form.telephone.trim() && !telephoneMarocain(form.telephone)) {
        refuser('identite', 'Ce numéro n’a pas la forme d’un numéro marocain.', 'telephone')
      }
      if (!principalChoisi) refuser('poste', 'Choisissez un site.', 'site')
      if (!form.site_id) refuser('poste', 'Choisissez l’annexe de ce site.', 'annexe')
      if (form.statut === 'sorti' && !form.date_sortie) {
        refuser('poste', 'Indiquez le dernier jour travaillé avant de marquer la sortie.', 'statut')
      }
      if (optRib && !employee) {
        const m = refusRib(form.rib)
        if (m) refuser('paie', m, 'rib')
      }
      // LISTE 8 : la clé du R.I.B., et les doublons dans la même société,
      // bloquent seulement la création d'un nouvel agent.
      if (optRibCle && !employee) {
        const m = refusCleRib(form.rib)
        if (m) refuser('paie', m, 'rib')
      }
      for (const [champ, onglet] of [['cin', 'identite'], ['cnss', 'identite'], ['rib', 'paie']] as const) {
        const d = bloquant(champ)
        if (d) refuser(onglet, `${texteDoublon(champ, d, companyId)} Une même personne n’a qu’une fiche par société`
          + (champ === 'cin' && d.date_sortie ? ' : cliquez « Reprendre ».' : '.'), champ)
      }
      const payload = {
        site_id: form.site_id,
        // Vide à la création → matricule attribué automatiquement (dernier + 1)
        matricule: form.matricule.trim() ? Number(form.matricule) : null,
        nom_prenom: optNoms ? nomNettoye(form.nom_prenom) : form.nom_prenom.trim().toUpperCase(),
        ...(employee ? {} : { fiche_complete_exigee: toutObligatoire }),

        cin: (optCin ? cinRangee(form.cin) : form.cin.trim()) || null,
        cnss: (optCnss ? chiffresSeuls(form.cnss) : form.cnss.trim()) || null,
        date_naissance: form.date_naissance || null,
        date_embauche: form.date_embauche || null,
        qualification: form.qualification.trim() || null,
        departement: form.departement.trim().toUpperCase() || null,
        // Rangé sous une seule forme : deux fiches du même homme ne
        // doivent pas se ressembler qu'à moitié.
        telephone: telephoneMarocain(form.telephone) ?? (form.telephone.trim() || null),
        adresse: form.adresse.trim() || null,
        ville: form.ville.trim().toUpperCase() || null,
        mode_reglement: form.mode_reglement || null,
        horaire: form.horaire || null,
        rib: (optRib ? chiffresSeuls(form.rib) : form.rib.trim()) || null,
        banque: (optRib && !form.banque.trim() ? banqueDuRib(form.rib) ?? '' : form.banque.trim()) || null,
        salaire: lireNombre(form.salaire),
        heures_par_jour: lireNombre(form.heures_par_jour),
        mode_paiement: form.mode_paiement,
        jours_par_semaine: lireNombre(form.jours_par_semaine),
        heures_mensuelles_agent: lireNombre(form.heures_mensuelles_agent),
        situation_familiale: form.situation_familiale || null,
        // Un célibataire n'a pas d'enfants à déclarer ici
        nombre_enfants: SITUATIONS_AVEC_ENFANTS.includes(form.situation_familiale as SituationFamiliale)
          ? Math.max(0, Number(form.nombre_enfants) || 0)
          : 0,
        // Le statut se résume à une date : renseignée, la personne est
        // sortie ; vide, elle est en poste. Un déclencheur en déduit
        // « actif », et le pointage cesse de la proposer. Pas de date
        // supposée : c'est elle qui décide de la paie du mois.
        date_sortie: form.statut === 'sorti' ? form.date_sortie : null,
        // LISTE 8 : le nom en arabe, seulement quand son interrupteur est allumé.
        ...(optNomArabe ? { nom_arabe: form.nom_arabe.trim() || null } : {}),
      }
      /* LES COLONNES DU BLOC 104. Tant que la base ne les a pas, on
         enregistre sans elles plutôt que de refuser toute la fiche. */
      const neuves = {
        salaire_brut_mois: form.mode_paiement === 'mois' ? lireNombre(form.salaire_brut_mois) : null,
        cin_valide_jusqu_au: form.cin_valide_jusqu_au || null,
      }
      // BLOC 106 : les personnes à charge, à part — une base qui a le
      // BLOC 104 sans le 106 garde la date de C.I.N. et le brut.
      const neuves106 = {
        personnes_a_charge: Math.min(20, Math.max(0, Math.floor(Number(form.personnes_a_charge) || 0))),
      }

      /* À L'HEURE, LE SALAIRE PASSE PAR LE SIMULATEUR. La base refuse
         qu'on change à la main le brut, le net ou les heures d'un agent
         à l'heure : ces nombres vont ensemble. Quand on les a changés
         ici, on enregistre la fiche avec les anciens, puis on les pose
         par le même chemin que le simulateur. */
      const enHeure = form.mode_paiement === 'heure'
      /* BUG LISTE 3 (25 déc.) : le bouton « Valider » du simulateur écrit
         déjà ces chiffres en base. On compare donc à la fiche TELLE
         QU'ELLE EST EN BASE, relue à l'instant, et non à celle chargée
         à l'ouverture : sinon « Enregistrer » renvoyait les anciens
         chiffres et la base refusait (« Ces champs sortent du
         simulateur »). */
      let enBase = employee
      if (employee && enHeure) {
        const { data } = await supabase.from('employees')
          .select('salaire, salaire_net, heures_par_jour, jours_par_semaine, heures_mensuelles_agent')
          .eq('id', employee.id).maybeSingle()
        if (data) enBase = { ...employee, ...(data as Partial<Employee>) }
      }
      const salaireChange = Boolean(enBase) && enHeure && (
        lireNombre(form.salaire) !== (enBase!.salaire ?? null)
        || lireNombre(form.salaire_net) !== (enBase!.salaire_net ?? null)
        || lireNombre(form.heures_par_jour) !== (enBase!.heures_par_jour ?? null)
        || lireNombre(form.jours_par_semaine) !== (enBase!.jours_par_semaine ?? null)
        || lireNombre(form.heures_mensuelles_agent) !== (enBase!.heures_mensuelles_agent ?? null))
      if (enBase && enHeure) {
        // Ces quatre champs ne s'écrivent qu'en passant par le simulateur.
        Object.assign(payload, {
          salaire: enBase.salaire ?? null,
          heures_par_jour: enBase.heures_par_jour ?? null,
          jours_par_semaine: enBase.jours_par_semaine ?? null,
          heures_mensuelles_agent: enBase.heures_mensuelles_agent ?? null,
        })
      }

      if (employee) {
        let { error } = await supabase.from('employees')
          .update({ ...payload, ...neuves, ...neuves106 }).eq('id', employee.id)
        if (error && colonneManquante(error)) {
          ;({ error } = await supabase.from('employees')
            .update({ ...payload, ...neuves }).eq('id', employee.id))
        }
        if (error && colonneManquante(error)) {
          ;({ error } = await supabase.from('employees').update(payload).eq('id', employee.id))
        }
        if (error) throw error
        if (salaireChange) {
          const brut = lireNombre(form.salaire)
          const { error: erreurSalaire } = await supabase.rpc('valider_simulation', {
            p_employee: employee.id,
            p_heures_par_jour: lireNombre(form.heures_par_jour) ?? employee.heures_par_jour ?? 8,
            p_jours_par_semaine: lireNombre(form.jours_par_semaine),
            p_heures_mensuelles: lireNombre(form.heures_mensuelles_agent),
            p_salaire_brut: brut,
            p_salaire_net: lireNombre(form.salaire_net),
          })
          if (erreurSalaire) throw erreurSalaire
        }
        // Le mois est posé d'avance : qui part le 3 garde les journées
        // du 4 au 31, qu'il n'a pas faites. On les retire, pour que la
        // grille dise la même chose que la paie.
        if (payload.date_sortie) {
          const { error: erreurMenage } = await supabase.rpc(
            'nettoyer_pointages_apres_sortie', { p_employee: employee.id },
          )
          if (erreurMenage) console.warn('Journées non retirées :', erreurMenage.message)
        }
      } else {
        const inserer = (ligne: Record<string, unknown>) => supabase
          .from('employees')
          .insert({ ...ligne, ...(enHeure ? { salaire_net: lireNombre(form.salaire_net) } : {}),
                    company_id: companyId })
          .select('id')
          .single()
        let { data: cree, error } = await inserer({ ...payload, ...neuves, ...neuves106 })
        if (error && colonneManquante(error)) ({ data: cree, error } = await inserer({ ...payload, ...neuves }))
        if (error && colonneManquante(error)) ({ data: cree, error } = await inserer(payload))
        if (error || !cree) throw error ?? new Error('Fiche non créée.')
        // Le mois est rempli d'avance pour tout le monde : l'arrivant ne
        // doit pas rester à zéro. Si cela échoue — mois clôturé, par
        // exemple — la fiche existe quand même, et c'est l'essentiel.
        const { error: erreurPointage } = await supabase.rpc('pointer_depuis_embauche', {
          p_employee: cree.id,
        })
        if (erreurPointage) console.warn('Journées non posées :', erreurPointage.message)
      }
    },
    onSuccess: () => {
      brouillon.effacer()
      queryClient.invalidateQueries({ queryKey: ['employees'] })
      queryClient.invalidateQueries({ queryKey: ['site-employees'] })
      queryClient.invalidateQueries({ queryKey: ['employe-filtres'] })
      // La grille du pointage lit les agents de son côté : elle doit
      // voir la fiche telle qu'on vient de l'enregistrer.
      queryClient.invalidateQueries({ queryKey: ['employes-des-annexes'] })
      queryClient.invalidateQueries({ queryKey: ['pointages-des-annexes'] })
      onClose()
    },
  })

  /* TOUS LES CHAMPS OBLIGATOIRES — mais seulement pour les NOUVEAUX.
     Un agent entré il y a trois ans sans numéro de C.N.S.S. ne doit
     pas voir sa fiche refusée parce qu'on a serré la règle aujourd'hui :
     on ne pourrait plus corriger son adresse. L'étoile ne paraît donc
     que sur une fiche qu'on est en train de créer. */
  const toutObligatoire = exigeTout.data === true && !employee
  /* Sous un agent déjà enregistré, une vérification ne bloque pas : elle
     prévient seulement, et le dit. */
  const avertSeul = ' À corriger, mais la fiche s’enregistre quand même.'

  const field = (label: string, input: ReactNode, aide?: string, champ?: string) => (
    <label className="block text-sm" data-champ={champ}>
      <span className="mb-1 block font-medium text-slate-700">
        {label}
        {toutObligatoire && <span className="ml-0.5 text-red-600">*</span>}
      </span>
      {input}
      {/* Toutes les explications passent par ce composant : sans cela
          l'interrupteur des Réglages n'en éteindrait que la moitié. */}
      <Explication ton="attention">{aide}</Explication>
    </label>
  )

  const inputCls =
    'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none'

  /* RÉSUMÉ AVANT D'ENREGISTRER (liste 8, idée 484) : pour une fiche déjà
     créée, on dit ce qui change avant d'écrire. */
  const [resume, setResume] = useState<string[] | null>(null)
  const demanderEnregistrement = () => {
    if (!optResume || !employee) { save.mutate(); return }
    const changes = (Object.keys(LIBELLES_CHAMPS) as (keyof typeof form)[])
      .filter((k) => String(form[k] ?? '') !== String(formInitial[k] ?? ''))
      .map((k) => LIBELLES_CHAMPS[k])
    const uniques = [...new Set(changes)]
    if (uniques.length === 0) { save.mutate(); return }
    setResume(uniques)
  }

  /* LE CLAVIER DE LA FICHE (options) : Entrée passe au champ suivant,
     Ctrl+S enregistre, Échap ferme (en demandant d'abord si rien n'est
     perdu). Une fenêtre ouverte par-dessus garde ses touches. */
  const surClavier = useClavierFiche({
    enregistrer: () => { if (!save.isPending && (!employee || vue === 'fiche')) demanderEnregistrement() },
    fermer: onClose,
    modifiee,
    sousFenetre: dateSortieADemander || historique,
  })

  return (
    <div className="modale fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={fermer}
         onKeyDown={surClavier}>
      <div
        ref={panneauRef}
        // Le dossier montre le document à côté du formulaire : une page A4
        // réduite de moitié dans une boîte de 48rem devient illisible.
        className={`max-h-[94vh] w-full overflow-y-auto rounded-2xl bg-white p-6 shadow-xl ${
          employee && !ficheSeule && vue === 'dossier' ? 'max-w-[104rem]' : 'max-w-3xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {fleches ? (
          <div className="mb-1 flex items-start justify-between gap-3">
            <h2 className="text-lg font-semibold text-slate-900">{employee?.nom_prenom}</h2>
            <FlechesAgent onPrecedent={onPrecedent} onSuivant={onSuivant} bloque={modifiee} />
          </div>
        ) : (
        <h2 className="mb-1 text-lg font-semibold text-slate-900">
          {employee ? `${employee.nom_prenom}` : 'Ajouter un employé'}
        </h2>
        )}
        <p className="mb-4 text-sm text-slate-500">
          {employee
            ? 'Fiche, contrats, congés et dettes de cet employé.'
            : 'Laissez le matricule vide : le prochain numéro disponible sera attribué automatiquement.'}
        </p>
        {brouillon.repris && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <span>Ce qui avait été saisi sans être enregistré est revenu ({brouillon.repris}).</span>
            <button type="button" onClick={brouillon.abandonner}
                    className="rounded-md border border-amber-300 bg-white px-2 py-1 text-xs font-semibold hover:bg-amber-100">
              Repartir de la fiche enregistrée
            </button>
          </div>
        )}

        {/* BLOC 104 — la fiche historique, imprimable (option). */}
        {employee && !ficheSeule && optionHistorique && (
          <div className="-mt-2 mb-3 flex justify-end">
            <button
              type="button"
              onClick={() => setHistorique(true)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Fiche historique (12 mois)
            </button>
          </div>
        )}
        {historique && employee && (
          <FicheHistoriquePrint employeeId={employee.id} entreprise={entreprise}
                                onClose={() => setHistorique(false)} />
        )}
        {/* TRANSFERT ENTRE SOCIÉTÉS (option, liste 5). */}
        {employee && !ficheSeule && optTransfert && <TransfertSociete employee={employee} onFait={onClose} />}

        {employee && !ficheSeule && (
          <div className="mb-5 flex gap-1 rounded-xl bg-slate-100 p-1">
            {([
              { code: 'fiche', label: 'Fiche' },
              { code: 'dossier', label: 'Contrats · Congés · Dettes' },
            ] as const).map((o) => (
              <button
                key={o.code}
                onClick={() => setVue(o.code)}
                className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  vue === o.code ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}

        {employee && !ficheSeule && vue === 'dossier' && (
          <EmployeDetail
            employee={employee}
            entreprise={entreprise}
            onImprimerContrat={(contrat) => onImprimerContrat(contrat, employee)}
          />
        )}

        {employee && vue === 'fiche' && (
          <div className="mb-5">
            <PhotoProfil employee={employee} />
          </div>
        )}
        {/* NOTES DE L'AGENT SUR SA FICHE (liste 8, idée 487). */}
        {employee && vue === 'fiche' && optNotesFiche && <NotesAgent employeeId={employee.id} />}

        {/* Vingt champs à la file, c'était illisible — surtout sur un
            téléphone. Ils sont rangés par sujet ; le bouton Enregistrer
            porte sur la fiche entière, quel que soit l'onglet ouvert. */}
        <div className={`mb-4 flex gap-1 rounded-xl bg-slate-100 p-1 ${employee && vue !== 'fiche' ? 'hidden' : ''}`}>
          {ONGLETS_FICHE.map((o) => (
            <button
              key={o.code}
              type="button"
              onClick={() => setOnglet(o.code)}
              className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                onglet === o.code
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>

        <div className={`grid gap-4 sm:grid-cols-2 ${employee && vue !== 'fiche' ? 'hidden' : ''}`}>
          {onglet === 'identite' && (
            <>
{field('Nom & Prénom *', (
            <input type="text" value={form.nom_prenom} onChange={(e) => set('nom_prenom')(optMajuscules ? nomEnMajuscules(e.target.value) : e.target.value)} className={inputCls} />
          ), undefined, 'nom_prenom')}

{/* LE NOM EN ARABE (liste 8, idée 464) : écrit une fois, il remplit les documents en arabe. */}
          {optNomArabe && field('Nom en arabe', (
            <input type="text" dir="rtl" lang="ar" value={form.nom_arabe} maxLength={120}
                   onChange={(e) => set('nom_arabe')(e.target.value)} className={inputCls}
                   placeholder="الاسم الكامل" />
          ), 'Il se met tout seul dans les documents en arabe.', 'nom_arabe')}
          
{field('CIN', (
            <div>
              <input type="text" value={form.cin}
                     onChange={(e) => set('cin')(optCin ? e.target.value.toUpperCase() : e.target.value)}
                     className={`${inputCls} ${optCin && refusCin(form.cin) ? (employee ? '!border-amber-400' : '!border-red-400') : ''}`}
                     placeholder={optCin ? 'ex. AB123456' : undefined} />
              {optCin && form.cin.trim() && refusCin(form.cin) && (
                <p className={`mt-1 text-xs ${employee ? 'text-amber-700' : 'text-red-600'}`}>{refusCin(form.cin)}{employee && avertSeul}</p>
              )}
              {messagesDoublon('cin')}
            </div>
          ), undefined, 'cin')}

{/* BLOC 104 — la date de validité, sous la C.I.N., quand l'option est
     allumée. Éteinte, le champ se cache et la date reste en base. */}
          {optionCin && field('Date de validité de la C.I.N.', (
            <DateInputFr value={form.cin_valide_jusqu_au} onChange={set('cin_valide_jusqu_au')}
                         erreur={refusCinExpiree(form.cin_valide_jusqu_au)}
                         className={inputCls} />
          ), 'Les alertes préviennent 30 jours avant qu’elle expire.', 'cin_valide_jusqu_au')}
          
{field('CNSS', (
            <div>
              <input type="text" value={form.cnss} onChange={(e) => set('cnss')(e.target.value)}
                     inputMode={optCnss ? 'numeric' : undefined}
                     className={`${inputCls} ${optCnss && refusCnss(form.cnss) ? (employee ? '!border-amber-400' : '!border-red-400') : ''}`}
                     placeholder={optCnss ? '9 chiffres' : undefined} />
              {optCnss && form.cnss.trim() && refusCnss(form.cnss) && (
                <p className={`mt-1 text-xs ${employee ? 'text-amber-700' : 'text-red-600'}`}>{refusCnss(form.cnss)}{employee && avertSeul}</p>
              )}
              {messagesDoublon('cnss')}
            </div>
          ), undefined, 'cnss')}
          
{field('Date de naissance', (
            <DateInputFr value={form.date_naissance} onChange={set('date_naissance')}
                         erreur={refusMineur(form.date_naissance)} className={inputCls} />
          ), undefined, 'date_naissance')}
          
{field('Situation familiale', (
            <select
              value={form.situation_familiale}
              onChange={(e) => set('situation_familiale')(e.target.value)}
              className={inputCls}
            >
              <option value="">— Non renseignée —</option>
              {SITUATIONS_FAMILIALES.map((sf) => (
                <option key={sf} value={sf}>{sf}</option>
              ))}
            </select>
          ))}
          
{SITUATIONS_AVEC_ENFANTS.includes(form.situation_familiale as SituationFamiliale) &&
            field("Nombre d'enfants", (
              <input
                type="number" min="0" max="30" value={form.nombre_enfants}
                onChange={(e) => set('nombre_enfants')(e.target.value)} className={inputCls}
              />
            ))}

{/* I.R. À L'ARRÊT (Paramètres de paie) : le champ ne se montre pas.
     La valeur reste dans la fiche et s'enregistre telle quelle ; elle
     revient à l'écran dès que l'I.R. est activé. */}
          {tauxSalaire?.ir_actif === true && field('Personnes à charge (I.R.)', (
              <input
                type="number" min="0" max="20" value={form.personnes_a_charge}
                onChange={(e) => set('personnes_a_charge')(e.target.value)} className={inputCls}
              />
            ), 'Conjoint et enfants à charge. Chacun réduit l’I.R. (6 au plus comptent).')}
          
{field('Téléphone', <div>{nouveauTelephone ? (
            /* DIX CHIFFRES, ÉCRITS COMME ON LES LIT (options). La base garde
               sa forme « +212 6 12 34 56 78 » ; seul l'écran change. */
            <div>
              <input
                type="tel" inputMode="numeric"
                value={optTelEspace ? telephoneEspace(form.telephone) : form.telephone}
                onChange={(e) => set('telephone')(optTelEspace ? espacerEnTapant(e.target.value) : e.target.value)}
                className={`${inputCls} ${optTel && refusTelephone(form.telephone) ? (employee ? '!border-amber-400' : '!border-red-400') : ''}`}
                placeholder="06 12 34 56 78"
              />
              {form.telephone.trim() && (optTel ? refusTelephone(form.telephone) : !telephoneMarocain(form.telephone)) && (
                <p className={`mt-1 text-xs ${employee && optTel && telephoneMarocain(form.telephone) ? 'text-amber-700' : 'text-red-600'}`}>
                  {optTel ? refusTelephone(form.telephone) : 'Numéro incomplet : 10 chiffres commençant par 05, 06 ou 07.'}
                  {employee && optTel && telephoneMarocain(form.telephone) && avertSeul}
                </p>
              )}
            </div>
          ) : (
            <div>
              <div className="flex">
                {/* L'indicatif est écrit, pas à taper : il ne change
                    jamais, et le laisser libre produisait « 0612… »,
                    « +212612… » et « 212612… » pour la même ligne. */}
                <span className="inline-flex shrink-0 items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-50 px-2.5 text-sm text-slate-600">
                  +212
                </span>
                <input
                  type="tel"
                  value={form.telephone.replace(/^\+212\s*/, '')}
                  onChange={(e) => set('telephone')(e.target.value)}
                  className={`${inputCls} rounded-l-none`}
                  placeholder="6 12 34 56 78"
                />
              </div>
              {form.telephone.trim() && !telephoneMarocain(form.telephone) && (
                <p className="mt-1 text-xs text-amber-700">
                  Numéro incomplet : six, sept ou cinq, puis huit chiffres.
                </p>
              )}
            </div>
          )}{messagesDoublon('telephone')}</div>, undefined, 'telephone')}
          
{field('Ville', (
            /* UNE VRAIE LISTE, une ville par ligne. La « datalist »
               d'avant ne montrait rien tant qu'on ne tapait pas, et
               plusieurs navigateurs ne l'ouvraient pas du tout : on
               croyait proposer une liste, le champ restait du texte
               libre, et la base reprenait ses « Tanger / tanger /
               TANGER ». */
            <ChoixVille value={form.ville} onChange={set('ville')} className={inputCls} />
          ), undefined, 'ville')}
          
<div className="sm:col-span-2">
            {field('Adresse', (
              <input type="text" value={form.adresse} onChange={(e) => set('adresse')(e.target.value)} className={inputCls} />
            ), undefined, 'adresse')}
          </div>
          
            </>
          )}

          {onglet === 'poste' && (
            <>
{field('Site *', (
            <select value={principalChoisi} onChange={(e) => choisirPrincipal(e.target.value)}
                    className={inputCls}>
              <option value="">— Choisir un site —</option>
              {lieux.map((l) => (
                <option key={l.valeur} value={l.valeur}>{l.nom}</option>
              ))}
            </select>
          ), 'Le lieu, tel qu’il figure dans la liste des sites.', 'site')}

{field('Annexe', (
            <select
              value={form.site_id}
              onChange={(e) => set('site_id')(e.target.value)}
              disabled={!principalChoisi || annexesDuSite.length <= 1}
              className={`${inputCls} disabled:bg-slate-50 disabled:text-slate-500`}
            >
              {annexesDuSite.length === 0 && <option value="">— Choisir d’abord un site —</option>}
              {annexesDuSite.length > 1 && <option value="">— Choisir une annexe —</option>}
              {annexesDuSite.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          ), annexesDuSite.length === 1
            ? 'Ce site n’a pas de subdivision : la personne y est affectée directement.'
            : 'Les annexes de ce site. C’est elle qui porte le pointage.', 'annexe')}
          
{field(employee ? 'Matricule' : 'Matricule (vide = automatique)', (
            <input type="number" value={form.matricule} onChange={(e) => set('matricule')(e.target.value)} className={inputCls} placeholder="automatique" />
          ))}
          
{field('Qualification', (
            <>
              <select value={form.qualification} onChange={(e) => set('qualification')(e.target.value)} className={inputCls}>
                {[...new Set([...QUALIFICATIONS, form.qualification].filter(Boolean))].map((q) => (
                  <option key={q} value={q}>{q}</option>
                ))}
              </select>
              {QUALIFICATIONS_RETIREES.includes(form.qualification) && (
                <p className="mt-1 text-xs text-amber-700">
                  « {form.qualification} » ne dit pas le métier et n’est plus proposé.
                  Choisissez la vraie qualification quand vous passerez par ici — rien
                  n’est bloqué d’ici là.
                </p>
              )}
            </>
          ), undefined, 'qualification')}
          
{field('Jours de travail', (
            <input type="number" min={1} max={31} value={form.jours_travail}
                   onChange={(e) => set('jours_travail')(e.target.value)}
                   className={inputCls} placeholder="celui du site" />
          ), 'Le nombre de jours qu’il doit faire dans le mois. Vide : celui de son '
           + 'site, sinon la base de la société. La paie n’en tient pas encore compte.')}

{field('Département', (
            <input type="text" value={form.departement} onChange={(e) => set('departement')(e.target.value)}
                   className={inputCls} placeholder="ex. NETTOYAGE, SÉCURITÉ" />
          ))}
          
{field("Date d'embauche", (
            <DateInputFr value={form.date_embauche} onChange={set('date_embauche')} className={inputCls} />
          ), undefined, 'date_embauche')}
          
{employee && !ficheSeule && field('Statut', (
            <select
              value={form.statut}
              onChange={(e) => {
                // La date décide de la paie : on la demande au moment du
                // choix, plutôt que de la supposer dans un champ qu'on
                // peut ne pas voir.
                if (e.target.value === 'sorti') setDateSortieADemander(true)
                else setForm((f) => ({ ...f, statut: 'en_poste', date_sortie: '' }))
              }}
              className={inputCls}
            >
              <option value="en_poste">En poste</option>
              <option value="sorti">Sorti</option>
            </select>
          ), form.statut === 'sorti' && form.date_sortie
               ? `Sorti le ${formatDateFr(form.date_sortie)} — cliquez de nouveau sur « Sorti » pour changer la date.`
               : undefined, 'statut')}
          
{/* Plus de jour de repos sur la fiche : il ne tenait pas dans
              la réalité d'un planning. Le repos se pose au pointage,
              sur le jour voulu, avec la lettre R. */}
          {/* Un agent de nuit ne se planifie pas comme une agente du matin. */}
          {field('Horaire', (
            <select value={form.horaire} onChange={(e) => set('horaire')(e.target.value)} className={inputCls}>
              <option value="">Non fixé</option>
              {HORAIRES.map((h) => (
                <option key={h.code} value={h.code}>{h.label}</option>
              ))}
            </select>
          ))}

          
            </>
          )}

          {onglet === 'paie' && (
            <>
{field('Mode de règlement', (
            <select value={form.mode_reglement} onChange={(e) => set('mode_reglement')(e.target.value)} className={inputCls}>
              {[...new Set([...MODES_REGLEMENT, form.mode_reglement].filter(Boolean))].map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          ), undefined, 'mode_reglement')}
          
{/* LE MODE DE PAIEMENT. Réservé à l'administrateur, et le serveur le
     refuse aux autres : changer le mode d'un agent, c'est changer la
     façon dont on le paie. */}
          {field('Mode de paiement', (
            <>
              <select
                value={form.mode_paiement}
                onChange={(e) => set('mode_paiement')(e.target.value)}
                disabled={!estAdmin}
                className={`${inputCls} disabled:bg-slate-100`}
              >
                <option value="mois">Mois — le salaire saisi est le net à payer</option>
                <option value="heure">Heure — taux horaire × heures, plafonnées à 191</option>
              </select>
              {!estAdmin && (
                <span className="mt-1 block text-xs text-slate-500">
                  Seul un administrateur change le mode de paiement.
                </span>
              )}
            </>
          ))}
          
{/* LE BRUT ET LE NET, CÔTE À CÔTE ET LIÉS, dans les deux modes.
     On tape l'un, l'autre se calcule (C.N.S.S., A.M.O., I.R.). Au
     mois, c'est toujours le net qui est versé, comme avant. */}
          <SalaireBrutNet
            mode={form.mode_paiement === 'heure' ? 'heure' : 'mois'}
            valeurs={form}
            onChange={changerSalaire}
            taux={tauxSalaire ? { ...tauxSalaire,
              personnes: Math.max(0, Math.floor(Number(form.personnes_a_charge) || 0)) } : null}
            modifiable={estAdmin}
            inputCls={inputCls}
            champ={field}
          />
          
{/* LES HEURES VIENNENT APRÈS LES DEUX SALAIRES : c'est leur
     rapprochement qui compte, et un champ glissé entre eux les
     séparait d'une ligne. */}
          {form.mode_paiement === 'heure' && field('Nombre d’heures par jour', (
            <ChampDecimal value={form.heures_par_jour} onChange={set('heures_par_jour')}
                          disabled className={`${inputCls} disabled:bg-slate-100`} />
          ))}
          
{/* LA SEULE EXPLICATION QUI RESTE ICI. Les autres ont été
     retirées : celle-ci porte sur un nombre qui n'est pas entier,
     et qu'on écrirait « 5 » sans elle. */}
          {form.mode_paiement === 'heure' && field('Jours par semaine', (
            <ChampDecimal value={form.jours_par_semaine} onChange={set('jours_par_semaine')}
                          disabled className={`${inputCls} disabled:bg-slate-100`} />
          ), 'Fractionnaire : 5,5 pour un samedi en demi-journée. '
           + '8 h × 5,5 × 52 ÷ 12 donne les 191 heures du mois légal.')}
          
{/* BLOC 108 : LE TOTAL D'HEURES DE L'AGENT, SON PLAFOND À LUI (130,
     170, 191…). Il se tape ici, et le brut et le net suivent : à l'heure,
     ils vont ensemble. Son samedi en découle chaque mois. */}
          {form.mode_paiement === 'heure' && field('Total d’heures mensuelles (plafond de l’agent)', (
            <ChampDecimal value={form.heures_mensuelles_agent} onChange={changerPlafond}
                          disabled={!estAdmin} className={`${inputCls} disabled:bg-slate-100`}
                          placeholder="ex. 191" />
          ), aidePlafond)}
          
{form.mode_paiement === 'mois' && field('Heures par jour', (
            <ChampDecimal value={form.heures_par_jour} onChange={set('heures_par_jour')} className={inputCls} placeholder="ex. 8" />
          ))}
          
<div className="sm:col-span-2">
            <SimulateurPaie
              mode={form.mode_paiement === 'heure' ? 'heure' : 'mois'}
              heuresParJour={form.heures_par_jour}
              jours={form.jours_par_semaine || '5,5'}
              companyId={companyId}
              employeeId={employee?.id}
              /* ON RESTE DANS LA FENÊTRE : elle se fermait, et l'on ne
                 voyait jamais le résultat de ce qu'on venait de
                 valider. Les cinq champs se remplissent sous les yeux. */
              onValide={(pose) => {
                setForm((f) => ({
                  ...f,
                  salaire: String(pose.brut),
                  salaire_net: String(pose.net),
                  heures_par_jour: String(pose.nbH),
                  jours_par_semaine: String(pose.nbJ),
                  heures_mensuelles_agent: String(pose.heures),
                }))
                queryClient.invalidateQueries({ queryKey: ['employees'] })
              }}
            />
          </div>
          
{field('Banque', (
            <div>
              <ChoixBanque value={form.banque} onChange={set('banque')} className={inputCls} />
              {optRib && form.banque.trim() && !banqueAccordeAuRib(form.banque, form.rib) && (
                <p className="mt-1 text-xs text-amber-700">
                  D’après son R.I.B., ce compte est à {banqueDuRib(form.rib)}.
                </p>
              )}
            </div>
          ), undefined, 'banque')}
          
<div className="sm:col-span-2">
            {field('RIB', (
              <div>
                <input type="text" value={form.rib} inputMode={optRib ? 'numeric' : undefined}
                       onChange={(e) => {
                         const v = e.target.value
                         // La banque se reconnaît d'après le R.I.B. : posée
                         // d'office quand la fiche n'en a pas encore.
                         const reconnue = optRib ? banqueDuRib(v) : null
                         setForm((f) => ({ ...f, rib: v,
                           ...(reconnue && !f.banque.trim() ? { banque: reconnue } : {}) }))
                       }}
                       className={`${inputCls} ${optRib && refusRib(form.rib) ? (employee ? '!border-amber-400' : '!border-red-400') : ''}`}
                       placeholder="24 chiffres" />
                {optRib && form.rib.trim() && (refusRib(form.rib) ? (
                  <p className={`mt-1 text-xs ${employee ? 'text-amber-700' : 'text-red-600'}`}>{refusRib(form.rib)}{employee && avertSeul}</p>
                ) : banqueDuRib(form.rib) && !(optRibCle && refusCleRib(form.rib)) && (
                  <p className="mt-1 text-xs text-emerald-700">✓ 24 chiffres · {banqueDuRib(form.rib)}</p>
                ))}
                {optRibCle && !refusRib(form.rib) && refusCleRib(form.rib) && (
                  <p data-testid="cle-rib" className={`mt-1 text-xs ${employee ? 'text-amber-700' : 'text-red-600'}`}>
                    {refusCleRib(form.rib)}{employee && avertSeul}
                  </p>
                )}
                {messagesDoublon('rib')}
              </div>
            ), undefined, 'rib')}
          </div>
            </>
          )}
        </div>

        {save.error && (!employee || vue === 'fiche') && (
          <div className="mt-4">
            <ErrorNote>Enregistrement impossible : {save.error.message}</ErrorNote>
          </div>
        )}

        {resume && (
          <div data-testid="resume-changements" className="mt-4 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-sm text-sky-900">
            <p><strong>Ce qui change :</strong> {listeEnFrancais(resume)}.</p>
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setResume(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
                Revenir à la fiche
              </button>
              <button type="button" autoFocus onClick={() => { setResume(null); save.mutate() }}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
                Enregistrer
              </button>
            </div>
          </div>
        )}
        {aReprendre && (
          <ReprendreEmploye
            nom={aReprendre.nom_prenom}
            dateSortie={aReprendre.date_sortie}
            sites={sites ?? []}
            enCours={reprendre.isPending}
            erreur={reprendre.error ? (reprendre.error as Error).message : null}
            onConfirmer={({ date, siteId }) => reprendre.mutate({ id: aReprendre.id, date, siteId })}
            onAnnuler={() => { reprendre.reset(); setAReprendre(null) }}
          />
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          {employee && vue === 'fiche' && !ficheSeule && (
            <SupprimerEmploye employee={employee} onDeleted={onClose} />
          )}
          <button
            onClick={fermer}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
          >
            {employee && vue === 'dossier' ? 'Fermer' : 'Annuler'}
          </button>
          {(!employee || vue === 'fiche') && (
            <button
              onClick={demanderEnregistrement}
              disabled={save.isPending}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {save.isPending ? 'Enregistrement…' : employee ? 'Enregistrer' : 'Ajouter'}
            </button>
          )}
        </div>
      </div>

      {dateSortieADemander && (
        <DemanderDateSortie
          nom={form.nom_prenom || employee?.nom_prenom || 'Cette personne'}
          dateInitiale={form.date_sortie || undefined}
          onConfirmer={(date) => {
            setForm((f) => ({ ...f, statut: 'sorti', date_sortie: date }))
            setDateSortieADemander(false)
          }}
          onAnnuler={() => setDateSortieADemander(false)}
        />
      )}
    </div>
  )
}

interface ApercuSuppression {
  nom_prenom: string
  pointages: number
  photos: number
  contrats: number
  conges: number
  documents: number
  dette_restante: number
  lignes_paie: number
  mois_de_paie: string[]
  supprimable: boolean
}

/**
 * Suppression d'un employé. On montre d'abord exactement ce qui serait
 * effacé : tout est en cascade, donc la décision doit être éclairée.
 * Un employé déjà passé en paie n'est pas supprimable — on le marque « Sorti ».
 */
function SupprimerEmploye({
  employee,
  onDeleted,
}: {
  employee: Employee
  onDeleted: () => void
}) {
  const queryClient = useQueryClient()
  const [ouvert, setOuvert] = useState(false)

  const { data: apercu, isLoading } = useQuery({
    queryKey: ['apercu-suppression', employee.id],
    enabled: ouvert,
    queryFn: async (): Promise<ApercuSuppression> => {
      const { data, error } = await supabase.rpc('apercu_suppression_employe', {
        p_employee_id: employee.id,
      })
      if (error) throw error
      return data as ApercuSuppression
    },
  })

  const supprimer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('supprimer_employe', { p_employee_id: employee.id })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] })
      queryClient.invalidateQueries({ queryKey: ['site-employees'] })
      queryClient.invalidateQueries({ queryKey: ['employe-filtres'] })
      onDeleted()
    },
  })

  if (!ouvert) {
    return (
      <button
        onClick={() => setOuvert(true)}
        className="mr-auto rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
      >
        Supprimer
      </button>
    )
  }

  return (
    <div className="mr-auto w-full rounded-xl border border-red-200 bg-red-50 p-3">
      {isLoading && <p className="text-sm text-red-800">Vérification…</p>}

      {apercu && !apercu.supprimable && (
        <>
          <p className="text-sm font-semibold text-red-900">Suppression impossible</p>
          <p className="mt-1 text-sm text-red-800">
            {apercu.nom_prenom} figure dans {apercu.lignes_paie} bulletin(s) de paie
            {apercu.mois_de_paie.length > 0 && ` (${apercu.mois_de_paie.join(', ')})`}. Le
            supprimer effacerait cet historique de paie. Déclarez plutôt son départ dans
            l'onglet <strong>Sorties</strong> : il quitte les listes sans rien perdre.
          </p>
        </>
      )}

      {apercu && apercu.supprimable && (
        <>
          <p className="text-sm font-semibold text-red-900">
            Supprimer définitivement {apercu.nom_prenom} ?
          </p>
          <p className="mt-1 text-sm text-red-800">Seront effacés en même temps :</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-red-800">
            <li>{apercu.pointages} pointage(s){apercu.photos > 0 && `, dont ${apercu.photos} avec photo`}</li>
            <li>{apercu.contrats} contrat(s)</li>
            <li>{apercu.conges} congé(s)</li>
            <li>{apercu.documents} document(s) signé(s)</li>
            {Number(apercu.dette_restante) > 0 && (
              <li>
                une dette de <strong>{formatDH(apercu.dette_restante)}</strong> encore due
              </li>
            )}
          </ul>
          <p className="mt-2 text-sm text-red-800">
            Si cet employé a réellement travaillé, déclarez plutôt son départ dans l'onglet{' '}
            <strong>Sorties</strong>.
          </p>
        </>
      )}

      {supprimer.error && (
        <div className="mt-2">
          <ErrorNote>{supprimer.error.message}</ErrorNote>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          onClick={() => setOuvert(false)}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
        >
          Annuler
        </button>
        {apercu?.supprimable && (
          <button
            onClick={() => supprimer.mutate()}
            disabled={supprimer.isPending}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {supprimer.isPending ? 'Suppression…' : 'Oui, supprimer définitivement'}
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * La banque : le menu des banques du groupe (liste fixe, lib/banques.ts),
 * et « Autre banque… » pour en écrire une nouvelle. Une orthographe unique
 * par banque, sinon la liste des versements la compte deux fois.
 */
function ChoixBanque({
  value, onChange, className,
}: { value: string; onChange: (v: string) => void; className: string }) {
  const normalisee = normaliserBanque(value)
  const connue = !value || (BANQUES as readonly string[]).includes(normalisee)
  const [autre, setAutre] = useState(!connue)

  if (autre) {
    return (
      <div className="flex gap-2">
        <input
          type="text"
          autoFocus
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className={className}
          placeholder="Nom de la banque"
        />
        <button
          type="button"
          onClick={() => { setAutre(false); onChange('') }}
          className="shrink-0 rounded-lg border border-slate-300 px-2 text-xs text-slate-600 hover:bg-slate-50"
          title="Revenir à la liste"
        >
          Liste
        </button>
      </div>
    )
  }
  return (
    <select
      value={normalisee}
      onChange={(e) => {
        if (e.target.value === '__autre__') { setAutre(true); onChange('') }
        else onChange(e.target.value)
      }}
      className={className}
    >
      <option value="">— Aucune —</option>
      {BANQUES.map((b) => <option key={b} value={b}>{b}</option>)}
      {value && !(BANQUES as readonly string[]).includes(normalisee) && (
        <option value={normalisee}>{normalisee}</option>
      )}
      <option value="__autre__">Autre banque…</option>
    </select>
  )
}

/** RÉSUMÉ AVANT D'ENREGISTRER (liste 8) : le nom de chaque champ, tel qu'on le dit. */
const LIBELLES_CHAMPS: Record<string, string> = {
  site_id: 'site', matricule: 'matricule', nom_prenom: 'nom', cin: 'C.I.N.', cnss: 'C.N.S.S.',
  date_naissance: 'date de naissance', date_embauche: 'date d’embauche', statut: 'statut',
  date_sortie: 'statut', qualification: 'qualification', departement: 'département',
  telephone: 'téléphone', adresse: 'adresse', ville: 'ville', mode_reglement: 'mode de règlement',
  horaire: 'horaire', rib: 'R.I.B.', banque: 'banque', salaire: 'salaire brut',
  heures_par_jour: 'heures par jour', mode_paiement: 'mode de paiement', jours_par_semaine: 'jours par semaine',
  heures_mensuelles_agent: 'plafond d’heures', salaire_net: 'salaire net', salaire_brut_mois: 'brut du mois',
  cin_valide_jusqu_au: 'validité de la C.I.N.', personnes_a_charge: 'personnes à charge',
  jours_travail: 'jours de travail', situation_familiale: 'situation familiale',
  nombre_enfants: 'nombre d’enfants', nom_arabe: 'nom en arabe',
}

/** « R.I.B., téléphone et adresse ». */
function listeEnFrancais(l: string[]): string {
  const t = l.map((x, i) => (i === 0 ? x.charAt(0).toUpperCase() + x.slice(1) : x))
  return t.length <= 1 ? t.join('') : `${t.slice(0, -1).join(', ')} et ${t[t.length - 1]}`
}
