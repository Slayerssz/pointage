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
import { cleRecherche } from './verifications.ts'

/** Les lettres que l'assistant sait poser (les mêmes que le menu d'une case). */
export type Lettre = 'X' | 'XX' | 'RT' | 'R' | 'M' | 'C' | 'AJ'

export const LIBELLE_LETTRE: Record<Lettre, string> = {
  X: 'Présent', XX: 'Deux gardes', RT: 'Repos travaillé', R: 'Repos',
  M: 'Malade', C: 'Congé', AJ: 'Absent',
}

export type Intention =
  | { genre: 'aide' }
  | { genre: 'alertes' }
  | { genre: 'societe'; agent: string }
  | { genre: 'site'; agent: string }
  | { genre: 'jours'; agent: string; annee: number; mois: number }
  | { genre: 'salaire'; agent: string }
  | { genre: 'feries'; annee: number; mois: number }
  | { genre: 'actifs' }
  | { genre: 'absents'; date: string }
  | { genre: 'ouvrir'; ecran: string }
  | { genre: 'fiche'; agent: string }
  | { genre: 'document'; doc: string; agent: string }
  | { genre: 'pointer'; agent: string; date: string; lettre: Lettre }
  | { genre: 'effacer'; agent: string; date: string }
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
    .replace(/[’'`´\-_,;:!?.()"«»]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    // Les mots en deux morceaux deviennent un seul mot.
    .replace(/\baujourd hui\b/g, 'aujourdhui')
    .replace(/\bavant hier\b/g, 'avanthier')
    .replace(/\bapres demain\b/g, 'apresdemain')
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
function proche(mot: string, cles: string[]): boolean {
  return cles.some((c) => mot === c || (mot.length >= 3 && distance(mot, c) <= tolerance(c.length)))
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

function moisDuMot(mot: string): number | null {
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

/**
 * Le jour dont parle la phrase, et les mots qu'il a pris : « hier »,
 * « le 12 », « 12/12 », « 12/12/2026 », « 12 décembre ». Rien trouvé :
 * date nulle.
 */
function lireJour(mots: string[], aujourdhui: string, numeroSeul: boolean) {
  const [an, mo] = aujourdhui.split('-').map(Number)
  const pris = new Set<number>()
  for (let i = 0; i < mots.length; i++) {
    const m = mots[i]
    const rel = Object.keys(JOURS_RELATIFS).find((k) => proche(m, [k]))
    if (rel) { pris.add(i); return { date: decaler(aujourdhui, JOURS_RELATIFS[rel]), pris } }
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
function lireMois(mots: string[], aujourdhui: string, passe: boolean) {
  const [an, mo] = aujourdhui.split('-').map(Number)
  const t = ` ${mots.join(' ')} `
  const decale = (n: number) => {
    const d = new Date(Date.UTC(an, mo - 1 + n, 1))
    return { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1 }
  }
  if (/ mois (dernier|passe|precedent) | last month /.test(t)) return decale(-1)
  if (/ mois prochain | next month /.test(t)) return decale(1)
  const annee = mots.map(Number).find((n) => n >= 2000 && n <= 2100)
  for (const m of mots) {
    if (m === 'mois') continue
    const n = moisDuMot(m)
    if (n) return { annee: annee ?? (passe && n > mo ? an - 1 : an), mois: n }
  }
  return { annee: an, mois: mo }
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
const MOTS_SOCIETE = ['societe', 'entreprise', 'company', 'societes']
const MOTS_SITE = ['site', 'affecte', 'travaille', 'where', 'work', 'works']
const MOTS_JOURS = ['jours', 'jour', 'days']
const MOTS_SALAIRE = ['salaire', 'salaires', 'gagne', 'paye', 'salary', 'earn', 'earns', 'touche']
const MOTS_FERIES = ['feries', 'ferie', 'holidays', 'holiday']
const MOTS_ACTIFS = ['actifs', 'actif', 'active']

/** Les lettres, en mots ou en code. Le plus long d'abord. */
const LETTRES: [Lettre, string[]][] = [
  ['RT', ['rt']],
  ['XX', ['xx']],
  ['X', ['present', 'presente', 'presents', 'x']],
  ['AJ', ['absent', 'absente', 'absents', 'absence', 'aj', 'abs']],
  ['M', ['malade', 'maladie', 'sick', 'm']],
  ['C', ['conge', 'conges', 'vacances', 'leave', 'c']],
  ['R', ['repos', 'rest', 'r']],
]

/** Les mots qui ne sont jamais un nom. Les particules des noms (el, ben, ait…) n'y sont pas. */
const VIDES = new Set([
  'le', 'la', 'les', 'l', 'un', 'une', 'des', 'de', 'du', 'd', 'au', 'aux', 'a', 'en', 'est', 'et',
  'pour', 'par', 'sur', 'dans', 'ce', 'cet', 'cette', 'ces', 'mon', 'ma', 'mes', 'son', 'sa', 'ses',
  'quel', 'quelle', 'quels', 'quelles', 'qui', 'que', 'quoi', 'combien', 'comment', 'il', 'elle',
  'the', 'of', 'for', 'is', 'in', 'to', 'me', 'moi', 'stp', 'svp', 'please', 'merci', 'agent',
  'agente', 'employe', 'employee', 'monsieur', 'madame', 'mme', 'mr', 'mois', 'month', 'comme',
  'as', 'does', 'did', 'how', 'many', 'much', 'what', 'which', 'fait', 'faits', 'travailles',
  'travaille', 'travaillee', 'ete', 'y', 'ya', 'avait', 'dernier', 'passe', 'precedent',
  'prochain', 'ici', 'lettre', 'case', 'journee', 'garde', 'gardes', 'rh', 'deux', 'double', 'repos',
  'nombre', 'liste', 'donne', 'dis', 'dit', 'sais', 'peux', 'veux', 'voudrais', 'trouve', 'cherche',
  'pointage',
])

/** Les mots restés après avoir retiré ceux qui ont servi : c'est le nom. */
function reste(mots: string[], pris: Set<number>, retirer: string[][] = []): string {
  return mots
    .filter((m, i) => !pris.has(i) && !VIDES.has(m) && !/^\d+$/.test(m)
      && !retirer.some((liste) => proche(m, liste)) && moisDuMot(m) == null)
    .join(' ')
}

/** La lettre demandée et le mot qui la porte (null s'il n'y en a pas). */
function lireLettre(mots: string[], pris: Set<number>, action: boolean) {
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
    if (pris.has(i)) continue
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

/** L'écran nommé dans la phrase, s'il y en a un. */
function lireEcran(mots: string[]): string | null {
  // Un mot exact passe avant un mot à une faute près.
  for (const m of mots) for (const e of ECRANS) if (e.mots.includes(m)) return e.cle
  for (const m of mots) for (const e of ECRANS) if (proche(m, e.mots)) return e.cle
  return null
}

const contient = (mots: string[], cles: string[]) => mots.some((m) => proche(m, cles))

/* ═══════ LA PHRASE → L'INTENTION ═══════ */

/**
 * Comprend une phrase. `aujourdhui` est la date du jour à Casablanca
 * (yyyy-mm-dd) : c'est d'elle que partent « hier », « le 12 », « ce mois ».
 */
export function comprendre(texte: string, aujourdhui: string): Intention {
  const mots = normaliser(texte).split(' ').filter(Boolean)
  if (mots.length === 0) return { genre: 'inconnu' }
  const t = ` ${mots.join(' ')} `

  // Aide, salutations, « que sais-tu faire ».
  if (contient(mots, MOTS_AIDE) || / (que|quoi) (sais|peux) tu | sais tu faire | what can you /.test(t)) {
    return { genre: 'aide' }
  }
  if (contient(mots, MOTS_ALERTES)) return { genre: 'alertes' }

  // « Qui est absent aujourd'hui ? »
  if ((mots[0] === 'qui' || mots[0] === 'who') && contient(mots, ['absent', 'absents', 'absente'])) {
    const { date } = lireJour(mots, aujourdhui, false)
    return { genre: 'absents', date: date ?? aujourdhui }
  }

  // EFFACER UNE CASE : « efface le pointage de X hier ».
  const verbeEffacer = mots.findIndex((m) => proche(m, VERBES_EFFACER))
  if (verbeEffacer === 0) {
    const jour = lireJour(mots, aujourdhui, true)
    jour.pris.add(verbeEffacer)
    const agent = reste(mots, jour.pris, [VERBES_EFFACER])
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent dont il faut effacer la case.' }
    return { genre: 'effacer', agent, date: jour.date ?? aujourdhui }
  }

  // POSER UNE LETTRE : « mettre X absent aujourd'hui », « X présent hier ».
  const verbePoser = mots.findIndex((m) => VERBES_POSER.includes(m) || (m.length > 4 && proche(m, VERBES_POSER)))
  {
    const jour = lireJour(mots, aujourdhui, verbePoser >= 0)
    const pris = new Set(jour.pris)
    if (verbePoser >= 0) pris.add(verbePoser)
    const lettre = lireLettre(mots, pris, verbePoser >= 0)
    // Sans verbe, « X présent hier » est un ordre ; « X est-il absent hier ? » une question.
    const question = / (est|il|elle|etait|was|is) /.test(t)
    if (lettre && (verbePoser >= 0 || (jour.date && !question))) {
      const agent = reste(mots, pris, [VERBES_POSER])
      if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent à pointer.' }
      return { genre: 'pointer', agent, date: jour.date ?? aujourdhui, lettre }
    }
    if (verbePoser === 0 && !lettre) {
      return { genre: 'incomplet', manque: 'La lettre à poser : présent, absent, malade, congé, repos, RT ou XX.' }
    }
  }

  // OUVRIR : un écran, la fiche d'un agent, un document RH pour un agent.
  const verbeOuvrir = mots.findIndex((m) => VERBES_OUVRIR.includes(m) || (m.length > 3 && proche(m, VERBES_OUVRIR)))
  if (verbeOuvrir >= 0) {
    const iFiche = mots.indexOf('fiche')
    if (iFiche >= 0) {
      const agent = reste(mots.slice(iFiche + 1), new Set())
      if (agent) return { genre: 'fiche', agent }
      return { genre: 'incomplet', manque: 'Le nom de l’agent dont il faut ouvrir la fiche.' }
    }
    // « ouvre le document RH démission pour X », ou « ouvre l'attestation pour X ».
    const iDoc = mots.findIndex((m) => m === 'document' || m === 'documents')
    const iPour = mots.lastIndexOf('pour')
    const avant = mots.slice((iDoc >= 0 ? iDoc : verbeOuvrir) + 1, iPour)
    if (iPour > verbeOuvrir && (iDoc >= 0 || !lireEcran(avant))) {
      const doc = avant.filter((m) => !VIDES.has(m)).join(' ')
      const agent = reste(mots.slice(iPour + 1), new Set())
      if (doc && agent) return { genre: 'document', doc, agent }
      if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent pour qui préparer le document.' }
    }
    const ecran = lireEcran(mots.filter((_, i) => i !== verbeOuvrir))
    if (ecran) return { genre: 'ouvrir', ecran }
  }

  // LES QUESTIONS.
  if (contient(mots, MOTS_FERIES)) {
    return { genre: 'feries', ...lireMois(mots, aujourdhui, false) }
  }
  // Un écran nommé seul : « la paie », « employés ».
  const seul = mots.length <= 3 ? lireEcran(mots) : null
  if (seul && mots.every((m) => VIDES.has(m) || lireEcran([m]))) return { genre: 'ouvrir', ecran: seul }
  if (contient(mots, MOTS_ACTIFS) || / combien (d )?(agents|employes|salaries) /.test(t)) {
    return { genre: 'actifs' }
  }
  if (contient(mots, MOTS_JOURS)) {
    const agent = reste(mots, new Set(), [MOTS_JOURS, ['travaille', 'travaillee', 'travailles', 'worked', 'work']])
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent dont il faut compter les jours.' }
    return { genre: 'jours', agent, ...lireMois(mots, aujourdhui, true) }
  }
  if (contient(mots, MOTS_SALAIRE)) {
    const agent = reste(mots, new Set(), [MOTS_SALAIRE])
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent dont vous voulez le salaire.' }
    return { genre: 'salaire', agent }
  }
  if (contient(mots, MOTS_SOCIETE)) {
    const agent = reste(mots, new Set(), [MOTS_SOCIETE])
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent.' }
    return { genre: 'societe', agent }
  }
  if (contient(mots, MOTS_SITE) || mots[0] === 'ou') {
    const agent = reste(mots.filter((m, i) => !(i === 0 && m === 'ou')), new Set(), [MOTS_SITE])
    if (!agent) return { genre: 'incomplet', manque: 'Le nom de l’agent.' }
    return { genre: 'site', agent }
  }
  return { genre: 'inconnu' }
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
