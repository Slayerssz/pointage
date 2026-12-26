import { usePhotoProfil } from '../lib/documents'
import { MiniPhoto } from './PhotosListe'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useOption, useOptions } from '../lib/options'
import { aLeDroit, estAdministrateur } from '../lib/roles'
import { useReglages } from '../lib/reglages'
import { clausesRecherche } from '../lib/verifications'
import { jourDeCasablancaLocal } from '../lib/fileHorsLigne'
import { JOURS_SEMAINE, MOIS_FR, formatDateFr } from '../lib/dates'
import { joursFeriesDuMois, type Ferie } from '../lib/feries'
import { formatDH } from '../lib/montants'
import { messageErreur } from '../lib/erreurBase'
import { useContexteEcran, type ContexteEcran } from '../lib/contexteEcran'
import { useAlertesDuJour, type Alerte } from './Cloche'
import type { UserRole } from '../lib/types'
import {
  ECRANS, EXEMPLES_QUESTIONS, LIBELLE_LETTRE, ROLES_SALAIRE, aliasDe, apprendreAlias, chercherEchanges, classerAgents,
  classerAgentsFlou, comprendre, comprendreAvecSuite, decaler, echangesDuMois, morceauDeCin, noterQuestion,
  ordonnerSuggestions, pageDeLAdresse, prochesQuestions, questionsHabituelles, resoudreContexte, tachesDuJour,
  trouverDocument, type Intention, type Lettre, type Lexique, type OptionsComprendre, type SiteResolu, type Tache,
} from '../lib/assistant'
import { PROCEDURES, trouverProcedure } from '../lib/assistantAide'
import { GraphiqueBarres, TableauAssistant, type Barre, type Tableau } from './AssistantTableau'
import AssistantVoix from './AssistantVoix'
import { BarreProgres, EnregistreurVocal, Epingles, ExpliquerClicDroit, useIdees2 } from './AssistantPlus2'
import {
  COMMANDES, EXEMPLES_IDEES2, EXEMPLES_PAGES, SUGGESTIONS_ROLE, comprendre2, demandePrive, deuxMorceaux, ecritEnArabe, ideesActives2,
  masquerPrive, pourWhatsApp, reecrire2, versArabe, type Plus2,
} from '../lib/assistantIdees2'
import { CALCUL_PAR_DEFAUT, nomsVariantes, traiterPlus2, type EnvPlus2, type ReponseP2 } from '../lib/assistantPlus2'
import { expliquerErreur } from '../lib/assistantIdees2'
import { EXEMPLES_IDEES3, QUESTIONS_CLOTURE, comprendre3, ideesActives3, modeFinDeMois, type Plus3 } from '../lib/assistantIdees3'
import { carteCertificat, traiterPlus3 } from '../lib/assistantPlus3'
import {
  EXEMPLES_IDEES, IDEES, appliquerSurnoms, casesDuTableau, comprendrePlus, datesLibres, ideesActives, languesMelangees, lireSurnom, lireUneCase, marquerSites,
  raccourcir, regleLisible, tombeLe, type Plus, type Regle,
} from '../lib/assistantIdees'
import {
  enLectureSeule, partageEcrire, preparerCases, questionsDuJour, recus, traiterPlus,
  type ActionP, type EnvPlus, type Preferences, type ReponseP,
} from '../lib/assistantPlus'

/**
 * L'ASSISTANT INTÉGRÉ — LE PANNEAU (chargé à la demande par Assistant.tsx).
 *
 * Un bouton rond en bas à droite, sur chaque écran. Il ne connaît que
 * Pointage : les mêmes lectures que les écrans, avec les droits du
 * compte (la base applique de toute façon les siens). Rien ne part
 * ailleurs — pas d'IA extérieure.
 *
 * Une action (poser, effacer, tout un site, annuler) passe TOUJOURS par
 * une carte à confirmer, puis par les fonctions de la grille
 * (marquer_present, supprimer_pointage) : mois clos et sites tenus par
 * un superviseur sont refusés par la base, et chaque écriture est notée
 * au journal par le déclencheur des pointages.
 *
 * IL SAIT OÙ L'ON EST : la route, et ce que l'écran publie
 * (lib/contexteEcran.ts) — le site et le mois de la grille, l'agent
 * dont la fiche est ouverte, les filtres de La Paie dans l'adresse.
 *
 * LA VITESSE : à l'ouverture d'une page, une seule lecture (la mémoire).
 * Les vérifications du jour (deux sites le même jour, point du matin)
 * attendent que la page soit chargée et le navigateur au repos, une
 * fois par jour et par compte.
 */
interface Agent {
  id: string
  nom_prenom: string
  cin: string | null
  matricule: number | null
  company_id: string
  site_id: string | null
  date_sortie: string | null
  site: { name: string } | null
  photo_path?: string | null
}

/** Une case avant une action de l'assistant : ce qu'il faut remettre pour annuler. */
interface CaseAvant { employee_id: string; nom: string; date: string; avant: string | null }

type Action =
  /** `avant` (option « Cocher le pointage ») : ce que la case porte maintenant, montré sur la carte. */
  | { genre: 'pointer'; agent: Agent; date: string; lettre: Lettre; avant?: string | null }
  | { genre: 'effacer'; agent: Agent; date: string; pointages: { id: string; type_garde: string | null }[] }
  | { genre: 'groupe'; agents: { id: string; nom_prenom: string }[]; date: string; lettre: Lettre; site: string }
  | { genre: 'annuler'; libelle: string; cases: CaseAvant[]; n?: number }
  /** Les 119 idées : une action décrite case par case (lib/assistantPlus.ts). */
  | ActionP

interface Choix {
  libelle: string
  agent?: Agent
  intention?: Intention
  lien?: string
  /** Marque ce rappel comme fait. */
  rappel?: string
  /** Pose cette question à l'assistant (« … » : la met dans le champ, à compléter). */
  question?: string
  /** La phrase pas comprise que cette question remplace : retenue (option « Habitudes »). */
  apprendre?: string
  /** Un geste fait au clic (idées) : ouvrir un document, régler un droit… */
  faire?: () => Promise<ReponseP>
  /** Idée 244 : la photo de l'agent proposé (chemin dans « photos »). */
  photo?: string | null
}

interface Message {
  id: string
  de: 'moi' | 'assistant'
  texte: string
  quand: string
  lignes?: string[]
  choix?: Choix[]
  action?: Action
  etat?: 'attente' | 'envoi' | 'fait' | 'annule'
  /** Un salaire : flouté avec les montants, et jamais gardé en mémoire. */
  montant?: boolean
  tableau?: Tableau
  graphique?: Barre[]
  /** L'agent dont parle la réponse : sa fiche s'ouvre d'un clic (option). */
  agentLien?: { id: string; nom: string }
  /** Les tâches proposées (option « Tâches ») : une carte chacune, avec ses boutons. */
  taches?: Tache[]
  /* ── Les 119 idées ── */
  chiffre?: { valeur: string; legende: string }
  source?: { libelle: string; lien?: string }
  brouillon?: string
  etapes?: { texte: string; fait?: boolean; lien?: string }[]
  groupe?: { ids: string[]; libelle: string }
  /** Le garde-fou (24) et le détail case par case (52) d'une carte d'action. */
  avertissements?: string[]
  details?: string[]
  /** La question qui a donné cette réponse (avis, signalement, hors connexion). */
  question?: string
  avis?: 'plus' | 'moins'
  signale?: boolean
  /** La réponse entière quand elle a été raccourcie (57). */
  complet?: { lignes?: string[]; tableau?: Tableau }
  /* ── Les 210 idées ── */
  progres?: { fait: number; total: number; libelle: string }
  calcul?: string
  voirCalcul?: boolean
  rtl?: boolean
  /** Les étapes cochées à la main (291). */
  cochees?: number[]
  /** 296 : l'enregistreur de note vocale. */
  vocal?: { id: string; nom: string }
  /** 235 : il faut taper « OUI ». */
  oui?: boolean
  /** 234 : l'action faite, annulable jusqu'à cette heure. */
  annulableJusqua?: number
}

type Reponse = Omit<Message, 'id' | 'de' | 'quand'>

interface Rappel { id: string; texte: string; date: string; fait: boolean }

interface Memoire {
  echanges: { de: 'moi' | 'assistant'; texte: string; quand: string }[]
  habitudes: Record<string, number>
  rappels?: Rappel[]
  favoris?: string[]
  preferences?: Preferences
}

const COLONNES_AGENT = 'id, nom_prenom, cin, matricule, company_id, site_id, date_sortie, photo_path, site:sites(name)'
/** Les lettres d'un jour travaillé, pour « présents » et les comparaisons. */
const LETTRES_TRAVAIL = ['X', 'XX', 'RT', 'X05']

const SUGGESTIONS_ADMIN = ['Alertes du jour', 'Ouvre la paie', 'Fériés du mois',
                           'Combien d’agents actifs ?', 'Qui est absent aujourd’hui ?', 'Aide']
const SUGGESTIONS_AUTRES = ['Qui est absent aujourd’hui ?', 'Va au pointage', 'Ouvre les employés',
                            'Fériés du mois', 'Ouvre les documents RH', 'Aide']

const QUI_A: Record<Lettre, [string, string]> = {
  AJ: ['absent', 'absents'], M: ['malade', 'malades'], C: ['en congé', 'en congé'], R: ['en repos', 'en repos'],
  X: ['présent', 'présents'], XX: ['en deux gardes', 'en deux gardes'], RT: ['en repos travaillé', 'en repos travaillé'],
}

let compteur = 0
const nouvelId = () => `${Date.now()}-${compteur++}`

function lireLocal<T>(cle: string): T | null {
  try { const b = localStorage.getItem(cle); return b ? (JSON.parse(b) as T) : null } catch { return null }
}
function ecrireLocal(cle: string, v: unknown) {
  try { localStorage.setItem(cle, JSON.stringify(v)) } catch { /* rien */ }
}

/** « Mardi 23/12/2026 ». */
function jourLisible(iso: string): string {
  const [a, m, j] = iso.split('-').map(Number)
  const n = new Date(Date.UTC(a, m - 1, j)).getUTCDay()
  return `${JOURS_SEMAINE[(n + 6) % 7]} ${formatDateFr(iso)}`
}

const moisLisible = (annee: number, mois: number) => `${MOIS_FR[mois - 1].toLowerCase()} ${annee}`
const bornesMois = (annee: number, mois: number) => {
  const debut = `${annee}-${String(mois).padStart(2, '0')}-01`
  return { debut, fin: decaler(decaler(debut, 31).slice(0, 8) + '01', -1) }
}
const pluriel = (n: number, un: string, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`

const nomAgent = (a: Agent) =>
  `${a.nom_prenom} · ${a.cin ?? 'sans C.I.N.'} · ${a.site?.name ?? 'sans site'}${a.date_sortie ? ' · sorti' : ''}`

const cleAlerte = (a: Alerte) => `${a.genre}:${a.ref_id ?? a.titre}:${a.quand ?? ''}`

/** Attendre que la page soit chargée et le navigateur au repos. */
function plusTard(f: () => void): () => void {
  let id: number | undefined
  const t = window.setTimeout(() => {
    const w = window as unknown as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => number }
    if (w.requestIdleCallback) id = w.requestIdleCallback(f, { timeout: 10_000 })
    else f()
  }, 5000)
  return () => {
    window.clearTimeout(t)
    const w = window as unknown as { cancelIdleCallback?: (id: number) => void }
    if (id !== undefined) w.cancelIdleCallback?.(id)
  }
}

export default function AssistantPanneau({ companyId, role, userId }: { companyId: string; role: UserRole; userId: string }) {
  const naviguer = useNavigate()
  const qc = useQueryClient()
  const lieu = useLocation()
  const contexteEcran = useContexteEcran()
  const { alertes, visible: avecAlertes } = useAlertesDuJour(companyId)

  // Les 22 idées, chacune sous son interrupteur.
  const opt = {
    ici: useOption('opt_asst_ici'), suggestions: useOption('opt_asst_suggestions'), suite: useOption('opt_asst_suite'),
    darija: useOption('opt_asst_darija'), voix: useOption('opt_asst_voix'), groupe: useOption('opt_asst_actions_groupees'),
    resume: useOption('opt_asst_resume_site'), comparer: useOption('opt_asst_comparaisons'), tableaux: useOption('opt_asst_tableaux'),
    noms: useOption('opt_asst_noms_cliquables'), documents: useOption('opt_asst_documents'),
    floue: useOption('opt_asst_recherche_floue'), expliquer: useOption('opt_asst_explications'),
    rappels: useOption('opt_asst_rappels'), annuler: useOption('opt_asst_annuler'), raccourci: useOption('opt_asst_raccourci'),
    favoris: useOption('opt_asst_favoris'), anomalies: useOption('opt_asst_anomalies'),
    matin: useOption('opt_asst_point_matin'), aideLogiciel: useOption('opt_asst_aide_logiciel'),
    historique: useOption('opt_asst_historique'), animation: useOption('opt_asst_animation'),
    // La liste 2.
    tout: useOption('opt_asst_comprendre_tout'), resumeEcran: useOption('opt_asst_resume_ecran'),
    cocher: useOption('opt_asst_cocher_pointage'), taches: useOption('opt_asst_taches'),
    habitudes: useOption('opt_asst_habitudes'),
  }

  // Les 119 idées (BLOC 130) : un seul objet d'options, lu une fois.
  const { data: lesOptions } = useOptions()
  const actives = useMemo(() => ideesActives(lesOptions), [lesOptions])
  const a = (n: number) => actives.has(n)
  const a_ = a
  // Les 210 idées de la liste 2 (BLOC 131).
  const actives2 = useMemo(() => ideesActives2(lesOptions), [lesOptions])
  /* Fixée tant que les options ne changent pas : neuve à chaque rendu, elle
     relançait les effets qui en dépendent, dont une lecture des sociétés à
     chaque frappe (176 817 lectures relevées en base le 26 déc.). */
  const b = useCallback((n: number) => actives2.has(n), [actives2])
  // Les 60 idées de la liste 3 (BLOC 133).
  const actives3 = useMemo(() => ideesActives3(lesOptions), [lesOptions])
  const b3 = (n: number) => actives3.has(n)
  /** 360 : les réponses déjà données au nouvel agent ; le message suivant s'y ajoute. */
  const attente3 = useRef<string | null>(null)

  const [ouvert, setOuvert] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [prefs, setPrefs] = useState<Preferences>({})
  const [peutAgir, setPeutAgir] = useState(true)
  const [grand, setGrand] = useState(false)
  /** La dernière liste d'agents (114) et le dernier agent cité (115). */
  const dernierGroupe = useRef<{ ids: string[]; libelle: string } | null>(null)
  const dernierAgent = useRef<{ id: string; nom: string } | null>(null)
  /** Les réponses de la minute (54), par question. */
  const cache = useRef(new Map<string, { r: Reponse; quand: number }>())
  /** La phrase qui attend un nom (77). */
  const enAttente = useRef<string | null>(null)
  /** La visite d'avant (86), lue au chargement. */
  const visitePrecedente = useRef<string | undefined>(undefined)
  const photoRef = useRef<HTMLInputElement>(null)
  const tableurRef = useRef<HTMLInputElement>(null)
  const [habitudes, setHabitudes] = useState<Record<string, number>>({})
  const [rappels, setRappels] = useState<Rappel[]>([])
  const [favoris, setFavoris] = useState<string[]>([])
  const [saisie, setSaisie] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [nonLus, setNonLus] = useState(0)
  const [charge, setCharge] = useState(false)
  const [anime, setAnime] = useState<string | null>(null)
  const horsBase = useRef(false)
  /** Les colonnes rappels et favoris existent en base (BLOC 123) ; sinon, ce poste les garde. */
  const colonnesNeuves = useRef(true)
  /** La colonne « preferences » existe en base (BLOC 130). */
  const colonnePrefs = useRef(true)
  const ouvertRef = useRef(false)
  /** La dernière question comprise : « et le mois dernier ? » la reprend. */
  const derniere = useRef<Intention | null>(null)
  /** La dernière action faite par l'assistant, et les cases d'avant. */
  const derniereAction = useRef<{ libelle: string; cases: CaseAvant[] } | null>(null)
  /** 149 : les actions de l'assistant, de la plus ancienne à la dernière. */
  const pileActions = useRef<{ libelle: string; cases: CaseAvant[] }[]>([])
  const noterAction = (x: { libelle: string; cases: CaseAvant[] }) => { derniereAction.current = x; pileActions.current = [...pileActions.current, x].slice(-10) }
  /** 190 : le dernier refus de la base ; 141 / 152 : le fichier attendu ; 212 : la dernière question à tableau. */
  const dernierRefus = useRef<string | null>(null)
  const fichierAttendu = useRef<NonNullable<ReponseP2['special']> | null>(null)
  const derniereQuestionTableau = useRef<{ texte: string; id: string } | null>(null)
  /** 204 : les actions confirmées sans connexion. */
  const fileHL = useRef<Message[]>([])
  const [bulle, setBulle] = useState<string | null>(null)
  const [posFlottant, setPosFlottant] = useState({ x: Math.max(0, window.innerWidth - 330), y: 120 })
  const [barreRapide, setBarreRapide] = useState(false)
  // 136 : les réponses épinglées paraissent sur l'écran d'accueil de ce poste.
  const [reglagesPoste] = useReglages()
  const ecranAccueil = ((reglagesPoste.ecranDepart ?? '').trim()
    || (estAdministrateur(role) || role === 'validator' || role === 'rh' ? 'employes' : role === 'paie' ? 'paie' : 'pointage')).split(/[?/]/)[0]
  const sitesConnus = useRef<{ annexes: { id: string; name: string; site_principal_id: string | null }[];
                               principaux: { id: string; name: string }[] } | null>(null)
  /** Le grand dictionnaire (option « Comprendre toutes les façons d'écrire »), chargé à la première ouverture. */
  const lexique = useRef<Lexique | null>(null)
  const fil = useRef<HTMLDivElement>(null)
  const champ = useRef<HTMLInputElement>(null)
  const cleMemoire = `pointage-assistant:${userId}:${companyId}`
  const peut = (roles: UserRole[]) => roles.length === 0 || aLeDroit(role, roles)
  const jour = jourDeCasablancaLocal()

  /* ── CE QUI EST OUVERT : la page, et ce qu'elle publie. La Paie garde
        ses filtres dans l'adresse (?m=2026-12&annexe=…&site=…). ── */
  const page = pageDeLAdresse(lieu.pathname)
  const ctx: ContexteEcran = (() => {
    if (page?.segment !== 'paie') return contexteEcran
    const p = new URLSearchParams(lieu.search)
    const [a, m] = (p.get('m') ?? '').split('-').map(Number)
    return {
      ...contexteEcran,
      titreSite: p.get('annexe') || p.get('site') || undefined,
      ...(a && m >= 1 && m <= 12 ? { annee: a, mois: m } : {}),
    }
  })()
  const decrireEcran = () => {
    if (!page) return null
    const morceaux = [page.nom]
    if (ctx.titreSite) morceaux.push(ctx.titreSite)
    if (ctx.agent) morceaux.push(`fiche de ${ctx.agent.nom}`)
    if (ctx.annee && ctx.mois) morceaux.push(`${MOIS_FR[ctx.mois - 1]} ${ctx.annee}`)
    return morceaux.join(' · ')
  }
  const optionsComprendre: OptionsComprendre = {
    darija: opt.darija, documents: opt.documents, groupe: opt.groupe, resume: opt.resume, comparer: opt.comparer,
    expliquer: opt.expliquer, rappels: opt.rappels, annuler: opt.annuler, aideLogiciel: opt.aideLogiciel,
    historique: opt.historique, agentImplicite: opt.ici && Boolean(ctx.agent),
    tout: opt.tout, resumeEcran: opt.resumeEcran, taches: opt.taches, suite: opt.suite,
  }

  async function chargerLexique(): Promise<Lexique | undefined> {
    if (!lexique.current) {
      try { lexique.current = (await import('../lib/assistantLexique')).LEXIQUE } catch { /* sans dictionnaire */ }
    }
    return lexique.current ?? undefined
  }
  // Le dictionnaire se charge quand on ouvre l'assistant, pas avant.
  useEffect(() => {
    if (ouvert && opt.tout) void chargerLexique()
  }, [ouvert, opt.tout])

  /* ── LA MÉMOIRE : une par compte et par société. En base si le bloc
        est lancé, sinon dans ce poste (localStorage). Les échanges ne
        gardent que le mois en cours ; habitudes, rappels et favoris
        restent. « * » : sans les colonnes neuves, la lecture marche. ── */
  useEffect(() => {
    let fini = false
    void (async () => {
      let m: Memoire | null = null
      try {
        const { data, error } = await supabase.from('assistant_memoire')
          .select('*').eq('user_id', userId).eq('company_id', companyId).maybeSingle()
        if (error) throw error
        m = (data as Memoire | null) ?? null
        if (m && !('rappels' in m)) colonnesNeuves.current = false
        if (m && !('preferences' in m)) colonnePrefs.current = false
      } catch {
        horsBase.current = true
        m = lireLocal<Memoire>(cleMemoire)
      }
      if (fini) return
      const locaux = lireLocal<{ rappels?: Rappel[]; favoris?: string[] }>(`${cleMemoire}:plus`)
      setMessages(echangesDuMois(m?.echanges ?? []).map((e) => ({ ...e, id: nouvelId() })))
      setHabitudes(m?.habitudes ?? {})
      setRappels((colonnesNeuves.current && !horsBase.current ? m?.rappels : locaux?.rappels ?? m?.rappels) ?? [])
      setFavoris((colonnesNeuves.current && !horsBase.current ? m?.favoris : locaux?.favoris ?? m?.favoris) ?? [])
      // Les réglages de chacun (surnoms, ton, longueur, répétitions) : en base, sinon sur ce poste.
      const p = { ...(lireLocal<Preferences>(`${cleMemoire}:prefs`) ?? {}), ...(m?.preferences ?? {}) }
      visitePrecedente.current = p.derniereVisite
      setPrefs({ ...p, derniereVisite: new Date().toISOString() })
      setCharge(true)
    })()
    return () => { fini = true }
  }, [userId, companyId, cleMemoire])

  useEffect(() => {
    if (!charge) return
    const t = setTimeout(() => {
      const echanges = echangesDuMois(
        // Ni les salaires, ni les cartes d'action : elles ne valent que sur le moment.
        messages.filter((x) => x.texte && !x.montant && !x.action).map(({ de, texte, quand }) => ({ de, texte, quand })),
      ).slice(-50)
      const m: Memoire = { echanges, habitudes, rappels, favoris }
      ecrireLocal(`${cleMemoire}:prefs`, prefs)
      if (horsBase.current) { ecrireLocal(cleMemoire, m); return }
      const base: Record<string, unknown> = { user_id: userId, company_id: companyId, echanges, habitudes, maj_le: new Date().toISOString() }
      if (!colonnesNeuves.current) ecrireLocal(`${cleMemoire}:plus`, { rappels, favoris })
      void supabase.from('assistant_memoire')
        .upsert(colonnesNeuves.current ? { ...base, rappels, favoris, ...(colonnePrefs.current ? { preferences: prefs } : {}) } : base,
                { onConflict: 'user_id,company_id' })
        .then(async ({ error }) => {
          if (!error) return
          if (colonnePrefs.current) {
            // Le bloc 130 n'est pas lancé : les réglages restent sur ce poste.
            colonnePrefs.current = false
            const r0 = await supabase.from('assistant_memoire').upsert({ ...base, rappels, favoris }, { onConflict: 'user_id,company_id' })
            if (!r0.error) return
          }
          if (colonnesNeuves.current) {
            // Le bloc 123 n'est pas lancé : rappels et favoris restent sur ce poste.
            colonnesNeuves.current = false
            ecrireLocal(`${cleMemoire}:plus`, { rappels, favoris })
            const r = await supabase.from('assistant_memoire').upsert(base, { onConflict: 'user_id,company_id' })
            if (!r.error) return
          }
          horsBase.current = true
          ecrireLocal(cleMemoire, m)
        })
    }, 800)
    return () => clearTimeout(t)
  }, [messages, habitudes, rappels, favoris, prefs, charge, userId, companyId, cleMemoire])

  const ajouter = (de: Message['de'], r: Reponse) => {
    if (de === 'assistant' && remplacerProchain.current) {
      const cible = remplacerProchain.current
      remplacerProchain.current = null
      setMessages((l) => l.map((x) => (x.id === cible ? { ...x, ...r, quand: new Date().toISOString() } : x)))
      return
    }
    const id = nouvelId()
    setMessages((l) => [...l, { id, de, quand: new Date().toISOString(), ...r }])
    if (de === 'assistant' && opt.animation && !r.tableau && !r.action && !r.graphique
        && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) setAnime(id)
    if (de === 'assistant' && !ouvertRef.current) setNonLus((n) => n + 1)
    // 207 : une réponse courte, assistant fermé, s'affiche dans une bulle.
    if (de === 'assistant' && !ouvertRef.current && b(207) && r.texte && r.texte.length <= 180 && !r.tableau && !r.action && !r.choix?.length) {
      setBulle(r.texte); window.setTimeout(() => setBulle((x) => (x === r.texte ? null : x)), 9000)
    }
  }
  const modifier = (id: string, r: Partial<Message>) =>
    setMessages((l) => l.map((x) => (x.id === id ? { ...x, ...r } : x)))

  /* ═══════ LES 210 IDÉES : CE QUI ARRIVE TOUT SEUL (components/AssistantPlus2.tsx) ═══════ */
  /** 212 : la prochaine réponse remplace ce message au lieu de s'ajouter. */
  const remplacerProchain = useRef<string | null>(null)
  const idees2 = useIdees2({
    b, actives2, ouvert, charge, jour, cle: cleMemoire, prefs, majPrefs: (p) => setPrefs((x) => ({ ...x, ...p })),
    ajouter: (de, r) => ajouter(de, r as Reponse), env2: () => env2(), admin: estAdministrateur(role),
    agentOuvert: ctx.agent ? { id: ctx.agent.id, nom: ctx.agent.nom } : undefined,
    premiereFois: charge && messages.length === 0 && Object.keys(habitudes).length === 0,
    sitesNoms: async () => { const s = await chargerSites(); return [...s.principaux.map((x) => x.name), ...s.annexes.map((x) => x.name)] },
    onSynchro: (tables) => {
      const q = derniereQuestionTableau.current
      const dernier = messages[messages.length - 1]
      if (!q || !dernier?.tableau || dernier.question !== q.texte || !tables.some((t) => ['pointages', 'employees', 'remplacant_journees', 'conges'].includes(t))) return
      remplacerProchain.current = dernier.id
      void envoyerSilencieux(q.texte)
    },
  })
  /* ── 204 : la connexion revient, les actions en attente sont proposées. ── */
  useEffect(() => {
    if (!b(204)) return
    const revenu = () => {
      const l = fileHL.current.splice(0)
      if (l.length) ajouter('assistant', { texte: `La connexion est revenue : ${l.length} action(s) attendaient. Confirmez-les à nouveau :` })
      for (const m of l) ajouter('assistant', { texte: m.texte, action: m.action, details: m.details, avertissements: m.avertissements, etat: 'attente' })
    }
    window.addEventListener('online', revenu)
    return () => window.removeEventListener('online', revenu)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actives2])
  /* ── 206 : Ctrl + Maj + Espace, la petite barre de question. ── */
  useEffect(() => {
    if (!b(206)) return
    const touche = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.code === 'Space' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); setBarreRapide((v) => !v) }
    }
    window.addEventListener('keydown', touche, true)
    return () => window.removeEventListener('keydown', touche, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actives2])
  /* ── 121 / 122 / 174 / 270 : les autres écrans demandent à l'assistant. ── */
  // La question part avec l'état du moment (et attend que l'assistant ait fini ce qu'il fait).
  const demanderDepuisEcran = useRef<(d: { texte: string; plus2?: Plus2 }, essai?: number) => void>(() => {})
  demanderDepuisEcran.current = (d, essai = 0) => {
    // Fenêtre fermée : le point de l'ouverture passe d'abord, la réponse arrive ensuite en dernier.
    if (!ouvert && essai === 0) { setOuvert(true); setTimeout(() => demanderDepuisEcran.current(d, 1), 2500); return }
    setOuvert(true)
    if ((occupe || !charge) && essai < 20) { setTimeout(() => demanderDepuisEcran.current(d, essai + 1), 400); return }
    if (d.plus2) { ajouter('moi', { texte: d.texte }); void repondrePlus2(d.plus2, d.texte) } else void envoyer(d.texte)
  }
  useEffect(() => {
    const demander = (ev: Event) => {
      const d = (ev as CustomEvent<{ texte: string; plus2?: Plus2 }>).detail
      if (d) demanderDepuisEcran.current(d)
    }
    window.addEventListener('assistant:demander', demander)
    if (b(270) && new URLSearchParams(location.search).get('assistant') === '1') setOuvert(true)
    return () => window.removeEventListener('assistant:demander', demander)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actives2])
  /* ── 163 : la fenêtre se rouvre comme on l'a laissée. ── */
  useEffect(() => {
    if (!b(163)) return
    const g = lireLocal<boolean>(`${cleMemoire}:grand`)
    if (g != null) setGrand(g)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actives2])
  useEffect(() => { if (b(163)) ecrireLocal(`${cleMemoire}:grand`, grand) }, [grand]) // eslint-disable-line react-hooks/exhaustive-deps

  /* ── LES ALERTES DE LA CLOCHE, dites en messages. Une fois par jour
        chacune : celles déjà dites aujourd'hui ne reviennent pas. ── */
  useEffect(() => {
    const liste = alertes.data ?? []
    // Avec les tâches proposées (option), les alertes viennent avec elles, à l'ouverture.
    if (!charge || !avecAlertes || liste.length === 0 || opt.taches) return
    const cle = `${cleMemoire}:alertes`
    const vues = lireLocal<{ jour: string; cles: string[] }>(cle)
    const deja = vues?.jour === jour ? vues.cles : []
    const nouvelles = liste.filter((a) => !deja.includes(cleAlerte(a)))
    if (nouvelles.length === 0) return
    ecrireLocal(cle, { jour, cles: [...deja, ...nouvelles.map(cleAlerte)] })
    ajouter('assistant', reponseAlertes(nouvelles, 'à voir aujourd’hui'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertes.data, charge, avecAlertes, cleMemoire, opt.taches])

  /* ── LES TÂCHES PROPOSÉES (option) : à la première ouverture du jour,
        l'assistant dit lui-même ce qu'il y a à faire. Rien n'est lu
        avant qu'on l'ouvre (les alertes sont celles de la cloche). ── */
  useEffect(() => {
    if (!ouvert || !charge || !opt.taches || (avecAlertes && !alertes.isFetched)) return
    const cle = `${cleMemoire}:taches`
    if (lireLocal<string>(cle) === jour) return
    ecrireLocal(cle, jour)
    void lireTaches().then((l) => { if (l.length) ajouter('assistant', reponseTaches(l, true)) }).catch(() => { /* rien */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert, charge, opt.taches, avecAlertes, alertes.isFetched, cleMemoire, jour])

  /* ── LES RAPPELS DU JOUR (option) : dits une fois le jour venu. ── */
  useEffect(() => {
    if (!charge || !opt.rappels) return
    const cle = `${cleMemoire}:rappels-dits`
    const vus = lireLocal<{ jour: string; ids: string[] }>(cle)
    const deja = vus?.jour === jour ? vus.ids : []
    const dus = rappels.filter((r) => !r.fait && r.date <= jour && !deja.includes(r.id))
    if (dus.length === 0) return
    ecrireLocal(cle, { jour, ids: [...deja, ...dus.map((r) => r.id)] })
    for (const r of dus) {
      ajouter('assistant', {
        texte: `Rappel${r.date < jour ? ` (du ${formatDateFr(r.date)})` : ''} : ${r.texte}`,
        choix: [{ libelle: 'Marquer comme fait', rappel: r.id }],
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [charge, opt.rappels, rappels, cleMemoire, jour])

  /* ── DEUX SITES LE MÊME JOUR (option) : une fois par jour et par
        compte, quand la page est chargée et le navigateur au repos. ── */
  useEffect(() => {
    if (!charge || !opt.anomalies) return
    const cle = `${cleMemoire}:anomalies`
    if (lireLocal<string>(cle) === jour) return
    return plusTard(() => {
      ecrireLocal(cle, jour)
      void chercherDoublonsDeSite().catch(() => { /* pas de message */ })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [charge, opt.anomalies, cleMemoire, jour])

  /* ── LE POINT DU MATIN (option) : à la première ouverture du jour. ── */
  useEffect(() => {
    if (!ouvert || !charge || !opt.matin) return
    const cle = `${cleMemoire}:matin`
    if (lireLocal<string>(cle) === jour) return
    ecrireLocal(cle, jour)
    void pointDuMatin().catch(() => { /* pas de message */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert, charge, opt.matin, cleMemoire, jour])

  /* ── CTRL + ESPACE (option) ouvre et ferme l'assistant de partout. ── */
  useEffect(() => {
    if (!opt.raccourci) return
    const touche = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.altKey && !e.metaKey && (e.code === 'Space' || e.key === ' ')) {
        e.preventDefault()
        setOuvert((v) => !v)
      }
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [opt.raccourci])

  useEffect(() => {
    ouvertRef.current = ouvert
    if (!ouvert) { setAnime(null); return }
    setNonLus(0)
    champ.current?.focus()
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') setOuvert(false) }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [ouvert])

  useEffect(() => {
    fil.current?.scrollTo({ top: fil.current.scrollHeight })
  }, [messages, ouvert])

  /* ═══════ LES 119 IDÉES : CE QUI ARRIVE TOUT SEUL ═══════ */

  /* ── À L'OUVERTURE : droits (30, 53), messages reçus (84, 85, 106),
        répétitions dues (16, 88), nouveautés (90), et une fois par jour
        questions du jour (108), routine (62), bilan du lundi (63). ── */
  const ouvertureFaite = useRef(false)
  useEffect(() => {
    if (!ouvert || !charge || ouvertureFaite.current || actives.size === 0) return
    ouvertureFaite.current = true
    const e = env()
    void (async () => {
      try {
        if (a(30) || a(53)) setPeutAgir(!(await enLectureSeule(e)))
        if (a(84) || a(85) || a(106)) for (const r of await recus(e)) ajouter('assistant', r as Reponse)
        // 90 : après une mise à jour, ce qui est nouveau.
        const cleV = `${cleMemoire}:version`
        const vue = lireLocal<string>(cleV)
        if (a(90) && vue && vue !== e.versionApp) {
          ajouter('assistant', {
            texte: 'Pointage a été mis à jour. Nouveau dans l’assistant :',
            lignes: IDEES.filter((x) => !x.existant && actives.has(x.n)).slice(0, 6).map((x) => `${x.libelle} — ${x.aide}`),
            choix: [{ libelle: 'Tout ce que je sais faire', question: 'Aide' }],
          })
        }
        ecrireLocal(cleV, e.versionApp)
        // 16 et 88 : les répétitions du jour.
        const dus = (prefs.recurrents ?? []).filter((x) => x.dernier !== jour && (await_tombe(x.regle)))
        if (dus.length) {
          majPrefs({ recurrents: (prefs.recurrents ?? []).map((x) => (dus.includes(x) ? { ...x, dernier: jour } : x)) })
          for (const x of dus) {
            if (x.genre === 'rappel') ajouter('assistant', { texte: `Rappel (${regleLisibleCourt(x.regle)}) : ${x.texte}` })
            else { ajouter('assistant', { texte: `Rapport programmé (${regleLisibleCourt(x.regle)}) :` }); await envoyerSilencieux(x.texte) }
          }
        }
        const cleJour = `${cleMemoire}:idees-jour`
        if (lireLocal<string>(cleJour) === jour) return
        ecrireLocal(cleJour, jour)
        // 108 : trois questions utiles.
        if (a(108)) {
          const q = questionsDuJour(jour, alertes.data ?? [], actives)
          if (q.length) ajouter('assistant', { texte: 'Questions utiles ce matin :', choix: q.map((x) => ({ libelle: x, question: x })) })
        }
        // 63 : le lundi, le bilan de la semaine passée.
        const [y, mo, j] = jour.split('-').map(Number)
        if (a(63) && new Date(Date.UTC(y, mo - 1, j)).getUTCDay() === 1) await repondrePlus({ genre: 'plus', n: 63 }, 'Bilan de la semaine')
        // 62 : le site qu'on regarde le plus, d'abord.
        const favori = Object.entries(prefs.sitesVus ?? {}).sort((x, z) => z[1] - x[1])[0]
        if (a(62) && favori && favori[1] >= 3) {
          ajouter('assistant', { texte: `Vous commencez souvent par ${favori[0]} :` })
          await repondre(comprendre(`Résume le site ${favori[0]}`, jour, optionsComprendre))
        }
      } catch { /* rien : ces messages ne sont qu'un plus */ }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert, charge, actives])

  /* ── 61 (après 10 h) et 11 (après 17 h) : une fois par jour, même
        assistant fermé — la pastille rouge le dit. 39 : les rappels
        reportés d'une heure. Une horloge toutes les minutes, qui ne lit
        la base qu'à l'heure dite. ── */
  useEffect(() => {
    if (!charge || !(a(61) || a(11) || a(39))) return
    const tic = () => {
      const h = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Casablanca' }))
      for (const [n, heure] of [[61, 10], [11, 17]] as const) {
        const cle = `${cleMemoire}:idee-${n}`
        if (!a(n) || h < heure || lireLocal<string>(cle) === jour) continue
        ecrireLocal(cle, jour)
        void traiterPlus({ genre: 'plus', n }, env(), actives).then((r) => {
          if (r.tableau) ajouter('assistant', { ...(r as Reponse), texte: `${n === 61 ? 'Il est plus de 10 h' : 'Fin de journée'} : ${r.texte.charAt(0).toLowerCase()}${r.texte.slice(1)}` })
        }).catch(() => { /* rien */ })
      }
      if (a(39)) {
        const cle = `pointage-assistant:${userId}:reportes`
        const l = lireLocal<{ texte: string; quand: string }[]>(cle) ?? []
        const dus = l.filter((x) => x.quand <= new Date().toISOString())
        if (dus.length) {
          ecrireLocal(cle, l.filter((x) => !dus.includes(x)))
          for (const x of dus) ajouter('assistant', { texte: `Rappel reporté : ${x.texte}` })
        }
      }
    }
    const premier = plusTard(tic)
    const t = window.setInterval(tic, 60_000)
    return () => { premier(); window.clearInterval(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [charge, actives, jour])

  /** Une question posée par l'assistant lui-même (rapport programmé) : la réponse seule s'affiche. */
  async function envoyerSilencieux(texte: string) {
    const o = opt.tout ? { ...optionsComprendre, lexique: await chargerLexique() } : optionsComprendre
    const phrase = await preparerPhrase(texte)
    const plus = comprendrePlus(phrase, jour, actives, o)
    if (plus) { await repondrePlus(plus, texte); return }
    await repondre(comprendre(phrase, jour, o), undefined, texte)
  }
  const await_tombe = (r: Regle) => tombeLe(r, jour)
  const regleLisibleCourt = (r: Regle) => regleLisible(r)

  /* ── 81 et 82 : une photo de fiche, ou un Excel, vers le pointage. ── */
  async function tousLesAgents(): Promise<Agent[]> {
    const { data, error } = await supabase.from('employees').select(COLONNES_AGENT).eq('company_id', companyId)
      .is('archive_le', null).is('date_sortie', null).limit(5000)
    if (error) throw error
    return (data ?? []) as unknown as Agent[]
  }

  async function carteDepuisCases(cases: { agent: string; date: string; lettre: Lettre }[], d_ou: string, ignorees: number) {
    const tous = await tousLesAgents()
    const trouves: { agent: Agent; date: string; lettre: Lettre }[] = []
    const inconnus: string[] = []
    for (const c of cases) {
      const ag = classerAgents(c.agent, tous)[0] ?? classerAgentsFlou(c.agent, tous)[0]
      if (ag) trouves.push({ agent: ag, date: c.date, lettre: c.lettre }); else if (!inconnus.includes(c.agent)) inconnus.push(c.agent)
    }
    if (trouves.length === 0) {
      ajouter('assistant', { texte: `Je n’ai reconnu aucun agent dans ${d_ou}.${inconnus.length ? ` Noms lus : ${inconnus.slice(0, 8).join(', ')}.` : ''}` })
      return
    }
    const p = await preparerCases(env(), trouves, a(24))
    const c = trouves.map((x) => ({ employee_id: x.agent.id, nom: x.agent.nom_prenom, date: x.date, lettre: x.lettre }))
    const { executerCasesPubliques } = await import('../lib/assistantPlus')
    ajouter('assistant', {
      texte: `${trouves.length} case${trouves.length > 1 ? 's' : ''} lue${trouves.length > 1 ? 's' : ''} dans ${d_ou}. Vérifiez avant de confirmer.`,
      lignes: [...(inconnus.length ? [`Noms non reconnus : ${inconnus.slice(0, 10).join(', ')}`] : []), ...(ignorees ? [`${ignorees} ligne(s) ignorée(s) (sans nom ou sans lettre connue)`] : [])],
      action: { genre: 'plus', libelle: `Pointage depuis ${d_ou}`, details: p.details, avertissements: p.avert, cases: c, executer: executerCasesPubliques(c) },
      etat: 'attente',
    })
  }

  async function lirePhoto(f: File) {
    ajouter('moi', { texte: `📷 ${f.name}` })
    setOccupe(true)
    try {
      const { lireParOcr } = await import('../lib/ocr')
      const r = await lireParOcr(f)
      const texte = r.paragraphes.join('\n')
      if (!texte.trim()) { ajouter('assistant', { texte: `Je n’ai pas pu lire de texte sur cette photo${r.perdu?.length ? ` (${r.perdu.join(' ')})` : ''}. L’écriture à la main est mal lue ; une fiche imprimée marche mieux.` }); return }
      const lignes = texte.split(/\n+/).map((l) => l.trim().split(/\s{2,}|\t|\s*[|;]\s*/)).filter((l) => l.length >= 1)
      const cases = lignes.flatMap((l) => {
        const brut = l.join(' ').trim()
        const m = /^(.*?[A-Za-zÀ-ÿ].*?)\s+(XX|RT|X|AJ|A|M|C|R|P|présente?|absente?|malade|congé|repos)\s*$/i.exec(brut)
        if (!m) return []
        const x = lireUneCase(`${m[1]} ${m[2]}`)
        return x ? [{ agent: x.agent, date: jour, lettre: x.lettre }] : []
      })
      await carteDepuisCases(cases, 'la photo', Math.max(0, lignes.length - cases.length))
    } catch (e) {
      ajouter('assistant', { texte: `Je n’ai pas pu lire la photo : ${messageErreur(e as Error) || 'erreur inconnue'}.` })
    } finally { setOccupe(false) }
  }

  async function lireFichierTableur(f: File) {
    ajouter('moi', { texte: `📎 ${f.name}` })
    setOccupe(true)
    try {
      const { lireTableur } = await import('../lib/lireTableur')
      const lignes = await lireTableur(f)
      const [y, mo] = jour.split('-').map(Number)
      const annee = ctx.annee ?? y
      const mois = ctx.mois ?? mo
      const { cases, ignorees } = casesDuTableau(lignes, annee, mois, jour)
      await carteDepuisCases(cases, `« ${f.name} »`, ignorees)
    } catch (e) {
      ajouter('assistant', { texte: `Je n’ai pas pu lire ce fichier : ${messageErreur(e as Error) || 'erreur inconnue'}. Un .xlsx ou un .csv avec le nom en première colonne.` })
    } finally { setOccupe(false) }
  }

  /* ═══════ LES LECTURES ═══════ */

  /** Les agents dont le nom ressemble, les présents avant les sortis. */
  async function chercherAgents(nom: string, toutesSocietes: boolean): Promise<Agent[]> {
    const lire = (clauses: string | null) => {
      let q = supabase.from('employees').select(COLONNES_AGENT).is('archive_le', null)
      if (clauses) q = q.or(clauses)
      if (!toutesSocietes) q = q.eq('company_id', companyId)
      return q.limit(clauses ? 50 : 3000)
    }
    const ranger = (l: Agent[]) => [...l]
      .sort((a, b) => Number(Boolean(a.date_sortie)) - Number(Boolean(b.date_sortie)))
      .slice(0, 8)
    // RECHERCHE FLOUE (option) : un morceau de C.I.N. d'abord.
    const cin = opt.floue ? morceauDeCin(nom) : null
    if (cin) {
      let q = supabase.from('employees').select(COLONNES_AGENT).is('archive_le', null).ilike('cin', `%${cin}%`)
      if (!toutesSocietes) q = q.eq('company_id', companyId)
      const r = await q.limit(20)
      if (!r.error && (r.data ?? []).length > 0) return ranger(r.data as unknown as Agent[])
    }
    // Recherche tolérante d'abord (colonne nom_cle) ; sans elle, la simple.
    let r = await lire(clausesRecherche(nom, true))
    if (r.error) r = await lire(clausesRecherche(nom, false))
    if (r.error) throw r.error
    const recus = (r.data ?? []) as unknown as Agent[]
    let trouves = classerAgents(nom, recus)
    if (trouves.length === 0 && recus.length > 0) trouves = recus
    // 242 : Mohamed, Mohammed, Mohamad… le même nom.
    if (trouves.length === 0 && b(242)) {
      for (const v of nomsVariantes(nom)) {
        const rv = await lire(clausesRecherche(v, true))
        if (!rv.error && (rv.data ?? []).length) { trouves = classerAgents(v, rv.data as unknown as Agent[]); if (!trouves.length) trouves = rv.data as unknown as Agent[]; break }
      }
    }
    if (trouves.length === 0) {
      // Une faute de frappe : on compare à toute la liste de la société.
      const t = await lire(null)
      if (t.error) throw t.error
      const tous = (t.data ?? []) as unknown as Agent[]
      trouves = opt.floue ? classerAgentsFlou(nom, tous) : classerAgents(nom, tous)
    }
    return ranger(trouves)
  }

  /** Les annexes d'un site nommé (un site principal : toutes ses annexes). Lu une fois par ouverture. */
  async function chargerSites() {
    if (!sitesConnus.current) {
      const [a, p] = await Promise.all([
        supabase.from('sites').select('id, name, site_principal_id').eq('company_id', companyId),
        supabase.from('sites_principaux').select('id, name').eq('company_id', companyId),
      ])
      if (a.error) throw a.error
      sitesConnus.current = {
        annexes: (a.data ?? []) as { id: string; name: string; site_principal_id: string | null }[],
        principaux: p.error ? [] : (p.data ?? []) as { id: string; name: string }[],
      }
    }
    return sitesConnus.current
  }

  async function trouverSite(s: SiteResolu): Promise<{ ids: string[]; nom: string; devine?: string[] } | null> {
    if (s.ids) return { ids: s.ids, nom: s.nom }
    const { annexes, principaux } = await chargerSites()
    const candidats = [
      ...principaux.map((x) => ({ nom_prenom: x.name, cin: null, principal: x.id, id: x.id })),
      ...annexes.map((x) => ({ nom_prenom: x.name, cin: null, principal: null as string | null, id: x.id })),
    ]
    const exact = candidats.find((c) => c.nom_prenom.toLowerCase() === s.nom.toLowerCase())
    const proches = exact ? [] : [...classerAgents(s.nom, candidats), ...classerAgentsFlou(s.nom, candidats)]
    const choisi = exact ?? proches[0]
    if (!choisi) return null
    // DOUTE (idée 76) : un nom deviné, et les autres possibles.
    const devine = !exact && a(76)
      ? [...new Set(proches.map((x) => x.nom_prenom))].filter((n) => n !== choisi.nom_prenom).slice(0, 2) : undefined
    const nomDevine = !exact && a(76) ? `${choisi.nom_prenom}` : choisi.nom_prenom
    if (choisi.principal) {
      const ids = annexes.filter((x) => x.site_principal_id === choisi.principal).map((x) => x.id)
      return { ids: ids.length ? ids : [choisi.id], nom: nomDevine, devine: devine?.length ? devine : undefined }
    }
    return { ids: [choisi.id], nom: nomDevine, devine: devine?.length ? devine : undefined }
  }

  /** Toutes les lignes d'une lecture, par pages de mille (au plus `max`). */
  async function toutLire<T>(lire: (de: number, a: number) => PromiseLike<{ data: unknown; error: unknown }>,
                            max = 5000): Promise<T[]> {
    const tout: T[] = []
    for (let de = 0; de < max; de += 1000) {
      const { data, error } = await lire(de, de + 999)
      if (error) throw error
      const l = (data ?? []) as T[]
      tout.push(...l)
      if (l.length < 1000) break
    }
    return tout
  }

  /** La fiche entière (« * » : une colonne récente absente ne fait pas tomber la lecture). */
  async function lireFiche(id: string) {
    const { data, error } = await supabase.from('employees').select('*').eq('id', id).maybeSingle()
    if (error) throw error
    return (data ?? {}) as Record<string, unknown>
  }

  function reponseAlertes(liste: Alerte[], quoi: string): Reponse {
    return {
      texte: `${liste.length} alerte${liste.length > 1 ? 's' : ''} ${quoi} :`,
      choix: liste.slice(0, 10).map((a) => ({
        libelle: `${a.titre} — ${a.detail}${a.quand && a.genre === 'site_sans_pointage' ? ` (${formatDateFr(a.quand)})` : ''}`,
        lien: a.lien,
      })),
      lignes: liste.length > 10 ? [`… et ${liste.length - 10} autre(s), dans la cloche.`] : undefined,
    }
  }

  function aide(): Reponse {
    return {
      texte: 'Je ne connais que ce qui est dans Pointage — rien ne sort du serveur. Vous pouvez me demander :',
      lignes: [
        '« Dans quelle société est Ahmed Benali ? », « Où travaille … ? », « Téléphone / C.I.N. / date d’embauche de … »',
        '« Combien de jours a travaillé … ce mois / en novembre ? », « Fin de contrat de … »',
        ...(peut(ROLES_SALAIRE) ? ['« Salaire de … »'] : []),
        '« Qui est malade / en congé / absent aujourd’hui ? », « Qui travaille sur le site … ? »',
        '« Tableau des absents de ce site », « Contrats qui finissent ce mois », « Qui est sorti ce mois ? »',
        '« Demandes en attente », « Fériés du mois », « Combien d’agents actifs ? », « Où suis-je ? »',
        '« Ouvre la paie / les employés / les documents RH… », « Ouvre la fiche de … »',
        '« Mettre … absent aujourd’hui », « Efface le pointage de … hier » — une action attend toujours votre confirmation.',
        ...(opt.groupe ? ['« Mets tout le site … en repos dimanche »'] : []),
        ...(opt.resume ? ['« Résume ce site »'] : []),
        ...(opt.comparer ? ['« Compare les absences de novembre et décembre »'] : []),
        ...(opt.expliquer ? ['« Pourquoi … a 18 jours ? »'] : []),
        ...(opt.rappels ? ['« Rappelle-moi de valider la paie vendredi », « Mes rappels »'] : []),
        ...(opt.annuler ? ['« Annule » : défait ma dernière action'] : []),
        ...(opt.aideLogiciel ? ['« Comment on sort un agent ? »'] : []),
        ...(opt.historique ? ['« Cherche paie dans mes échanges » (ce mois-ci)'] : []),
        ...(opt.darija ? ['La darija aussi : « chkoun ghayb lyoum ? »'] : []),
        ...(opt.tout ? ['Écrivez comme vous parlez, fautes comprises : « chkoun khddam lyoum », « 3tini l3ommal dial site … », « w chhar li fat ? »',
                        '« Qui travaille aujourd’hui ? », « C.I.N. qui expirent », « Quelle date on est ? »'] : []),
        ...(opt.resumeEcran ? ['« Donne-moi un résumé de ce que tu vois » : ce que montre la page ouverte'] : []),
        ...(opt.taches ? ['« Qu’est-ce que je dois faire aujourd’hui ? » : je vous propose les tâches du jour'] : []),
        ...(opt.cocher ? ['« Marque Ahmed présent aujourd’hui », « 7ot P l Ahmed lyoum » : je montre la case avant et après, vous confirmez'] : []),
      ],
    }
  }

  /** Une liste d'agents : l'affichage choisit tableau (option « Tableaux ») ou lignes. */
  const liste = (texte: string, tableau: Tableau): Reponse => ({ texte, tableau })

  /** La réponse à une intention ; `agent` quand il a été choisi dans une liste. */
  async function traiter(i: Intention, agent?: Agent, site?: SiteResolu, agentId?: string): Promise<Reponse> {
    switch (i.genre) {
      case 'aide': return aide()
      // ── La liste 2 ──
      case 'merci': return { texte: 'Avec plaisir. Autre chose sur Pointage ?' }
      case 'date_du_jour': return { texte: `Nous sommes le ${jourLisible(jour)}.` }
      case 'hors_sujet':
        return {
          texte: 'Je ne réponds qu’aux questions sur Pointage : les agents, le pointage, les sites, la paie, les congés, les documents RH. Essayez par exemple :',
          choix: generales.slice(0, 3).map((q) => ({ libelle: q, question: q })),
        }
      case 'resume_ecran': return resumerEcran()
      case 'taches': return reponseTaches(await lireTaches(), false)
      case 'cin_expirent': {
        const limite = decaler(jour, 30)
        const { data, error } = await supabase.from('employees')
          .select('id, nom_prenom, cin, cin_valide_jusqu_au, site:sites(name)')
          .eq('company_id', companyId).eq('actif', true).is('archive_le', null)
          .not('cin_valide_jusqu_au', 'is', null).lte('cin_valide_jusqu_au', limite)
          .order('cin_valide_jusqu_au').limit(500)
        if (error) throw error
        const l = (data ?? []) as unknown as { id: string; nom_prenom: string; cin: string | null; cin_valide_jusqu_au: string; site: { name: string } | null }[]
        if (l.length === 0) return { texte: 'Aucune C.I.N. expirée ni qui expire dans les 30 jours.' }
        return liste(`${pluriel(l.length, 'C.I.N. expirée ou qui expire', 'C.I.N. expirées ou qui expirent')} d’ici le ${formatDateFr(limite)} :`, {
          colonnes: ['Agent', 'C.I.N.', 'Valide jusqu’au', 'Site'],
          lignes: l.map((a) => [a.nom_prenom, a.cin ?? '—', `${formatDateFr(a.cin_valide_jusqu_au)}${a.cin_valide_jusqu_au < jour ? ' (expirée)' : ''}`, a.site?.name ?? '']),
          ids: l.map((a) => a.id), titre: 'C.I.N. qui expirent',
        })
      }
      case 'inconnu':
        return { texte: 'Je n’ai pas compris. Je ne connais que Pointage : tapez « aide » pour voir ce que je sais faire.' }
      case 'incomplet': return { texte: `Il me manque : ${i.manque}` }
      case 'ou': {
        const ecran = decrireEcran()
        return { texte: ecran ? `Vous êtes sur : ${ecran}.` : 'Je ne reconnais pas cet écran.' }
      }
      case 'alertes': {
        if (!avecAlertes) return { texte: 'Les alertes ne sont pas ouvertes pour ce compte (option « Alertes automatiques »).' }
        const { data } = await alertes.refetch()
        const l = data ?? []
        return l.length === 0 ? { texte: 'Rien à signaler aujourd’hui.' } : reponseAlertes(l, 'aujourd’hui')
      }
      case 'ouvrir': {
        const e = ECRANS.find((x) => x.cle === i.ecran)!
        if (!peut(e.roles)) return { texte: `${e.libelle} : cet écran n’est pas ouvert pour ce compte.` }
        aller(e.route)
        return { texte: `J’ouvre ${e.libelle.charAt(0).toLowerCase()}${e.libelle.slice(1)}.` }
      }
      case 'feries': {
        const { debut, fin } = bornesMois(i.annee, i.mois)
        const { data, error } = await supabase.from('jours_feries')
          .select('id, company_id, nom, date_debut, date_fin, created_at')
          .or(`company_id.is.null,company_id.eq.${companyId}`)
          .lte('date_debut', fin).gte('date_fin', debut)
        if (error) throw error
        const jours = [...joursFeriesDuMois(data as Ferie[], i.annee, i.mois).entries()].sort()
        const mois = moisLisible(i.annee, i.mois)
        if (jours.length === 0) return { texte: `Aucun jour férié en ${mois}.` }
        return { texte: `Jours fériés de ${mois} :`, lignes: jours.map(([d, nom]) => `${jourLisible(d)} — ${nom}`) }
      }
      case 'actifs': {
        const { count, error } = await supabase.from('employees').select('id', { count: 'exact', head: true })
          .eq('company_id', companyId).eq('actif', true).is('archive_le', null)
        if (error) throw error
        return { texte: `${count ?? 0} agent${(count ?? 0) > 1 ? 's' : ''} actif${(count ?? 0) > 1 ? 's' : ''} dans cette société.` }
      }
      case 'absents': {
        const lettre = i.lettre ?? 'AJ'
        const s = site ? await trouverSite(site) : null
        if (site && !s) return { texte: `Je ne trouve aucun site « ${site.nom} ».` }
        let q = supabase.from('pointages')
          .select('employee_id, employee:employees(nom_prenom), site:sites(name)')
          .eq('company_id', companyId).eq('pointed_on', i.date).neq('status', 'refused')
        q = lettre === 'X' ? q.in('type_garde', LETTRES_TRAVAIL) : q.eq('type_garde', lettre)
        if (s) q = q.in('site_id', s.ids)
        const { data, error } = await q.limit(500)
        if (error) throw error
        const vus = new Map<string, { nom: string; site: string }>()
        for (const p of (data ?? []) as unknown as { employee_id: string; employee: { nom_prenom: string } | null; site: { name: string } | null }[]) {
          if (p.employee) vus.set(p.employee_id, { nom: p.employee.nom_prenom, site: p.site?.name ?? '' })
        }
        const lignes = [...vus.entries()].sort((a, b) => a[1].nom.localeCompare(b[1].nom, 'fr'))
        const [un, plusieurs] = QUI_A[lettre]
        const ou = s ? ` sur ${s.nom}` : ''
        if (lignes.length === 0) return { texte: `Personne n’est marqué ${un} le ${jourLisible(i.date)}${ou}.` }
        const texte = `${lignes.length} ${lignes.length > 1 ? plusieurs : un} le ${jourLisible(i.date)}${ou}${i.compter ? '.' : ' :'}`
        if (i.compter) return { texte }
        return liste(texte, {
          colonnes: s && s.ids.length === 1 ? ['Agent'] : ['Agent', 'Site'],
          lignes: lignes.map(([, v]) => (s && s.ids.length === 1 ? [v.nom] : [v.nom, v.site])),
          ids: lignes.map(([id]) => id), liste: true,
          titre: `${plusieurs} ${formatDateFr(i.date)}${ou}`,
        })
      }
      case 'agents_site': {
        const s = site ? await trouverSite(site) : null
        if (!s) return { texte: `Je ne trouve aucun site « ${site?.nom ?? i.site} ».` }
        if (i.compter) {
          const { count, error } = await supabase.from('employees').select('id', { count: 'exact', head: true })
            .eq('company_id', companyId).in('site_id', s.ids).eq('actif', true).is('archive_le', null)
          if (error) throw error
          return { texte: `${pluriel(count ?? 0, 'agent actif', 'agents actifs')} sur ${s.nom}.` }
        }
        const { data, error } = await supabase.from('employees').select('id, nom_prenom, cin, site:sites(name)')
          .eq('company_id', companyId).in('site_id', s.ids).eq('actif', true).is('archive_le', null)
          .order('nom_prenom').limit(1000)
        if (error) throw error
        const l = (data ?? []) as unknown as { id: string; nom_prenom: string; cin: string | null; site: { name: string } | null }[]
        if (l.length === 0) return { texte: `Aucun agent actif sur ${s.nom}.` }
        const plusieursSites = s.ids.length > 1
        return liste(`${pluriel(l.length, 'agent actif', 'agents actifs')} sur ${s.nom} :`, {
          colonnes: plusieursSites ? ['Agent', 'C.I.N.', 'Annexe'] : ['Agent', 'C.I.N.'],
          lignes: l.map((a) => (plusieursSites ? [a.nom_prenom, a.cin ?? '—', a.site?.name ?? ''] : [a.nom_prenom, a.cin ?? '—'])),
          ids: l.map((a) => a.id), liste: true, titre: `Agents ${s.nom}`,
        })
      }
      case 'contrats_fin': {
        const { debut, fin } = bornesMois(i.annee, i.mois)
        const { data, error } = await supabase.from('contrats_courants')
          .select('employee_id, type_contrat, date_fin').eq('company_id', companyId)
          .gte('date_fin', debut).lte('date_fin', fin).order('date_fin').limit(500)
        if (error) throw error
        const c = (data ?? []) as { employee_id: string; type_contrat: string | null; date_fin: string }[]
        const mois = moisLisible(i.annee, i.mois)
        if (c.length === 0) return { texte: `Aucun contrat ne finit en ${mois}.` }
        const noms = await nomsDesAgents(c.map((x) => x.employee_id))
        return liste(`${pluriel(c.length, 'contrat finit', 'contrats finissent')} en ${mois} :`, {
          colonnes: ['Agent', 'Fin', 'Type'],
          lignes: c.map((x) => [noms.get(x.employee_id) ?? '—', formatDateFr(x.date_fin), x.type_contrat ?? '']),
          ids: c.map((x) => x.employee_id), titre: `Contrats fin ${mois}`,
        })
      }
      case 'demandes_attente': {
        if (!peut(['validator', 'admin', 'rh'])) return { texte: 'Les demandes ne sont pas ouvertes pour ce compte.' }
        const compter = async (rpc: string, filtrer: boolean) => {
          const { data, error } = await supabase.rpc(rpc, { p_company: companyId })
          if (error) return null
          const l = (data ?? []) as { statut?: string }[]
          return filtrer ? l.filter((d) => d.statut === 'en_attente').length : l.length
        }
        const [conges, avances, sorties] = await Promise.all([
          compter('demandes_conge_liste', true), compter('demandes_avance_liste', true),
          compter('demandes_sortie_en_attente', false),
        ])
        const lignes = [
          conges != null ? `Congés : ${conges}` : '', avances != null ? `Avances : ${avances}` : '',
          sorties != null ? `Sorties : ${sorties}` : '',
        ].filter(Boolean)
        const total = (conges ?? 0) + (avances ?? 0) + (sorties ?? 0)
        return {
          texte: total === 0 ? 'Aucune demande en attente.' : `${pluriel(total, 'demande en attente', 'demandes en attente')} :`,
          lignes: total === 0 ? undefined : lignes,
          choix: total === 0 ? undefined : [
            { libelle: 'Ouvrir les demandes', lien: 'demandes' },
            ...(sorties ? [{ libelle: 'Ouvrir les demandes de sortie', lien: 'sortie?vue=demandes' }] : []),
          ],
        }
      }
      case 'sortis': {
        const { debut, fin } = bornesMois(i.annee, i.mois)
        const { data, error } = await supabase.from('employees').select('id, nom_prenom, date_sortie, site:sites(name)')
          .eq('company_id', companyId).gte('date_sortie', debut).lte('date_sortie', fin).order('date_sortie').limit(500)
        if (error) throw error
        const l = (data ?? []) as unknown as { id: string; nom_prenom: string; date_sortie: string; site: { name: string } | null }[]
        const mois = moisLisible(i.annee, i.mois)
        if (l.length === 0) return { texte: `Personne n’est sorti en ${mois}.` }
        return liste(`${pluriel(l.length, 'agent sorti', 'agents sortis')} en ${mois} :`, {
          colonnes: ['Agent', 'Sortie', 'Site'],
          lignes: l.map((a) => [a.nom_prenom, formatDateFr(a.date_sortie), a.site?.name ?? '']),
          ids: l.map((a) => a.id), titre: `Sorties ${mois}`,
        })
      }
      case 'tableau': return tableauDuMois(i, site)
      case 'groupe': {
        const s = site ? await trouverSite(site) : null
        if (!s) return { texte: `Je ne trouve aucun site « ${site?.nom ?? i.site} ».` }
        const { data, error } = await supabase.from('employees').select('id, nom_prenom, date_sortie')
          .eq('company_id', companyId).in('site_id', s.ids).eq('actif', true).is('archive_le', null)
          .order('nom_prenom').limit(500)
        if (error) throw error
        const agents = ((data ?? []) as { id: string; nom_prenom: string; date_sortie: string | null }[])
          .filter((a) => !a.date_sortie || a.date_sortie >= i.date)
        if (agents.length === 0) return { texte: `Aucun agent actif sur ${s.nom}.` }
        return { texte: 'À confirmer :', action: { genre: 'groupe', agents, date: i.date, lettre: i.lettre, site: s.nom }, etat: 'attente' }
      }
      case 'resume_site': return resumerSite(site)
      case 'comparer': return comparer(i, site)
      case 'rappel': {
        const r: Rappel = { id: nouvelId(), texte: i.texte, date: i.date, fait: false }
        setRappels((l) => [...l, r])
        return { texte: `C’est noté : je vous le rappellerai le ${jourLisible(i.date)} — « ${i.texte} ».` }
      }
      case 'rappels': {
        const ouverts = rappels.filter((r) => !r.fait).sort((a, b) => a.date.localeCompare(b.date))
        if (ouverts.length === 0) return { texte: 'Aucun rappel en cours. Dites par exemple « rappelle-moi de valider la paie vendredi ».' }
        return {
          texte: `${pluriel(ouverts.length, 'rappel', 'rappels')} :`,
          choix: ouverts.map((r) => ({ libelle: `${formatDateFr(r.date)} — ${r.texte} (marquer fait)`, rappel: r.id })),
        }
      }
      case 'annuler': {
        const a = derniereAction.current
        if (!a) return { texte: 'Rien à annuler : je n’ai rien changé depuis l’ouverture de cette page.' }
        return { texte: 'Annuler ma dernière action ? À confirmer :', action: { genre: 'annuler', libelle: a.libelle, cases: a.cases }, etat: 'attente' }
      }
      case 'comment': {
        const p = trouverProcedure(i.sujet)
        if (!p) {
          return {
            texte: 'Je n’ai pas d’explication pour ça. Je sais expliquer :',
            choix: PROCEDURES.filter((x) => peut(x.roles)).map((x) => ({ libelle: x.titre, intention: { genre: 'comment', sujet: x.titre } as Intention })),
          }
        }
        return {
          texte: `${p.titre} :`,
          lignes: p.etapes.map((e, k) => `${k + 1}. ${e}`),
          choix: peut(p.roles) ? [{ libelle: `${p.bouton} →`, lien: p.route }] : undefined,
        }
      }
      case 'chercher': {
        const trouves = chercherEchanges(messages.filter((m) => m.texte), i.mots)
        if (trouves.length === 0) return { texte: `Rien sur « ${i.mots} » dans les échanges de ce mois.` }
        return {
          texte: `${pluriel(trouves.length, 'échange trouvé', 'échanges trouvés')} ce mois-ci :`,
          lignes: trouves.slice(-15).map((m) => {
            const d = new Date(m.quand)
            const quand = `${formatDateFr(jourDeCasablancaLocal(d))} ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' })}`
            return `${quand} — ${m.de === 'moi' ? 'Vous' : 'Assistant'} : ${m.texte.length > 90 ? `${m.texte.slice(0, 90)}…` : m.texte}`
          }),
        }
      }
      default: break
    }

    // ── Ce qui porte sur un agent ──
    if (i.genre === 'salaire' && !peut(ROLES_SALAIRE)) {
      return { texte: 'Les salaires ne sont pas ouverts pour ce compte.' }
    }
    if (i.genre === 'fiche' && !peut(ECRANS.find((x) => x.cle === 'employes')!.roles)) {
      return { texte: 'L’écran des employés n’est pas ouvert pour ce compte.' }
    }
    // La liste des documents n'est chargée que pour cette question : elle est lourde.
    const doc = i.genre === 'document'
      ? trouverDocument(i.doc, (await import('../lib/documentsRh')).DOCUMENTS_RH) : null
    if (i.genre === 'document' && !doc) {
      return { texte: `Je ne trouve pas de document RH « ${i.doc} ». Ouvrez les documents RH pour voir la liste.` }
    }
    if (!agent && agentId) {
      // L'agent ouvert à l'écran : pas de recherche par nom.
      const { data } = await supabase.from('employees').select(COLONNES_AGENT).eq('id', agentId).maybeSingle()
      if (data) agent = data as unknown as Agent
    }
    if (!agent) {
      if (!('agent' in i)) return aide()
      const l = await chercherAgents(i.agent, i.genre === 'societe')
      if (l.length === 0) {
        return { texte: `Je ne trouve aucun agent « ${i.agent} »${i.genre === 'societe' ? '' : ' dans cette société'}.` }
      }
      if (l.length > 1) {
        return {
          texte: `${l.length} agents correspondent à « ${i.agent} ». Lequel ?`,
          choix: l.map((a) => ({ libelle: nomAgent(a), agent: a, intention: i })),
        }
      }
      agent = l[0]
    }
    const r = await reponseAgent(i, agent, doc)
    // NOMS CLIQUABLES (option) : la fiche de l'agent d'un clic.
    if (opt.noms && !r.action && i.genre !== 'fiche' && peut(ECRANS.find((x) => x.cle === 'employes')!.roles)) {
      r.agentLien = { id: agent.id, nom: agent.nom_prenom }
    }
    return r
  }

  async function reponseAgent(i: Intention, agent: Agent, doc: { cle: string; libelle: string } | null): Promise<Reponse> {
    switch (i.genre) {
      case 'societe': {
        const { data } = await supabase.from('companies').select('name').eq('id', agent.company_id).maybeSingle()
        const societe = (data as { name: string } | null)?.name ?? 'une société que ce compte ne voit pas'
        return { texte: `${agent.nom_prenom} est chez ${societe}${agent.site ? `, sur le site ${agent.site.name}` : ''}${agent.date_sortie ? ` (sorti le ${formatDateFr(agent.date_sortie)})` : ''}.` }
      }
      case 'site':
        return { texte: agent.site
          ? `${agent.nom_prenom} travaille sur le site ${agent.site.name}${agent.date_sortie ? ` (sorti le ${formatDateFr(agent.date_sortie)})` : ''}.`
          : `${agent.nom_prenom} n’a pas de site sur sa fiche.` }
      case 'jours': {
        const { data, error } = await supabase.rpc('jours_du_mois', {
          p_company: agent.company_id, p_annee: i.annee, p_mois: i.mois,
        })
        if (error) throw error
        const j = ((data ?? {}) as Record<string, { travailles: number; conge: number; maladie: number }>)[agent.id]
        const mois = moisLisible(i.annee, i.mois)
        if (!j) return { texte: `Aucun jour pointé pour ${agent.nom_prenom} en ${mois}.` }
        const plus = [j.conge ? `${j.conge} de congé` : '', j.maladie ? `${j.maladie} de maladie` : ''].filter(Boolean)
        return { texte: `${agent.nom_prenom} : ${j.travailles} jour${j.travailles > 1 ? 's' : ''} travaillé${j.travailles > 1 ? 's' : ''} en ${mois}${plus.length ? ` (et ${plus.join(', ')})` : ''}.` }
      }
      case 'expliquer': return expliquerJours(agent, i.annee, i.mois)
      case 'salaire': {
        const e = await lireFiche(agent.id) as { salaire?: number | null; salaire_net?: number | null; mode_paiement?: string | null }
        if (e.salaire == null) return { texte: `Pas de salaire sur la fiche de ${agent.nom_prenom}.` }
        return {
          montant: true,
          texte: `Salaire sur la fiche de ${agent.nom_prenom} : ${formatDH(e.salaire)}${e.mode_paiement === 'heure' ? ' (paie à l’heure)' : ''}.`,
          lignes: e.salaire_net != null ? [`Net annoncé : ${formatDH(e.salaire_net)}`] : undefined,
        }
      }
      case 'contrat': {
        const { data, error } = await supabase.from('contrats_courants')
          .select('numero, type_contrat, date_debut, date_fin, poste, statut, jours_restants')
          .eq('employee_id', agent.id).limit(1).maybeSingle()
        if (error) throw error
        const c = data as { numero: string | null; type_contrat: string | null; date_debut: string | null; date_fin: string | null;
                            poste: string | null; jours_restants: number | null } | null
        if (!c) return { texte: `Pas de contrat en cours pour ${agent.nom_prenom}.` }
        const reste = c.jours_restants != null
          ? (c.jours_restants < 0 ? ` — fini depuis ${pluriel(-c.jours_restants, 'jour')}` : ` — encore ${pluriel(c.jours_restants, 'jour')}`) : ''
        return {
          texte: c.date_fin
            ? `Contrat de ${agent.nom_prenom} : ${c.type_contrat ?? 'contrat'} jusqu’au ${formatDateFr(c.date_fin)}${reste}.`
            : `Contrat de ${agent.nom_prenom} : ${c.type_contrat ?? 'contrat'} sans date de fin.`,
          lignes: [c.date_debut ? `Début : ${formatDateFr(c.date_debut)}` : '', c.poste ? `Poste : ${c.poste}` : '',
                   c.numero ? `N° ${c.numero}` : ''].filter(Boolean),
        }
      }
      case 'cin': {
        const e = await lireFiche(agent.id) as { cin?: string | null; cin_valide_jusqu_au?: string | null }
        if (!e.cin) return { texte: `Pas de C.I.N. sur la fiche de ${agent.nom_prenom}.` }
        const v = e.cin_valide_jusqu_au
        const etat = v ? (v < jour ? ` — expirée depuis le ${formatDateFr(v)} !` : ` — valide jusqu’au ${formatDateFr(v)}`) : ' (date de validité non saisie)'
        return { texte: `C.I.N. de ${agent.nom_prenom} : ${e.cin}${etat}.` }
      }
      case 'telephone': {
        const e = await lireFiche(agent.id) as { telephone?: string | null }
        return { texte: e.telephone ? `Téléphone de ${agent.nom_prenom} : ${e.telephone}.` : `Pas de téléphone sur la fiche de ${agent.nom_prenom}.` }
      }
      case 'embauche': {
        const e = await lireFiche(agent.id) as { date_embauche?: string | null }
        if (!e.date_embauche) return { texte: `Pas de date d’embauche sur la fiche de ${agent.nom_prenom}.` }
        const [a1, m1, j1] = e.date_embauche.split('-').map(Number)
        const [a2, m2, j2] = (agent.date_sortie ?? jour).split('-').map(Number)
        let mois = (a2 - a1) * 12 + (m2 - m1) - (j2 < j1 ? 1 : 0)
        if (mois < 0) mois = 0
        const anc = [Math.floor(mois / 12) ? pluriel(Math.floor(mois / 12), 'an') : '', mois % 12 ? `${mois % 12} mois` : '']
          .filter(Boolean).join(' et ') || 'moins d’un mois'
        return { texte: `${agent.nom_prenom} : embauché le ${formatDateFr(e.date_embauche)} — ancienneté ${anc}${agent.date_sortie ? ` (sorti le ${formatDateFr(agent.date_sortie)})` : ''}.` }
      }
      case 'fiche':
        aller(`employes?agent=${agent.id}`)
        return { texte: `J’ouvre la fiche de ${agent.nom_prenom}.` }
      case 'document':
        aller(`documents?doc=${doc!.cle}&agent=${agent.id}`)
        return { texte: `J’ouvre « ${doc!.libelle} » pour ${agent.nom_prenom}.` }
      case 'pointer': {
        // COCHER LE POINTAGE (option) : les règles de la grille vérifiées avant, et la case d'avant montrée.
        if (opt.cocher) {
          const v = await verifierCase(agent, i.date)
          if (v.refus) return { texte: v.refus }
          if (v.avant === i.lettre) {
            return { texte: `Rien à changer : ${agent.nom_prenom} est déjà en ${i.lettre} (${LIBELLE_LETTRE[i.lettre]}) le ${jourLisible(i.date)}.` }
          }
          return {
            texte: 'Voici ce qui va changer dans la grille. À confirmer :',
            action: { genre: 'pointer', agent, date: i.date, lettre: i.lettre, avant: v.avant },
            etat: 'attente',
          }
        }
        return {
          texte: 'À confirmer :',
          action: { genre: 'pointer', agent, date: i.date, lettre: i.lettre },
          etat: 'attente',
        }
      }
      case 'effacer': {
        if (opt.cocher) {
          const v = await verifierCase(agent, i.date)
          if (v.refus) return { texte: v.refus }
        }
        const { data, error } = await supabase.from('pointages').select('id, type_garde')
          .eq('employee_id', agent.id).eq('pointed_on', i.date)
        if (error) throw error
        const pointages = (data ?? []) as { id: string; type_garde: string | null }[]
        if (pointages.length === 0) return { texte: `Rien à effacer : la case de ${agent.nom_prenom} est vide le ${jourLisible(i.date)}.` }
        return { texte: 'À confirmer :', action: { genre: 'effacer', agent, date: i.date, pointages }, etat: 'attente' }
      }
      default:
        return aide()
    }
  }

  /**
   * Les règles de la grille, vérifiées avant de proposer une case
   * (option « Cocher le pointage ») : les mêmes droits que la grille,
   * pas de jour à venir, pas avant l'embauche ni après la sortie, pas
   * un mois dont la paie est validée. La base refuse de toute façon ;
   * on le dit avant de demander la confirmation. `avant` : la case telle
   * qu'elle est.
   */
  async function verifierCase(agent: Agent, date: string): Promise<{ refus?: string; avant: string | null }> {
    if (!aLeDroit(role, ['validator', 'admin'])) {
      return { refus: 'Le pointage se coche par les validateurs et les administrateurs, comme dans la grille.', avant: null }
    }
    if (date > jour) return { refus: `Le ${jourLisible(date)} n’est pas encore passé : la grille ne pointe pas l’avenir.`, avant: null }
    const [fiche, periode, cases] = await Promise.all([
      lireFiche(agent.id),
      supabase.from('periodes_paie').select('statut').eq('company_id', agent.company_id)
        .eq('annee', Number(date.slice(0, 4))).eq('mois', Number(date.slice(5, 7))).maybeSingle(),
      supabase.from('pointages').select('type_garde').eq('employee_id', agent.id).eq('pointed_on', date).limit(1),
    ])
    const e = fiche as { date_embauche?: string | null; date_sortie?: string | null }
    if (e.date_embauche && date < e.date_embauche) {
      return { refus: `${agent.nom_prenom} n’était pas encore embauché le ${jourLisible(date)} (embauche le ${formatDateFr(e.date_embauche)}).`, avant: null }
    }
    if (e.date_sortie && date > e.date_sortie) {
      return { refus: `${agent.nom_prenom} est sorti le ${formatDateFr(e.date_sortie)} : la case du ${jourLisible(date)} ne se pointe plus.`, avant: null }
    }
    if ((periode.data as { statut?: string } | null)?.statut === 'paie_validee') {
      return { refus: `La paie de ${moisLisible(Number(date.slice(0, 4)), Number(date.slice(5, 7)))} est validée : le pointage de ce mois est verrouillé.`, avant: null }
    }
    const avant = ((cases.data ?? []) as { type_garde: string | null }[])[0]?.type_garde ?? null
    return { avant }
  }

  /** Les tâches du jour (option) : les alertes de la cloche déjà lues, les rappels, la fin du mois. */
  async function lireTaches(): Promise<Tache[]> {
    let statut: string | null = null
    if (Number(jour.slice(8, 10)) >= 25 && peut(['validator', 'admin', 'rh'])) {
      const { data } = await supabase.from('periodes_paie').select('statut').eq('company_id', companyId)
        .eq('annee', Number(jour.slice(0, 4))).eq('mois', Number(jour.slice(5, 7))).maybeSingle()
      statut = (data as { statut?: string } | null)?.statut ?? 'ouvert'
    }
    return tachesDuJour(avecAlertes ? alertes.data ?? [] : [], opt.rappels ? rappels : [], jour, statut)
  }

  function reponseTaches(l: Tache[], auto: boolean): Reponse {
    if (l.length === 0) return { texte: 'Rien d’urgent aujourd’hui : tout est à jour.' }
    return {
      texte: auto ? `Bonjour. Je vous propose ${pluriel(l.length, 'chose', 'choses')} à faire aujourd’hui :`
        : `À faire aujourd’hui (${l.length}) :`,
      taches: l,
    }
  }

  /**
   * « Donne-moi un résumé de ce que tu vois » (option) : ce que montre
   * la page ouverte, d'après ce qu'elle publie et quelques lectures
   * légères — les mêmes réponses que les questions une à une.
   */
  async function resumerEcran(): Promise<Reponse> {
    const ecran = decrireEcran()
    if (!page || !ecran) return { texte: 'Je ne reconnais pas cet écran. Ouvrez une page de Pointage et redemandez-moi.' }
    const seg = page.segment
    const textes = async (l: Intention[]) => (await Promise.all(l.map((x) => traiter(x).catch(() => null))))
      .filter((r): r is Reponse => Boolean(r?.texte)).map((r) => r.texte.replace(/ :$/, '.'))
    const an = Number(jour.slice(0, 4))
    const mo = Number(jour.slice(5, 7))
    if ((seg === 'validation' || seg === 'pointage') && ctx.sites?.length) {
      const r = await resumerSite({ ids: ctx.sites.map((x) => x.id), nom: ctx.titreSite ?? ctx.sites.map((x) => x.nom).join(', ') })
      return { ...r, texte: `Vous êtes sur ${ecran}.\n${r.texte}` }
    }
    if (seg === 'employes' && ctx.agent) {
      const { data } = await supabase.from('employees').select(COLONNES_AGENT).eq('id', ctx.agent.id).maybeSingle()
      if (data) {
        const a = data as unknown as Agent
        const genres: Intention[] = [
          { genre: 'site', agent: a.nom_prenom }, { genre: 'embauche', agent: a.nom_prenom },
          { genre: 'contrat', agent: a.nom_prenom }, { genre: 'cin', agent: a.nom_prenom },
          { genre: 'jours', agent: a.nom_prenom, annee: ctx.annee ?? an, mois: ctx.mois ?? mo },
        ]
        const lignes = (await Promise.all(genres.map((x) => reponseAgent(x, a, null).catch(() => null))))
          .filter((r): r is Reponse => Boolean(r?.texte)).map((r) => r.texte)
        return { texte: `Vous êtes sur la fiche de ${a.nom_prenom} :`, lignes, agentLien: undefined }
      }
    }
    if (seg === 'employes') {
      return { texte: `Vous êtes sur ${ecran}. En bref :`, lignes: await textes([
        { genre: 'actifs' }, { genre: 'sortis', annee: an, mois: mo }, { genre: 'contrats_fin', annee: an, mois: mo },
      ]) }
    }
    if (seg === 'paie' || seg === 'bulletins') {
      const a = ctx.annee ?? an
      const m = ctx.mois ?? mo
      const { data } = await supabase.from('periodes_paie').select('statut').eq('company_id', companyId)
        .eq('annee', a).eq('mois', m).maybeSingle()
      const statut = (data as { statut?: string } | null)?.statut
      const ETATS: Record<string, string> = {
        ouvert: 'ouverte, elle suit le pointage', pointage_valide: 'pointage validé, paie à préparer',
        validation_demandee: 'validation demandée, elle attend l’administrateur', paie_validee: 'validée et verrouillée',
        reouverture_demandee: 'réouverture demandée',
      }
      return { texte: `Vous êtes sur ${ecran}. En bref :`, lignes: [
        `Paie de ${moisLisible(a, m)} : ${statut ? ETATS[statut] ?? statut : 'pas encore créée'}`,
        ...(ctx.titreSite ? [`Filtre : ${ctx.titreSite}`] : []),
        ...await textes([{ genre: 'sortis', annee: a, mois: m }, { genre: 'contrats_fin', annee: a, mois: m }]),
      ] }
    }
    if (seg === 'demandes' || seg === 'conges') {
      return { texte: `Vous êtes sur ${ecran}. En bref :`, lignes: await textes([
        { genre: 'demandes_attente' }, { genre: 'absents', date: jour, lettre: 'C', compter: true },
      ]) }
    }
    const l = avecAlertes ? alertes.data ?? [] : []
    return {
      texte: `Vous êtes sur ${ecran}.`,
      lignes: [
        ...(avecAlertes ? [`${pluriel(l.length, 'alerte', 'alertes')} aujourd’hui dans la cloche`] : []),
        ...await textes([{ genre: 'absents', date: jour, lettre: 'AJ', compter: true }]),
      ],
      choix: deLEcran.length ? deLEcran.slice(0, 3).map((q) => ({ libelle: q, question: q })) : undefined,
    }
  }

  async function nomsDesAgents(ids: string[]): Promise<Map<string, string>> {
    const uniques = [...new Set(ids)]
    if (uniques.length === 0) return new Map()
    const { data } = await supabase.from('employees').select('id, nom_prenom').in('id', uniques.slice(0, 500))
    return new Map(((data ?? []) as { id: string; nom_prenom: string }[]).map((e) => [e.id, e.nom_prenom]))
  }

  /** Le tableau du mois : une ligne par agent, une colonne par lettre, et les totaux. */
  async function tableauDuMois(i: Extract<Intention, { genre: 'tableau' }>, site?: SiteResolu): Promise<Reponse> {
    const s = site ? await trouverSite(site) : null
    if (site && !s) return { texte: `Je ne trouve aucun site « ${site.nom} ».` }
    const { debut, fin } = bornesMois(i.annee, i.mois)
    const types = i.lettres.flatMap((l) => (l === 'X' ? LETTRES_TRAVAIL : [l]))
    const lignes = await toutLire<{ employee_id: string; type_garde: string; employee: { nom_prenom: string } | null }>((de, a) => {
      let q = supabase.from('pointages').select('employee_id, type_garde, employee:employees(nom_prenom)')
        .eq('company_id', companyId).gte('pointed_on', debut).lte('pointed_on', fin)
        .in('type_garde', types).neq('status', 'refused')
      if (s) q = q.in('site_id', s.ids)
      return q.order('employee_id').range(de, a)
    })
    const mois = moisLisible(i.annee, i.mois)
    const ou = s ? ` — ${s.nom}` : ''
    if (lignes.length === 0) {
      return { texte: `Aucun ${i.lettres.map((l) => LIBELLE_LETTRE[l].toLowerCase()).join(', ')} en ${mois}${ou}.` }
    }
    const parAgent = new Map<string, { nom: string; n: Record<string, number> }>()
    for (const p of lignes) {
      const l = LETTRES_TRAVAIL.includes(p.type_garde) ? 'X' : p.type_garde
      const a = parAgent.get(p.employee_id) ?? { nom: p.employee?.nom_prenom ?? '—', n: {} }
      a.n[l] = (a.n[l] ?? 0) + 1
      parAgent.set(p.employee_id, a)
    }
    const rang = [...parAgent.entries()].sort((a, b) => a[1].nom.localeCompare(b[1].nom, 'fr'))
    const totaux = i.lettres.map((l) => rang.reduce((t, [, a]) => t + (a.n[l] ?? 0), 0))
    return {
      texte: `${i.lettres.map((l) => LIBELLE_LETTRE[l]).join(', ')} — ${mois}${ou} (${pluriel(rang.length, 'agent')}) :`,
      tableau: {
        colonnes: ['Agent', ...i.lettres.map((l) => `${LIBELLE_LETTRE[l]} (${l === 'AJ' ? 'A' : l})`)],
        lignes: [...rang.map(([, a]) => [a.nom, ...i.lettres.map((l) => a.n[l] ?? 0)]), ['Total', ...totaux]],
        ids: [...rang.map(([id]) => id), null],
        total: true,
        titre: `Tableau ${mois}${ou}`,
      },
    }
  }

  /** « Résume ce site » : effectif, absences du jour, fiches manquantes. */
  async function resumerSite(site?: SiteResolu): Promise<Reponse> {
    const s = site ? await trouverSite(site) : null
    if (!s) return { texte: site ? `Je ne trouve aucun site « ${site.nom} ».` : 'Il me manque : le nom du site.' }
    const [effectif, jourJ, fiches] = await Promise.all([
      supabase.from('employees').select('id', { count: 'exact', head: true })
        .eq('company_id', companyId).in('site_id', s.ids).eq('actif', true).is('archive_le', null),
      supabase.from('pointages').select('type_garde').eq('company_id', companyId).eq('pointed_on', jour)
        .in('site_id', s.ids).neq('status', 'refused').limit(2000),
      peut(['validator', 'admin', 'rh'])
        ? supabase.rpc('fiches_manquantes', { p_company: companyId, p_jour: jour })
        : Promise.resolve({ data: null, error: null }),
    ])
    if (effectif.error) throw effectif.error
    const n: Record<string, number> = {}
    for (const p of (jourJ.data ?? []) as { type_garde: string | null }[]) {
      const l = p.type_garde && LETTRES_TRAVAIL.includes(p.type_garde) ? 'X' : (p.type_garde ?? '')
      n[l] = (n[l] ?? 0) + 1
    }
    const manquantes = fiches.error || !fiches.data ? null
      : (fiches.data as { site_id: string }[]).filter((f) => s.ids.includes(f.site_id)).length
    const pointes = (jourJ.data ?? []).length
    return {
      texte: `${s.nom} — ${jourLisible(jour)} :`,
      lignes: [
        `Effectif : ${pluriel(effectif.count ?? 0, 'agent actif', 'agents actifs')}`,
        `Pointés aujourd’hui : ${pointes} (présents ${n.X ?? 0}, repos ${n.R ?? 0})`,
        `Absents ${n.AJ ?? 0} · malades ${n.M ?? 0} · en congé ${n.C ?? 0}`,
        ...(manquantes != null ? [`Fiches de superviseur manquantes aujourd’hui : ${manquantes}`] : []),
      ],
      choix: peut(['validator', 'admin', 'rh']) ? [{ libelle: `Tableau du mois de ${s.nom}`,
        intention: { genre: 'tableau', lettres: ['AJ', 'M', 'C', 'R'], site: s.nom, annee: Number(jour.slice(0, 4)), mois: Number(jour.slice(5, 7)) } as Intention }] : undefined,
    }
  }

  /** Deux mois (ou plus) côte à côte, avec un petit graphique. */
  async function comparer(i: Extract<Intention, { genre: 'comparer' }>, site?: SiteResolu): Promise<Reponse> {
    const s = site ? await trouverSite(site) : null
    if (site && !s) return { texte: `Je ne trouve aucun site « ${site.nom} ».` }
    const types = i.mesure === 'travail' ? LETTRES_TRAVAIL : [i.mesure]
    const comptes = await Promise.all(i.periodes.map(async (p) => {
      const { debut, fin } = bornesMois(p.annee, p.mois)
      let q = supabase.from('pointages').select('id', { count: 'exact', head: true })
        .eq('company_id', companyId).gte('pointed_on', debut).lte('pointed_on', fin)
        .in('type_garde', types).neq('status', 'refused')
      if (s) q = q.in('site_id', s.ids)
      const { count, error } = await q
      if (error) throw error
      return count ?? 0
    }))
    const quoi = i.mesure === 'travail' ? 'Jours travaillés (X, XX, RT)' : `${LIBELLE_LETTRE[i.mesure]} (${i.mesure === 'AJ' ? 'A' : i.mesure})`
    const barres = i.periodes.map((p, k) => ({ libelle: `${MOIS_FR[p.mois - 1].slice(0, 4)}. ${p.annee}`, valeur: comptes[k] }))
    const a = comptes[comptes.length - 2] ?? 0
    const b = comptes[comptes.length - 1] ?? 0
    const ecart = b - a
    return {
      texte: `${quoi}${s ? ` — ${s.nom}` : ''} : ${i.periodes.map((p, k) => `${moisLisible(p.annee, p.mois)} ${comptes[k]}`).join(' · ')}`
        + `${comptes.length >= 2 ? ` (${ecart === 0 ? 'pareil' : `${ecart > 0 ? '+' : ''}${ecart}${a ? `, ${ecart > 0 ? '+' : ''}${Math.round((ecart / a) * 100)} %` : ''}`}).` : '.'}`,
      graphique: barres,
    }
  }

  /** « Pourquoi Karim a 18 jours ? » : les lettres du mois, comptées, et leurs dates. */
  async function expliquerJours(agent: Agent, annee: number, mois: number): Promise<Reponse> {
    const { debut, fin } = bornesMois(annee, mois)
    const [cases, total] = await Promise.all([
      supabase.from('pointages').select('pointed_on, type_garde').eq('employee_id', agent.id)
        .gte('pointed_on', debut).lte('pointed_on', fin).neq('status', 'refused').order('pointed_on'),
      supabase.rpc('jours_du_mois', { p_company: agent.company_id, p_annee: annee, p_mois: mois }),
    ])
    if (cases.error) throw cases.error
    const l = (cases.data ?? []) as { pointed_on: string; type_garde: string | null }[]
    const m = moisLisible(annee, mois)
    if (l.length === 0) return { texte: `Aucune case remplie pour ${agent.nom_prenom} en ${m}.` }
    const parLettre = new Map<string, number[]>()
    for (const c of l) {
      const k = c.type_garde ?? '?'
      parLettre.set(k, [...(parLettre.get(k) ?? []), Number(c.pointed_on.slice(8, 10))])
    }
    const ordre = ['X', 'XX', 'RT', 'X05', 'R', 'M', 'C', 'AJ']
    const lettres = [...parLettre.keys()].sort((a, b) => (ordre.indexOf(a) + 99) % 99 - (ordre.indexOf(b) + 99) % 99)
    const officiel = total.error ? null
      : ((total.data ?? {}) as Record<string, { travailles: number }>)[agent.id]?.travailles ?? null
    return {
      texte: `${agent.nom_prenom} — les cases de ${m} :`,
      lignes: [
        ...lettres.map((k) => {
          const libelle = (LIBELLE_LETTRE as Record<string, string>)[k] ?? k
          return `${k === 'AJ' ? 'A' : k} (${libelle}) : ${parLettre.get(k)!.length} — le ${parLettre.get(k)!.join(', ')}`
        }),
        ...(officiel != null ? [`Jours travaillés retenus : ${officiel} (calcul de la base, jours_du_mois — le même que La Paie). La paie n’est pas recalculée ici.`] : []),
      ],
    }
  }

  /* ═══════ LES MESSAGES QUE L'ASSISTANT PREND L'INITIATIVE D'ÉCRIRE ═══════ */

  /** Un agent pointé sur deux sites différents le même jour, ce mois-ci. */
  async function chercherDoublonsDeSite() {
    const debut = `${jour.slice(0, 8)}01`
    const l = await toutLire<{ employee_id: string; site_id: string; pointed_on: string }>((de, a) =>
      supabase.from('pointages').select('employee_id, site_id, pointed_on')
        .eq('company_id', companyId).gte('pointed_on', debut).lte('pointed_on', jour)
        .not('type_garde', 'is', null).neq('status', 'refused').order('pointed_on').range(de, a))
    const parCase = new Map<string, Set<string>>()
    for (const p of l) {
      const k = `${p.employee_id}|${p.pointed_on}`
      parCase.set(k, (parCase.get(k) ?? new Set()).add(p.site_id))
    }
    const doublons = [...parCase.entries()].filter(([, s]) => s.size > 1)
      .map(([k, s]) => ({ employee_id: k.split('|')[0], date: k.split('|')[1], sites: [...s] }))
    if (doublons.length === 0) return
    const [noms, sites] = await Promise.all([
      nomsDesAgents(doublons.map((d) => d.employee_id)),
      supabase.from('sites').select('id, name').in('id', [...new Set(doublons.flatMap((d) => d.sites))]),
    ])
    const nomSite = new Map(((sites.data ?? []) as { id: string; name: string }[]).map((x) => [x.id, x.name]))
    doublons.sort((a, b) => a.date.localeCompare(b.date))
    ajouter('assistant', {
      texte: `À vérifier : ${pluriel(doublons.length, 'case', 'cases')} où un agent est pointé sur deux sites le même jour, ce mois-ci :`,
      tableau: {
        colonnes: ['Agent', 'Jour', 'Sites'],
        lignes: doublons.slice(0, 100).map((d) => [noms.get(d.employee_id) ?? '—', formatDateFr(d.date),
                                                   d.sites.map((x) => nomSite.get(x) ?? '?').join(' + ')]),
        ids: doublons.slice(0, 100).map((d) => d.employee_id),
        titre: 'Deux sites le même jour',
      },
    })
  }

  /** Le point du matin : alertes, absents du jour, rappels, fiches manquantes. */
  async function pointDuMatin() {
    const [absents, fiches] = await Promise.all([
      supabase.from('pointages').select('id', { count: 'exact', head: true })
        .eq('company_id', companyId).eq('pointed_on', jour).eq('type_garde', 'AJ').neq('status', 'refused'),
      peut(['validator', 'admin', 'rh'])
        ? supabase.rpc('fiches_manquantes', { p_company: companyId, p_jour: jour })
        : Promise.resolve({ data: null, error: null }),
    ])
    const dus = rappels.filter((r) => !r.fait && r.date <= jour).length
    const lignes = [
      ...(avecAlertes ? [`${pluriel((alertes.data ?? []).length, 'alerte')} dans la cloche`] : []),
      ...(absents.error ? [] : [`${pluriel(absents.count ?? 0, 'absent')} marqué${(absents.count ?? 0) > 1 ? 's' : ''} aujourd’hui`]),
      ...(opt.rappels ? [`${pluriel(dus, 'rappel')} pour aujourd’hui`] : []),
      ...(fiches.error || !fiches.data ? [] : [`${pluriel((fiches.data as unknown[]).length, 'fiche de superviseur manquante', 'fiches de superviseur manquantes')}`]),
    ]
    ajouter('assistant', { texte: `Bonjour. Le point du ${jourLisible(jour)} :`, lignes })
  }

  /* ═══════ RÉPONDRE ═══════ */

  function aller(route: string) {
    naviguer(`/c/${companyId}/${route}`)
    // Sur un téléphone, le panneau couvre l'écran : on le ferme.
    if (window.innerWidth < 768) setOuvert(false)
  }

  /* ═══════ LES 119 IDÉES : L'ENVIRONNEMENT, ET LA FIN DE CHAQUE RÉPONSE ═══════ */

  const majPrefs = (p: Partial<Preferences>) => setPrefs((x) => ({ ...x, ...p }))

  function env(): EnvPlus {
    return {
      companyId, role, userId, jour, ctx, admin: estAdministrateur(role), peut,
      chercherAgents: (nom) => chercherAgents(nom, false),
      trouverSite, aller, prefs: { ...prefs, derniereVisite: visitePrecedente.current }, majPrefs,
      dernierGroupe: dernierGroupe.current,
      questionsDuJour: messages.filter((m) => m.de === 'moi' && m.quand.slice(0, 10) === new Date().toISOString().slice(0, 10))
        .map(({ texte, quand }) => ({ texte, quand })),
      peutAgir: !(a(30) || a(53)) || peutAgir,
      dernierAgent: dernierAgent.current,
      ajouterRappel: (texte, date) => setRappels((l) => [...l, { id: nouvelId(), texte, date, fait: false }]),
      versionApp: typeof __VERSION_APP__ === 'string' ? __VERSION_APP__ : '?',
    }
  }

  function env2(): EnvPlus2 {
    return {
      ...env(), societes: idees2.societes, dernierRefus: dernierRefus.current, habitudes,
      peutAgir: env().peutAgir || idees2.delegue,
      echanges: messages.map(({ de, texte, quand }) => ({ de, texte, quand })),
      derniereAction: derniereAction.current?.cases.map((c) => ({ employee_id: c.employee_id, nom: c.nom, date: c.date })) ?? null,
    }
  }

  /** Ce que toute réponse fait en sortant : la liste retenue (114), l'agent (115), la longueur (57), la question. */
  function finir(r: Reponse, question?: string): Reponse {
    const x: Reponse = { ...r, question, ...(r.action && !r.etat ? { etat: 'attente' as const } : {}) }
    // 209 : téléphone et C.I.N. masqués, sauf si la question les demande.
    if (b(209) && !demandePrive(question ?? '')) {
      x.texte = masquerPrive(x.texte)
      if (x.lignes) x.lignes = x.lignes.map(masquerPrive)
      if (x.tableau) x.tableau = { ...x.tableau, lignes: x.tableau.lignes.map((l) => l.map((c) => (typeof c === 'string' ? masquerPrive(c) : c))) }
    }
    // 185 : une question en lettres arabes, les mots connus de la réponse en arabe.
    if (b(185) && question && ecritEnArabe(question)) {
      x.texte = versArabe(x.texte)
      if (x.lignes) x.lignes = x.lignes.map(versArabe)
      x.rtl = true
    }
    // 267 : rien trouvé — pourquoi, et une question plus large.
    if (b(267) && question && !r.action && /^(Aucun|Aucune|Personne|Rien ne|Rien à|Rien trouvé|Je ne trouve)/.test(r.texte) && !r.choix?.length) {
      const large = question.replace(/\b(aujourd[’']?hui|hier|demain|ce mois|cette semaine)\b/gi, 'ce mois').replace(/\s+(à|a|sur|au)\s+[\p{L} ]+$/u, '')
      x.lignes = [...(x.lignes ?? []), 'Rien ne correspond à ces conditions (période, site ou nom). Essayez plus large :']
      x.choix = [{ libelle: large === question ? `${question} (ce mois)` : large, question: large === question ? `${question} ce mois` : large }]
    }
    // 139 : mode débutant, chaque réponse dit où cliquer.
    if (b(139) && prefs.debutant) {
      const aide: string[] = []
      if (r.action) aide.push('Vérifiez ce qui est listé, puis touchez « Oui » pour le faire ou « Non » pour annuler. Rien ne change avant.')
      if (r.source) aide.push(`Pour voir l’écran : touchez « ${r.source.libelle} » sous la réponse.`)
      if (aide.length) x.lignes = [...(x.lignes ?? []), ...aide]
    }
    // 211 : comment le chiffre a été compté.
    if (b(211) && !x.calcul && (r.chiffre || r.tableau?.total)) x.calcul = CALCUL_PAR_DEFAUT
    if (r.groupe) dernierGroupe.current = r.groupe
    else if (r.tableau?.ids?.some(Boolean)) dernierGroupe.current = { ids: r.tableau.ids.filter(Boolean) as string[], libelle: 'cette liste' }
    if (r.agentLien) dernierAgent.current = r.agentLien
    if (a(57) && prefs.longueur === 'court') {
      const l = raccourcir(r.lignes, true)
      const t = raccourcir(r.tableau?.lignes, true, 8)
      if (l.caches || t.caches) {
        x.complet = { lignes: r.lignes, tableau: r.tableau }
        x.lignes = l.liste
        if (r.tableau) x.tableau = { ...r.tableau, lignes: t.liste ?? [], ids: r.tableau.ids?.slice(0, 8) }
      }
    }
    return x
  }

  /** Une ligne au journal de l'assistant (29) : sans attendre, sans bloquer. */
  function journaliser(action: string) {
    if (!a(29)) return
    void partageEcrire(env(), 'journal', { action, par: role }).then(() => { /* rien */ })
  }

  const cleCache = (t: string) => `${companyId}|${t.trim().toLowerCase().replace(/\s+/g, ' ')}`

  async function repondre(i: Intention, agent?: Agent, question?: string) {
    setOccupe(true)
    const q = question ? cleCache(question) : null
    try {
      // RÉPONSES RAPIDES (54) : la même question dans la minute.
      const deja = q && a(54) ? cache.current.get(q) : undefined
      if (deja && Date.now() - deja.quand < 60_000 && !['pointer', 'effacer', 'groupe', 'annuler', 'rappel'].includes(i.genre)) {
        ajouter('assistant', { ...deja.r }); return
      }
      // « lui » (115) : le dernier agent cité, quand aucune fiche n'est ouverte.
      const c = a(115) && !ctx.agent && dernierAgent.current ? { ...ctx, agent: dernierAgent.current } : ctx
      const r = resoudreContexte(i, c, opt.ici)
      // QUESTION DE RETOUR (77) : il manque un nom — la réponse suivante complète la question.
      if (r.intention.genre === 'incomplet' && a(77) && question && /nom/i.test(r.intention.manque)) {
        enAttente.current = question
        ajouter('assistant', { texte: `${r.intention.manque.replace(/\.$/, '')} ? Tapez-le simplement, je complète votre question.` })
        return
      }
      // ROUTINE (62) : les sites regardés.
      if (a(62) && r.site?.nom) majPrefs({ sitesVus: { ...(prefs.sitesVus ?? {}), [r.site.nom]: (prefs.sitesVus?.[r.site.nom] ?? 0) + 1 } })
      const rep = await traiter(r.intention, agent, r.site, r.agentId)
      // LE GARDE-FOU (24) et LE DÉTAIL AVANT CONFIRMATION (52) sur les actions d'avant.
      if (rep.action?.genre === 'pointer' && a(24)) {
        rep.avertissements = (await preparerCases(env(), [{ agent: rep.action.agent, date: rep.action.date, lettre: rep.action.lettre }], true)).avert
      }
      if (rep.action?.genre === 'groupe' && (a(52) || a(24))) {
        const g = rep.action
        const p = await preparerCases(env(), g.agents.map((x) => ({ agent: { ...x, cin: null, matricule: null, company_id: companyId, site_id: null, date_sortie: null, site: null }, date: g.date, lettre: g.lettre })), a(24))
        if (a(52)) rep.details = p.details
        rep.avertissements = p.avert
      }
      if (rep.action && (a(30) || a(53)) && !peutAgir) {
        ajouter('assistant', { texte: 'Ce compte est en lecture seule pour l’assistant : je peux répondre, pas agir.' }); return
      }
      const fin = finir(rep, question)
      ajouter('assistant', fin)
      if (q && !rep.action) {
        cache.current.set(q, { r: fin, quand: Date.now() })
        if (a(55) && !rep.montant) ecrireLocal(`${cleMemoire}:hl:${q}`, { r: { texte: fin.texte, lignes: fin.lignes, tableau: fin.tableau }, quand: new Date().toISOString() })
      }
    } catch (e) {
      // HORS CONNEXION (55) : la dernière réponse connue à la même question.
      const hl = q && a(55) ? lireLocal<{ r: Reponse; quand: string }>(`${cleMemoire}:hl:${q}`) : null
      if (hl && (!navigator.onLine || /fetch|network|réseau|Failed/i.test(String((e as Error)?.message)))) {
        ajouter('assistant', { ...hl.r, texte: `Pas de connexion. Dernière réponse connue (${new Date(hl.quand).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}) : ${hl.r.texte}` })
      } else {
        ajouter('assistant', { texte: `Je n’ai pas pu répondre : ${messageErreur(e as Error) || 'erreur inconnue'}.` })
      }
    } finally {
      setOccupe(false)
    }
  }

  async function repondrePlus(i: Plus, question: string) {
    setOccupe(true)
    try {
      const r = await traiterPlus(i, env(), actives) as Reponse
      ajouter('assistant', finir(r, question))
    } catch (e) {
      ajouter('assistant', { texte: `Je n’ai pas pu répondre : ${messageErreur(e as Error) || 'erreur inconnue'}.` })
    } finally {
      setOccupe(false)
    }
  }

  /** Les 210 idées : la réponse, puis ce que le panneau fait lui-même (special). */
  async function repondrePlus2(i: Plus2, question: string) {
    setOccupe(true)
    try {
      const r = await traiterPlus2(i, env2(), actives2)
      const sp = r.special
      if (sp?.genre === 'annuler') {
        const pile = pileActions.current.slice(-Math.max(1, sp.n))
        if (!pile.length) { ajouter('assistant', { texte: 'Rien à annuler : je n’ai rien changé depuis l’ouverture de cette page.' }); return }
        const avant = new Map<string, CaseAvant>()
        for (const x of [...pile].reverse()) for (const c of x.cases) avant.set(`${c.employee_id}|${c.date}`, c)
        ajouter('assistant', { texte: `Annuler mes ${pile.length} dernière(s) action(s) ? À confirmer :`, action: { genre: 'annuler', libelle: pile.map((x) => x.libelle).join(' ; '), cases: [...avant.values()], n: pile.length }, etat: 'attente' })
        return
      }
      if (sp?.genre === 'exporter') { await exporterConversation(); return }
      if (sp?.genre === 'societe') { naviguer(`/c/${sp.id}`); ajouter('assistant', { texte: r.texte }); return }
      if (sp?.genre === 'relancer') { ajouter('assistant', { texte: r.texte }); setOccupe(false); await envoyer(sp.question); return }
      if (sp?.genre === 'fichier') fichierAttendu.current = sp
      if (sp?.genre === 'excel') {
        const { exporterExcel } = await import('./AssistantTableau')
        await exporterExcel({ colonnes: sp.colonnes, lignes: sp.lignes, titre: sp.nom })
      }
      const x = finir({ ...(r as Reponse), progres: r.progres, calcul: r.calcul, rtl: r.rtl, ...(sp?.genre === 'vocal' ? { vocal: sp.agent } : {}) }, question)
      if (x.tableau && question) derniereQuestionTableau.current = { texte: question, id: '' }
      ajouter('assistant', x)
    } catch (e) {
      ajouter('assistant', { texte: `Je n’ai pas pu répondre : ${messageErreur(e as Error) || 'erreur inconnue'}.` })
    } finally {
      setOccupe(false)
    }
  }

  /** Les 60 idées de la liste 3 : la réponse, la question suivante (360) ou le fichier attendu (386). */
  async function repondrePlus3(i: Plus3, question: string) {
    setOccupe(true)
    try {
      const r = await traiterPlus3(i, env2())
      if (r.special?.genre === 'suite') attente3.current = r.special.prefixe
      else if (r.special?.genre === 'fichier') fichierAttendu.current = r.special
      ajouter('assistant', finir({ ...(r as Reponse), progres: r.progres, calcul: r.calcul, rtl: r.rtl }, question))
    } catch (e) {
      ajouter('assistant', { texte: `Je n’ai pas pu répondre : ${messageErreur(e as Error) || 'erreur inconnue'}.` })
    } finally {
      setOccupe(false)
    }
  }

  /** 165 : la conversation du jour en PDF. */
  async function exporterConversation() {
    const [{ jsPDF }] = await Promise.all([import('jspdf')])
    const doc = new jsPDF()
    const auj = new Date().toISOString().slice(0, 10)
    let y = 16
    doc.setFontSize(13); doc.text(`Assistant Pointage — conversation du ${formatDateFr(jour)}`, 14, y); y += 8
    doc.setFontSize(10)
    for (const m of messages.filter((x) => x.quand.slice(0, 10) === auj && !x.montant)) {
      const lignes = doc.splitTextToSize(`${m.de === 'moi' ? 'Moi' : 'Assistant'} (${new Date(m.quand).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}) : ${[m.texte, ...(m.lignes ?? [])].join(' — ')}`, 180) as string[]
      for (const l of lignes) { if (y > 285) { doc.addPage(); y = 16 } doc.text(l, 14, y); y += 5 }
      y += 2
    }
    doc.save(`assistant-${jour}.pdf`)
    ajouter('assistant', { texte: 'La conversation du jour est téléchargée en PDF (sans les salaires).' })
  }

  /** 141 et 152 : le fichier attendu par l'assistant (liste du client, PDF à résumer). */
  async function lireFichierAttendu(f: File): Promise<boolean> {
    const sp = fichierAttendu.current
    if (!sp || sp.genre !== 'fichier') return false
    fichierAttendu.current = null
    ajouter('moi', { texte: `📎 ${f.name}` })
    setOccupe(true)
    try {
      if (sp.quoi === 'certificat') { ajouter('assistant', finir(await carteCertificat(env(), sp, f) as Reponse)); return true }
      let texte = ''
      if (/pdf$/i.test(f.name) || f.type === 'application/pdf') {
        const { lireParOcr } = await import('../lib/ocr')
        texte = (await lireParOcr(f)).paragraphes.join('\n')
      } else if (/\.(xlsx|csv)$/i.test(f.name)) {
        const { lireTableur } = await import('../lib/lireTableur')
        texte = (await lireTableur(f)).map((l) => l.join(' ')).join('\n')
      } else texte = await f.text()
      if (sp.quoi === 'pdf') {
        const dates = [...texte.matchAll(/([^\n.]{0,60}?)\b(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}\s+(?:janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre)\s+\d{4})\b/gi)]
        ajouter('assistant', dates.length
          ? { texte: `${dates.length} date(s) trouvée(s) dans « ${f.name} » :`, lignes: dates.slice(0, 20).map((d) => `${d[2]} — ${d[1].trim() || '…'}`) }
          : { texte: `Aucune date trouvée dans « ${f.name} »${texte.trim() ? '' : ' (aucun texte lisible : un scan net marche mieux)'}.` })
      } else {
        const site = sp.site!
        const noms = texte.split(/\n+/).map((l) => l.replace(/[\d;,|\t]+/g, ' ').trim()).filter((l) => /[A-Za-zÀ-ÿ]{3,}/.test(l) && l.split(/\s+/).length <= 6)
        const { data } = await supabase.from('employees').select('id, nom_prenom').in('site_id', site.ids).is('date_sortie', null).is('archive_le', null)
        const agents = (data ?? []) as { id: string; nom_prenom: string }[]
        const { cleNom } = await import('../lib/assistantIdees2')
        const cle = (x: string) => cleNom(x).split(' ').sort().join(' ')
        const chezNous = new Set(agents.map((x) => cle(x.nom_prenom)))
        const client = new Set(noms.map(cle))
        const manquent = noms.filter((x) => !chezNous.has(cle(x)))
        const enTrop = agents.filter((x) => !client.has(cle(x.nom_prenom)))
        ajouter('assistant', { texte: `Liste du client (${noms.length} noms) comparée aux ${agents.length} agents de ${site.nom} :`,
          lignes: [`Sur la liste du client mais pas affectés chez nous (${manquent.length}) : ${manquent.slice(0, 30).join(', ') || 'aucun'}`,
                   `Affectés chez nous mais absents de la liste du client (${enTrop.length}) : ${enTrop.slice(0, 30).map((x) => x.nom_prenom).join(', ') || 'aucun'}`] })
      }
    } catch (e) {
      ajouter('assistant', { texte: `Je n’ai pas pu lire ce fichier : ${messageErreur(e as Error) || 'erreur inconnue'}.` })
    } finally { setOccupe(false) }
    return true
  }

  /** Un bouton qui fait un geste (idées) : la réponse s'ajoute à la conversation. */
  async function faireChoix(c: Choix) {
    ajouter('moi', { texte: c.libelle })
    setOccupe(true)
    try { ajouter('assistant', finir(await c.faire!() as Reponse)) }
    catch (e) { ajouter('assistant', { texte: `Je n’ai pas pu : ${messageErreur(e as Error) || 'erreur inconnue'}.` }) }
    finally { setOccupe(false) }
  }

  /** La phrase, réécrite par les idées qui comprennent plus (23, 116, 20, 78, 117). */
  async function preparerPhrase(t: string): Promise<string> {
    let x = t
    if ((a(23) || a(116)) && prefs.surnoms) x = appliquerSurnoms(x, prefs.surnoms)
    if (a(20)) x = datesLibres(x, jour)
    if (a(78)) x = languesMelangees(x)
    if (actives2.size) x = reecrire2(x, jour, actives2, ctx.agent?.nom ?? (a(115) ? dernierAgent.current?.nom : null))
    // « X c'est Y » se garde tel quel : pas de mot « site » ajouté dans un surnom.
    if (a(117) && !((a(23) || a(116)) && lireSurnom(x))) {
      try {
        const s = await chargerSites()
        x = marquerSites(x, [...s.principaux.map((p) => p.name), ...s.annexes.map((p) => p.name)])
      } catch { /* sans les sites */ }
    }
    return x
  }

  /** `apprise` : la phrase pas comprise à laquelle cette question répond (option « Habitudes »). */
  async function envoyer(texte: string, apprise?: string) {
    let t = texte.trim()
    if (!t || occupe) return
    setSaisie('')
    ajouter('moi', { texte: t })
    // QUESTION DE RETOUR (77) : un nom tapé seul complète la question d'avant.
    if (a(77) && enAttente.current && t.split(/\s+/).length <= 4) t = `${enAttente.current} ${t}`
    enAttente.current = null
    // 360 : la réponse à la question du nouvel agent.
    if (attente3.current) { t = `${attente3.current}${t}`; attente3.current = null }
    const o = opt.tout ? { ...optionsComprendre, lexique: await chargerLexique() } : optionsComprendre
    // HABITUDES (option) : une phrase déjà apprise se comprend comme la question choisie alors.
    const appris = opt.habitudes ? aliasDe(habitudes, t) : null
    const phrase = await preparerPhrase(appris ?? t)
    // LES IDÉES DE LA LISTE 3 d'abord, puis les 210. La phrase telle que tapée
    // d'abord : la réécriture d'avant change certains mots de darija (« l3am jay »).
    if (actives3.size) {
      const noms3 = await idees2.noms()
      const p3 = comprendre3(appris ?? t, jour, actives3, o, noms3) ?? comprendre3(phrase, jour, actives3, o, noms3)
      if (p3) { void repondrePlus3(p3, t); return }
    }
    // LES 210 IDÉES : la FAQ de l'équipe (210), deux questions (181), puis leurs phrases.
    if (actives2.size) {
      const faq = idees2.reponseFaq(t)
      if (faq) { ajouter('assistant', { texte: faq, source: { libelle: 'FAQ de l’équipe' } }); return }
      const noms = await idees2.noms()
      const p2 = comprendre2(phrase, jour, actives2, o, noms)
      if (p2) {
        setHabitudes((h) => ({ ...h, [`plus2:${p2.n}`]: (h[`plus2:${p2.n}`] ?? 0) + 1 }))
        void repondrePlus2(p2, t)
        return
      }
      const deux = b(181) ? deuxMorceaux(phrase) : null
      if (deux) {
        const compris = (x: string) => comprendre2(x, jour, actives2, o, noms) ?? comprendrePlus(x, jour, actives, o) ?? (['inconnu', 'incomplet'].includes(comprendre(x, jour, o).genre) ? null : comprendre(x, jour, o))
        const [i1, i2] = deux.map(compris)
        if (i1 && i2 && JSON.stringify(i1) !== JSON.stringify(i2)) {
          for (const [k, i] of [[0, i1], [1, i2]] as const) {
            ajouter('assistant', { texte: `${k + 1}. ${deux[k]}` })
            if ('genre' in i && i.genre === 'plus2') await repondrePlus2(i as Plus2, deux[k])
            else if ('genre' in i && i.genre === 'plus') await repondrePlus(i as Plus, deux[k])
            else await repondre(i as Intention, undefined, deux[k])
          }
          return
        }
      }
    }
    // LES 119 IDÉES d'abord : une phrase qu'elles ne connaissent pas suit les règles d'avant.
    const plus = actives.size ? comprendrePlus(phrase, jour, actives, o) : null
    if (plus) {
      setHabitudes((h) => {
        let x = { ...h, [`plus:${plus.n}`]: (h[`plus:${plus.n}`] ?? 0) + 1 }
        if (opt.habitudes) x = noterQuestion(x, t, 'plus')
        return x
      })
      void repondrePlus(plus, t)
      return
    }
    // LA SUITE (option) : « et le mois dernier ? » reprend la question d'avant.
    const i = comprendreAvecSuite(derniere.current, phrase, jour, o)
    if (!['inconnu', 'incomplet', 'aide', 'merci', 'hors_sujet'].includes(i.genre)) derniere.current = i
    setHabitudes((h) => {
      let x = { ...h, [i.genre]: (h[i.genre] ?? 0) + 1 }
      if (opt.habitudes) {
        if (apprise) x = apprendreAlias(x, apprise, t)
        x = noterQuestion(x, t, i.genre)
      }
      return x
    })
    // Pas compris (option) : les questions les plus proches, d'un clic — et l'assistant retient le choix.
    if (i.genre === 'inconnu' && opt.tout) {
      const proches = prochesQuestions(t, EXEMPLES_QUESTIONS, o)
      ajouter('assistant', {
        texte: proches.length
          ? 'Je n’ai pas bien compris. Vouliez-vous dire :'
          : 'Je n’ai pas compris. Je ne connais que Pointage : essayez par exemple :',
        choix: (proches.length ? proches : generales.slice(0, 3)).map((q) => ({ libelle: q, question: q, apprendre: t })),
      })
      return
    }
    void repondre(i, undefined, t)
  }

  /** Un bouton qui pose une question : « … » la met dans le champ, à compléter (un nom). */
  function poserQuestion(c: Choix) {
    const q = c.question!
    if (q.includes('…')) {
      setSaisie(`${q.replace(/\s*…\s*/, ' ').replace(/\s*\?\s*$/, '').trim()} `)
      champ.current?.focus()
      return
    }
    void envoyer(q, opt.habitudes ? c.apprendre : undefined)
  }

  /** Les cases telles qu'elles sont avant une action (option « Annuler »). */
  async function casesAvant(agents: { id: string; nom_prenom: string }[], date: string): Promise<CaseAvant[]> {
    if (!opt.annuler) return []
    const { data, error } = await supabase.from('pointages').select('employee_id, type_garde')
      .in('employee_id', agents.map((a) => a.id)).eq('pointed_on', date)
    if (error) return []
    const avant = new Map(((data ?? []) as { employee_id: string; type_garde: string | null }[]).map((p) => [p.employee_id, p.type_garde]))
    return agents.map((a) => ({ employee_id: a.id, nom: a.nom_prenom, date, avant: avant.get(a.id) ?? null }))
  }

  async function confirmer(m: Message) {
    const a = m.action
    if (!a || m.etat !== 'attente') return
    modifier(m.id, { etat: 'envoi' })
    const rafraichir = () => {
      for (const cle of ['pointages-des-annexes', 'site-week-pointages', 'site-pointages',
                         'periode-du-mois', 'jours-du-mois']) {
        void qc.invalidateQueries({ queryKey: [cle] })
      }
    }
    try {
      if ((a.genre === 'plus' || (a.genre !== 'annuler')) && (a_(30) || a_(53)) && !peutAgir) {
        modifier(m.id, { etat: 'annule' })
        ajouter('assistant', { texte: 'Ce compte est en lecture seule pour l’assistant : rien n’a été écrit.' })
        return
      }
      if (a.genre === 'plus') {
        // Les cases d'avant, pour « annule » (7).
        let avant: CaseAvant[] = []
        if (a.cases?.length && opt.annuler) {
          const { data } = await supabase.from('pointages').select('employee_id, pointed_on, type_garde')
            .in('employee_id', [...new Set(a.cases.map((c) => c.employee_id))]).in('pointed_on', [...new Set(a.cases.map((c) => c.date))])
          const vu = new Map(((data ?? []) as { employee_id: string; pointed_on: string; type_garde: string | null }[]).map((p) => [`${p.employee_id}|${p.pointed_on}`, p.type_garde]))
          avant = a.cases.map((c) => ({ employee_id: c.employee_id, nom: c.nom, date: c.date, avant: vu.get(`${c.employee_id}|${c.date}`) ?? null }))
        }
        const texte = await a.executer()
        if (avant.length && !/refus/i.test(texte)) noterAction({ libelle: a.libelle, cases: avant })
        journaliser(a.libelle)
        rafraichir()
        void qc.invalidateQueries()
        modifier(m.id, { etat: /refus|Arrêt/.test(texte) ? 'annule' : 'fait', ...(b(234) && avant.length && !/refus|Arrêt/.test(texte) ? { annulableJusqua: Date.now() + 30_000 } : {}) })
        if (/refus|Arrêt/.test(texte)) dernierRefus.current = texte
        ajouter('assistant', { texte, ...(b(190) && /refus|Arrêt/.test(texte) && expliquerErreur(texte) ? { lignes: [expliquerErreur(texte)!] } : {}) })
        return
      }
      if (a.genre === 'pointer') {
        const avant = await casesAvant([a.agent], a.date)
        const { error } = await supabase.rpc('marquer_present', {
          p_employee_id: a.agent.id, p_date: a.date, p_type: a.lettre,
        })
        if (error) throw error
        if (avant.length) noterAction({ libelle: `${a.agent.nom_prenom} en ${a.lettre} le ${jourLisible(a.date)}`, cases: avant })
      } else if (a.genre === 'effacer') {
        for (const p of a.pointages) {
          const { error } = await supabase.rpc('supprimer_pointage', { p_pointage_id: p.id })
          if (error) throw error
        }
        if (opt.annuler) {
          noterAction({
            libelle: `case de ${a.agent.nom_prenom} effacée le ${jourLisible(a.date)}`,
            cases: [{ employee_id: a.agent.id, nom: a.agent.nom_prenom, date: a.date, avant: a.pointages[0]?.type_garde ?? null }],
          })
        }
      } else if (a.genre === 'groupe' || a.genre === 'annuler') {
        await confirmerPlusieurs(m, a)
        journaliser(a.genre === 'groupe' ? `${a.site} en ${a.lettre} le ${jourLisible(a.date)}` : `annulation : ${a.libelle}`)
        rafraichir()
        return
      }
      rafraichir()
      journaliser(a.genre === 'pointer' ? `${a.agent.nom_prenom} en ${a.lettre} le ${jourLisible(a.date)}` : `case de ${a.agent.nom_prenom} effacée le ${jourLisible(a.date)}`)
      modifier(m.id, { etat: 'fait' })
      ajouter('assistant', { texte: a.genre === 'pointer'
        ? `C’est fait : ${a.agent.nom_prenom} est en ${a.lettre} (${LIBELLE_LETTRE[a.lettre]}) le ${jourLisible(a.date)}.`
        : `C’est fait : la case de ${a.agent.nom_prenom} du ${jourLisible(a.date)} est vide.` })
    } catch (e) {
      const msg = messageErreur(e as Error) || 'erreur inconnue'
      // 204 : sans connexion, l'action attend le retour du réseau.
      if (b(204) && (!navigator.onLine || /fetch|network|Failed/i.test(msg))) {
        fileHL.current.push(m)
        modifier(m.id, { etat: 'attente' })
        ajouter('assistant', { texte: 'Pas de connexion : l’action attend. Je vous la propose à nouveau dès que le réseau revient.' })
        return
      }
      dernierRefus.current = msg
      modifier(m.id, { etat: 'annule' })
      ajouter('assistant', { texte: `La base a refusé : ${msg}`, ...(b(190) && expliquerErreur(msg) ? { lignes: [expliquerErreur(msg)!] } : {}) })
    }
  }

  /** Tout un site, ou l'annulation : une case après l'autre, arrêt au premier refus. */
  async function confirmerPlusieurs(m: Message, a: Extract<Action, { genre: 'groupe' | 'annuler' }>) {
    const cases = a.genre === 'groupe'
      ? a.agents.map((x) => ({ employee_id: x.id, nom: x.nom_prenom, date: a.date, lettre: a.lettre as string | null }))
      : a.cases.map((c) => ({ employee_id: c.employee_id, nom: c.nom, date: c.date, lettre: c.avant }))
    const avant = a.genre === 'groupe' ? await casesAvant(a.agents, a.date) : []
    let faits = 0
    let refus: string | null = null
    for (const c of cases) {
      let error: unknown = null
      if (c.lettre) {
        ({ error } = await supabase.rpc('marquer_present', { p_employee_id: c.employee_id, p_date: c.date, p_type: c.lettre }))
      } else {
        // La case était vide : on retire ce que l'assistant y a posé.
        const r = await supabase.from('pointages').select('id').eq('employee_id', c.employee_id).eq('pointed_on', c.date)
        error = r.error
        for (const p of (r.data ?? []) as { id: string }[]) {
          if (error) break
          ;({ error } = await supabase.rpc('supprimer_pointage', { p_pointage_id: p.id }))
        }
      }
      if (error) { refus = `${c.nom} : ${messageErreur(error as Error) || 'refusé'}`; break }
      faits++
    }
    modifier(m.id, { etat: faits > 0 ? 'fait' : 'annule' })
    if (a.genre === 'groupe' && avant.length && faits > 0) {
      noterAction({ libelle: `${a.site} en ${a.lettre} le ${jourLisible(a.date)}`, cases: avant.slice(0, faits) })
    }
    if (a.genre === 'annuler' && faits === cases.length) {
      // 149 : « annule encore » défait l'action d'avant.
      pileActions.current = pileActions.current.slice(0, -(a.n ?? 1))
      derniereAction.current = b(149) ? pileActions.current[pileActions.current.length - 1] ?? null : null
    }
    const quoi = a.genre === 'groupe' ? `${faits} case${faits > 1 ? 's' : ''} sur ${cases.length} en ${a.lettre}` : `${faits} case${faits > 1 ? 's' : ''} sur ${cases.length} remise${faits > 1 ? 's' : ''} comme avant`
    ajouter('assistant', { texte: refus ? `${quoi}. Arrêt au premier refus de la base — ${refus}` : `C’est fait : ${quoi}.` })
  }

  function marquerRappelFait(id: string) {
    setRappels((l) => l.map((r) => (r.id === id ? { ...r, fait: true } : r)))
    ajouter('assistant', { texte: 'Rappel marqué comme fait.' })
  }

  /** Une tâche proposée remise à demain (option « Tâches ») : un rappel personnel, rien d'autre. */
  function rappelerDemain(texte: string) {
    const date = decaler(jour, 1)
    setRappels((l) => [...l, { id: nouvelId(), texte, date, fait: false }])
    ajouter('assistant', { texte: `C’est noté : je vous le rappellerai le ${jourLisible(date)} — « ${texte} ».` })
  }

  function basculerFavori(texte: string) {
    setFavoris((l) => (l.includes(texte) ? l.filter((x) => x !== texte) : [...l, texte].slice(-12)))
  }

  /* ── LES BOUTONS SOUS UNE RÉPONSE (14, 59, 60, 79, 83, 84, 119) ── */
  async function copier(texte: string) {
    try { await navigator.clipboard.writeText(texte); ajouter('assistant', { texte: 'Copié.' }) }
    catch { ajouter('assistant', { texte: 'Ce navigateur refuse la copie : sélectionnez le texte à la main.' }) }
  }

  /** 79 : la voix de l'ordinateur seulement (localService), rien ne part sur Internet. */
  function lireAVoixHaute(texte: string) {
    const sy = window.speechSynthesis
    if (!sy) { ajouter('assistant', { texte: 'Cet ordinateur ne sait pas lire à voix haute.' }); return }
    const voix = sy.getVoices().filter((v) => v.localService && /^fr/i.test(v.lang))
    if (voix.length === 0) { ajouter('assistant', { texte: 'Aucune voix française installée sur cet ordinateur : je ne lis pas, pour ne rien envoyer sur Internet.' }); return }
    sy.cancel()
    const u = new SpeechSynthesisUtterance(texte)
    u.voice = voix[0]
    u.lang = voix[0].lang
    sy.speak(u)
  }

  function donnerAvis(m: Message, v: 'plus' | 'moins') {
    modifier(m.id, { avis: v })
    void partageEcrire(env(), 'avis', { avis: v, question: m.question ?? '', reponse: m.texte.slice(0, 200) })
  }

  function signaler(m: Message) {
    modifier(m.id, { signale: true })
    void partageEcrire(env(), 'signalement', { question: m.question ?? '', reponse: m.texte.slice(0, 400) })
    ajouter('assistant', { texte: 'Merci : la question et la réponse sont gardées pour améliorer l’assistant.' })
  }

  async function partager(m: Message) {
    const { data } = await supabase.rpc('admin_liste_utilisateurs')
    const us = ((data ?? []) as { user_id: string; username: string; full_name: string | null; actif: boolean }[])
      .filter((u) => u.actif !== false && u.user_id !== userId)
    if (us.length === 0) { ajouter('assistant', { texte: 'Je ne trouve personne à qui partager.' }); return }
    ajouter('assistant', {
      texte: 'À qui envoyer cette réponse ? Elle s’affichera à l’ouverture de son assistant.',
      choix: us.slice(0, 15).map((u) => ({
        libelle: u.full_name || u.username,
        faire: async () => {
          const { data: moi } = await supabase.from('profiles').select('full_name, username').eq('user_id', userId).maybeSingle()
          const de = (moi as { full_name?: string; username?: string } | null)?.full_name || (moi as { username?: string } | null)?.username || ''
          const e = await partageEcrire(env(), 'partage', { titre: m.texte.slice(0, 120), tableau: m.tableau, texte: m.lignes?.join(' · '), de }, u.user_id)
          return { texte: e ? `Refusé : ${e.message}` : `Envoyé à ${u.full_name || u.username}.` }
        },
      })),
    })
  }

  /** 27 : la fin de la question, parmi les exemples, les favoris et vos questions habituelles. */
  function completer(debut: string): string[] {
    const n = debut.trim().toLowerCase()
    // 145 : « / » montre les commandes.
    if (b(145) && n.startsWith('/')) return COMMANDES.filter(([k]) => k.startsWith(n)).map(([k, , lib]) => `${k} — ${lib}`)
    const exemples = [...favoris, ...questionsHabituelles(habitudes, 10), ...EXEMPLES_QUESTIONS, ...EXEMPLES_IDEES.filter((x) => actives.has(x[0])).map((x) => x[1]),
      ...EXEMPLES_IDEES2.filter((x) => actives2.has(x[0])).map((x) => x[1]), ...EXEMPLES_IDEES3.filter((x) => actives3.has(x[0])).map((x) => x[1])]
    // 268 : le dernier mot complété par un nom de site, de société ou d'agent récent.
    if (b(268)) {
      const mots = debut.trimEnd().split(/\s+/)
      const dernier = (mots[mots.length - 1] ?? '').toLowerCase()
      if (dernier.length >= 3) {
        const noms = [...(sitesConnus.current?.annexes.map((x) => x.name) ?? []), ...(sitesConnus.current?.principaux.map((x) => x.name) ?? []),
          ...idees2.societes.map((x) => x.name), ...(prefs.agentsRecents ?? []).map((x) => x.nom)]
        const prop = [...new Set(noms)].filter((x) => x.toLowerCase().startsWith(dernier) && x.toLowerCase() !== dernier).slice(0, 4)
        if (prop.length) return prop.map((x) => [...mots.slice(0, -1), x].join(' '))
      }
    }
    return [...new Set(exemples)].filter((q) => q.toLowerCase().includes(n) && q.toLowerCase() !== n).slice(0, 8)
  }

  /* ── LES SUGGESTIONS : celles de l'écran ouvert d'abord (option). ── */
  const generales = ordonnerSuggestions(
    (estAdministrateur(role) ? SUGGESTIONS_ADMIN : SUGGESTIONS_AUTRES).filter((s) => {
      const i = comprendre(s, jour)
      if (i.genre === 'ouvrir') return peut(ECRANS.find((x) => x.cle === i.ecran)!.roles)
      if (i.genre === 'alertes') return avecAlertes
      return true
    }),
    habitudes, jour,
  )
  const deLEcran = (() => {
    if (!opt.suggestions || !page) return []
    const seg = page.segment
    if ((seg === 'validation' || seg === 'pointage') && ctx.sites?.length) {
      return ['Qui est absent ici aujourd’hui ?', 'Tableau des absents de ce site',
              opt.resume ? 'Résume ce site' : 'Qui travaille ici ?']
    }
    if (seg === 'employes' && ctx.agent) {
      return ['Fin de contrat de cet agent', 'C.I.N. de cet agent',
              opt.expliquer ? 'Pourquoi cet agent a ces jours ce mois ?' : 'Jours de cet agent ce mois']
    }
    if (seg === 'employes') return ['Qui est sorti ce mois ?', 'Contrats qui finissent ce mois', 'Combien d’agents actifs ?']
    if (seg === 'paie') return ['Contrats qui finissent ce mois', 'Qui est sorti ce mois ?', 'Ouvre les bulletins']
    if (seg === 'demandes' || seg === 'conges') return ['Demandes en attente', 'Qui est en congé aujourd’hui ?', 'Qui est en congé demain ?']
    if (seg === 'sites') return ['Qui est absent aujourd’hui ?', 'Qui est malade aujourd’hui ?', 'Combien d’agents actifs ?']
    if (seg === 'validation') return ['Qui est absent aujourd’hui ?', 'Tableau des absents du mois', 'Demandes en attente']
    return []
  })()
  // HABITUDES (option) : les questions que ce compte pose le plus, en premier.
  const habituelles = opt.habitudes ? questionsHabituelles(habitudes, 3) : []
  // 189 : les exemples de l'écran ouvert ; 134 : ceux du rôle.
  const deLaPage2 = b(189) && page ? (EXEMPLES_PAGES[page.segment === 'validation' ? 'pointage' : page.segment === 'espace-superviseur' ? 'superviseurs' : page.segment === 'gestion' ? 'gestion' : page.segment] ?? []) : []
  const duRole = b(134) ? (SUGGESTIONS_ROLE[role] ?? []) : []
  // 369 : du 25 au 5, la clôture d'abord.
  const finDeMois = b3(369) && modeFinDeMois(jour) ? QUESTIONS_CLOTURE.filter((q, k) => k === 0 || comprendre3(q, jour, actives3)).slice(0, 3) : []
  const suggestions = [...finDeMois, ...habituelles, ...[...deLaPage2, ...deLEcran, ...duRole, ...generales.filter((s) => !deLEcran.includes(s))]
    .filter((s) => !habituelles.some((h) => h.toLowerCase() === s.toLowerCase()))]
    .filter((s, k, l) => l.indexOf(s) === k)
    .slice(0, (deLEcran.length || deLaPage2.length ? 6 : 5) + habituelles.length + finDeMois.length)
  const ecran = decrireEcran()

  /** 235 : une action dangereuse (50 cases ou plus, déplacement d'annexe). */
  const dangereuse = (m: Message) => m.action?.genre === 'plus' && ((m.action.cases?.length ?? 0) >= 50 || /^Déplacer/.test(m.action.libelle) || (m.action.details?.length ?? 0) >= 50)

  /** 178 : l'action sur une copie — les totaux du mois de chaque agent, avant et après. */
  async function essayer(m: Message) {
    const a0 = m.action
    if (a0?.genre !== 'plus' || !a0.cases?.length) return
    const ids = [...new Set(a0.cases.map((c) => c.employee_id))].slice(0, 300)
    const dates = a0.cases.map((c) => c.date).sort()
    const du = `${dates[0].slice(0, 7)}-01`, au = `${dates[dates.length - 1].slice(0, 7)}-31`
    const { data } = await supabase.from('pointages').select('employee_id, pointed_on, type_garde').in('employee_id', ids).gte('pointed_on', du).lte('pointed_on', au.replace(/-31$/, `-${new Date(Date.UTC(Number(au.slice(0, 4)), Number(au.slice(5, 7)), 0)).getUTCDate()}`))
    const avant = new Map<string, Map<string, string>>()
    for (const p of (data ?? []) as { employee_id: string; pointed_on: string; type_garde: string | null }[]) { const x = avant.get(p.employee_id) ?? new Map<string, string>(); x.set(p.pointed_on, p.type_garde ?? ''); avant.set(p.employee_id, x) }
    const lignes: (string | number)[][] = []
    for (const id of ids) {
      const x = new Map(avant.get(id) ?? [])
      const t = (mm: Map<string, string>) => [...mm.values()].filter((l) => LETTRES_TRAVAIL.includes(l)).length
      const ab = (mm: Map<string, string>) => [...mm.values()].filter((l) => l === 'AJ').length
      const t0 = t(x), a0_ = ab(x)
      for (const c of a0.cases.filter((y) => y.employee_id === id)) x.set(c.date, c.lettre)
      lignes.push([a0.cases.find((y) => y.employee_id === id)!.nom, `${t0} → ${t(x)}`, `${a0_} → ${ab(x)}`])
    }
    ajouter('assistant', { texte: 'Essai sur une copie (rien n’est écrit) : jours travaillés et absences du mois, avant → après.', tableau: { colonnes: ['Agent', 'Travaillés', 'Absences'], lignes, titre: 'Essai' } })
  }

  /** 191 : la grosse action attend l'accord d'un autre administrateur. */
  async function demanderAccord(m: Message) {
    const a0 = m.action
    if (a0?.genre !== 'plus' || !a0.cases?.length) return
    const e = await partageEcrire(env(), 'accord', { libelle: a0.libelle, cases: a0.cases })
    modifier(m.id, { etat: 'annule' })
    ajouter('assistant', { texte: e ? `Pas envoyé : ${e.message}` : 'Demande d’accord envoyée : un autre administrateur la verra à l’ouverture de son assistant, et l’exécutera s’il est d’accord.' })
  }

  /** 290 : la réponse en image. */
  async function enImage(id: string) {
    const el = document.getElementById(`assistant-message-${id}`)
    if (!el) return
    const { default: html2canvas } = await import('html2canvas-pro')
    const c = await html2canvas(el, { backgroundColor: '#ffffff', scale: 2 })
    const lien = document.createElement('a')
    lien.download = `assistant-${jour}.png`
    lien.href = c.toDataURL('image/png')
    lien.click()
  }

  function soumettre(e: FormEvent) {
    e.preventDefault()
    void envoyer(saisie)
  }

  const ouvrirFiche = opt.noms && peut(ECRANS.find((x) => x.cle === 'employes')!.roles)
    ? (id: string) => aller(`employes?agent=${id}`) : undefined

  return (
    <>
      <button
        type="button"
        data-testid="assistant-bouton"
        onClick={() => setOuvert((v) => !v)}
        title={opt.raccourci ? 'Assistant (Ctrl + Espace)' : 'Assistant'}
        aria-label={nonLus > 0 ? `Assistant : ${nonLus} message(s) non lu(s)` : 'Assistant'}
        aria-expanded={ouvert}
        className="fixed right-4 bottom-20 z-[55] flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg ring-1 ring-black/10 transition hover:bg-emerald-700 md:bottom-6 print:hidden"
      >
        {ouvert ? (
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" strokeLinejoin="round" />
            <path d="M8.5 11h.01M12 11h.01M15.5 11h.01" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        )}
        {nonLus > 0 && !ouvert && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">
            {nonLus > 9 ? '9+' : nonLus}
          </span>
        )}
      </button>

      {b(122) && <ExpliquerClicDroit />}
      {!ouvert && bulle && (
        <button type="button" data-testid="assistant-bulle" onClick={() => { setBulle(null); setOuvert(true) }}
          className="fixed right-4 bottom-36 z-[55] max-w-xs rounded-2xl rounded-br-sm bg-white px-3 py-2 text-left text-sm text-slate-800 shadow-xl ring-1 ring-slate-200 md:bottom-20 print:hidden">
          {bulle}
        </button>
      )}
      {!ouvert && barreRapide && (
        <form data-testid="assistant-barre-rapide" onSubmit={(e) => { e.preventDefault(); const t = saisie; setBarreRapide(false); void envoyer(t) }}
          className="fixed bottom-24 left-1/2 z-[56] flex w-[min(560px,90vw)] -translate-x-1/2 gap-2 rounded-2xl bg-white p-2 shadow-2xl ring-1 ring-slate-300 print:hidden">
          <input autoFocus value={saisie} onChange={(e) => setSaisie(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setBarreRapide(false) }}
            placeholder="Question rapide à l’assistant…" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none" />
          <button type="submit" className="rounded-xl bg-emerald-600 px-3 text-sm font-medium text-white">Demander</button>
        </form>
      )}
      {b(136) && (prefs.epingles?.length ?? 0) > 0 && page && page.segment === ecranAccueil && (
        <Epingles epingles={prefs.epingles!} retirer={(k) => majPrefs({ epingles: prefs.epingles!.filter((_, i) => i !== k) })} />
      )}

      {ouvert && (
        <div
          data-testid="assistant-panneau"
          data-assistant-panneau=""
          role="dialog"
          aria-label="Assistant"
          data-sombre={b(288) && prefs.sombre ? '' : undefined}
          style={{ ...(b(269) && prefs.grandTexte ? { fontSize: '115%' } : {}), ...(b(289) && prefs.flottant ? { left: posFlottant.x, top: posFlottant.y, right: 'auto', bottom: 'auto', height: 360, width: 300 } : {}) }}
          className={`assistant-panneau-2 ${grand && a(28)
            ? 'fixed inset-2 z-[55] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl md:inset-y-4 md:right-4 md:left-auto md:w-[min(760px,60vw)] print:hidden'
            : 'fixed right-4 bottom-36 z-[55] flex h-[min(600px,70vh)] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl md:bottom-20 print:hidden'}`}
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 text-white"
            style={{ background: (b(162) && COULEURS[prefs.couleur ?? '']) || '#0f172a', cursor: b(289) && prefs.flottant ? 'move' : undefined }}
            onMouseDown={(e) => {
              if (!(b(289) && prefs.flottant) || (e.target as HTMLElement).closest('button')) return
              const x0 = e.clientX - posFlottant.x, y0 = e.clientY - posFlottant.y
              const bouge = (m: MouseEvent) => setPosFlottant({ x: Math.max(0, m.clientX - x0), y: Math.max(0, m.clientY - y0) })
              const fin = () => { window.removeEventListener('mousemove', bouge); window.removeEventListener('mouseup', fin) }
              window.addEventListener('mousemove', bouge); window.addEventListener('mouseup', fin)
            }}>
            <div className="min-w-0">
              <p className="text-sm font-semibold">Assistant</p>
              <p className="text-[11px] text-slate-400">Ne connaît que Pointage · rien ne sort du serveur</p>
              {ecran && (
                <p data-testid="assistant-ecran" className="truncate text-[11px] text-emerald-300" title={ecran}>
                  Vous êtes sur : {ecran}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1">
            {a(28) && (
              <button type="button" data-testid="assistant-grand" onClick={() => setGrand((v) => !v)}
                title={grand ? 'Fenêtre normale' : 'Grande fenêtre, à côté de la page'} aria-label={grand ? 'Fenêtre normale' : 'Agrandir'}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  {grand ? <path d="M9 4v5H4M15 20v-5h5M4 9l5-5M20 15l-5 5" strokeLinecap="round" /> : <path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6" strokeLinecap="round" />}
                </svg>
              </button>
            )}
            <button type="button" onClick={() => setOuvert(false)} aria-label="Fermer"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </button>
            </div>
          </div>

          {opt.favoris && favoris.length > 0 && (
            <div data-testid="assistant-favoris" className="flex gap-1.5 overflow-x-auto border-b border-slate-100 bg-amber-50/60 px-3 py-1.5">
              {favoris.map((f) => (
                <button key={f} type="button" onClick={() => void envoyer(f)} disabled={occupe}
                  className="flex-none rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-xs text-amber-800 hover:bg-amber-100 disabled:opacity-50">
                  ★ {f}
                </button>
              ))}
            </div>
          )}

          {b(319) && idees2.memos.length > 0 && (
            <div data-testid="assistant-memos" className="space-y-0.5 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[12px] text-amber-900">
              {idees2.memos.map((x, k) => <p key={k}>📌 {x.texte}</p>)}
            </div>
          )}

          <div ref={fil} className="flex-1 space-y-2 overflow-y-auto bg-slate-50 px-3 py-3"
            onKeyDown={(e) => {
              if (!b(205) || !['ArrowDown', 'ArrowUp'].includes(e.key)) return
              const boutons = [...(fil.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])]
              const k = boutons.indexOf(document.activeElement as HTMLButtonElement)
              const suivant = boutons[e.key === 'ArrowDown' ? (k < 0 ? boutons.length - 1 : Math.min(boutons.length - 1, k + 1)) : Math.max(0, k - 1)]
              if (suivant) { e.preventDefault(); suivant.focus() }
            }}
            tabIndex={b(205) ? -1 : undefined}
            onDragOver={(e) => { if (a(82) || a(81) || fichierAttendu.current) e.preventDefault() }}
            onDrop={(e) => {
              const f = e.dataTransfer.files?.[0]
              if (!f) return
              e.preventDefault()
              if (fichierAttendu.current) void lireFichierAttendu(f)
              else if (/^image\//.test(f.type) && a(81)) void lirePhoto(f)
              else if (a(82)) void lireFichierTableur(f)
            }}>
            {messages.length === 0 && (
              <p className="rounded-xl bg-white px-3 py-2 text-sm text-slate-600 shadow-sm">
                Bonjour. Posez une question sur Pointage, ou demandez d’ouvrir un écran. Tapez « aide » pour la liste.
              </p>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`group flex items-start gap-1 ${m.de === 'moi' ? 'justify-end' : 'justify-start'}`}>
                {m.de === 'moi' && opt.favoris && (
                  <button type="button" onClick={() => basculerFavori(m.texte)}
                    title={favoris.includes(m.texte) ? 'Retirer des favoris' : 'Garder cette question en favori'}
                    aria-label={favoris.includes(m.texte) ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                    className={`mt-1.5 text-sm ${favoris.includes(m.texte) ? 'text-amber-500' : 'text-slate-300 opacity-0 group-hover:opacity-100 focus:opacity-100'}`}>
                    ★
                  </button>
                )}
                <div
                  id={`assistant-message-${m.id}`}
                  {...(m.montant || (b(146) && m.de === 'assistant' && /\d[\d\s.,]*\s?DH/.test([m.texte, ...(m.lignes ?? []), m.brouillon ?? ''].join(' '))) ? { 'data-montant': '' } : {})}
                  dir={m.rtl ? 'rtl' : undefined}
                  className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm ${
                    m.de === 'moi' ? 'bg-emerald-600 text-white' : 'bg-white text-slate-800 shadow-sm'}`}
                >
                  <p className="whitespace-pre-line">
                    {anime === m.id ? <TexteAnime texte={m.texte} /> : m.texte}
                  </p>
                  {m.lignes && (
                    <ul className="mt-1 space-y-0.5 text-[13px] text-slate-600">
                      {m.lignes.map((l, k) => <li key={k}>• {l}</li>)}
                    </ul>
                  )}
                  {m.tableau && (m.tableau.liste && !opt.tableaux ? (
                    <ul className="mt-1 space-y-0.5 text-[13px] text-slate-600">
                      {m.tableau.lignes.map((l, k) => {
                        const id = m.tableau!.ids?.[k]
                        return (
                          <li key={k}>• {id && ouvrirFiche ? (
                            <button type="button" onClick={() => ouvrirFiche(id)}
                              className="text-emerald-700 underline decoration-emerald-300 underline-offset-2 hover:text-emerald-900">
                              {l[0]}
                            </button>
                          ) : l[0]}{l.length > 1 ? ` — ${l.slice(1).join(' · ')}` : ''}</li>
                        )
                      })}
                    </ul>
                  ) : (
                    <TableauAssistant tableau={m.tableau} excel={opt.tableaux || a(83)} onAgent={ouvrirFiche} triable={b(164)} />
                  ))}
                  {m.graphique && <div className="max-w-md"><GraphiqueBarres barres={m.graphique} /></div>}
                  {m.progres && <BarreProgres {...m.progres} />}
                  {m.vocal && b(296) && <EnregistreurVocal agent={m.vocal} env={env2} fini={(t) => { modifier(m.id, { vocal: undefined }); ajouter('assistant', { texte: t }) }} />}
                  {m.chiffre && (
                    <div data-testid="assistant-chiffre" onClick={() => m.calcul && modifier(m.id, { voirCalcul: !m.voirCalcul })} className={`mt-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-center ${m.calcul ? 'cursor-pointer' : ''}`}>
                      <p className="text-3xl font-bold tabular-nums text-emerald-700">{m.chiffre.valeur}</p>
                      <p className="text-[12px] text-emerald-800">{m.chiffre.legende}</p>
                    </div>
                  )}
                  {m.calcul && b(211) && (m.voirCalcul
                    ? <p data-testid="assistant-calcul" className="mt-1 rounded-lg bg-slate-50 px-2 py-1 text-[11px] text-slate-500">Comment c’est compté : {m.calcul}</p>
                    : !m.chiffre && <button type="button" onClick={() => modifier(m.id, { voirCalcul: true })} className="mt-1 text-[11px] text-slate-400 hover:text-emerald-700">Comment c’est compté ?</button>)}
                  {m.etapes && (
                    <ol data-testid="assistant-etapes" className="mt-2 space-y-1">
                      {m.etapes.map((e0, k) => { const e = b(291) && m.cochees?.includes(k) ? { ...e0, fait: true } : e0; return (
                        <li key={k} className="flex items-start gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-[13px]">
                          <span role={b(291) ? 'checkbox' : undefined} aria-checked={b(291) ? Boolean(e.fait) : undefined}
                            onClick={() => b(291) && modifier(m.id, { cochees: m.cochees?.includes(k) ? m.cochees.filter((x) => x !== k) : [...(m.cochees ?? []), k] })}
                            className={`mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full text-[10px] font-bold ${b(291) ? 'cursor-pointer' : ''} ${e.fait ? 'bg-emerald-600 text-white' : e.fait === false ? 'bg-amber-400 text-white' : 'border border-slate-300 text-slate-400'}`}>
                            {e.fait ? '✓' : e.fait === false ? '!' : k + 1}
                          </span>
                          <span className="flex-1 text-slate-700">{e.texte}</span>
                          {e.lien && <button type="button" onClick={() => aller(e.lien!)} className="flex-none text-[12px] font-medium text-emerald-700 hover:underline">Ouvrir →</button>}
                        </li>
                      ) })}
                    </ol>
                  )}
                  {m.brouillon && (
                    <div className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2">
                      <pre className="whitespace-pre-wrap font-sans text-[13px] text-slate-800">{m.brouillon}</pre>
                      <button type="button" onClick={() => void copier(m.brouillon!)}
                        className="mt-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[12px] font-medium text-white hover:bg-emerald-700">Copier le message</button>
                    </div>
                  )}
                  {m.complet && (
                    <button type="button" onClick={() => modifier(m.id, { lignes: m.complet!.lignes, tableau: m.complet!.tableau, complet: undefined })}
                      className="mt-1 text-[12px] font-medium text-emerald-700 hover:underline">Voir tout</button>
                  )}
                  {m.source && a(75) && (
                    <p className="mt-1.5 text-[11px] text-slate-400">
                      Source : {m.source.libelle}
                      {m.source.lien && <> · <button type="button" onClick={() => aller(m.source!.lien!)} className="text-emerald-700 hover:underline">Voir l’écran →</button></>}
                    </p>
                  )}
                  {m.taches && (
                    <ul data-testid="assistant-taches" className="mt-2 space-y-1.5">
                      {m.taches.map((t, k) => (
                        <li key={k} className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-2.5 py-2">
                          <p className="text-[13px] font-medium text-slate-800">{t.texte}</p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {t.lien && (
                              <button type="button" onClick={() => aller(t.lien!)}
                                className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[12px] font-medium text-white hover:bg-emerald-700">
                                Ouvrir →
                              </button>
                            )}
                            {t.question && !['inconnu', 'incomplet'].includes(comprendre(t.question, jour, optionsComprendre).genre) && (
                              <button type="button" disabled={occupe} onClick={() => void envoyer(t.question!)}
                                className="rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-[12px] text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">
                                Voir le détail
                              </button>
                            )}
                            {opt.rappels && !t.texte.startsWith('Rappel') && (
                              <button type="button" onClick={() => rappelerDemain(t.texte)}
                                className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[12px] text-slate-600 hover:bg-slate-50">
                                Me le rappeler demain
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  {m.agentLien && (
                    <button type="button" onClick={() => aller(`employes?agent=${m.agentLien!.id}`)}
                      className="mt-1.5 text-[12px] font-medium text-emerald-700 underline decoration-emerald-300 underline-offset-2 hover:text-emerald-900">
                      Fiche de {m.agentLien.nom} →
                    </button>
                  )}
                  {m.choix && (
                    <div className="mt-2 flex flex-col gap-1">
                      {m.choix.map((c, k) => (
                        <button
                          key={k}
                          type="button"
                          disabled={occupe}
                          onClick={() => {
                            if (c.rappel) marquerRappelFait(c.rappel)
                            else if (c.faire) void faireChoix(c)
                            else if (c.question) poserQuestion(c)
                            else if (c.lien) aller(c.lien)
                            else if (c.intention) {
                              ajouter('moi', { texte: c.agent?.nom_prenom ?? c.libelle })
                              void repondre(c.intention, c.agent)
                            }
                          }}
                          className="rounded-lg border border-slate-200 px-2 py-1.5 text-left text-[13px] text-slate-700 hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-50"
                        >
                          {b(244) && m.choix!.length > 1 && (c.photo !== undefined || c.agent) ? (
                            <span className="flex items-center gap-2"><ChoixPhoto chemin={c.photo ?? c.agent?.photo_path} nom={c.libelle} />{c.libelle}</span>
                          ) : c.libelle}
                        </button>
                      ))}
                    </div>
                  )}
                  {m.action && <CarteAction m={m} onConfirmer={() => void confirmer(m)}
                                             onAnnuler={() => modifier(m.id, { etat: 'annule' })}
                                             bloque={b(235) && dangereuse(m) && !m.oui} />}
                  {m.action && m.etat === 'attente' && b(235) && dangereuse(m) && !m.oui && (
                    <input data-testid="assistant-oui" placeholder="Tapez OUI pour confirmer" aria-label="Tapez OUI pour confirmer"
                      onChange={(e) => { if (e.target.value.trim().toUpperCase() === 'OUI') modifier(m.id, { oui: true }) }}
                      className="mt-1.5 w-full rounded-lg border border-red-300 px-2 py-1 text-[13px]" />
                  )}
                  {m.action?.genre === 'plus' && m.action.cases?.length && m.etat === 'attente' ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {b(178) && <button type="button" onClick={() => void essayer(m)} className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[12px] text-slate-700 hover:border-emerald-400">Essayer d’abord</button>}
                      {b(191) && m.action.cases.length >= 50 && <button type="button" onClick={() => void demanderAccord(m)} className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[12px] text-slate-700 hover:border-emerald-400">Demander l’accord d’un autre admin</button>}
                    </div>
                  ) : null}
                  {m.annulableJusqua && <Minuteur jusqua={m.annulableJusqua} annuler={() => { modifier(m.id, { annulableJusqua: undefined }); void envoyer('annule') }} />}
                  {m.de === 'assistant' && !m.action && (m.lignes || m.tableau || m.texte.length > 40) && (
                    <BarreReponse m={m} a={a} aller={aller} copier={copier} lire={lireAVoixHaute}
                      avis={(v) => donnerAvis(m, v)} signaler={() => signaler(m)} partager={() => void partager(m)}
                      plus={[
                        ...(b(136) ? [{ libelle: '📌', titre: 'Épingler sur l’accueil', faire: () => { majPrefs({ epingles: [{ texte: m.texte, lignes: m.lignes, chiffre: m.chiffre, tableau: m.tableau, quand: new Date().toISOString() }, ...(prefs.epingles ?? [])].slice(0, 5) }); ajouter('assistant', { texte: 'Épinglé sur l’accueil.' }) } }] : []),
                        ...(b(263) ? [{ libelle: 'WhatsApp', titre: 'Copier pour WhatsApp', faire: () => void copier(pourWhatsApp(m)) }] : []),
                        ...(b(290) ? [{ libelle: '🖼', titre: 'Enregistrer en image', faire: () => void enImage(m.id) }] : []),
                      ]} />
                  )}
                  {b(266) && m.de === 'assistant' && (m.tableau || m.chiffre || m.lignes) && (
                    <p className="mt-1 text-[10px] text-slate-400">données de {new Date(m.quand).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h')}</p>
                  )}
                </div>
              </div>
            ))}
            {occupe && (opt.tout ? (
              <div data-testid="assistant-ecrit" aria-label="L’assistant écrit" className="flex w-fit gap-1 rounded-2xl bg-white px-3 py-2.5 shadow-sm">
                {[0, 150, 300].map((d) => (
                  <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${d}ms` }} />
                ))}
              </div>
            ) : <p className="px-1 text-xs text-slate-400">…</p>)}
          </div>

          <div className="flex gap-1.5 overflow-x-auto border-t border-slate-100 px-3 pt-2">
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => void envoyer(s)} disabled={occupe}
                title={habituelles.includes(s) ? 'Une de vos questions habituelles' : undefined}
                className={`flex-none rounded-full border px-2.5 py-1 text-xs disabled:opacity-50 ${habituelles.includes(s)
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-400 hover:text-emerald-700'}`}>
                {habituelles.includes(s) ? `↻ ${s}` : s}
              </button>
            ))}
          </div>
          {(a(27) || b(145) || b(268)) && (saisie.trim().length >= 2 || (b(145) && saisie.startsWith('/'))) && completer(saisie).length > 0 && (
            <div data-testid="assistant-complete" className="flex flex-col gap-0.5 border-t border-slate-100 px-3 pt-2">
              {completer(saisie).slice(0, 5).map((q) => (
                <button key={q} type="button" onClick={() => { setSaisie(q.startsWith('/') ? q.split(' — ')[0] : q.includes('…') ? q.replace(/\s*…\s*/, ' ').replace(/\s*\?\s*$/, '').trim() + ' ' : q); champ.current?.focus() }}
                  className="truncate rounded-lg px-2 py-1 text-left text-[13px] text-slate-600 hover:bg-emerald-50 hover:text-emerald-800">
                  ↳ {q}
                </button>
              ))}
            </div>
          )}
          <form onSubmit={soumettre} className="flex gap-2 p-3">
            <input
              ref={champ}
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
              placeholder="Votre question…"
              aria-label="Votre question"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />

            {a(81) && (
              <>
                <button type="button" title="Photo d’une fiche imprimée vers le pointage" aria-label="Photo vers pointage" disabled={occupe}
                  onClick={() => photoRef.current?.click()} className="rounded-xl border border-slate-300 px-2 text-sm hover:bg-slate-50 disabled:opacity-50">📷</button>
                <input ref={photoRef} type="file" accept="image/*,application/pdf" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void lirePhoto(f) }} />
              </>
            )}
            {a(82) && (
              <>
                <button type="button" title="Déposer un Excel ou un CSV de pointage" aria-label="Excel vers pointage" disabled={occupe}
                  onClick={() => tableurRef.current?.click()} className="rounded-xl border border-slate-300 px-2 text-sm hover:bg-slate-50 disabled:opacity-50">📎</button>
                <input ref={tableurRef} type="file" accept=".xlsx,.csv,text/csv" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void lireFichierTableur(f) }} />
              </>
            )}
            {(opt.voix || b(161)) && <AssistantVoix onTexte={envoyer} desactive={occupe} langue={b(241) && prefs.ton === 'darija' ? 'ar-MA' : 'fr-FR'}
              onRefus={(t) => ajouter('assistant', { texte: t })} />}
            {(b(141) || b(152) || b3(386)) && fichierAttendu.current && (
              <label title="Déposer le fichier demandé" className="flex cursor-pointer items-center rounded-xl border border-emerald-400 px-2 text-sm hover:bg-emerald-50">📄
                <input type="file" accept=".pdf,.xlsx,.csv,.txt,application/pdf,image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void lireFichierAttendu(f) }} />
              </label>
            )}
            <button type="submit" disabled={occupe || !saisie.trim()}
              className="rounded-xl bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
              Envoyer
            </button>
          </form>
        </div>
      )}
    </>
  )
}

/** La réponse qui s'écrit au fil de l'eau (option), en moins de deux secondes. */
function TexteAnime({ texte }: { texte: string }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    const duree = Math.min(1500, Math.max(300, texte.length * 12))
    const debut = performance.now()
    let raf = 0
    const pas = (t: number) => {
      const k = Math.min(1, (t - debut) / duree)
      setN(Math.ceil(k * texte.length))
      if (k < 1) raf = requestAnimationFrame(pas)
    }
    raf = requestAnimationFrame(pas)
    return () => cancelAnimationFrame(raf)
  }, [texte])
  return <>{texte.slice(0, n)}</>
}

/** La carte d'une action : tout ce qui sera écrit, puis Confirmer / Annuler. */
function CarteAction({ m, onConfirmer, onAnnuler, bloque }:
  { m: Message; onConfirmer: () => void; onAnnuler: () => void; bloque?: boolean }) {
  const a = m.action!
  const lignes: [string, string][] = a.genre === 'plus' ? [
    ['Action', a.libelle],
    ...(a.cases ? [['Cases', `${a.cases.length}`] as [string, string]] : []),
  ] : a.genre === 'pointer' || a.genre === 'effacer' ? [
    ['Agent', a.agent.nom_prenom],
    ['C.I.N.', a.agent.cin ?? '—'],
    ['Site', a.agent.site?.name ?? '—'],
    ['Date', jourLisible(a.date)],
    ...(a.genre === 'pointer' && a.avant !== undefined ? [
      ['Avant', a.avant ? `${a.avant === 'AJ' ? 'A' : a.avant}${a.avant in LIBELLE_LETTRE ? ` — ${LIBELLE_LETTRE[a.avant as Lettre]}` : ''}` : 'case vide'],
      ['Après', `${a.lettre === 'AJ' ? 'A' : a.lettre} — ${LIBELLE_LETTRE[a.lettre]}`],
    ] as [string, string][] : [
      a.genre === 'pointer'
        ? ['Lettre', `${a.lettre} — ${LIBELLE_LETTRE[a.lettre]}`]
        : ['Effacer', a.pointages.map((p) => p.type_garde ?? '?').join(', ')],
    ] as [string, string][]),
  ] : a.genre === 'groupe' ? [
    ['Site', a.site],
    ['Date', jourLisible(a.date)],
    ['Lettre', `${a.lettre} — ${LIBELLE_LETTRE[a.lettre]}`],
    ['Agents', `${a.agents.length}`],
  ] : [
    ['Annuler', a.libelle],
    ['Cases', `${a.cases.length}`],
  ]
  const detail = a.genre === 'plus' ? a.details
    : m.details ? m.details
    : a.genre === 'groupe' ? a.agents.map((x) => x.nom_prenom)
    : a.genre === 'annuler' ? a.cases.map((c) => `${c.nom} — ${formatDateFr(c.date)} : ${c.avant ?? 'vide'}`) : null
  const avert = a.genre === 'plus' ? a.avertissements ?? m.avertissements : m.avertissements
  return (
    <div data-testid="assistant-confirmation" className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[13px]">
        {lignes.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-slate-500">{k}</dt>
            <dd className="font-medium text-slate-800">{v}</dd>
          </div>
        ))}
      </dl>
      {detail && detail.length > 0 && (
        <ul data-testid="assistant-detail-action" className="mt-1.5 max-h-40 overflow-y-auto rounded-lg bg-white/70 px-2 py-1 text-[12px] text-slate-700">
          {detail.map((d, k) => <li key={k}>• {d}</li>)}
        </ul>
      )}
      {avert && avert.length > 0 && (
        <ul data-testid="assistant-garde-fou" className="mt-1.5 space-y-0.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[12px] text-red-800">
          {avert.map((d, k) => <li key={k}>⚠ {d}</li>)}
        </ul>
      )}
      {m.etat === 'attente' || m.etat === 'envoi' ? (
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={onConfirmer} disabled={m.etat === 'envoi' || bloque}
            className="flex-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
            {m.etat === 'envoi' ? 'Envoi…' : 'Confirmer'}
          </button>
          <button type="button" onClick={onAnnuler} disabled={m.etat === 'envoi'}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
            Annuler
          </button>
        </div>
      ) : (
        <p className="mt-1.5 text-xs text-slate-500">{m.etat === 'fait' ? 'Fait.' : 'Annulé.'}</p>
      )}
    </div>
  )
}

/** Les petits boutons sous une réponse, chacun sous son idée. */
function BarreReponse({ m, a, aller, copier, lire, avis, signaler, partager, plus = [] }: {
  plus?: { libelle: string; titre: string; faire: () => void }[]
  m: Message
  a: (n: number) => boolean
  aller: (route: string) => void
  copier: (t: string) => Promise<void>
  lire: (t: string) => void
  avis: (v: 'plus' | 'moins') => void
  signaler: () => void
  partager: () => void
}) {
  const texteEntier = () => [m.texte, ...(m.lignes ?? []).map((l) => `• ${l}`),
    ...(m.tableau ? [m.tableau.colonnes.join('\t'), ...m.tableau.lignes.map((l) => l.join('\t'))] : [])].join('\n')
  const imprimer = () => {
    const w = window.open('', '_blank', 'width=900,height=700')
    if (!w) return
    const esc = (v: unknown) => String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))
    w.document.write(`<!doctype html><html lang="${m.rtl ? 'ar' : 'fr'}" dir="${m.rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(m.tableau?.titre ?? 'Assistant')}</title>
      <style>body{font:13px system-ui;margin:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #cbd5e1;padding:4px 6px;text-align:start}th{background:#f1f5f9}</style></head><body>
      <h2>${esc(m.texte)}</h2>${(m.lignes ?? []).map((l) => `<p>• ${esc(l)}</p>`).join('')}
      ${m.tableau ? `<table><tr>${m.tableau.colonnes.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${m.tableau.lignes.map((l) => `<tr>${l.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>` : ''}
      <p style="color:#64748b;margin-top:16px">Pointage — ${new Date().toLocaleString('fr-FR')}</p></body></html>`)
    w.document.close()
    w.focus()
    w.print()
  }
  const pdf = async () => {
    if (!m.tableau) return
    const [{ jsPDF }, at] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
    const doc = new jsPDF({ orientation: m.tableau.colonnes.length > 4 ? 'landscape' : 'portrait' })
    doc.setFontSize(12)
    doc.text(m.texte.slice(0, 110), 14, 16)
    at.default(doc, { startY: 22, head: [m.tableau.colonnes], body: m.tableau.lignes.map((l) => l.map(String)), styles: { fontSize: 9 } })
    doc.save(`${(m.tableau.titre ?? 'assistant').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-')}.pdf`)
  }
  const b = 'rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:border-emerald-400 hover:text-emerald-700'
  const boutons: ReactNode[] = []
  if (a(14) && m.source?.lien) boutons.push(<button key="o" type="button" className={b} onClick={() => aller(m.source!.lien!)}>Ouvrir l’écran</button>)
  if ((a(14) || a(83)) && (m.tableau || m.lignes)) boutons.push(<button key="i" type="button" className={b} onClick={imprimer}>Imprimer</button>)
  if (a(83) && m.tableau) boutons.push(<button key="p" type="button" className={b} onClick={() => void pdf()}>PDF</button>)
  if (a(59)) boutons.push(<button key="c" type="button" className={b} onClick={() => void copier(texteEntier())}>Copier</button>)
  if (a(84) && (m.tableau || m.lignes)) boutons.push(<button key="s" type="button" className={b} onClick={partager}>Partager</button>)
  if (a(79)) boutons.push(<button key="v" type="button" className={b} title="Lire à voix haute" onClick={() => lire(texteEntier())}>🔊</button>)
  if (a(60)) {
    boutons.push(<button key="+" type="button" className={`${b} ${m.avis === 'plus' ? 'border-emerald-400 bg-emerald-50' : ''}`} title="Bonne réponse" onClick={() => avis('plus')}>👍</button>)
    boutons.push(<button key="-" type="button" className={`${b} ${m.avis === 'moins' ? 'border-red-300 bg-red-50' : ''}`} title="Mauvaise réponse" onClick={() => avis('moins')}>👎</button>)
  }
  if (a(119)) boutons.push(<button key="r" type="button" className={b} disabled={m.signale} onClick={signaler}>{m.signale ? 'Signalée' : 'Signaler'}</button>)
  plus.forEach((x, k) => boutons.push(<button key={`p${k}`} type="button" className={b} title={x.titre} onClick={x.faire}>{x.libelle}</button>))
  if (boutons.length === 0) return null
  return <div data-testid="assistant-barre" className="mt-1.5 flex flex-wrap gap-1">{boutons}</div>
}

/** 162 : les couleurs de l'en-tête de l'assistant. */
const COULEURS: Record<string, string> = {
  bleu: '#1e3a8a', vert: '#065f46', violet: '#4c1d95', orange: '#9a3412', rose: '#9d174d', gris: '#334155', noir: '#0a0a0a',
}

/** 234 : « Annuler (30 s) » après une action de l'assistant. */
function Minuteur({ jusqua, annuler }: { jusqua: number; annuler: () => void }) {
  const [reste, setReste] = useState(Math.ceil((jusqua - Date.now()) / 1000))
  useEffect(() => {
    const t = window.setInterval(() => setReste(Math.ceil((jusqua - Date.now()) / 1000)), 1000)
    return () => window.clearInterval(t)
  }, [jusqua])
  if (reste <= 0) return null
  return <button type="button" data-testid="assistant-minuteur" onClick={annuler} className="mt-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[12px] font-medium text-amber-800">Annuler ({reste} s)</button>
}

/** Idée 244 : la photo d'un agent dans un choix entre deux noms identiques. */
function ChoixPhoto({ chemin, nom }: { chemin?: string | null; nom: string }) {
  const { data } = usePhotoProfil(chemin)
  return <MiniPhoto url={data} nom={nom} taille={28} />
}
