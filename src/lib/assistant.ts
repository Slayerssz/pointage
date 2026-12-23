/**
 * L'ASSISTANT INTÉGRÉ — LA COMPRÉHENSION DU TEXTE (option « Assistant intégré »).
 *
 * Aucune IA extérieure : rien ne sort du serveur. Une phrase tapée est
 * ramenée à une « intention » par des règles simples — des mots-clés,
 * tolérants aux fautes de frappe, et le reste de la phrase pris comme
 * le nom de l'agent. Le composant (components/Assistant.tsx) fait les
 * lectures et les actions, avec les droits du compte.
 *
 * Ce fichier ne dépend de rien d'autre que de fonctions pures : les
 * essais le chargent seul (supabase/tests/assistant.test.mjs).
 */
import type { UserRole } from './types'
import type { ContexteEcran } from './contexteEcran'
import { cleRecherche } from './verifications.ts'

/** Les lettres que l'assistant sait poser (les mêmes que le menu d'une case). */
export type Lettre = 'X' | 'XX' | 'RT' | 'R' | 'M' | 'C' | 'AJ'

export const LIBELLE_LETTRE: Record<Lettre, string> = {
  X: 'Présent', XX: 'Deux gardes', RT: 'Repos travaillé', R: 'Repos',
  M: 'Malade', C: 'Congé', AJ: 'Absent',
}

/**
 * D'où vient le mois d'une phrase : nommé (« novembre », « le mois
 * dernier »), « ce mois », ou rien dit du tout (le mois en cours). Les
 * deux derniers suivent le mois ouvert à l'écran (resoudreContexte).
 */
export type MoisPar = 'nomme' | 'ce' | 'defaut'

/** « ici », « ce site », « cet agent », « lui » : ce qui est ouvert à l'écran. */
export const ICI = '@ici'

export type Intention =
  | { genre: 'aide' }
  | { genre: 'alertes' }
  | { genre: 'ou' }
  | { genre: 'societe'; agent: string }
  | { genre: 'site'; agent: string }
  | { genre: 'jours'; agent: string; annee: number; mois: number; moisPar?: MoisPar }
  | { genre: 'salaire'; agent: string }
  | { genre: 'feries'; annee: number; mois: number; moisPar?: MoisPar }
  | { genre: 'actifs' }
  /** Qui a telle lettre tel jour : absent (AJ), malade, congé, repos… sur un site ou partout. */
  | { genre: 'absents'; date: string; lettre?: Lettre; site?: string; compter?: boolean }
  | { genre: 'agents_site'; site: string; compter: boolean }
  | { genre: 'contrat'; agent: string }
  | { genre: 'contrats_fin'; annee: number; mois: number; moisPar?: MoisPar }
  | { genre: 'cin'; agent: string }
  | { genre: 'telephone'; agent: string }
  | { genre: 'embauche'; agent: string }
  | { genre: 'demandes_attente' }
  | { genre: 'sortis'; annee: number; mois: number; moisPar?: MoisPar }
  /** Un tableau du mois : une ligne par agent, une colonne par lettre. */
  | { genre: 'tableau'; lettres: Lettre[]; site?: string; annee: number; mois: number; moisPar?: MoisPar }
  | { genre: 'groupe'; site: string; date: string; lettre: Lettre }
  | { genre: 'resume_site'; site?: string }
  | { genre: 'comparer'; mesure: Lettre | 'travail'; periodes: { annee: number; mois: number }[]; site?: string }
  | { genre: 'expliquer'; agent: string; annee: number; mois: number; moisPar?: MoisPar }
  | { genre: 'rappel'; texte: string; date: string }
  | { genre: 'rappels' }
  | { genre: 'annuler' }
  | { genre: 'comment'; sujet: string }
  | { genre: 'chercher'; mots: string }
  | { genre: 'ouvrir'; ecran: string }
  | { genre: 'fiche'; agent: string }
  | { genre: 'document'; doc: string; agent: string }
  | { genre: 'pointer'; agent: string; date: string; lettre: Lettre }
  | { genre: 'effacer'; agent: string; date: string }
  /** Liste 2 (option « Résumé de l'écran ») : ce que montre la page ouverte. */
  | { genre: 'resume_ecran' }
  /** Liste 2 (option « Tâches proposées ») : ce qu'il y a à faire aujourd'hui. */
  | { genre: 'taches' }
  /** Liste 2 (option « Comprendre toutes les façons d'écrire ») : petites questions de plus. */
  | { genre: 'merci' }
  | { genre: 'date_du_jour' }
  | { genre: 'cin_expirent' }
  /** Une question qui n'est pas sur Pointage : refusée poliment. */
  | { genre: 'hors_sujet' }
  /** Compris, mais il manque quelque chose : `manque` le dit. */
  | { genre: 'incomplet'; manque: string }
  | { genre: 'inconnu' }

/**
 * LES ÉCRANS, et qui peut les ouvrir.
 *
 * Copie des quelques lignes utiles de ROLES_DES_ECRANS (src/App.tsx, qui
 * ne l'exporte pas) : les deux doivent rester d'accord. `roles` vide :
 * ouvert à tous (Notes, Documents RH).
 */
export const ECRANS: { cle: string; route: string; libelle: string; roles: UserRole[]; mots: string[] }[] = [
  { cle: 'paie', route: 'paie', libelle: 'La Paie', roles: ['paie', 'admin', 'validator'],
    mots: ['paie', 'paye', 'payroll'] },
  { cle: 'paiements', route: 'paie?vue=paiements', libelle: 'Les paiements',
    roles: ['paie', 'admin', 'validator'], mots: ['paiements', 'payments'] },
  { cle: 'bulletins', route: 'bulletins', libelle: 'Les bulletins', roles: ['paie', 'admin', 'validator'],
    mots: ['bulletins', 'bulletin', 'payslips'] },
  { cle: 'pointage', route: 'pointage', libelle: 'Le pointage', roles: ['agent', 'admin'],
    mots: ['pointage', 'pointages', 'grille', 'attendance'] },
  { cle: 'employes', route: 'employes', libelle: 'Les employés', roles: ['validator', 'admin', 'rh'],
    mots: ['employes', 'employe', 'agents', 'personnel', 'salaries', 'employees', 'staff'] },
  { cle: 'sites', route: 'sites', libelle: 'Les sites', roles: ['validator', 'admin'],
    mots: ['sites', 'annexes'] },
  { cle: 'sorties', route: 'sortie?vue=sorties', libelle: 'Les sorties',
    roles: ['validator', 'paie', 'rh', 'admin'], mots: ['sorties', 'sortie', 'departs'] },
  { cle: 'documents', route: 'documents', libelle: 'Les documents RH', roles: [],
    mots: ['documents', 'document'] },
  { cle: 'notes', route: 'notes', libelle: 'Les notes', roles: [], mots: ['notes', 'note'] },
  { cle: 'parametres', route: 'parametres', libelle: 'Les paramètres', roles: ['admin'],
    mots: ['parametres', 'parametre', 'reglages', 'settings'] },
  { cle: 'gestion', route: 'gestion', libelle: 'La gestion', roles: ['admin'], mots: ['gestion'] },
  { cle: 'analytics', route: 'gestion?vue=analytics', libelle: 'Analytics', roles: ['admin'],
    mots: ['analytics', 'analytique', 'statistiques', 'stats', 'graphiques'] },
  { cle: 'utilisateurs', route: 'gestion?vue=utilisateurs', libelle: 'Les utilisateurs', roles: ['admin'],
    mots: ['utilisateurs', 'comptes', 'users'] },
  { cle: 'conges', route: 'conges', libelle: 'Les congés', roles: ['validator', 'admin', 'rh', 'paie'],
    mots: ['conges', 'vacances'] },
  { cle: 'demandes', route: 'demandes', libelle: 'Les demandes', roles: ['validator', 'admin', 'rh'],
    mots: ['demandes', 'demande', 'requests'] },
  { cle: 'feries', route: 'feries', libelle: 'Les jours fériés', roles: ['admin'],
    mots: ['feries', 'ferie', 'holidays'] },
  { cle: 'validation', route: 'validation', libelle: 'La validation', roles: ['validator', 'admin', 'rh'],
    mots: ['validation'] },
  { cle: 'remplacants', route: 'remplacants', libelle: 'Les remplaçants', roles: ['validator', 'admin'],
    mots: ['remplacants', 'remplacant', 'jokers', 'joker'] },
  { cle: 'fiches', route: 'fiches', libelle: 'Les fiches de pointage', roles: ['validator', 'admin', 'rh'],
    mots: ['fiches'] },
  { cle: 'superviseurs', route: 'espace-superviseur', libelle: 'L’espace superviseur',
    roles: ['validator', 'rh', 'paie', 'admin'], mots: ['superviseurs', 'superviseur'] },
  { cle: 'journal', route: 'journal', libelle: 'Le journal', roles: ['owner', 'dev'],
    mots: ['journal'] },
]

/** Les rôles qui voient La Paie, donc les salaires (même liste que l'écran). */
export const ROLES_SALAIRE: UserRole[] = ['paie', 'admin', 'validator']

/* ═══════ LE TEXTE ═══════ */

/** Minuscules, sans accents, ponctuation retirée, espaces ramenés à un. */
export function normaliser(texte: string): string {
  return (texte ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`´\-_,;:!?.()"«»؟،]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    // Les mots en deux morceaux deviennent un seul mot.
    .replace(/\baujourd hui\b/g, 'aujourdhui')
    .replace(/\bavant hier\b/g, 'avanthier')
    .replace(/\bapres demain\b/g, 'apresdemain')
    // « C.I.N. » devient « c i n » une fois les points retirés.
    .replace(/\bc i n\b/g, 'cin')
}

/** Distance entre deux mots (une inversion de deux lettres compte pour une faute). */
export function distance(a: string, b: string): number {
  if (a === b) return 0
  const d: number[][] = []
  for (let i = 0; i <= a.length; i++) d[i] = [i]
  for (let j = 0; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      }
    }
  }
  return d[a.length][b.length]
}

/** Combien de fautes on pardonne sur un mot de cette longueur. */
const tolerance = (n: number) => (n <= 4 ? 0 : n <= 6 ? 1 : 2)

/** Ce mot tapé est-il l'un de ces mots-clés, à une faute près ? */
export function proche(mot: string, cles: string[]): boolean {
  return cles.some((c) => mot === c || (mot.length >= 3 && distance(mot, c) <= tolerance(c.length)))
}

/* ═══════ LA DARIJA (option « Darija ») ═══════ */

/**
 * La darija en lettres latines (« chkoun ghayb lyoum ») et quelques mots
 * en lettres arabes (« شكون غايب اليوم ») ramenés au français, mot à
 * mot, avant de comprendre la phrase. Ce n'est qu'un dictionnaire : la
 * phrase suit ensuite les mêmes règles que le français.
 */
const DARIJA_BRUT: Record<string, string> = {
  chkoun: 'qui', chkon: 'qui', chkun: 'qui', achkoun: 'qui', chkoune: 'qui',
  ghayb: 'absent', ghayeb: 'absent', ghayba: 'absente', ghaybin: 'absents', ghaybine: 'absents', ghaybeen: 'absents',
  mrid: 'malade', mrida: 'malade', mrad: 'malades', mradin: 'malades',
  lyoum: 'aujourdhui', lyom: 'aujourdhui', elyoum: 'aujourdhui', lyouma: 'aujourdhui',
  lbareh: 'hier', lbarh: 'hier', lbare7: 'hier', lbar7: 'hier', elbareh: 'hier',
  ghedda: 'demain', ghda: 'demain', ghadda: 'demain', ghdda: 'demain', ghedwa: 'demain',
  fein: 'ou', fine: 'ou', fayn: 'ou',
  khdam: 'travaille', khdama: 'travaille', khddam: 'travaille', kaykhdem: 'travaille', kaykhdam: 'travaille',
  kheddam: 'travaille', khedam: 'travaille', khdamin: 'travaillent',
  ch7al: 'combien', chhal: 'combien', ch3al: 'combien',
  slm: 'salam', salamo: 'salam',
  f: 'sur', fi: 'sur', dial: 'de', dyal: 'de', dyel: 'de', mn: 'de', men: 'de',
  had: 'ce', hada: 'ce', hadi: 'cette', wach: 'est', chno: 'quoi', chnou: 'quoi', achno: 'quoi',
  nhar: 'le', chhar: 'mois', chher: 'mois', w: 'et',
  khlas: 'salaire', khlass: 'salaire', conji: 'conge', conje: 'conge', raha: 'repos',
  '3ommal': 'agents', l3ommal: 'agents', khddama: 'agents',
  // Les lettres arabes.
  'شكون': 'qui', 'شكوني': 'qui', 'مين': 'qui', 'من': 'de',
  'غايب': 'absent', 'غايبين': 'absents', 'غائب': 'absent', 'غائبين': 'absents', 'غايبة': 'absente',
  'مريض': 'malade', 'مريضة': 'malade', 'مرضى': 'malades', 'مراض': 'malades',
  'اليوم': 'aujourdhui', 'ليوم': 'aujourdhui',
  'البارح': 'hier', 'لبارح': 'hier', 'امس': 'hier', 'أمس': 'hier',
  'غدا': 'demain', 'غدوة': 'demain',
  'فين': 'ou', 'اين': 'ou', 'أين': 'ou',
  'خدام': 'travaille', 'خدامين': 'travaillent', 'كيخدم': 'travaille', 'يخدم': 'travaille', 'يعمل': 'travaille',
  'شحال': 'combien', 'كم': 'combien',
  'السلام': 'salam', 'سلام': 'salam',
  'عطلة': 'conge', 'كونجي': 'conge', 'راحة': 'repos',
  'موقع': 'site', 'الموقع': 'site', 'في': 'sur', 'ف': 'sur', 'ديال': 'de', 'هاد': 'ce', 'هذا': 'ce',
  'عامل': 'agents', 'عمال': 'agents', 'العمال': 'agents',
}
// Les clés passent par la même normalisation que la phrase.
const DARIJA: Record<string, string> = Object.fromEntries(
  Object.entries(DARIJA_BRUT).map(([k, v]) => [normaliser(k), v]),
)

/** Traduit mot à mot ; « fin » n'est « où » qu'en tête et pas dans « fin de contrat ». */
export function traduireDarija(mots: string[]): string[] {
  const sortie: string[] = []
  mots.forEach((m, i) => {
    if (m === 'fin' && i === 0 && !['de', 'du', 'des', 'd', 'contrat', 'contrats', 'mois', 'marche'].includes(mots[1] ?? '')) {
      sortie.push('ou'); return
    }
    // « li fat » : le mois « qui est passé ».
    if (m === 'li' && mots[i + 1] === 'fat') { sortie.push('dernier'); return }
    if (m === 'fat' && mots[i - 1] === 'li') return
    const t = DARIJA[m]
    sortie.push(...(t ? t.split(' ') : [m]))
  })
  return sortie
}

/* ═══════ LES DATES ═══════ */

const p2 = (n: number) => String(n).padStart(2, '0')

/** Une date ISO décalée de `n` jours (calcul en UTC : pas de piège d'heure d'été). */
export function decaler(iso: string, n: number): string {
  const [a, m, j] = iso.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1, j + n))
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`
}

function dateValide(a: number, m: number, j: number): string | null {
  const d = new Date(Date.UTC(a, m - 1, j))
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== j) return null
  return `${a}-${p2(m)}-${p2(j)}`
}

const MOIS: [number, string[]][] = [
  [1, ['janvier', 'janv', 'january', 'jan']], [2, ['fevrier', 'fevr', 'fev', 'february', 'feb']],
  [3, ['mars', 'march']], [4, ['avril', 'avr', 'april']], [5, ['mai', 'may']],
  [6, ['juin', 'june']], [7, ['juillet', 'juil', 'july']], [8, ['aout', 'august']],
  [9, ['septembre', 'sept', 'september']], [10, ['octobre', 'oct', 'october']],
  [11, ['novembre', 'nov', 'november']], [12, ['decembre', 'dec', 'december']],
]

export function moisDuMot(mot: string): number | null {
  // Une seule faute pardonnée : « feries » ne doit pas devenir « fevrier ».
  for (const [n, noms] of MOIS) {
    if (noms.some((c) => mot === c || (c.length >= 5 && distance(mot, c) <= 1))) return n
  }
  return null
}

const JOURS_RELATIFS: Record<string, number> = {
  aujourdhui: 0, auj: 0, today: 0, hier: -1, yesterday: -1, demain: 1, tomorrow: 1,
  avanthier: -2, apresdemain: 2,
}

/** Les jours de la semaine (0 = dimanche), mot exact seulement : un nom d'agent ne doit pas y ressembler. */
const JOURS_NOMMES: Record<string, number> = {
  dimanche: 0, sunday: 0, lundi: 1, monday: 1, mardi: 2, tuesday: 2, mercredi: 3, wednesday: 3,
  jeudi: 4, thursday: 4, vendredi: 5, friday: 5, samedi: 6, saturday: 6,
}

/**
 * Le jour dont parle la phrase, et les mots qu'il a pris : « hier »,
 * « le 12 », « 12/12 », « 12/12/2026 », « 12 décembre », « dimanche »
 * (le prochain, aujourd'hui compris ; « lundi dernier » : le précédent).
 * Rien trouvé : date nulle.
 */
export function lireJour(mots: string[], aujourdhui: string, numeroSeul: boolean) {
  const [an, mo] = aujourdhui.split('-').map(Number)
  const pris = new Set<number>()
  for (let i = 0; i < mots.length; i++) {
    const m = mots[i]
    const rel = Object.keys(JOURS_RELATIFS).find((k) => proche(m, [k]))
    if (rel) { pris.add(i); return { date: decaler(aujourdhui, JOURS_RELATIFS[rel]), pris } }
    if (m in JOURS_NOMMES) {
      const [a, mm, j] = aujourdhui.split('-').map(Number)
      const auj = new Date(Date.UTC(a, mm - 1, j)).getUTCDay()
      pris.add(i)
      if (['dernier', 'passe', 'last'].includes(mots[i + 1]) || mots[i - 1] === 'last') {
        if (mots[i + 1] && ['dernier', 'passe', 'last'].includes(mots[i + 1])) pris.add(i + 1)
        return { date: decaler(aujourdhui, -(((auj - JOURS_NOMMES[m] + 6) % 7) + 1)), pris }
      }
      if (['prochain', 'next'].includes(mots[i + 1])) pris.add(i + 1)
      return { date: decaler(aujourdhui, (JOURS_NOMMES[m] - auj + 7) % 7), pris }
    }
    const f = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(m)
    if (f) {
      const a = f[3] ? (f[3].length === 2 ? 2000 + Number(f[3]) : Number(f[3])) : an
      const d = dateValide(a, Number(f[2]), Number(f[1]))
      if (d) { pris.add(i); return { date: d, pris } }
    }
    if (/^\d{1,2}$/.test(m) && (mots[i - 1] === 'le' || numeroSeul || mots[i + 1] && moisDuMot(mots[i + 1]))) {
      const moisNomme = mots[i + 1] ? moisDuMot(mots[i + 1]) : null
      const d = dateValide(an, moisNomme ?? mo, Number(m))
      if (d) {
        pris.add(i)
        if (mots[i - 1] === 'le') pris.add(i - 1)
        if (moisNomme) pris.add(i + 1)
        return { date: d, pris }
      }
    }
  }
  return { date: null as string | null, pris }
}

/**
 * Le mois dont parle la phrase : « ce mois », « le mois dernier »,
 * « en novembre », « décembre 2025 ». Rien : le mois en cours. Pour les
 * jours travaillés (`passe`), un mois nommé qui n'est pas encore venu
 * est celui de l'an dernier.
 */
export function lireMois(mots: string[], aujourdhui: string, passe: boolean): { annee: number; mois: number; moisPar: MoisPar } {
  const [an, mo] = aujourdhui.split('-').map(Number)
  const t = ` ${mots.join(' ')} `
  const decale = (n: number) => {
    const d = new Date(Date.UTC(an, mo - 1 + n, 1))
    return { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1, moisPar: 'nomme' as MoisPar }
  }
  if (/ mois (dernier|passe|precedent) | last month /.test(t)) return decale(-1)
  if (/ mois prochain | next month /.test(t)) return decale(1)
  const annee = mots.map(Number).find((n) => n >= 2000 && n <= 2100)
  for (const m of mots) {
    if (m === 'mois') continue
    const n = moisDuMot(m)
    if (n) return { annee: annee ?? (passe && n > mo ? an - 1 : an), mois: n, moisPar: 'nomme' }
  }
  const ce = / (ce|cet) mois | this month /.test(t)
  return { annee: an, mois: mo, moisPar: ce ? 'ce' : 'defaut' }
}

/** Tous les mois nommés de la phrase, dans l'ordre (pour comparer). */
function lireDesMois(mots: string[], aujourdhui: string) {
  const [an, mo] = aujourdhui.split('-').map(Number)
  const t = ` ${mots.join(' ')} `
  const liste: { annee: number; mois: number }[] = []
  const annee = mots.map(Number).find((n) => n >= 2000 && n <= 2100)
  for (const m of mots) {
    if (m === 'mois') continue
    const n = moisDuMot(m)
    if (n) liste.push({ annee: annee ?? (n > mo ? an - 1 : an), mois: n })
  }
  const precedent = () => {
    const d = new Date(Date.UTC(an, mo - 2, 1))
    return { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1 }
  }
  if (liste.length === 0 && / mois (dernier|passe|precedent) | last month /.test(t)) liste.push(precedent(), { annee: an, mois: mo })
  if (liste.length === 0) liste.push(precedent(), { annee: an, mois: mo })
  if (liste.length === 1) {
    // Un seul mois nommé : on le compare à celui d'avant.
    const d = new Date(Date.UTC(liste[0].annee, liste[0].mois - 2, 1))
    liste.unshift({ annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1 })
  }
  return liste.slice(0, 4)
}

/* ═══════ LES MOTS-CLÉS ═══════ */

const MOTS_AIDE = ['aide', 'help', 'bonjour', 'salut', 'hello', 'salam', 'bonsoir']
const MOTS_ALERTES = ['alertes', 'alerte', 'alerts']
const VERBES_POSER = ['mettre', 'mets', 'met', 'marquer', 'marque', 'marquez', 'pointer', 'pointe',
                      'poser', 'pose', 'mark', 'set']
const VERBES_EFFACER = ['effacer', 'efface', 'vider', 'vide', 'supprimer', 'supprime', 'enlever',
                        'enleve', 'retirer', 'retire', 'annuler', 'annule', 'erase', 'clear']
const VERBES_OUVRIR = ['ouvre', 'ouvrir', 'ouvrez', 'va', 'vas', 'aller', 'allez', 'affiche', 'afficher',
                       'montre', 'montrer', 'open', 'go', 'show', 'voir']
/** Option « Documents RH » : « prépare une attestation pour … ». */
const VERBES_DOCUMENT = ['prepare', 'preparer', 'prepares', 'fais', 'faire', 'fait', 'redige', 'rediger',
                         'genere', 'generer', 'etablis', 'etablir', 'etablit', 'cree', 'creer', 'imprime',
                         'imprimer', 'sors', 'sortir', 'make', 'create', 'draft', 'generate', 'print']
const MOTS_SOCIETE = ['societe', 'entreprise', 'company', 'societes']
const MOTS_SITE = ['site', 'affecte', 'travaille', 'where', 'work', 'works']
const MOTS_JOURS = ['jours', 'jour', 'days']
const MOTS_SALAIRE = ['salaire', 'salaires', 'gagne', 'paye', 'salary', 'earn', 'earns', 'touche', 'wage']
const MOTS_FERIES = ['feries', 'ferie', 'holidays', 'holiday']
const MOTS_ACTIFS = ['actifs', 'actif', 'active']
const MOTS_CONTRAT = ['contrat', 'contrats', 'contract', 'contracts', 'cdd', 'cdi']
const MOTS_FIN = ['fin', 'finit', 'finissent', 'termine', 'terminent', 'expire', 'expirent', 'quand', 'date',
                  'end', 'ends', 'ending', 'echeance', 'fini', 'jusqu', 'when']
const MOTS_CIN = ['cin', 'carte', 'nationale', 'identite', 'numero', 'num', 'expire', 'expiration', 'expirent',
                  'validite', 'valide', 'date', 'id', 'card', 'fin', 'quand', 'jusqu', 'when']
const MOTS_TEL = ['telephone', 'phone', 'portable', 'gsm', 'numero', 'mobile', 'joindre', 'appeler', 'contact']
const MOTS_EMBAUCHE = ['embauche', 'embauchee', 'anciennete', 'recrute', 'recrutement', 'seniority', 'hired',
                       'hire', 'entree', 'arrive', 'arrivee']
const MOTS_SORTIS = ['sorti', 'sortis', 'sortie', 'sorties', 'departs', 'depart', 'partis', 'parti', 'left', 'quit']
const MOTS_TABLEAU = ['tableau', 'tableaux', 'recapitulatif', 'recap', 'table', 'bilan']
const MOTS_RESUME = ['resume', 'resumer', 'synthese', 'summary', 'summarize', 'situation', 'point']
const MOTS_COMPARER = ['compare', 'comparer', 'comparaison', 'comparez', 'compares', 'versus', 'vs', 'compar']
const MOTS_EXPLIQUER = ['pourquoi', 'why', 'explique', 'expliquer', 'explication', 'detail', 'details',
                        'detaille', 'justifie']
const MOTS_QUESTION = ['qui', 'who', 'liste', 'list', 'combien', 'quels', 'quelles', 'les', 'how', 'donne',
                       'montre', 'affiche']
const MOTS_LIEU = ['site', 'annexe', 'chantier', 'sites', 'annexes']

/** Les lettres, en mots ou en code. Le plus long d'abord. */
const LETTRES: [Lettre, string[]][] = [
  ['RT', ['rt']],
  ['XX', ['xx']],
  ['X', ['present', 'presente', 'presents', 'presentes', 'x']],
  ['AJ', ['absent', 'absente', 'absents', 'absentes', 'absence', 'absences', 'aj', 'abs', 'absent']],
  ['M', ['malade', 'malades', 'maladie', 'maladies', 'sick', 'm']],
  ['C', ['conge', 'conges', 'vacances', 'leave', 'c']],
  ['R', ['repos', 'rest', 'r']],
]
export const LETTRES_LONGUES = LETTRES.flatMap(([, noms]) => noms.filter((n) => n.length > 3))
/** Des mots qui ressemblent à une lettre à deux fautes près, et n'en sont pas. */
const PAS_LETTRE = new Set(['agents', 'agent', 'agence', 'agences', 'agente', 'presse', 'reposer'])

/** Les mots qui ne sont jamais un nom. Les particules des noms (el, ben, ait…) n'y sont pas. */
export const VIDES = new Set([
  'le', 'la', 'les', 'l', 'un', 'une', 'des', 'de', 'du', 'd', 'au', 'aux', 'a', 'en', 'est', 'et',
  'pour', 'par', 'sur', 'dans', 'ce', 'cet', 'cette', 'ces', 'mon', 'ma', 'mes', 'son', 'sa', 'ses',
  'quel', 'quelle', 'quels', 'quelles', 'qui', 'que', 'quoi', 'combien', 'comment', 'il', 'elle',
  'the', 'of', 'for', 'is', 'in', 'to', 'me', 'moi', 'stp', 'svp', 'please', 'merci', 'agent',
  'agente', 'employe', 'employee', 'monsieur', 'madame', 'mme', 'mr', 'mois', 'month', 'comme',
  'as', 'does', 'did', 'how', 'many', 'much', 'what', 'which', 'fait', 'faits', 'travailles',
  'travaille', 'travaillee', 'ete', 'y', 'ya', 'avait', 'dernier', 'passe', 'precedent',
  'prochain', 'ici', 'lettre', 'case', 'journee', 'garde', 'gardes', 'rh', 'deux', 'double', 'repos',
  'nombre', 'liste', 'donne', 'dis', 'dit', 'sais', 'peux', 'veux', 'voudrais', 'trouve', 'cherche',
  'pointage', 'lui', 'son', 'sont', 'are', 'his', 'her', 'its', 'this', 'that', 'at', 'on', 'from',
  'when', 'where', 'who', 'has', 'have', 'salarie', 'salariee', 'est-ce', 'cest',
  'ai', 'as', 'avez', 'avons', 'quelqu', 'tous', 'tout', 'toute', 'toutes', 'all', 'with', 'avec',
])

/** Les mots restés après avoir retiré ceux qui ont servi : c'est le nom. */
export function reste(mots: string[], pris: Set<number>, retirer: string[][] = []): string {
  return mots
    .filter((m, i) => !pris.has(i) && !VIDES.has(m) && !/^\d+$/.test(m)
      && !retirer.some((liste) => proche(m, liste)) && moisDuMot(m) == null)
    .join(' ')
}

/** La lettre demandée et le mot qui la porte (null s'il n'y en a pas). */
export function lireLettre(mots: string[], pris: Set<number>, action: boolean) {
  const t = ` ${mots.join(' ')} `
  // Les lettres en deux mots d'abord.
  const doubles: [Lettre, RegExp, string[]][] = [
    ['RT', / repos travaille /, ['repos', 'travaille']],
    ['XX', / (deux|2|double) gardes? /, ['deux', '2', 'double', 'garde', 'gardes']],
  ]
  for (const [l, re, ms] of doubles) {
    if (re.test(t)) {
      mots.forEach((m, i) => { if (ms.includes(m)) pris.add(i) })
      return l
    }
  }
  for (let i = 0; i < mots.length; i++) {
    if (pris.has(i) || PAS_LETTRE.has(mots[i])) continue
    const m = mots[i]
    for (const [l, noms] of LETTRES) {
      // Une lettre seule (x, m, c, r) ne compte que dans une action.
      const courts = noms.filter((n) => n.length <= 3)
      const longs = noms.filter((n) => n.length > 3)
      if ((action && courts.includes(m)) || proche(m, longs)) { pris.add(i); return l }
    }
    // « a » seul : la lettre de l'absent, seulement après « en » ou « lettre ».
    if (action && m === 'a' && ['en', 'lettre'].includes(mots[i - 1])) { pris.add(i); return 'AJ' as Lettre }
  }
  return null
}

/** Toutes les lettres nommées (« les malades et les congés »), dans l'ordre de la phrase. */
function lireLettres(mots: string[], pris: Set<number>): Lettre[] {
  const vues: Lettre[] = []
  mots.forEach((m, i) => {
    if (pris.has(i) || PAS_LETTRE.has(m)) return
    for (const [l, noms] of LETTRES) {
      if (proche(m, noms.filter((n) => n.length > 3)) && !vues.includes(l)) { vues.push(l); pris.add(i); return }
    }
  })
  return vues
}

/**
 * Le site nommé : les mots après « site » ou « annexe », jusqu'à un mot
 * qui finit le nom (« en », « pour », une date…). « ce site », « ici » :
 * ICI. Rien : undefined. Les mots pris sont ajoutés à `pris`.
 */
export function lireSite(mots: string[], pris: Set<number>): string | undefined {
  const i = mots.findIndex((m, k) => !pris.has(k) && ['site', 'annexe', 'chantier'].includes(m))
  const ici = mots.indexOf('ici')
  if (i < 0) {
    if (ici >= 0) { pris.add(ici); return ICI }
    return undefined
  }
  pris.add(i)
  if (['ce', 'cet', 'cette', 'mon', 'notre', 'this'].includes(mots[i - 1])) return ICI
  const nom: string[] = []
  for (let k = i + 1; k < mots.length; k++) {
    const m = mots[k]
    if (pris.has(k) || moisDuMot(m) != null || /^\d/.test(m) || m in JOURS_NOMMES
        || Object.keys(JOURS_RELATIFS).includes(m) || LETTRES_LONGUES.includes(m)) break
    if (['en', 'pour', 'depuis', 'et', 'avec', 'par', 'ce', 'cet', 'cette', 'mois', 'in', 'for', 'this'].includes(m)) break
    if (['le', 'la', 'les', 'au', 'aux', 'a'].includes(m) && nom.length > 0) break
    pris.add(k)
    if (!VIDES.has(m)) nom.push(m)
  }
  if (nom.length > 0) return nom.join(' ')
  if (ici >= 0) { pris.add(ici); return ICI }
  return undefined
}

/** L'écran nommé dans la phrase, s'il y en a un. */
function lireEcran(mots: string[]): string | null {
  // Un mot exact passe avant un mot à une faute près.
  for (const m of mots) for (const e of ECRANS) if (e.mots.includes(m)) return e.cle
  for (const m of mots) for (const e of ECRANS) if (proche(m, e.mots)) return e.cle
  return null
}

export const contient = (mots: string[], cles: string[]) => mots.some((m) => proche(m, cles))

/**
 * Le grand dictionnaire (lib/assistantLexique.ts), chargé par le panneau
 * à la première ouverture : il est passé ici plutôt qu'importé, pour ne
 * rien peser tant que l'assistant reste fermé.
 */
export interface Lexique {
  elargir: (mots: string[]) => string[]
  horsSujet: Set<string>
}

/** La phrase, découpée, passée par le grand dictionnaire et la darija si les options sont allumées. */
export function decouper(texte: string, o: OptionsComprendre = {}): string[] {
  let mots = normaliser(texte).split(' ').filter(Boolean)
  if (o.tout && o.lexique) mots = o.lexique.elargir(mots)
  return o.darija || o.tout ? traduireDarija(mots) : mots
}

/* ═══════ LA PHRASE → L'INTENTION ═══════ */

/**
 * Ce que les options de l'assistant allument dans la compréhension.
 * Éteinte, une option laisse la phrase comprise comme avant.
 */
export interface OptionsComprendre {
  darija?: boolean
  documents?: boolean
  groupe?: boolean
  resume?: boolean
  comparer?: boolean
  expliquer?: boolean
  rappels?: boolean
  annuler?: boolean
  aideLogiciel?: boolean
  historique?: boolean
  /** Une fiche d'agent est ouverte et l'option « ici » allumée : un nom manquant la désigne. */
  agentImplicite?: boolean
  /** Liste 2 : comprendre toutes les façons d'écrire (darija, fautes, tournures). */
  tout?: boolean
  /** Le grand dictionnaire, quand il est chargé. */
  lexique?: Lexique
  resumeEcran?: boolean
  taches?: boolean
  /** La suite de conversation (pour comprendreAvecSuite). */
  suite?: boolean
}

/**
 * Comprend une phrase. `aujourdhui` est la date du jour à Casablanca
 * (yyyy-mm-dd) : c'est d'elle que partent « hier », « le 12 », « ce mois ».
 */
export function comprendre(texte: string, aujourdhui: string, o: OptionsComprendre = {}): Intention {
  const mots = decouper(texte, o)
  if (mots.length === 0) return { genre: 'inconnu' }
  const t = ` ${mots.join(' ')} `
  // « lui », « cet agent » : l'agent dont la fiche est ouverte.
  const marqueAgent = mots.includes('lui')
    || / (cet|cette|ce|this) (agent|agente|employe|employee|salarie|salariee) /.test(t)
  const qui = (agent: string) => agent || (marqueAgent || o.agentImplicite ? ICI : '')

  // « Où suis-je ? », « sur quelle page ? »
  if (/ ou (suis|sommes) (je|nous) | quelle? (page|ecran) | where am i | which (page|screen) /.test(t)) {
    return { genre: 'ou' }
  }

  /* ═══ LISTE 2 — les questions de plus (chacune sous son option) ═══ */
  {
    const l2 = comprendreListe2(mots, t, aujourdhui, o)
    if (l2) return l2
  }

  // CHERCHER DANS LES ÉCHANGES DU MOIS (option) : « cherche paie dans mes échanges ».
  if (o.historique && contient(mots, ['echanges', 'historique', 'conversation', 'conversations', 'history',
                                      'discussion', 'discussions'])
      && contient(mots, ['cherche', 'chercher', 'recherche', 'rechercher', 'search', 'trouve', 'find'])) {
    const debut = mots.findIndex((m) => proche(m, ['cherche', 'chercher', 'recherche', 'rechercher', 'search', 'trouve', 'find']))
    const fin = mots.findIndex((m, k) => k > debut && ['dans', 'in', 'parmi'].includes(m))
    const cherches = mots.slice(debut + 1, fin > debut ? fin : undefined).filter((m) => !VIDES.has(m) || m === 'paie')
    if (cherches.length === 0) return { genre: 'incomplet', manque: 'Les mots à chercher dans les échanges du mois.' }
    return { genre: 'chercher', mots: cherches.join(' ') }
  }

  // LES RAPPELS (option) : « rappelle-moi de valider la paie vendredi », « mes rappels ».
  if (o.rappels) {
    if (/ (mes|les|my) (rappels|reminders) | (liste|list) (des|of) (rappels|reminders) /.test(t)
        || (mots.length === 1 && ['rappels', 'reminders'].includes(mots[0]))) {
      return { genre: 'rappels' }
    }
    if (o.tout && mots.includes('rappels') && mots.length <= 5) return { genre: 'rappels' }
    // Toutes les façons d'écrire (option) : « peux-tu me rappeler… », « fakkarni… », « ajoute un rappel… ».
    const iRappel = mots.slice(0, 4).findIndex((m) => proche(m, ['rappelle', 'rappeler', 'rappel', 'remind', 'noublie']))
    if (iRappel === 0 || / n oublie pas /.test(t) || (o.tout && iRappel > 0)) {
      const jour = lireJour(mots, aujourdhui, false)
      const txt = texteDuRappel(texte, o.tout)
      if (!txt) return { genre: 'incomplet', manque: 'Ce dont il faut vous rappeler.' }
      return { genre: 'rappel', texte: txt, date: jour.date ?? (o.tout ? dansCombien(mots, aujourdhui) : null) ?? aujourdhui }
    }
  }

  // COMMENT FAIRE DANS LE LOGICIEL (option) : « comment on sort un agent ? »
  if (o.aideLogiciel && ['comment', 'how', 'kifach', 'kifash', 'kif', 'kifeh'].includes(mots[0]) && mots.length > 1) {
    return { genre: 'comment', sujet: mots.slice(1).join(' ') }
  }

  // Aide, salutations, « que sais-tu faire ».
  if (contient(mots, MOTS_AIDE) || / (que|quoi) (sais|peux) tu | sais tu faire | what can you /.test(t)) {
    return { genre: 'aide' }
  }
  if (contient(mots, MOTS_ALERTES)) return { genre: 'alertes' }

  // ANNULER LA DERNIÈRE ACTION (option) : « annule », « annule ça ».
  if (o.annuler && proche(mots[0], ['annule', 'annuler', 'undo', 'defais', 'defaire'])
      && mots.slice(1).every((m) => VIDES.has(m)
        || ['ca', 'derniere', 'action', 'geste', 'modification', 'changement', 'that', 'last'].includes(m))) {
    return { genre: 'annuler' }
  }

  // UN TABLEAU DU MOIS : « tableau des absents de ce site », « tableau des malades et congés du site X en décembre ».
  if (contient(mots, MOTS_TABLEAU.filter((m) => m !== 'table')) || mots.includes('table')) {
    const pris = new Set<number>()
    const site = lireSite(mots, pris)
    const lettres = lireLettres(mots, pris)
    return {
      genre: 'tableau', lettres: lettres.length ? lettres : ['AJ', 'M', 'C', 'R'], site,
      ...lireMois(mots, aujourdhui, true),
    }
  }

  // COMPARER DEUX MOIS (option) : « compare les absences de novembre et décembre ».
  if (o.comparer && contient(mots, MOTS_COMPARER)) {
    const pris = new Set<number>()
    const site = lireSite(mots, pris)
    const travail = contient(mots, ['travail', 'travailles', 'travaillees', 'presences', 'jours', 'worked'])
    const mesure = lireLettres(mots, pris)[0] ?? (travail ? 'travail' : 'AJ')
    return { genre: 'comparer', mesure: mesure === 'X' ? 'travail' : mesure, periodes: lireDesMois(mots, aujourdhui), site }
  }

  // RÉSUMER UN SITE (option) : « résume ce site », « résumé du site Souissi ».
  if (o.resume && contient(mots, MOTS_RESUME) && (mots.some((m) => MOTS_LIEU.includes(m)) || mots.includes('ici')
      || mots.length <= 2)) {
    return { genre: 'resume_site', site: lireSite(mots, new Set()) }
  }

  // EXPLIQUER LES JOURS D'UN AGENT (option) : « pourquoi Karim a 18 jours ? »
  if (o.expliquer && MOTS_EXPLIQUER.includes(mots[0])) {
    const agent = qui(reste(mots, new Set([0]), [MOTS_JOURS, MOTS_EXPLIQUER, LETTRES_LONGUES,
                                                 ['travaille', 'travailles', 'worked', 'seulement', 'only']]))
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent dont il faut expliquer les jours.' }
    return { genre: 'expliquer', agent, ...lireMois(mots, aujourdhui, true) }
  }

  // EFFACER UNE CASE : « efface le pointage de X hier ».
  const verbeEffacer = mots.findIndex((m) => proche(m, VERBES_EFFACER))
  if (verbeEffacer === 0) {
    const jour = lireJour(mots, aujourdhui, true)
    jour.pris.add(verbeEffacer)
    const agent = qui(reste(mots, jour.pris, [VERBES_EFFACER]))
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent dont il faut effacer la case.' }
    return { genre: 'effacer', agent, date: jour.date ?? aujourdhui }
  }

  // POSER UNE LETTRE : « mettre X absent aujourd'hui », « X présent hier ».
  const verbePoser = mots.findIndex((m) => VERBES_POSER.includes(m) || (m.length > 4 && proche(m, VERBES_POSER)))
  const lieu = mots.some((m) => MOTS_LIEU.includes(m))
  // TOUT UN SITE (option) : « mets tout le site Souissi en repos dimanche ».
  if (o.groupe && verbePoser >= 0 && (lieu || mots.includes('ici'))
      && mots.some((m) => ['tout', 'tous', 'toute', 'toutes', 'all', 'everyone', 'ensemble'].includes(m))) {
    const jour = lireJour(mots, aujourdhui, true)
    const pris = new Set(jour.pris)
    pris.add(verbePoser)
    const site = lireSite(mots, pris)
    const lettre = lireLettre(mots, pris, true)
    if (!lettre) return { genre: 'incomplet', manque: 'La lettre à poser : présent, absent, malade, congé, repos, RT ou XX.' }
    if (!site) return { genre: 'incomplet', manque: 'Le nom du site.' }
    return { genre: 'groupe', site, date: jour.date ?? aujourdhui, lettre }
  }
  if (!(verbePoser < 0 && (lieu || mots.includes('ici')))) {
    const jour = lireJour(mots, aujourdhui, verbePoser >= 0)
    const pris = new Set(jour.pris)
    if (verbePoser >= 0) pris.add(verbePoser)
    const lettre = lireLettre(mots, pris, verbePoser >= 0)
    // Sans verbe, « X présent hier » est un ordre ; « X est-il absent hier ? » une question.
    const question = / (est|il|elle|etait|was|is|sont|are) /.test(t) || MOTS_QUESTION.includes(mots[0])
    if (lettre && (verbePoser >= 0 || (jour.date && !question))) {
      const agent = qui(reste(mots, pris, [VERBES_POSER]))
      if (agent) return { genre: 'pointer', agent, date: jour.date ?? aujourdhui, lettre }
      // Sans verbe ni nom (« absents aujourd'hui »), c'est une question : plus bas.
      if (verbePoser >= 0) return { genre: 'incomplet', manque: 'Le nom de l’agent à pointer.' }
    }
    if (verbePoser === 0 && !lettre) {
      return { genre: 'incomplet', manque: 'La lettre à poser : présent, absent, malade, congé, repos, RT ou XX.' }
    }
  }

  // QUI A TELLE LETTRE TEL JOUR : « qui est malade aujourd'hui », « qui est en congé demain »,
  // « absents de ce site », « combien d'absents sur le site X hier ».
  {
    const jour = lireJour(mots, aujourdhui, false)
    const pris = new Set(jour.pris)
    const site = lireSite(mots, pris)
    const lettre = lireLettre(mots, pris, false)
    if (lettre && !reste(mots, pris, [MOTS_QUESTION, ['est', 'sont', 'etait', 'sick', 'today', 'is', 'en', 'marque',
                                                       'marques', 'pointe', 'pointes']])) {
      return { genre: 'absents', date: jour.date ?? aujourdhui, lettre, site, compter: mots[0] === 'combien' }
    }
  }

  // OUVRIR : un écran, la fiche d'un agent, un document RH pour un agent.
  const verbeOuvrir = mots.findIndex((m) => VERBES_OUVRIR.includes(m) || (m.length > 3 && proche(m, VERBES_OUVRIR)))
  const verbeDoc = o.documents && VERBES_DOCUMENT.includes(mots[0]) ? 0 : -1
  if (verbeOuvrir >= 0 || verbeDoc === 0) {
    const iFiche = mots.indexOf('fiche')
    if (iFiche >= 0 && verbeOuvrir >= 0) {
      const agent = qui(reste(mots.slice(iFiche + 1), new Set()))
      if (agent) return { genre: 'fiche', agent }
      return { genre: 'incomplet', manque: 'Le nom de l’agent dont il faut ouvrir la fiche.' }
    }
    // « ouvre le document RH démission pour X », ou « ouvre l'attestation pour X ».
    const verbe = verbeOuvrir >= 0 ? verbeOuvrir : verbeDoc
    const iDoc = mots.findIndex((m) => m === 'document' || m === 'documents')
    const iPour = mots.lastIndexOf('pour') >= 0 ? mots.lastIndexOf('pour') : mots.lastIndexOf('for')
    const avant = mots.slice((iDoc >= 0 ? iDoc : verbe) + 1, iPour)
    if (iPour > verbe && (iDoc >= 0 || !lireEcran(avant))) {
      const doc = avant.filter((m) => !VIDES.has(m)).join(' ')
      const agent = qui(reste(mots.slice(iPour + 1), new Set()))
      if (doc && agent) return { genre: 'document', doc, agent }
      if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent pour qui préparer le document.' }
    }
    // « montre les agents du site X » (option) : la liste, pas l'écran des employés.
    if (verbeOuvrir >= 0 && !(o.tout && lieu && contient(mots, ['agents', 'employes', 'personnel']))) {
      const ecran = lireEcran(mots.filter((_, i) => i !== verbeOuvrir))
      if (ecran) return { genre: 'ouvrir', ecran }
    }
  }

  // LES QUESTIONS.
  if (contient(mots, MOTS_FERIES)) {
    return { genre: 'feries', ...lireMois(mots, aujourdhui, false) }
  }
  if (/ combien (d |de )?(agents?|employes?|salaries?) /.test(t) && !mots.some((m) => MOTS_LIEU.includes(m))) {
    return { genre: 'actifs' }
  }
  // Un écran nommé seul : « la paie », « employés ».
  const seul = mots.length <= 3 && !marqueAgent ? lireEcran(mots) : null
  if (seul && mots.every((m) => VIDES.has(m) || lireEcran([m]))) return { genre: 'ouvrir', ecran: seul }

  // Les demandes en attente : « combien de demandes en attente ? », « pending requests ».
  if (contient(mots, ['demandes', 'demande', 'requests', 'request'])
      && (contient(mots, ['attente', 'pending', 'traiter', 'traitees']) || ['combien', 'quelles', 'y', 'how'].includes(mots[0]))) {
    return { genre: 'demandes_attente' }
  }

  // Le contrat : « fin de contrat de X », « quels contrats finissent ce mois ? »
  if (contient(mots, MOTS_CONTRAT)) {
    const agent = reste(mots, new Set(), [MOTS_CONTRAT, MOTS_FIN, ['qui', 'quels', 'finir', 'renouveler', 'renouvellement']])
    if (agent) return { genre: 'contrat', agent }
    const pluriel = mots.some((m) => ['contrats', 'contracts'].includes(m))
    const mois = lireMois(mots, aujourdhui, false)
    if (marqueAgent || (o.agentImplicite && !pluriel && mois.moisPar === 'defaut')) return { genre: 'contrat', agent: ICI }
    return { genre: 'contrats_fin', ...mois }
  }

  // La C.I.N. : « C.I.N. de X », « quand expire la carte nationale de X ».
  if (mots.includes('cin') || / carte (nationale|d identite) | id card /.test(t)) {
    const agent = qui(reste(mots, new Set(), [MOTS_CIN, ['cartes', 'expirees', 'expiree', 'perimees', 'perimee',
                                                         'bientot', 'proches']]))
    // « C.I.N. qui expirent » (option) : la liste, sans nom.
    if (!agent && o.tout) return { genre: 'cin_expirent' }
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent dont vous voulez la C.I.N.' }
    return { genre: 'cin', agent }
  }

  // Le téléphone : « téléphone de X », « numéro de X ».
  if (contient(mots, MOTS_TEL) || mots.includes('tel') || mots.includes('tele')) {
    const agent = qui(reste(mots, new Set(), [MOTS_TEL, ['tel', 'tele', 'telefone']]))
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent dont vous voulez le téléphone.' }
    return { genre: 'telephone', agent }
  }

  // L'embauche et l'ancienneté : « date d'embauche de X », « depuis quand travaille X ? »
  if (contient(mots, MOTS_EMBAUCHE) || / depuis quand | since when | how long /.test(t)) {
    const agent = qui(reste(mots, new Set(), [MOTS_EMBAUCHE, ['depuis', 'quand', 'since', 'long', 'date', 'travaille',
                                                              'works', 'worked', 'working']]))
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent.' }
    return { genre: 'embauche', agent }
  }

  // Ceux qui sont partis : « qui est sorti ce mois ? », « les sorties de novembre ».
  if (contient(mots, MOTS_SORTIS) || / who left /.test(t)) {
    const mois = lireMois(mots, aujourdhui, true)
    if (MOTS_QUESTION.includes(mots[0]) || mois.moisPar !== 'defaut') return { genre: 'sortis', ...mois }
  }

  // Les agents d'un site : « qui travaille sur le site X ? », « combien d'agents sur le site X ? »
  if ((lieu || mots.includes('ici'))
      && (MOTS_QUESTION.includes(mots[0]) || contient(mots, ['agents', 'employes', 'effectif', 'personnel', 'staff']))) {
    const site = lireSite(mots, new Set())
    if (!site) return { genre: 'incomplet', manque: 'Le nom du site.' }
    return { genre: 'agents_site', site, compter: mots[0] === 'combien' || contient(mots, ['effectif', 'nombre']) }
  }

  if (contient(mots, MOTS_ACTIFS) || / combien (d |de )?(agents|employes|salaries) | how many (agents|employees) /.test(t)) {
    return { genre: 'actifs' }
  }
  if (contient(mots, MOTS_JOURS)) {
    const agent = qui(reste(mots, new Set(), [MOTS_JOURS, ['travaille', 'travaillee', 'travailles', 'worked', 'work']]))
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent dont il faut compter les jours.' }
    return { genre: 'jours', agent, ...lireMois(mots, aujourdhui, true) }
  }
  if (contient(mots, MOTS_SALAIRE)) {
    const agent = qui(reste(mots, new Set(), [MOTS_SALAIRE]))
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent dont vous voulez le salaire.' }
    return { genre: 'salaire', agent }
  }
  if (contient(mots, MOTS_SOCIETE)) {
    const agent = qui(reste(mots, new Set(), [MOTS_SOCIETE]))
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent.' }
    return { genre: 'societe', agent }
  }
  if (contient(mots, MOTS_SITE) || mots[0] === 'ou') {
    const agent = qui(reste(mots.filter((m, i) => !(i === 0 && m === 'ou')), new Set(), [MOTS_SITE]))
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent.' }
    return { genre: 'site', agent }
  }
  // Pas une question sur Pointage (option) : refusée poliment plutôt que « pas compris ».
  if (o.tout && o.lexique && mots.some((m) => o.lexique!.horsSujet.has(m))) return { genre: 'hors_sujet' }
  return { genre: 'inconnu' }
}

/** Les mots qui demandent un résumé (exacts : « pointe » n'est pas « point »). */
const MOTS_RESUME_ECRAN = ['resume', 'resumer', 'resumes', 'resumez', 'synthese', 'summary', 'summarize',
                           'recap', 'recapitulatif', 'recapitule', 'situation']

/**
 * LES QUESTIONS DE LA LISTE 2, chacune sous son option : le résumé de
 * l'écran, les tâches du jour, et (« comprendre toutes les façons
 * d'écrire ») merci, la date, qui travaille tel jour. Null : la phrase
 * suit les règles d'avant.
 */
function comprendreListe2(mots: string[], t: string, aujourdhui: string, o: OptionsComprendre): Intention | null {
  const lieuNomme = mots.some((m) => MOTS_LIEU.includes(m))
  if (o.tout) {
    if (mots.includes('merci') && mots.length <= 4) return { genre: 'merci' }
    if (/ (quel|quelle) (jour|date) (on est|sommes nous|est on|est ce|aujourdhui) | (quel|quelle) (est la )?date | on est (quel|le combien) | date (du jour|d aujourdhui|aujourdhui) | what day /.test(t)
        && !/ (embauche|contrat|sortie|cin|fin) /.test(t)) {
      return { genre: 'date_du_jour' }
    }
  }
  // RÉSUMÉ DE L'ÉCRAN : « donne-moi un résumé de ce que tu vois », « c'est quoi cet écran ? », « fais-moi le point ».
  if (o.resumeEcran) {
    const resume = mots.some((m) => MOTS_RESUME_ECRAN.includes(m)) || / (le|un) point /.test(t)
    const tuVois = / (tu )?vois | vois tu | you see | voit /.test(t)
    const ecranNomme = mots.some((m) => ['ecran', 'page', 'screen'].includes(m))
    if ((resume && !lieuNomme)
        || (tuVois && (mots.length <= 4 || / (quoi|que|what|resume) /.test(t)))
        || (ecranNomme && / (quoi|explique|expliquer|decris|decrire|describe|contient|montre) /.test(t))) {
      return { genre: 'resume_ecran' }
    }
  }
  // LES TÂCHES DU JOUR : « qu'est-ce que je dois faire ? », « propose-moi des tâches », « chno ndir ».
  if (o.taches && (mots.some((m) => ['taches', 'tache', 'todo'].includes(m))
      || / (dois|faut|reste|devrais) (je |il )?(me )?(faire|a faire) | a faire | quoi faire | que faire /.test(t))) {
    return { genre: 'taches' }
  }
  // QUI TRAVAILLE TEL JOUR (option) : « qui travaille aujourd'hui », « chkoun khddam lyoum ».
  if (o.tout && mots.some((m) => ['travaille', 'travaillent', 'bosse', 'bossent'].includes(m))
      && ['qui', 'combien', 'donne', 'montre', 'liste', 'affiche', 'who'].includes(mots[0])) {
    const jour = lireJour(mots, aujourdhui, false)
    if (jour.date) {
      const pris = new Set(jour.pris)
      return { genre: 'absents', date: jour.date, lettre: 'X', site: lireSite(mots, pris), compter: mots[0] === 'combien' }
    }
  }
  return null
}

const NOMBRES: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, dix: 10 }

/** « dans 3 jours », « dans une semaine », « la semaine prochaine » : la date, ou null. */
export function dansCombien(mots: string[], aujourdhui: string): string | null {
  const t = ` ${mots.join(' ')} `
  if (/ semaine prochaine? | next week /.test(t)) return decaler(aujourdhui, 7)
  const m = / dans (\d+|un|une|deux|trois|quatre|cinq|six|sept|dix) (jours?|semaines?) /.exec(t)
  if (!m) return null
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : NOMBRES[m[1]]
  return decaler(aujourdhui, m[2].startsWith('semaine') ? n * 7 : n)
}

/**
 * Le texte d'un rappel, tiré de la phrase telle qu'elle a été tapée
 * (accents gardés) : sans « rappelle-moi de » devant, ni la date derrière.
 */
export function texteDuRappel(phrase: string, large = false): string {
  const jours = 'lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|monday|tuesday|wednesday|thursday|friday|saturday|sunday'
  const mois = 'janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre'
  // Toutes les façons d'écrire (option) : la darija et « dans 3 jours » aussi.
  const plus = large
    ? '|lyoum|lyouma|liouma|ghedda|ghda|ghadda|b3d\\s+ghedda|dans\\s+(?:\\d+|un|une|deux|trois|quatre|cinq|six|sept|dix)\\s+(?:jours?|semaines?)|la\\s+semaine\\s+prochaine'
    : ''
  const finDate = new RegExp(
    `\\s*(?:(?:pour|le|ce|on|this|next)\\s+)?(?:(?:${jours})(?:\\s+(?:prochain|next))?|aujourd[’']hui|demain|apr[eè]s[-\\s]demain|today|tomorrow${plus}|`
    + `(?:le\\s+)?\\d{1,2}(?:\\/\\d{1,2}(?:\\/\\d{2,4})?)?(?:\\s+(?:${mois}))?(?:\\s+\\d{4})?)\\s*[.!?]*\\s*$`, 'i')
  let s = phrase.trim()
  if (large) {
    s = s.replace(/^(?:(?:est[-\s]ce\s+que\s+)?(?:tu\s+)?(?:peux|pourrais|peut)[-\s]?(?:tu\s+)?(?:me|nous)\s+rappeler|pense\s+[àa]\s+me\s+rappeler|fais[-\s]moi\s+penser\s+[àa]|(?:ajoute|mets|note|programme|cr[ée]e)\s+(?:un|moi\s+un)\s+rappel(?:\s+pour)?|n[’']oublie\s+pas\s+de\s+me\s+rappeler|fakkarni|fekkerni|fkerni|fakarni|fkkrni|fakerni|dakkarni)\s*(?:de\s+|d[’']\s*|qu[e’']\s*|to\s+|:\s*|b\s+|bach\s+|bli\s+)?/i, '')
  }
  s = s.replace(/^(?:rappelle[-\s]?(?:moi|nous)|rappelle|rappel(?:er)?|remind\s+me|n[’']oublie\s+pas)\s*(?:de\s+|d[’']\s*|qu[e’']\s*|to\s+|:\s*)?/i, '')
  for (let k = 0; k < 2; k++) s = s.replace(finDate, '')
  return s.trim().replace(/[.!?]+$/, '').trim()
}

/* ═══════ LA SUITE D'UNE QUESTION (option « Suite ») ═══════ */

const AVEC_SITE = ['absents', 'tableau', 'comparer', 'resume_site', 'agents_site', 'groupe']

/**
 * « et le mois dernier ? », « et pour Karim ? », « et hier ? », « et
 * ici ? » : la question d'avant, avec ce qui change. Null quand la
 * phrase n'est pas une suite, ou ne va pas avec la question d'avant.
 */
export function suivre(prec: Intention, texte: string, aujourdhui: string, o: OptionsComprendre = {}): Intention | null {
  const mots = decouper(texte, o)
  if (!['et', 'and', 'puis', 'w'].includes(mots[0])) return null
  const corps = mots.slice(1)
  if (corps.length === 0 || corps.length > 6) return null
  const p = prec as Intention & Record<string, unknown>
  const mois = lireMois(corps, aujourdhui, true)
  if (mois.moisPar !== 'defaut' && 'mois' in p) return { ...p, ...mois } as Intention
  // « Qui est absent aujourd'hui ? » puis « et le mois dernier ? » (option) : le tableau du mois.
  if (o.tout && mois.moisPar !== 'defaut' && p.genre === 'absents') {
    const a = prec as Extract<Intention, { genre: 'absents' }>
    return { genre: 'tableau', lettres: [a.lettre ?? 'AJ'], site: a.site, ...mois }
  }
  const jour = lireJour(corps, aujourdhui, true)
  // Le tableau d'une lettre, puis « et hier ? » (option) : qui l'avait ce jour-là.
  if (o.tout && jour.date && p.genre === 'tableau') {
    const tb = prec as Extract<Intention, { genre: 'tableau' }>
    if (tb.lettres.length === 1) return { genre: 'absents', date: jour.date, lettre: tb.lettres[0], site: tb.site }
  }
  if (jour.date) return 'date' in p ? { ...p, date: jour.date } as Intention : null
  if (AVEC_SITE.includes(p.genre)) {
    const site = lireSite(corps, new Set())
    if (site) return { ...p, site } as Intention
    // « et à Souissi ? », « w f Souissi ? » (option) : le site sans le mot « site ».
    if (o.tout && ['a', 'au', 'sur', 'chez', 'dans', 'pour'].includes(corps[0])) {
      const nom = corps.slice(1).filter((m) => !VIDES.has(m)).join(' ')
      if (nom) return { ...p, site: nom } as Intention
    }
  }
  if ('agent' in p) {
    const agent = reste(corps, new Set(), [['pour', 'avec', 'about', 'chez']])
    if (agent) return { ...p, agent } as Intention
    if (corps.includes('lui') || corps.includes('elle')) return { ...p, agent: ICI } as Intention
  }
  return null
}

/**
 * Comprendre une phrase en tenant compte de la question d'avant :
 * « et le mois dernier ? » (option « Suite »), et aussi, quand toutes
 * les façons d'écrire sont comprises, « le mois dernier ? », « hier ? »,
 * « w chhar li fat ? » tout court, si la phrase seule ne veut rien dire.
 */
export function comprendreAvecSuite(prec: Intention | null, texte: string, aujourdhui: string,
                                    o: OptionsComprendre = {}): Intention {
  const suite = o.suite && prec ? suivre(prec, texte, aujourdhui, o) : null
  if (suite) return suite
  const i = comprendre(texte, aujourdhui, o)
  if (o.suite && o.tout && prec && i.genre === 'inconnu') {
    const implicite = suivre(prec, `et ${texte}`, aujourdhui, o)
    if (implicite) return implicite
  }
  return i
}

/* ═══════ CE QUI EST OUVERT À L'ÉCRAN ═══════ */

/** Le site d'une intention, une fois l'écran lu : des annexes connues, ou un nom à chercher. */
export interface SiteResolu { ids: string[] | null; nom: string }

/**
 * Remplace « ici », « ce site », « ce mois », « cet agent » par ce que
 * l'écran montre. `implicite` (option « ici ») : sans site, sans mois,
 * la question porte aussi sur ce qui est ouvert. Il manque l'écran :
 * l'intention devient « incomplet ».
 */
export function resoudreContexte(i: Intention, ctx: ContexteEcran, implicite: boolean):
  { intention: Intention; site?: SiteResolu; agentId?: string } {
  const x = { ...i } as Intention & Record<string, unknown>
  let site: SiteResolu | undefined
  let agentId: string | undefined
  if (AVEC_SITE.includes(x.genre)) {
    const s = x.site as string | undefined
    const viseEcran = s === ICI || (s === undefined && (implicite || x.genre === 'resume_site'))
    if (viseEcran) {
      if (ctx.sites && ctx.sites.length > 0) {
        site = { ids: ctx.sites.map((a) => a.id), nom: ctx.titreSite ?? ctx.sites.map((a) => a.nom).join(', ') }
      } else if (ctx.titreSite) {
        site = { ids: null, nom: ctx.titreSite }
      } else if (s === ICI || x.genre === 'resume_site') {
        return { intention: { genre: 'incomplet', manque: 'Aucun site n’est ouvert à l’écran : donnez le nom du site.' } }
      }
    } else if (s) {
      site = { ids: null, nom: s }
    }
  }
  if (x.agent === ICI) {
    if (!ctx.agent) {
      return { intention: { genre: 'incomplet', manque: 'Aucune fiche d’agent n’est ouverte : donnez le nom de l’agent.' } }
    }
    x.agent = ctx.agent.nom
    agentId = ctx.agent.id
  }
  if ('mois' in x && ctx.annee && ctx.mois
      && (x.moisPar === 'ce' || (x.moisPar === 'defaut' && implicite))) {
    x.annee = ctx.annee
    x.mois = ctx.mois
  }
  return { intention: x as Intention, site, agentId }
}

/** Les écrans par la route, avec le nom du menu (Layout). */
const PAGES: Record<string, string> = {
  validation: 'Pointage', pointage: 'Pointage', employes: 'Employés', sortie: 'Sortie',
  remplacants: 'Remplaçants', 'espace-superviseur': 'Espace superviseur', paie: 'Paie',
  bulletins: 'Bulletins de paie', sites: 'Sites', fiches: 'Fiche de pointage', conges: 'Suivi des congés',
  demandes: 'Demandes', notes: 'Notes', documents: 'Documents RH', feries: 'Jours fériés',
  gestion: 'Gestion', journal: 'Journal', parametres: 'Paramètres',
}

/** La page ouverte, d'après l'adresse « /c/<société>/<écran> ». */
export function pageDeLAdresse(chemin: string): { segment: string; nom: string } | null {
  const m = /^\/c\/[^/]+\/([^/?#]+)/.exec(chemin)
  if (!m) return null
  return { segment: m[1], nom: PAGES[m[1]] ?? m[1] }
}

/* ═══════ LA MÉMOIRE DU MOIS ═══════ */

/** « 2026-12 », à Casablanca. */
export function moisDeCasablanca(quand: Date | string): string {
  const d = typeof quand === 'string' ? new Date(quand) : quand
  if (Number.isNaN(d.getTime())) return ''
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit' })
    .formatToParts(d)
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `${v('year')}-${v('month')}`
}

/**
 * Les échanges du mois en cours seulement (heure de Casablanca) : une
 * conversation d'un autre mois n'est ni gardée ni relue. La base fait la
 * même chose de son côté (déclencheur assistant_memoire_mois).
 */
export function echangesDuMois<T extends { quand: string }>(echanges: T[], maintenant: Date = new Date()): T[] {
  const ce = moisDeCasablanca(maintenant)
  return (echanges ?? []).filter((e) => typeof e?.quand === 'string' && moisDeCasablanca(e.quand) === ce)
}

/** Les échanges du mois qui contiennent tous ces mots (sans accents ni majuscules). */
export function chercherEchanges<T extends { texte: string; quand: string }>(echanges: T[], mots: string,
                                                                            maintenant: Date = new Date()): T[] {
  const cles = normaliser(mots).split(' ').filter(Boolean)
  if (cles.length === 0) return []
  return echangesDuMois(echanges, maintenant).filter((e) => {
    const n = normaliser(e.texte)
    return cles.every((c) => n.includes(c))
  })
}

/* ═══════ LES NOMS DES AGENTS ═══════ */

/**
 * Les agents dont le nom ressemble à celui tapé, le plus proche d'abord.
 * Chaque mot tapé doit retrouver un mot du nom (dans n'importe quel
 * ordre), à une ou deux fautes près, ou en être le début. S'il y a des
 * noms exacts, on ne garde qu'eux.
 */
export function classerAgents<T extends { nom_prenom: string }>(tape: string, agents: T[]): T[] {
  const mots = cleRecherche(tape).split(' ').filter(Boolean)
  if (mots.length === 0) return []
  const notes: { a: T; note: number }[] = []
  for (const a of agents) {
    const nom = cleRecherche(a.nom_prenom).split(' ').filter(Boolean)
    let note = 0
    let ok = true
    for (const m of mots) {
      let meilleure = Infinity
      for (const n of nom) {
        const d = n === m ? 0 : n.startsWith(m) && m.length >= 3 ? 0.5 : distance(m, n)
        meilleure = Math.min(meilleure, d)
      }
      // Les noms pardonnent un peu plus que les mots-clés : « ahmd » trouve AHMED.
      if (meilleure !== 0.5 && meilleure > (m.length <= 2 ? 0 : m.length <= 5 ? 1 : 2)) { ok = false; break }
      note += meilleure
    }
    if (ok) notes.push({ a, note })
  }
  notes.sort((x, y) => x.note - y.note || x.a.nom_prenom.localeCompare(y.a.nom_prenom, 'fr'))
  const exacts = notes.filter((n) => n.note === 0)
  return (exacts.length > 0 ? exacts : notes).map((n) => n.a)
}

/** Un morceau de C.I.N. tapé à la place d'un nom : « AB12 », « k45678 ». */
export function morceauDeCin(tape: string): string | null {
  const m = cleRecherche(tape).replace(/\s+/g, '')
  return /^[a-z]{1,2}\d{2,8}$/.test(m) || /^\d{4,8}$/.test(m) ? m.toUpperCase() : null
}

/**
 * RECHERCHE FLOUE (option) : comme classerAgents, mais une faute de plus
 * est pardonnée sur chaque mot, et un morceau de C.I.N. retrouve l'agent.
 */
export function classerAgentsFlou<T extends { nom_prenom: string; cin?: string | null }>(tape: string, agents: T[]): T[] {
  const cin = morceauDeCin(tape)
  if (cin) {
    const parCin = agents.filter((a) => (a.cin ?? '').toUpperCase().replace(/\s+/g, '').includes(cin))
    if (parCin.length > 0) return parCin
  }
  const stricts = classerAgents(tape, agents)
  if (stricts.length > 0) return stricts
  const mots = cleRecherche(tape).split(' ').filter(Boolean)
  if (mots.length === 0) return []
  const notes: { a: T; note: number }[] = []
  for (const a of agents) {
    const nom = cleRecherche(a.nom_prenom).split(' ').filter(Boolean)
    let note = 0
    let ok = true
    for (const m of mots) {
      const meilleure = Math.min(...nom.map((n) => (n.startsWith(m.slice(0, 3)) && m.length >= 4 ? 0.5 : 0) + distance(m, n)))
      if (meilleure > (m.length <= 3 ? 1 : m.length <= 5 ? 2 : 3)) { ok = false; break }
      note += meilleure
    }
    if (ok) notes.push({ a, note })
  }
  return notes.sort((x, y) => x.note - y.note).map((n) => n.a)
}

/**
 * Le document RH dont parle la phrase (« démission », « attestation de
 * travail ») : celui qui en reprend le plus de mots. Null si aucun.
 */
export function trouverDocument<T extends { cle: string; libelle: string }>(tape: string, docs: T[]): T | null {
  const mots = normaliser(tape).split(' ').filter((m) => m.length >= 3 && !VIDES.has(m))
  let meilleur: T | null = null
  let score = 0
  for (const d of docs) {
    const dans = normaliser(`${d.libelle} ${d.cle.replace(/_/g, ' ')}`).split(' ')
    const s = mots.filter((m) => proche(m, dans)).length
    if (s > score || (s === score && s > 0 && meilleur && d.libelle.length < meilleur.libelle.length)) {
      meilleur = d; score = s
    }
  }
  return score > 0 ? meilleur : null
}

/* ═══════ LES HABITUDES ═══════ */

/** Les suggestions, les plus utilisées par ce compte d'abord (l'ordre donné départage). */
export function ordonnerSuggestions(suggestions: string[], habitudes: Record<string, number>,
                                    aujourdhui: string): string[] {
  const poids = (s: string) => habitudes[comprendre(s, aujourdhui).genre] ?? 0
  return suggestions
    .map((s, i) => ({ s, i, p: poids(s) }))
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .map((x) => x.s)
}

/* ═══════ LES HABITUDES DE CHAQUE COMPTE (option « Habitudes », liste 2) ═══════ */

/**
 * La mémoire `habitudes` (une par compte, en base) garde déjà le nombre
 * de questions par genre. On y ajoute, sous des clés à part :
 *   « q:<question> » : combien de fois cette question a été posée ;
 *   « a:<phrase pas comprise>→<question> » : ce que voulait dire une
 *   phrase que l'assistant n'avait pas comprise (appris d'un clic).
 * Ces clés ne gênent pas l'ordre des suggestions (lu par genre).
 */
const SANS_HABITUDE = ['pointer', 'effacer', 'groupe', 'annuler', 'rappel', 'incomplet', 'inconnu', 'hors_sujet',
                       'merci', 'aide']
const MAX_QUESTIONS = 30
const MAX_ALIAS = 20

/** Garde au plus `max` clés de ce préfixe : les moins utilisées partent. */
function tailler(h: Record<string, number>, prefixe: string, max: number): Record<string, number> {
  const cles = Object.keys(h).filter((k) => k.startsWith(prefixe))
  if (cles.length <= max) return h
  const garder = new Set(cles.sort((a, b) => h[b] - h[a]).slice(0, max))
  return Object.fromEntries(Object.entries(h).filter(([k]) => !k.startsWith(prefixe) || garder.has(k)))
}

/** Une question posée : comptée (les actions, les salutations et l'incompris ne le sont pas). */
export function noterQuestion(h: Record<string, number>, texte: string, genre: string): Record<string, number> {
  const q = texte.trim().replace(/\s+/g, ' ')
  if (SANS_HABITUDE.includes(genre) || q.length < 3 || q.length > 80) return h
  const n = normaliser(q)
  // La même question écrite autrement (majuscules, accents) compte pour la même.
  const cle = Object.keys(h).find((k) => k.startsWith('q:') && normaliser(k.slice(2)) === n) ?? `q:${q}`
  return tailler({ ...h, [cle]: (h[cle] ?? 0) + 1 }, 'q:', MAX_QUESTIONS)
}

/** Les questions habituelles de ce compte : posées au moins deux fois, les plus fréquentes d'abord. */
export function questionsHabituelles(h: Record<string, number>, n = 4): string[] {
  return Object.entries(h)
    .filter(([k, v]) => k.startsWith('q:') && v >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k]) => k.slice(2))
}

/** Une phrase pas comprise, puis la question choisie à sa place : retenu pour la prochaine fois. */
export function apprendreAlias(h: Record<string, number>, incomprise: string, voulue: string): Record<string, number> {
  const n = normaliser(incomprise)
  if (!n || n.length > 80) return h
  const cle = `a:${n}→${voulue}`
  return tailler({ ...h, [cle]: (h[cle] ?? 0) + 1 }, 'a:', MAX_ALIAS)
}

/** La question que voulait dire cette phrase, si elle a déjà été apprise. */
export function aliasDe(h: Record<string, number>, texte: string): string | null {
  const n = normaliser(texte)
  const k = Object.keys(h).filter((c) => c.startsWith(`a:${n}→`)).sort((a, b) => h[b] - h[a])[0]
  return k ? k.slice(`a:${n}→`.length) : null
}

/**
 * « Vouliez-vous dire… » : les questions d'exemple qui partagent le plus
 * de mots utiles avec la phrase pas comprise (au plus trois).
 */
export function prochesQuestions(texte: string, exemples: string[], o: OptionsComprendre = {}): string[] {
  const utiles = (s: string) => new Set(decouper(s, o).filter((m) => m.length >= 3 && !VIDES.has(m)))
  const tape = utiles(texte)
  if (tape.size === 0) return []
  return exemples
    .map((e, i) => {
      const mots = utiles(e)
      let score = 0
      for (const m of tape) if ([...mots].some((x) => x === m || (m.length >= 5 && distance(m, x) <= 1))) score++
      return { e, i, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, 3)
    .map((x) => x.e)
}

/* ═══════ LES TÂCHES PROPOSÉES (option « Tâches », liste 2) ═══════ */

export interface Tache {
  texte: string
  /** L'écran où l'on agit (route sous /c/<société>/). */
  lien?: string
  /** Une question à poser à l'assistant pour voir le détail. */
  question?: string
}

/**
 * Ce qu'il y a à faire aujourd'hui, tiré de ce qui est déjà lu : les
 * alertes de la cloche (sites sans pointage, C.I.N., contrats, demandes,
 * marchés), les rappels du jour, et la validation du mois quand la fin
 * du mois approche et que le pointage n'est pas encore validé.
 */
export function tachesDuJour(
  alertes: { genre: string; titre: string; detail: string; lien: string }[],
  rappels: { texte: string; date: string; fait: boolean }[],
  aujourdhui: string,
  statutMois?: string | null,
): Tache[] {
  const par = new Map<string, typeof alertes>()
  for (const a of alertes) par.set(a.genre, [...(par.get(a.genre) ?? []), a])
  const n = (g: string) => par.get(g)?.length ?? 0
  const premier = (g: string) => par.get(g)?.[0]?.lien
  const pl = (k: number, un: string, plusieurs: string) => `${k} ${k > 1 ? plusieurs : un}`
  const taches: Tache[] = []
  if (n('site_sans_pointage')) {
    taches.push({ texte: `Pointer ${pl(n('site_sans_pointage'), 'site resté sans pointage', 'sites restés sans pointage')}`,
                  lien: n('site_sans_pointage') === 1 ? premier('site_sans_pointage') : 'validation' })
  }
  if (n('demande')) taches.push({ texte: `Traiter ${pl(n('demande'), 'demande en attente', 'demandes en attente')}`, lien: 'demandes', question: 'Demandes en attente' })
  if (n('cin')) taches.push({ texte: `Renouveler ${pl(n('cin'), 'C.I.N. qui expire', 'C.I.N. qui expirent')}`, lien: premier('cin') ?? 'employes', question: 'C.I.N. qui expirent' })
  if (n('contrat')) taches.push({ texte: `Voir ${pl(n('contrat'), 'contrat qui finit', 'contrats qui finissent')}`, lien: premier('contrat') ?? 'employes', question: 'Contrats qui finissent ce mois' })
  if (n('fin_marche')) taches.push({ texte: `${pl(n('fin_marche'), 'marché finit', 'marchés finissent')} bientôt`, lien: premier('fin_marche') ?? 'sites' })
  for (const r of rappels.filter((x) => !x.fait && x.date <= aujourdhui).slice(0, 3)) {
    taches.push({ texte: `Rappel : ${r.texte}` })
  }
  const jour = Number(aujourdhui.slice(8, 10))
  if (jour >= 25 && statutMois === 'ouvert') {
    taches.push({ texte: 'Fin du mois : vérifier et valider le pointage', lien: 'validation', question: 'Tableau des absents du mois' })
  }
  return taches
}

/** Des questions d'exemple, pour « Vouliez-vous dire… » quand une phrase n'est pas comprise. */
export const EXEMPLES_QUESTIONS = [
  'Qui est absent aujourd’hui ?', 'Qui est malade aujourd’hui ?', 'Qui est en congé demain ?',
  'Qui travaille aujourd’hui ?', 'Combien d’agents actifs ?', 'Combien de jours a travaillé … ce mois ?',
  'Salaire de …', 'Où travaille … ?', 'Fin de contrat de …', 'C.I.N. qui expirent', 'Téléphone de …',
  'Demandes en attente', 'Fériés du mois', 'Qui est sorti ce mois ?', 'Contrats qui finissent ce mois',
  'Tableau des absents du mois', 'Résume ce que tu vois', 'Qu’est-ce que je dois faire aujourd’hui ?',
  'Ouvre la paie', 'Ouvre les employés', 'Ouvre le pointage', 'Mes rappels', 'Alertes du jour',
]
