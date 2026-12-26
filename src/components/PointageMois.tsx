import { poigneeDe } from '../lib/poignee'
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { NouvelEmployeModal } from '../pages/validator/EmployesPage'
import {
  useEmployesDesAnnexes, usePointagesDesEmployes, useRemplacementsDuMois,
} from '../lib/queries'
import { JOURS_COURTS, formatDateFr, todayIso } from '../lib/dates'
import type { DayPointage } from '../lib/queries'
import type { Employee, Site } from '../lib/types'
import { MOIS_FR } from '../lib/dates'
import { DayCell, type CellSelection } from './PointageCellule'
import { heuresPlafondAgent } from '../lib/plafondAgent'
import { gardeCouleur, gardeInfo, gardeSymbole } from '../lib/gardes'
import MenuCase, { CHOIX } from './MenuCase'
import CalendrierMois from './CalendrierMois'
import BandeAnnexes from './BandeAnnexes'
import { memeNom } from '../lib/annexeTous'
import { EmptyState, ErrorNote, Spinner } from './ui'
import { useOption } from '../lib/options'
import { CarteSurvol, usePhotosListe } from './PhotosListe'
import { cleRecherche } from '../lib/verifications'
import { usePublierContexte } from '../lib/contexteEcran'
import { abonnerEnvoi, casesEnEchec, lireAttente, viderAttente } from '../lib/envoiCases'
import { useAuth } from '../contexts/AuthContext'
import { NotesSite } from './NotesAgent'
import {
  dansUnChamp, empiler, estCtrlZ, etapesAnnulation, faireGeste, type Geste,
} from '../lib/annulerPointage'

/**
 * LA GRILLE DU MOIS, PLEIN ÉCRAN.
 *
 * On ouvre un site et l'on voit son mois entier : tout le monde, du
 * premier au dernier jour, sur une seule page. Pas de pagination, pas
 * de semaine à tourner — le mois est ce qu'on paie, c'est donc le mois
 * qu'on doit pouvoir lire d'un bout à l'autre.
 *
 * Deux volets restent en place quand on défile : la colonne des noms
 * et la ligne des dates. Sans eux, à la troisième semaine on ne sait
 * plus de qui ni de quel jour il s'agit.
 *
 * On ne pointe pas l'avenir : les jours à venir sont éteints.
 */
/** Un lieu qu'on peut ouvrir : un site principal, ou une annexe seule. */
export interface SiteOuvrable {
  cle: string
  titre: string
  principalId: string | null
  annexes: Site[]
}

/**
 * Ce qu'une ligne a travaillé dans le mois affiché.
 *
 * On compte ce que vaut chaque lettre, comme la paie : une garde
 * double en vaut deux, un repos travaillé aussi, un repos aucune. Le
 * nombre qu'on lit sous le nom est donc celui qu'on retrouvera sur
 * l'état de paie — et non un compte de cases remplies.
 */
/* LES HEURES D'UN AGENT À L'HEURE, comptées comme la paie les compte :
   chaque garde vaut ses heures par jour ; un samedi travaillé vaut les
   heures fixes du samedi quand elles sont réglées dans les Paramètres. */
const CODES_SAMEDI = new Set(['X05', 'X', 'X15', 'XX', 'RT', 'F', 'XF'])
function heuresDuMois(
  jours: Map<string, DayPointage> | undefined,
  parJour: number,
  samediHeures: number | null,
): number {
  if (!jours) return 0
  let h = 0
  for (const p of jours.values()) {
    if (p.status !== 'validated') continue
    const v = gardeInfo(p.type_garde)?.valeur ?? 0
    const samedi = samediHeures != null && p.pointed_on
      && new Date(`${p.pointed_on}T12:00:00`).getDay() === 6
      && CODES_SAMEDI.has(p.type_garde ?? '')
    h += v * (samedi ? samediHeures : parJour)
  }
  return Math.round(h * 100) / 100
}

function joursTravailles(jours: Map<string, DayPointage> | undefined): number {
  if (!jours) return 0
  let total = 0
  for (const p of jours.values()) {
    if (p.status !== 'validated') continue
    total += gardeInfo(p.type_garde)?.valeur ?? 0
  }
  return total
}

/**
 * LA CASE D'OÙ PART LA POIGNÉE.
 *
 * Elle portait toujours une lettre : on tirait pour la recopier. Mais
 * une case VIDE a elle aussi quelque chose à dire — « que toutes
 * celles-là soient vides comme moi ». Effacer trente journées une par
 * une, menu après menu, prenait dix minutes ; c'est le geste qu'on
 * fait quand on s'est trompé de ligne, c'est-à-dire au pire moment.
 *
 * « type » vide signifie donc : VIDER, et non recopier.
 */
interface Source { empId: string; date: string; type: string }
/** Les quatre coins de ce que la poignée a couvert, en indices. */
interface Etendue { l0: number; c0: number; l1: number; c1: number }

/* SEULES LES COLONNES UTILES (option, liste 7) : ce que la grille affiche
   des agents. La fiche complète est relue au moment de l'ouvrir. */
const COLONNES_GRILLE = 'id, company_id, site_id, matricule, nom_prenom, cin, telephone, qualification, '
  + 'photo_path, mode_paiement, heures_par_jour, heures_mensuelles_agent, date_embauche, date_sortie, '
  + 'actif, jour_de_repos, archive_le'

/* Le zoom de la grille (option) : gardé sur cet ordinateur. */
const CLE_ZOOM = 'pointage-zoom-grille'
const ZOOM_MIN = 60
const ZOOM_MAX = 160

export default function PointageMois({
  titre,
  principalId,
  annexes,
  moisInitial,
  ouvrables,
  onChangerSite,
  onClose,
  onOuvrirFiche,
}: {
  /** Ce qu'on a ouvert : le site principal, ou l'annexe esseulée. */
  titre: string
  /** Nul quand on a ouvert une annexe sans site principal. */
  principalId: string | null
  /** Les annexes dont on montre le monde. Une seule, le plus souvent. */
  annexes: Site[]
  /** Le mois ouvert au départ : { annee, mois } avec mois de 1 à 12. */
  moisInitial: { annee: number; mois: number }
  /** Tous les lieux de la société : de quoi passer de l'un à l'autre. */
  ouvrables?: SiteOuvrable[]
  /** Changer de site sans quitter la grille. */
  onChangerSite?: (s: SiteOuvrable) => void
  onClose: () => void
  /** Un clic sur un nom ouvre sa fiche, pour la lire et la corriger. */
  onOuvrirFiche: (employe: Employee) => void
}) {
  // L'annexe mise en avant ; nulle, on voit tout le site principal.
  const [annexeChoisie, setAnnexeChoisie] = useState<string | null>(null)
  // On change de site : la bande d'annexes repart sur « Toutes », sinon
  // la grille s'ouvrirait filtrée sur une annexe d'un autre lieu.
  useEffect(() => { setAnnexeChoisie(null) }, [principalId, annexes[0]?.id])
  // Un nom passé dans l'adresse — on arrive de La Paie, où l'on a cliqué
  // sur quelqu'un : la grille s'ouvre déjà sur lui plutôt que sur les
  // soixante autres.
  const [parametres] = useSearchParams()
  const [recherche, setRecherche] = useState(() => parametres.get('agent') ?? '')
  const [selection, setSelection] = useState<CellSelection | null>(null)
  const [nouvelAgent, setNouvelAgent] = useState(false)
  // ── LA POIGNÉE DE RECOPIE
  //
  // Celle d'Excel, et au même geste : il suffit de POSER LE CURSEUR sur
  // une case déjà remplie — sans cliquer — pour que le petit carré
  // paraisse en bas à droite. On le tire, et la lettre de cette case se
  // recopie sur tout ce qu'on survole : à droite, à gauche, en haut, en
  // bas, et en rectangle si l'on descend en biais. C'est le geste du
  // mois : vingt-six « X » à la file, posés en une fois.
  //
  // Elle naît donc du survol, et non de la dernière saisie : on recopie
  // bien plus souvent une journée déjà posée hier que celle qu'on vient
  // d'écrire.
  const [survol, setSurvol] = useState<Source | null>(null)
  // Pendant le tirage, la source est figée : le curseur s'en va sur les
  // cases d'à côté, et la poignée ne doit pas sauter avec lui.
  const [source, setSource] = useState<Source | null>(null)
  const [etendue, setEtendue] = useState<Etendue | null>(null)
  const [recopie, setRecopie] = useState<{ faits: number; total: number } | null>(null)
  const tirage = useRef(false)
  const [{ annee, mois }, setMois] = useState(moisInitial)
  const qc = useQueryClient()

  /* LE BOUTON ANNULER (option, éteinte par défaut). La pile ne garde
     que les gestes de cette grille, pour ce mois et ce site : changer
     de mois ou de site la vide. */
  const optionAnnuler = useOption('opt_annuler_pointage')
  // LIGNE ET COLONNE SURLIGNÉES, AUJOURD'HUI MARQUÉ, CARTE AU SURVOL (options).
  const optLigneColonne = useOption('opt_ligne_colonne')
  const optAujourdhui = useOption('opt_aujourdhui')
  // Idée 121 de l'assistant : le clic droit sur une case ouvre le même menu, avec « Demander à l'assistant ».
  const optClicDroitCase = useOption('opt_asst_demander_selection')
  const optCarte = useOption('opt_carte_survol')
  const [colSurvol, setColSurvol] = useState<number | null>(null)
  const optTolerante = useOption('opt_recherche_tolerante')
  // ZOOM, SÉLECTION DE PLUSIEURS CASES, CALENDRIER DU MOIS (options).
  const optZoom = useOption('opt_zoom_grille')
  const optSelection = useOption('opt_selection_cases')
  const optCalendrier = useOption('opt_calendrier_mois')
  // LISTES 6 ET 7 (BLOC 135) : chacune éteinte, la grille est celle d'avant.
  const optImpression = useOption('opt_impression_a4')
  const optLigneSeule = useOption('opt_ligne_seule')
  const optCalculs = useOption('opt_calculs_a_part')
  const optAnimations = useOption('opt_animations_coupees')
  const optColonnes = useOption('opt_colonnes_utiles')
  const optReprise = useOption('opt_reprise_coupure')
  const optGroupes = useOption('opt_clics_groupes')
  const { profile } = useAuth()
  // Les cases refusées (rouge) et celles qui attendent internet : relues à chaque envoi.
  const [versionEnvoi, setVersionEnvoi] = useState(0)
  useEffect(() => abonnerEnvoi(() => setVersionEnvoi((v) => v + 1)), [])
  const enAttente = useMemo(() => (optReprise && profile ? lireAttente(profile.user_id).length : 0),
    [optReprise, profile, versionEnvoi])
  // REPRISE APRÈS COUPURE (option) : au retour d'internet, la file part toute seule.
  useEffect(() => {
    if (!optReprise || !profile) return
    const partir = () => { void viderAttente(qc, profile.user_id, optGroupes) }
    partir()
    window.addEventListener('online', partir)
    return () => window.removeEventListener('online', partir)
  }, [optReprise, optGroupes, profile, qc])
  const grille = useRef<HTMLDivElement>(null)
  const cumulRoue = useRef(0)
  const [zoom, setZoom] = useState(() =>
    Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number(localStorage.getItem(CLE_ZOOM)) || 100)))
  // La dernière case cliquée, et le bloc que Maj + clic a tendu depuis elle.
  const [ancreSel, setAncreSel] = useState<{ l: number; c: number } | null>(null)
  const [bloc, setBloc] = useState<Etendue | null>(null)
  const [pile, setPile] = useState<Geste[]>([])
  const [annulation, setAnnulation] = useState<string | null>(null)
  const [enAnnulation, setEnAnnulation] = useState(false)
  const pileVide = `${annee}-${mois}-${principalId ?? ''}-${annexes[0]?.id ?? ''}`
  const [clePile, setClePile] = useState(pileVide)
  if (clePile !== pileVide) { setClePile(pileVide); setPile([]); setAnnulation(null) }
  // Les lignes changent (mois, site, recherche, annexe) : la sélection ne vaut plus.
  const cleSel = `${pileVide}|${recherche}|${annexeChoisie ?? ''}`
  const [cleBloc, setCleBloc] = useState(cleSel)
  if (cleBloc !== cleSel) { setCleBloc(cleSel); setBloc(null); setAncreSel(null) }
  const noterGeste = (g: Geste | null) => {
    if (!optionAnnuler) return
    setPile((p) => empiler(p, g))
    setAnnulation(null)
  }

  // On ne va pas pointer un mois qui n'a pas commencé.
  const maintenant = new Date()
  const moisCourant = { annee: maintenant.getFullYear(), mois: maintenant.getMonth() + 1 }
  const auMoisCourant = annee === moisCourant.annee && mois === moisCourant.mois
  const decalerMois = (pas: number) => setMois(({ annee: a, mois: m }) => {
    const d = new Date(a, m - 1 + pas, 1)
    return { annee: d.getFullYear(), mois: d.getMonth() + 1 }
  })

  const premier = `${annee}-${String(mois).padStart(2, '0')}-01`
  const dernier = useMemo(() => {
    const d = new Date(annee, mois, 0)
    return `${annee}-${String(mois).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }, [annee, mois])

  /* LES JOURS FÉRIÉS. Ils ne MARQUENT rien : pas de « F », aucun effet
     sur le pointage ni sur la paie. La case est seulement cerclée, et
     le nom paraît au survol — comme le liseré du remplacement. Poser
     la lettre serait décider à la place du bureau. */
  const feries = useQuery({
    queryKey: ['feries-du-mois', annee, mois],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('feries_du_mois',
        { p_annee: annee, p_mois: mois })
      if (error) throw error
      const par: Record<string, string> = {}
      for (const f of (data ?? []) as { jour: string; nom: string }[]) {
        par[String(f.jour).slice(0, 10)] = f.nom
      }
      return par
    },
  })
  const ferieDe = (d: string) => feries.data?.[d]

  /* Le plafond vient des paramètres, pas du code : « 191 » est une loi
     (2 288 heures ÷ 12), et les lois changent. */
  const plafond = useQuery({
    queryKey: ['parametres-paie', annexes[0]?.company_id, 'pointage'],
    enabled: Boolean(annexes[0]?.company_id),
    queryFn: async () => {
      const { data, error } = await supabase.from('parametres_paie')
        .select('*').eq('company_id', annexes[0]!.company_id).maybeSingle()
      if (error) throw error
      const d = (data ?? {}) as { plafond_heures?: number | null;
        samedi_actif?: boolean | null; samedi_heures?: number | null }
      return {
        plafond: Number(d.plafond_heures ?? 191),
        samedi: d.samedi_actif && Number(d.samedi_heures) > 0 ? Number(d.samedi_heures) : null,
      }
    },
  })
  const plafondHeures = plafond.data?.plafond ?? 191
  const samediHeures = plafond.data?.samedi ?? null

  const jours = useMemo(() => {
    const n = new Date(annee, mois, 0).getDate()
    return Array.from({ length: n }, (_, i) =>
      `${annee}-${String(mois).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`)
  }, [annee, mois])

  // Ce que la poignée a couvert, remis à l'endroit : on tire aussi bien
  // vers le haut et vers la gauche, et les bornes arrivent alors à
  // l'envers.
  const dansZone = (z: Etendue | null, l: number, c: number) => {
    if (!z) return false
    return l >= Math.min(z.l0, z.l1) && l <= Math.max(z.l0, z.l1)
      && c >= Math.min(z.c0, z.c1) && c <= Math.max(z.c0, z.c1)
  }

  // Le mois affiché décide de qui doit y figurer : quelqu'un parti
  // depuis reste sur le mois qu'il a travaillé.
  // Les annexes du site, reprises de la liste FRAÎCHE quand on l'a :
  // rattacher une annexe pendant que la grille est ouverte doit la
  // faire apparaître sous la grille, et non au prochain démarrage.
  const annexesVues = useMemo(() => {
    const aJour = ouvrables?.find(
      (o) => (principalId && o.principalId === principalId)
        || (!principalId && o.annexes[0]?.id === annexes[0]?.id),
    )
    return aJour?.annexes ?? annexes
  }, [ouvrables, principalId, annexes])
  // ANNEXE « TOUS » (option) : celle qui porte le nom du site principal.
  const optTous = useOption('opt_annexe_tous')
  const nomPrincipal = principalId
    ? ouvrables?.find((o) => o.principalId === principalId)?.titre ?? titre : null
  const tousId = optTous && nomPrincipal
    ? annexesVues.find((a) => memeNom(a.name, nomPrincipal))?.id ?? null : null

  // L'assistant sait quel site et quel mois la grille montre (« ici », « ce mois »).
  const annexeVue = annexeChoisie ? annexesVues.find((a) => a.id === annexeChoisie) : undefined
  usePublierContexte({
    sites: (annexeVue ? [annexeVue] : annexesVues).map((a) => ({ id: a.id, nom: a.name })),
    titreSite: annexeVue?.name ?? titre, annee, mois,
  })

  const idsAnnexes = annexesVues.map((a) => a.id)
  const optNotesGrille = useOption('opt_notes_grille')
  const employes = useEmployesDesAnnexes(idsAnnexes, true, {
    depuis: premier, jusquAu: jours[jours.length - 1],
    colonnes: optColonnes ? COLONNES_GRILLE : undefined,
  })
  // Les journées se cherchent par AGENT : un agent déplacé d'une annexe
  // à l'autre garde ses journées passées sous l'ancien site, et les
  // chercher par site les faisait disparaître de la grille.
  const idsEmployes = useMemo(
    () => (employes.data ?? []).map((e) => e.id).sort(),
    [employes.data],
  )
  const pointages = usePointagesDesEmployes(
    idsEmployes, premier, dernier, idsEmployes.length > 0,
  )
  // Qui a été couvert, quel jour, et par qui.
  const remplacements = useRemplacementsDuMois(premier, dernier, true)

  // Les automatisations proposées par le bouton « + », et qui en a une.
  const raccourcis = useQuery({
    queryKey: ['automatisations', 'raccourcis'],
    // Une automatisation créée à l'instant dans Paramètres doit paraître
    // au clic suivant sur « + », sans recharger la page.
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('automatisations').select('id, nom, jours_repos, lettre_travail')
        .eq('actif', true).order('cree_le')
      if (error) throw error
      return data as { id: string; nom: string; jours_repos: number[] }[]
    },
  })

  // Clé propre : l'onglet « Agents automatisés » range une LISTE sous
  // ['agents-automatises', 'liste'] ; ici c'est une Map. Même clé = l'un
  // lit la forme de l'autre (« .filter is not a function »).
  const programmes = useQuery({
    queryKey: ['agents-automatises', 'carte'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('agents_automatises')
      if (error) throw error
      const m = new Map<string, { automatisation: string; actif: boolean }>()
      for (const a of (data ?? []) as {
        employee_id: string; automatisation: string; actif: boolean
      }[]) m.set(a.employee_id, { automatisation: a.automatisation, actif: a.actif })
      return m
    },
  })

  /**
   * LE RATTRAPAGE. Les journées d'un agent programmé s'écrivent le jour
   * venu, par la tâche du serveur. Si elle n'a pas tourné — personne
   * n'a rien ouvert de la semaine, ou le cron n'est pas posé — on
   * rattrape en ouvrant la grille. Poser deux fois ne double rien.
   */
  const [rattrape, setRattrape] = useState(false)
  useEffect(() => {
    if (rattrape || !annexes[0]?.company_id) return
    setRattrape(true)
    void supabase
      .rpc('appliquer_automatisations', { p_company: annexes[0].company_id })
      .then(({ data }) => {
        if (Number(data ?? 0) > 0) {
          qc.invalidateQueries({ queryKey: ['pointages-des-annexes'] })
        }
      })
  }, [rattrape, annexes, qc])

  const [menuPlus, setMenuPlus] = useState<
    { employe: Employee; x: number; y: number } | null
  >(null)

  const today = todayIso()
  // CALCULS LOURDS À PART (option) : la recherche filtre en différé, la frappe ne fige plus.
  const rechercheDifferee = useDeferredValue(recherche)
  const q = (optCalculs ? rechercheDifferee : recherche).trim().toLowerCase()
  const surLAnnexe = (employes.data ?? []).filter(
    (e) => !annexeChoisie || e.site_id === annexeChoisie,
  )
  const lignes = surLAnnexe.filter(
    (e) => !q
      || e.nom_prenom.toLowerCase().includes(q)
      || String(e.matricule ?? '').includes(q)
      // RECHERCHE TOLÉRANTE (option) : accents, lettres doublées, ordre des mots.
      || (optTolerante && cleRecherche(q).split(' ').filter(Boolean)
            .every((m) => cleRecherche(e.nom_prenom).includes(m))),
  )
  const { data: photosGrille } = usePhotosListe(lignes.map((e) => e.photo_path), optCarte)

  /**
   * CE QUE LA POIGNÉE POSE, ET CE QU'ELLE REFUSE DE POSER.
   *
   * Les mêmes interdits qu'au clic, cellule par cellule : on ne pointe
   * pas un jour à venir, ni un jour postérieur au départ de quelqu'un,
   * ni quelqu'un qui n'était pas encore embauché. Une case refusée est
   * sautée en silence — tirer sur trente jours ne doit pas s'arrêter au
   * premier dimanche hors sujet.
   *
   * L'écriture est séquentielle : la base pose une journée à la fois, et
   * trente appels en parallèle sur le même agent finiraient par se
   * marcher dessus.
   *
   * La sélection de plusieurs cases (option) passe par ici aussi : même
   * règle, même arrêt au premier refus, même geste à annuler. « depart »
   * est la case d'où part la poignée ; « demander » fait confirmer.
   * Rend faux si l'on a renoncé.
   */
  const appliquerBloc = async (
    zone: Etendue, type: string, depart?: { empId: string; date: string }, demander = false,
  ): Promise<boolean> => {
    const l0 = Math.min(zone.l0, zone.l1); const l1 = Math.max(zone.l0, zone.l1)
    const c0 = Math.min(zone.c0, zone.c1); const c1 = Math.max(zone.c0, zone.c1)

    /* VIDER OU RECOPIER : le même geste, le résultat inverse. On ne
       vide que ce qui porte quelque chose, et jamais une journée
       verrouillée — la base refuserait, mais autant ne pas la
       déranger trente fois pour rien. */
    const vider = type === ''
    const aFaire: { employee_id: string; date: string; pointageId?: string }[] = []
    for (let l = l0; l <= l1; l++) {
      const emp = lignes[l]
      if (!emp) continue
      for (let c = c0; c <= c1; c++) {
        const d = jours[c]
        if (!d) continue
        if (emp.id === depart?.empId && d === depart.date) continue  // la case de départ
        if (d > today) continue                               // pas l'avenir
        if (emp.date_sortie && d > emp.date_sortie) continue  // plus là
        if (emp.date_embauche && d < emp.date_embauche) continue // pas encore là
        if (vider) {
          // Rien à effacer dans une case déjà vide.
          const pt = pointages.data?.get(emp.id)?.get(d)
          if (!pt?.id) continue
          aFaire.push({ employee_id: emp.id, date: d, pointageId: pt.id })
        } else {
          aFaire.push({ employee_id: emp.id, date: d })
        }
      }
    }
    if (aFaire.length === 0) {
      if (demander) alert('Aucune case à changer dans la sélection.')
      return true
    }
    if (demander && aFaire.length > 1 && !window.confirm(vider
      ? `Effacer ${aFaire.length} cases ?`
      : `Poser « ${type} » sur ${aFaire.length} cases ?`)) return false

    setRecopie({ faits: 0, total: aFaire.length })
    let faits = 0
    // Ce que chaque case portait avant le tirage, pour pouvoir le défaire.
    const avants = aFaire.map((c) => pointages.data?.get(c.employee_id)?.get(c.date) ?? null)
    for (const cible of aFaire) {
      const { error } = vider
        ? await supabase.rpc('supprimer_pointage', { p_pointage_id: cible.pointageId })
        : await supabase.rpc('marquer_present', {
            p_employee_id: cible.employee_id, p_date: cible.date, p_type: type,
          })
      // Un refus de la base — mois clôturé, droit manquant — arrête
      // tout : insister trente fois donnerait trente fois la même
      // erreur. Ce qui est déjà posé reste posé.
      if (error) { setRecopie(null); alert(error.message); break }
      faits += 1
      setRecopie({ faits, total: aFaire.length })
    }
    setRecopie(null)
    // Tout le tirage s'annule d'un seul coup — seulement ce qui a été posé.
    noterGeste(faireGeste(aFaire.slice(0, faits).map((c, i) => ({
      employee_id: c.employee_id, date: c.date, avant: avants[i],
      apres: vider ? null : type,
    }))))
    void qc.invalidateQueries({ queryKey: ['pointages-des-annexes'] })
    void qc.invalidateQueries({ queryKey: ['periode-du-mois'] })
    return true
  }

  /** Remplir le bloc sélectionné (type vide : l’effacer), puis le lâcher. */
  const remplirBloc = async (type: string) => {
    if (bloc && await appliquerBloc(bloc, type, undefined, true)) setBloc(null)
  }

  /**
   * DÉFAIRE LE DERNIER GESTE. Chaque case reprend sa lettre d'avant
   * (ou redevient vide), par les mêmes fonctions qu'un clic : un mois
   * clôturé refuse, et l'on s'arrête là sans rien forcer. Chaque case
   * remise est notée au journal.
   */
  const annulerDernier = async () => {
    if (!optionAnnuler || enAnnulation || recopie) return
    const g = pile[pile.length - 1]
    if (!g) return
    setEnAnnulation(true)
    setAnnulation(null)
    const etapes = etapesAnnulation(g)
    let faites = 0
    let erreur: string | null = null
    for (const e of etapes) {
      let r: { error: { message: string } | null }
      if (e.remettre === null) {
        // La case redevient vide : on retrouve la journée posée par le geste.
        const { data, error } = await supabase.from('pointages')
          .select('id, status').eq('employee_id', e.employee_id).eq('pointed_on', e.date)
        if (error) { erreur = error.message; break }
        const vivante = ((data ?? []) as { id: string; status: string }[])
          .find((x) => x.status !== 'refused')
        r = vivante
          ? await supabase.rpc('supprimer_pointage', { p_pointage_id: vivante.id })
          : { error: null }
      } else {
        r = await supabase.rpc('marquer_present', {
          p_employee_id: e.employee_id, p_date: e.date, p_type: e.remettre,
        })
      }
      if (r.error) { erreur = r.error.message; break }
      await supabase.rpc('noter_annulation_pointage', {
        p_employee: e.employee_id, p_jour: e.date, p_avant: e.etait, p_apres: e.remettre,
      })
      faites += 1
    }
    // Ce qui n'a pas pu être défait reste dans la pile.
    setPile((p) => {
      const reste = p.slice(0, -1)
      if (faites === etapes.length) return reste
      const restantes = g.cases.slice(0, g.cases.length - faites)
      return [...reste, { cases: restantes, ignorees: g.ignorees }]
    })
    if (erreur) {
      setAnnulation(`Annulation impossible : ${erreur}`)
    } else if (g.ignorees > 0) {
      setAnnulation(`${g.ignorees} case(s) en attente ou en congé n’ont pas été touchées.`)
    }
    setEnAnnulation(false)
    void qc.invalidateQueries({ queryKey: ['pointages-des-annexes'] })
    void qc.invalidateQueries({ queryKey: ['site-week-pointages'] })
    void qc.invalidateQueries({ queryKey: ['site-pointages'] })
    void qc.invalidateQueries({ queryKey: ['periode-du-mois'] })
  }

  /* Ctrl+Z (Cmd+Z sur Mac) défait le dernier geste — sauf dans un
     champ, où il défait la frappe comme partout ailleurs. */
  const annulerRef = useRef(annulerDernier)
  annulerRef.current = annulerDernier
  useEffect(() => {
    if (!optionAnnuler) return
    const touche = (e: KeyboardEvent) => {
      if (!estCtrlZ(e) || dansUnChamp(e.target)) return
      e.preventDefault()
      void annulerRef.current()
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [optionAnnuler])

  // On relâche la souris n'importe où : le tirage s'arrête là, même si
  // la main a quitté le tableau.
  useEffect(() => {
    if (!source) return
    const relache = () => {
      if (!tirage.current) return
      tirage.current = false
      const zone = etendue
      const depart = source
      setEtendue(null)
      setSource(null)
      if (zone && depart) void appliquerBloc(zone, depart.type, depart)
    }
    window.addEventListener('mouseup', relache)
    return () => window.removeEventListener('mouseup', relache)
  })

  /* ZOOM DE LA GRILLE (option) : Ctrl + molette agrandit la grille
     seule, pas la page. Il faut un écouteur non passif pour retenir
     le zoom du navigateur. */
  useEffect(() => {
    const el = grille.current
    if (!optZoom || !el) return
    const roue = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      // Une molette donne ~100 par cran, un pavé tactile des miettes : on cumule.
      cumulRoue.current += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY
      if (Math.abs(cumulRoue.current) < 50) return
      const pas = cumulRoue.current < 0 ? 10 : -10
      cumulRoue.current = 0
      setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z + pas)))
    }
    el.addEventListener('wheel', roue, { passive: false })
    return () => el.removeEventListener('wheel', roue)
  }, [optZoom])
  useEffect(() => {
    if (optZoom) localStorage.setItem(CLE_ZOOM, String(zoom))
  }, [optZoom, zoom])

  // Échap lâche la sélection.
  useEffect(() => {
    if (!bloc) return
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') setBloc(null) }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [bloc])

  /** Ce qu'on lit sous le nom : ses journées, ou ses heures pour un agent à l'heure. */
  const texteTotal = (emp: Employee, empDays: Map<string, DayPointage> | undefined): string => {
      const j = joursTravailles(empDays)
      /* POUR UN AGENT À L'HEURE, ce sont ses HEURES
         qui font sa paie, pas ses journées : c'est
         donc elles qu'on lit sous son nom. Et
         jamais au-delà du plafond, pour qu'on ne
         croie pas les heures supplémentaires
         comptées. */
      if (emp.mode_paiement === 'heure') {
        const parJour = Number(emp.heures_par_jour ?? 8)
        /* Le plafond de l'agent : son total d'heures
           mensuelles, jamais au-dessus du plafond
           légal. Au-delà, ce sont des heures
           supplémentaires, majorées à la paie. */
        const propre = Number((emp as { heures_mensuelles_agent?: number | null })
          .heures_mensuelles_agent ?? 0)
        /* BLOC 109 : avec son propre plafond, un mois
           pointé en entier (repos marqués R) tombe
           pile dessus ; XX, RT et XF ajoutent des
           heures sup. Sans, la règle d'avant. */
        const fr = (n: number) => n.toLocaleString('fr-FR',
          { maximumFractionDigits: 2 })
        const agent = propre > 0 && empDays
          ? heuresPlafondAgent(empDays.values(), {
              plafond: propre, plafondLegal: plafondHeures,
              heuresParJour: parJour, annee, mois,
              embauche: emp.date_embauche, sortie: emp.date_sortie })
          : null
        if (agent) {
          return `${fr(agent.normales)} h / ${fr(agent.plafond)} h`
            + (agent.sup > 0 ? ` + ${fr(agent.sup)} h sup.` : '')
        }
        const h = heuresDuMois(empDays, parJour, samediHeures)
        const cap = propre > 0 ? Math.min(propre, plafondHeures) : plafondHeures
        return h > cap
          ? `${fr(cap)} h + ${fr(Math.round((h - cap) * 100) / 100)} h sup.`
          : `${fr(h)} h`
      }
      return `${j} jour${j > 1 ? 's' : ''} travaillé${j > 1 ? 's' : ''}`

  }
  // CALCULS LOURDS À PART (option) : les totaux une fois par changement des données, pas à chaque rendu.
  const totaux = useMemo(() => optCalculs
    ? new Map((employes.data ?? []).map((e) => [e.id, texteTotal(e, pointages.data?.get(e.id))]))
    : null,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [optCalculs, employes.data, pointages.data, plafondHeures, samediHeures, annee, mois])

  /* COLONNES UTILES (option) : la grille n'a qu'une partie de la fiche ;
     on relit la fiche entière avant de l'ouvrir, pour ne rien effacer. */
  const ouvrirFiche = async (emp: Employee) => {
    if (!optColonnes) { onOuvrirFiche(emp); return }
    const { data, error } = await supabase.from('employees').select('*').eq('id', emp.id).maybeSingle()
    if (error || !data) { alert(`Fiche illisible : ${error?.message ?? 'introuvable'}`); return }
    onOuvrirFiche(data as Employee)
  }
  const ouvrirFicheRef = useRef(ouvrirFiche)
  ouvrirFicheRef.current = ouvrirFiche

  /* SEULE LA LIGNE CHANGÉE SE REDESSINE (option) : une ligne dont rien n'a
     changé garde l'élément déjà dessiné, et React passe dessus sans rien refaire. */
  const cacheLignes = useRef(new Map<string, { deps: unknown[]; el: ReactElement }>())
  const ligneGardee = (id: string, deps: unknown[], dessiner: () => ReactElement): ReactElement => {
    if (!optLigneSeule) return dessiner()
    const c = cacheLignes.current.get(id)
    if (c && c.deps.length === deps.length && c.deps.every((d, i) => Object.is(d, deps[i]))) return c.el
    const el = dessiner()
    cacheLignes.current.set(id, { deps, el })
    return el
  }
  const touche = (z: Etendue | null, l: number) =>
    z && l >= Math.min(z.l0, z.l1) && l <= Math.max(z.l0, z.l1) ? `${z.l0},${z.c0},${z.l1},${z.c1}` : null

  /* IMPRESSION A4 AUTOMATIQUE (option) : la grille réduite à la largeur d'une
     page A4 en paysage (277 mm utiles, soit ~1 040 points à l'écran). */
  const imprimer = () => {
    const table = grille.current?.querySelector('table')
    const largeur = table?.scrollWidth ?? 1040
    document.documentElement.style.setProperty('--zoom-impression', String(Math.min(1, 1040 / largeur)))
    const style = document.createElement('style')
    style.textContent = '@media print { @page { size: A4 landscape; margin: 10mm; } '
      + '.grille-imprimable table { zoom: var(--zoom-impression); } }'
    document.head.appendChild(style)
    document.body.classList.add('impression-grille')
    const fini = () => {
      document.body.classList.remove('impression-grille')
      style.remove()
      window.removeEventListener('afterprint', fini)
    }
    window.addEventListener('afterprint', fini)
    window.print()
  }

  const enChargement = employes.isLoading || pointages.isLoading
  const erreur = employes.error ?? pointages.error

  return (
    <div className={`fixed inset-0 z-50 flex flex-col bg-slate-50 ${optImpression ? 'grille-imprimable' : ''}`}>
      {/* Le titre imprimé (option « Impression A4 ») : le site et le mois, en tête de page. */}
      {optImpression && (
        <p className="hidden px-1 pb-2 text-sm font-semibold text-slate-900 print:block">
          {titre} · {MOIS_FR[mois - 1]} {annee} · {lignes.length} employé(s)
        </p>
      )}
      {/* ── La barre : où l'on est, qui l'on cherche, comment on sort ── */}
      <header className="pas-a-l-impression flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold text-slate-900">{titre}</h1>
          <p className="text-xs text-slate-500">
            {lignes.length} employé(s)
            {lignes.length !== (employes.data ?? []).length
              && ` sur ${(employes.data ?? []).length}`}
          </p>
        </div>
        {/* NOTES DU SITE DANS LA GRILLE (liste 8, idée 545). */}
        {optNotesGrille && <NotesSite titre={titre} agents={(employes.data ?? []).map((e) => e.id)} />}

        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={() => decalerMois(-1)}
            aria-label="Mois précédent"
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
          >
            ‹
          </button>
          {optCalendrier ? (
            <CalendrierMois
              annee={annee}
              mois={mois}
              max={moisCourant}
              onChange={(a, m) => setMois({ annee: a, mois: m })}
              className="min-w-36 rounded-lg px-2 py-1.5 text-center text-sm font-medium text-slate-700 hover:bg-slate-50"
            />
          ) : (
          <span className="min-w-36 text-center text-sm font-medium text-slate-700">
            {MOIS_FR[mois - 1]} {annee}
          </span>
          )}
          <button
            onClick={() => decalerMois(1)}
            disabled={auMoisCourant}
            aria-label="Mois suivant"
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          >
            ›
          </button>
        </div>

        {optZoom && zoom !== 100 && (
          <span data-testid="zoom-grille" className="shrink-0 text-xs text-slate-500">
            Zoom {zoom} % ·{' '}
            <button onClick={() => setZoom(100)} className="underline hover:text-slate-700">
              Réinitialiser
            </button>
          </span>
        )}

        {ouvrables && ouvrables.length > 1 && onChangerSite && (
          <SelecteurSite
            ouvrables={ouvrables}
            titre={titre}
            onChoisir={onChangerSite}
          />
        )}

        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Chercher un agent…"
          className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm sm:w-64"
        />

        {/* Quelqu'un arrive en cours de mois : on le crée d'ici, déjà
            posé sur l'annexe ouverte, sans quitter la grille. */}
        <button
          onClick={() => setNouvelAgent(true)}
          title="Créer un agent sur cette annexe et le pointer tout de suite"
          className="shrink-0 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
        >
          + Agent
        </button>

        {optionAnnuler && (
          <button
            onClick={() => void annulerDernier()}
            disabled={pile.length === 0 || enAnnulation || Boolean(recopie)}
            title="Défaire le dernier pointage (Ctrl+Z)"
            className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {enAnnulation ? 'Annulation…' : `↶ Annuler${pile.length > 0 ? ` (${pile.length})` : ''}`}
          </button>
        )}

        {optImpression && (
          <button
            onClick={imprimer}
            disabled={enChargement || lignes.length === 0}
            title="Imprimer la grille sur une page A4 en paysage"
            className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            Imprimer
          </button>
        )}

        <button
          onClick={onClose}
          className="shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Fermer
        </button>
      </header>
      {enAttente > 0 && (
        <div data-testid="cases-en-attente" className="pas-a-l-impression flex shrink-0 items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
          {enAttente} case(s) changée(s) sans internet attendent sur ce poste : elles partiront
          toutes seules au retour de la connexion.
        </div>
      )}
      {annulation && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          <span>{annulation}</span>
          <button onClick={() => setAnnulation(null)} className="text-xs font-medium underline">
            Fermer
          </button>
        </div>
      )}

      {/* ── La grille ──────────────────────────────────────────────── */}
      <div
        ref={grille}
        className={`grille-defilante min-h-0 flex-1 overflow-auto ${
          optAnimations && lignes.length > 200 ? 'sans-animations' : ''}`}
        onMouseLeave={() => { if (!tirage.current) setSurvol(null) }}
      >
        {enChargement && <Spinner label="Chargement du mois…" />}
        {erreur && (
          <div className="p-4">
            <ErrorNote>Erreur : {erreur.message}</ErrorNote>
          </div>
        )}
        {!enChargement && !erreur && lignes.length === 0 && (
          <EmptyState>
            {q ? 'Personne de ce nom sur ce site.' : 'Aucun employé affecté à ce site.'}
          </EmptyState>
        )}

        {/* LIGNE SEULE (option) : la colonne survolée se colore par une règle de
            style, sans redessiner les 260 lignes à chaque mouvement de souris. */}
        {optLigneColonne && optLigneSeule && colSurvol != null && (
          <style>{`[data-grille] td[data-j="${colSurvol}"]:not(.bg-emerald-100):not(.bg-sky-200){background-color:#f0f9ff}`}</style>
        )}
        {!enChargement && !erreur && lignes.length > 0 && (
          <table data-grille="" className="border-separate border-spacing-0 text-sm"
                 style={optZoom && zoom !== 100 ? { zoom: zoom / 100 } : undefined}
                 onMouseLeave={() => setColSurvol(null)}>
            <thead>
              <tr>
                {/* Le coin : il couvre les deux volets, donc il passe
                    devant l'un et l'autre. */}
                <th className="sticky top-0 left-0 z-30 min-w-56 border-r border-b border-slate-200 bg-white px-4 py-2 text-left text-xs font-medium text-slate-500">
                  Employé
                </th>
                {/* La colonne du « + » : les raccourcis de la ligne. */}
                <th className="sticky top-0 z-20 w-8 border-b border-slate-200 bg-white" />
                {jours.map((d, iJour) => {
                  const jourSemaine = JOURS_COURTS[(new Date(d + 'T12:00:00').getDay() + 6) % 7]
                  const futur = d > today
                  const estAujourdhui = optAujourdhui && d === today
                  return (
                    <th
                      key={d}
                      title={estAujourdhui ? 'Aujourd’hui' : ferieDe(d)}
                      className={`sticky top-0 z-20 w-10 border-b border-slate-200 px-1 py-2 text-center text-[11px] font-medium ${
                        optLigneColonne && colSurvol === iJour ? 'bg-sky-100' : 'bg-white'
                      } ${
                        ferieDe(d) ? 'text-violet-700' : d === today
                          ? 'text-emerald-600'
                          : futur ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {estAujourdhui ? (
                        <span className="mx-auto flex w-7 flex-col items-center rounded-md bg-emerald-600 py-0.5 font-semibold leading-tight text-white shadow-sm">
                          {jourSemaine.slice(0, 1)}
                          <span>{d.slice(8, 10)}</span>
                        </span>
                      ) : (<>
                      {jourSemaine.slice(0, 1)}
                      <br />
                      {d.slice(8, 10)}
                      </>)}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {lignes.map((emp, iLigne) => {
                const empDays = pointages.data?.get(emp.id)
                const survolIci = survol?.empId === emp.id ? `${survol.date}|${survol.type}` : null
                const sourceIci = source?.empId === emp.id ? `${source.date}|${source.type}` : null
                return ligneGardee(emp.id, [
                  emp, empDays, iLigne, survolIci, sourceIci, touche(etendue, iLigne),
                  optSelection ? touche(bloc, iLigne) : null, optLigneColonne && !optLigneSeule ? colSurvol : null,
                  ancreSel, emp.photo_path ? photosGrille?.get(emp.photo_path) : null,
                  remplacements.data?.get(emp.id), programmes.data?.get(emp.id), feries.data, jours, today,
                  totaux?.get(emp.id), plafondHeures, samediHeures, annexesVues, optLigneColonne,
                  optAujourdhui, optClicDroitCase, optCarte, optSelection, versionEnvoi,
                ], () => (
                  <tr key={emp.id} className="group">
                    <th className={`sticky left-0 z-10 min-w-56 border-r border-b border-slate-100 bg-white px-4 py-1.5 text-left font-normal ${
                      optLigneColonne ? 'group-hover:bg-sky-100' : 'group-hover:bg-slate-50'}`}>
                      <button
                        onClick={() => void ouvrirFicheRef.current(emp)}
                        title="Ouvrir sa fiche"
                        className="block w-full truncate text-left"
                      >
                        <span className="block truncate text-sm font-medium text-slate-900 underline-offset-2 hover:underline">
                          <CarteSurvol actif={optCarte} infos={{
                            nom: emp.nom_prenom, cin: emp.cin, telephone: emp.telephone,
                            qualification: emp.qualification,
                            site: annexesVues.find((a) => a.id === emp.site_id)?.name ?? null,
                            photo: emp.photo_path ? photosGrille?.get(emp.photo_path) ?? null : null,
                          }}>{emp.nom_prenom}</CarteSurvol>
                        </span>
                        {/* Ce qu'on regarde en pointant, ce n'est pas son
                            matricule : c'est où il en est de son mois. */}
                        <span className="block truncate text-xs text-slate-400">
                          {totaux?.get(emp.id) ?? texteTotal(emp, empDays)}
                          {emp.qualification ? ` · ${emp.qualification}` : ''}
                        </span>
                      </button>
                    </th>
                    {/* Le « + » : les raccourcis, au curseur. Un point
                        vert dit que la ligne se remplit toute seule. */}
                    <td className={`border-b border-slate-100 px-0.5 py-1 text-center ${
                      optLigneColonne ? 'group-hover:bg-sky-50' : 'group-hover:bg-slate-50'}`}>
                      <button
                        onClick={(ev) => {
                          // On relit la liste à chaque ouverture : elle
                          // a pu changer depuis le dernier clic.
                          void raccourcis.refetch()
                          void programmes.refetch()
                          setMenuPlus({ employe: emp, x: ev.clientX, y: ev.clientY })
                        }}
                        title={programmes.data?.get(emp.id)
                          ? `Se remplit tout seul : ${
                              programmes.data.get(emp.id)!.automatisation}`
                          : 'Automatisation de pointage'}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border text-sm font-bold transition hover:bg-slate-100 ${
                          programmes.data?.get(emp.id)
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 text-slate-400'
                        }`}
                      >
                        +
                      </button>
                    </td>
                    {jours.map((d, iJour) => (
                      <td
                        key={d}
                        data-j={iJour}
                        onMouseEnter={() => {
                          if (optLigneColonne) setColSurvol(iJour)
                          if (tirage.current) {
                            setEtendue((e) => (e ? { ...e, l1: iLigne, c1: iJour } : e))
                            return
                          }
                          /* UNE CASE VIDE A LA POIGNÉE AUSSI : elle
                             ne recopie rien, elle VIDE. La règle vit
                             à part, dans « poignee.ts », pour qu'on
                             puisse l'éprouver sans navigateur. */
                          const pt = empDays?.get(d)
                          const p = poigneeDe({
                            jour: d,
                            typeGarde: pt?.type_garde,
                            statut: pt?.status,
                            dateSortie: emp.date_sortie,
                            dateEmbauche: emp.date_embauche,
                          }, today)
                          setSurvol(p
                            ? { empId: emp.id, date: d,
                                type: p.quoi === 'recopier' ? p.type : '' }
                            : null)
                        }}
                        // Maj + clic ne doit pas surligner le texte de la grille.
                        onMouseDown={optSelection
                          ? (ev) => { if (ev.shiftKey) ev.preventDefault() }
                          : undefined}
                        onContextMenu={optClicDroitCase && d <= today ? (ev) => {
                          ev.preventDefault()
                          setSelection({ ancre: { x: ev.clientX, y: ev.clientY }, employee: emp,
                            site: annexesVues.find((a) => a.id === emp.site_id) ?? annexesVues[0],
                            date: d, pointage: empDays?.get(d) ?? null })
                        } : undefined}
                        title={ferieDe(d)}
                        className={`relative border-b border-slate-100 px-0.5 py-1 text-center ${
                          optLigneColonne ? 'group-hover:bg-sky-50' : 'group-hover:bg-slate-50'
                        } ${
                          dansZone(etendue, iLigne, iJour) ? 'bg-emerald-100'
                            : optSelection && dansZone(bloc, iLigne, iJour) ? 'bg-sky-200'
                            : optLigneColonne && !optLigneSeule && colSurvol === iJour ? 'bg-sky-50'
                            : optAujourdhui && d === today ? 'bg-emerald-50/70' : ''
                        } ${ferieDe(d)
                          ? 'shadow-[inset_0_0_0_2px_theme(colors.violet.400)] rounded'
                          : ''} ${casesEnEchec.has(`${emp.id}|${d}`)
                          ? 'shadow-[inset_0_0_0_2px_theme(colors.red.500)] rounded' : ''}`}
                      >
                        <DayCell
                          pointage={empDays?.get(d) ?? null}
                          isFuture={d > today}
                          remplacant={remplacements.data?.get(emp.id)?.get(d) ?? null}
                          sorti={Boolean(emp.date_sortie) && d > emp.date_sortie!}
                          jourDeSortie={emp.date_sortie === d}
                          onClick={(ev) => {
                            // SÉLECTION (option) : Maj + clic tend un bloc
                            // depuis la dernière case cliquée.
                            if (optSelection && ev.shiftKey && ancreSel) {
                              setBloc({ l0: ancreSel.l, c0: ancreSel.c, l1: iLigne, c1: iJour })
                              return
                            }
                            if (d > today) return
                            if (optSelection) { setAncreSel({ l: iLigne, c: iJour }); setBloc(null) }
                            // Une case de quelqu'un de parti s'ouvre aussi :
                            // remplacement, ou annulation de la sortie.
                            setSelection({
                              // Là où la main vient de cliquer.
                              ancre: { x: ev.clientX, y: ev.clientY },
                              employee: emp,
                              // La case appartient à l'annexe de la personne,
                              // qui n'est pas forcément celle qu'on regarde.
                              site: annexesVues.find((a) => a.id === emp.site_id)
                                ?? annexesVues[0],
                              date: d,
                              pointage: empDays?.get(d) ?? null,
                            })
                          }}
                        />
                        {/* La poignée : le petit carré d'Excel. Il ne
                            paraît que sur la dernière case saisie, et
                            seulement si l'on peut encore écrire. */}
                        {((survol?.empId === emp.id && survol.date === d)
                          || (source?.empId === emp.id && source.date === d)) && (
                          <span
                            role="presentation"
                            title={(survol ?? source)!.type
                              ? `Tirer pour recopier « ${(survol ?? source)!.type
                                } » sur les cases voisines`
                              : 'Tirer pour VIDER les cases voisines'}
                            onMouseDown={(ev) => {
                              ev.preventDefault()
                              ev.stopPropagation()
                              const depart = survol ?? source
                              if (!depart) return
                              setSource(depart)
                              tirage.current = true
                              setEtendue({ l0: iLigne, c0: iJour, l1: iLigne, c1: iJour })
                            }}
                            /* ROUGE POUR VIDER, VERT POUR RECOPIER.
                               Le geste est le même et le résultat est
                               l'inverse : la couleur doit prévenir
                               AVANT qu'on tire, pas après. */
                            className={`absolute -right-0.5 -bottom-0.5 z-10 h-2.5 w-2.5 cursor-crosshair rounded-[2px] border border-white ${
                              (survol ?? source)!.type ? 'bg-emerald-600' : 'bg-red-500'
                            }`}
                          />
                        )}
                      </td>
                    ))}
                  </tr>
                ))
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="pas-a-l-impression">
      <BandeAnnexes
        principalId={principalId}
        annexes={annexesVues}
        choisie={annexeChoisie}
        onChoisir={setAnnexeChoisie}
        employes={employes.data ?? []}
        optionTous={optTous}
        tousId={tousId}
      />
      </div>

      <footer className="pas-a-l-impression shrink-0 border-t border-slate-200 bg-white px-4 py-2 text-xs text-slate-500">
        Du {formatDateFr(premier)} au {formatDateFr(dernier)}. Les jours à venir ne se
        pointent pas.
        {optZoom && ' Ctrl + molette : zoom de la grille.'}
        {optSelection && ' Maj + clic : sélectionner plusieurs cases.'}
      </footer>

      {menuPlus && (
        <MenuRaccourcis
          employe={menuPlus.employe}
          ancre={{ x: menuPlus.x, y: menuPlus.y }}
          raccourcis={raccourcis.data ?? []}
          programme={programmes.data?.get(menuPlus.employe.id) ?? null}
          onFerme={() => setMenuPlus(null)}
          onFait={() => {
            setMenuPlus(null)
            qc.invalidateQueries({ queryKey: ['pointages-des-annexes'] })
            qc.invalidateQueries({ queryKey: ['agents-programmes'] })
          }}
        />
      )}

      {nouvelAgent && annexes[0]?.company_id && (
        <NouvelEmployeModal
          companyId={annexes[0].company_id}
          siteId={annexeChoisie ?? annexes[0]?.id ?? null}
          onClose={() => {
            setNouvelAgent(false)
            // L'arrivant doit paraître dans la grille sans qu'on la
            // referme : ses journées viennent d'être posées en base.
            qc.invalidateQueries({ queryKey: ['employes-des-annexes'] })
            qc.invalidateQueries({ queryKey: ['pointages-des-annexes'] })
          }}
        />
      )}

      {selection && (
        <MenuCase
          ancre={selection.ancre}
          employee={selection.employee}
          site={selection.site}
          date={selection.date}
          pointage={selection.pointage}
          sorti={Boolean(selection.employee.date_sortie)
            && selection.date > selection.employee.date_sortie!}
          remplacant={
            remplacements.data?.get(selection.employee.id)?.get(selection.date) ?? null
          }
          onFerme={() => setSelection(null)}
          onGeste={(avant, apres) => noterGeste(faireGeste([{
            employee_id: selection.employee.id, date: selection.date, avant, apres,
          }]))}
        />
      )}

      {/* LA SÉLECTION (option) : une lettre pour tout le bloc, ou l'effacer. */}
      {optSelection && bloc && (
        <div
          data-testid="selection-barre"
          className="fixed bottom-6 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-xl"
        >
          <span className="mr-1 text-sm text-slate-600">
            {(Math.abs(bloc.l1 - bloc.l0) + 1) * (Math.abs(bloc.c1 - bloc.c0) + 1)} case(s)
          </span>
          {CHOIX.map((c) => (
            <button
              key={c.code}
              onClick={() => void remplirBloc(c.code)}
              disabled={Boolean(recopie)}
              title={c.libelle}
              className={`h-7 min-w-7 rounded px-1 text-xs font-bold disabled:opacity-40 ${gardeCouleur(c.code)}`}
            >
              {gardeSymbole(c.code)}
            </button>
          ))}
          <button
            onClick={() => void remplirBloc('')}
            disabled={Boolean(recopie)}
            className="rounded-lg border border-red-200 px-2.5 py-1 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-40"
          >
            Effacer
          </button>
          <button
            onClick={() => setBloc(null)}
            title="Annuler la sélection (Échap)"
            className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* La recopie en cours : trente journées prennent une seconde ou
          deux, et il faut qu'on voie qu'il se passe quelque chose. */}
      {recopie && (
        <div className="fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-lg">
          Recopie… {recopie.faits}/{recopie.total}
        </div>
      )}
    </div>
  )
}

/**
 * CHANGER DE SITE SANS QUITTER LA GRILLE.
 *
 * Le bureau pointe un site, puis le suivant, puis le suivant : refermer
 * la grille et rouvrir l'arbre à chaque fois faisait trois gestes de
 * trop. Le mois affiché ne bouge pas — on change de lieu, pas de date.
 *
 * Rien n'est à enregistrer avant de partir : chaque clic sur une case
 * est écrit en base aussitôt. Il n'y a pas de brouillon à perdre.
 */
function SelecteurSite({
  ouvrables,
  titre,
  onChoisir,
}: {
  ouvrables: SiteOuvrable[]
  titre: string
  onChoisir: (s: SiteOuvrable) => void
}) {
  const [ouvert, setOuvert] = useState(false)
  const [q, setQ] = useState('')
  const boite = useRef<HTMLDivElement>(null)

  // Un clic ailleurs, ou Échap, referme la liste.
  useEffect(() => {
    if (!ouvert) return
    const dehors = (e: MouseEvent) => {
      if (!boite.current?.contains(e.target as Node)) setOuvert(false)
    }
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') setOuvert(false) }
    document.addEventListener('mousedown', dehors)
    document.addEventListener('keydown', touche)
    return () => {
      document.removeEventListener('mousedown', dehors)
      document.removeEventListener('keydown', touche)
    }
  }, [ouvert])

  const cherche = q.trim().toLowerCase()
  const liste = cherche
    ? ouvrables.filter((o) => o.titre.toLowerCase().includes(cherche)
        || o.annexes.some((a) => a.name.toLowerCase().includes(cherche)))
    : ouvrables

  return (
    <div ref={boite} className="relative shrink-0">
      <button
        onClick={() => { setOuvert((v) => !v); setQ('') }}
        title="Changer de site"
        className="flex max-w-56 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
      >
        <span className="truncate">{titre}</span>
        <span className="shrink-0 text-xs text-slate-400">▾</span>
      </button>

      {ouvert && (
        <div className="absolute right-0 z-50 mt-1 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-100 p-2">
            <input
              autoFocus
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Chercher un site…"
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>
          <ul className="max-h-72 overflow-y-auto py-1">
            {liste.length === 0 && (
              <li className="px-3 py-2 text-sm text-slate-500">Aucun site de ce nom.</li>
            )}
            {liste.map((o) => (
              <li key={o.cle}>
                <button
                  onClick={() => { onChoisir(o); setOuvert(false) }}
                  className={`block w-full px-3 py-2 text-left text-sm hover:bg-slate-50 ${
                    o.titre === titre ? 'font-semibold text-emerald-700' : 'text-slate-700'
                  }`}
                >
                  <span className="block truncate">{o.titre}</span>
                  {o.annexes.length > 1 && (
                    <span className="block text-xs text-slate-400">
                      {o.annexes.length} annexes
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/**
 * LE MENU DU BOUTON « + » — LES RACCOURCIS D'UNE LIGNE.
 *
 * Au curseur, comme le menu d'une case. Il ne propose que des gestes
 * de SAISIE : remplir le mois de cet agent au rythme choisi, ou
 * arrêter de le remplir. Jamais un montant, jamais une autre ligne.
 *
 * Ce qui est déjà saisi à la main ne bouge pas, et les jours à venir
 * s'écriront le jour venu — même si personne n'ouvre le logiciel, la
 * tâche du serveur s'en charge.
 */
function MenuRaccourcis({
  employe,
  ancre,
  raccourcis,
  programme,
  onFerme,
  onFait,
}: {
  employe: Employee
  ancre: { x: number; y: number }
  raccourcis: { id: string; nom: string; jours_repos: number[] }[]
  programme: { automatisation: string; actif: boolean } | null
  onFerme: () => void
  onFait: () => void
}) {
  const boite = useRef<HTMLDivElement>(null)
  const [pose, setPose] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    if (!boite.current) return
    const MARGE = 8
    const r = boite.current.getBoundingClientRect()
    const l = Math.max(MARGE, Math.min(ancre.x + 4, window.innerWidth - r.width - MARGE))
    const t = ancre.y + 4 + r.height > window.innerHeight - MARGE
      ? Math.max(MARGE, ancre.y - r.height - 4)
      : ancre.y + 4
    setPose({ left: l, top: t })
  }, [ancre, raccourcis.length, programme])

  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') onFerme() }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [onFerme])

  const programmer = useMutation({
    mutationFn: async (automatisationId: string) => {
      const { error } = await supabase.rpc('automatiser_agent', {
        p_employee: employe.id, p_automatisation: automatisationId, p_herite: false,
      })
      if (error) throw error
    },
    onSuccess: onFait,
  })

  const arreter = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('arreter_automatisation_agent', {
        p_employee: employe.id,
      })
      if (error) throw error
    },
    onSuccess: onFait,
  })

  const erreur = programmer.error ?? arreter.error

  return (
    <div className="modale fixed inset-0 z-[60]" onClick={onFerme}>
      <div
        ref={boite}
        style={pose
          ? { position: 'fixed', left: pose.left, top: pose.top }
          : { position: 'fixed', left: -9999, top: 0 }}
        className="w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-slate-100 px-3 py-2">
          <p className="truncate text-sm font-semibold text-slate-900">
            {employe.nom_prenom}
          </p>
          <p className="text-xs text-slate-500">
            {programme
              ? `Se remplit tout seul : ${programme.automatisation}`
              : 'Remplir son mois d’un geste'}
          </p>
        </div>

        {erreur && (
          <div className="px-3 pt-2">
            <ErrorNote>{(erreur as Error).message}</ErrorNote>
          </div>
        )}

        <ul className="py-1">
          {raccourcis.length === 0 && (
            <li className="px-3 py-2 text-sm text-slate-500">
              Aucune automatisation. On les crée dans Paramètres.
            </li>
          )}
          {raccourcis.map((r) => (
            <li key={r.id}>
              <button
                onClick={() => programmer.mutate(r.id)}
                disabled={programmer.isPending}
                className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm hover:bg-emerald-50 disabled:opacity-40"
              >
                {/* Les jours travaillés du mois, d'après ses repos :
                    c'est le chiffre qu'on cherche en choisissant. */}
                <span className="flex h-5 w-7 shrink-0 items-center justify-center rounded bg-emerald-600 text-[10px] font-bold text-white">
                  {30 - (Array.isArray(r.jours_repos) ? r.jours_repos.length : 0) * 4}
                </span>
                <span className="min-w-0 flex-1 truncate text-slate-700">{r.nom}</span>
                {programme?.automatisation === r.nom && (
                  <span className="shrink-0 text-xs text-emerald-600">●</span>
                )}
              </button>
            </li>
          ))}

          {programme && (
            <>
              <li className="my-1 border-t border-slate-100" />
              <li>
                <button
                  onClick={() => arreter.mutate()}
                  disabled={arreter.isPending}
                  className="w-full px-3 py-1.5 text-left text-sm font-medium text-amber-700 hover:bg-amber-50 disabled:opacity-40"
                >
                  Arrêter de remplir sa ligne
                </button>
              </li>
            </>
          )}
        </ul>

        <p className="border-t border-slate-100 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          Les journées saisies à la main ne sont jamais écrasées, et rien ne s’écrit
          dans l’avenir : chaque jour se pose le jour venu.
        </p>
      </div>
    </div>
  )
}
