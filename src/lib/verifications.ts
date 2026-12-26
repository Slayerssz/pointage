/**
 * LES VÉRIFICATIONS À LA SAISIE (nouvelles idées, 22 déc. 2026).
 *
 * Une faute de frappe attrapée dans la fiche coûte une seconde ; la même
 * faute découverte au virement coûte un salaire en retard. Chaque règle
 * ci-dessous rend un message (refus) ou null (rien à redire), et ne
 * s'applique qu'à un champ rempli : un champ vide reste l'affaire de
 * l'option « tous les champs obligatoires ».
 *
 * Ces fonctions ne touchent ni au pointage ni à la paie : elles disent
 * seulement si une fiche peut s'enregistrer.
 */

/** Les seuls chiffres d'une saisie : « 0076 4000 … » → « 00764000… ». */
export const chiffresSeuls = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '')

/* ═══════ LE R.I.B. ═══════ */

/**
 * La banque, d'après les trois premiers chiffres du R.I.B. (le code
 * banque de Bank Al-Maghrib). Relevé sur les fiches déjà en base le
 * 22 décembre 2026 : chaque code correspond à la banque que le bureau
 * avait choisie. Les Banques Populaires régionales ont chacune leur
 * code entre 101 et 190.
 */
const CODES_BANQUE: Record<string, string> = {
  '007': 'ATTIJARIWAFA BANK',
  '011': 'BMCE BANK',
  '013': 'BMCI',
  '021': 'CREDIT DU MAROC',
  '022': 'SAHAM BANK',
  '225': 'CREDIT AGRICOLE',
  '230': 'CIH BANK',
  '310': 'TRESORERIE GENERALE',
  '350': 'AL BARID BANK',
  '360': 'UMNIA BANK',
  '362': 'ASSAFA BANK',
  '820': 'WAFACASH',
  '833': 'AL BARID CASH',
  '835': 'CASH PLUS',
  '837': 'DAMANE CASH',
}

/** Un même code partagé par deux enseignes : l'une ou l'autre convient. */
const MEME_CODE: Record<string, string[]> = {
  '007': ['ATTIJARIWAFA BANK', 'WAFACASH'],
  '022': ['SAHAM BANK', 'SOCIETE GENERALE'],
}

/** La banque que désigne un R.I.B. de 24 chiffres, ou null si inconnue. */
export function banqueDuRib(rib: string | null | undefined): string | null {
  const c = chiffresSeuls(rib)
  if (c.length !== 24) return null
  const code = c.slice(0, 3)
  const n = Number(code)
  if (n >= 101 && n <= 190) return 'BANQUE POPULAIRE'
  return CODES_BANQUE[code] ?? null
}

/** Vrai si la banque choisie est compatible avec le code du R.I.B. */
export function banqueAccordeAuRib(banque: string, rib: string): boolean {
  const attendue = banqueDuRib(rib)
  if (!attendue || !banque.trim()) return true
  const code = chiffresSeuls(rib).slice(0, 3)
  const admises = MEME_CODE[code] ?? [attendue]
  return admises.includes(banque.trim().toUpperCase())
}

/** Exactement 24 chiffres. Les espaces tapés pour lire sont tolérés. */
export function refusRib(rib: string | null | undefined): string | null {
  const brut = (rib ?? '').trim()
  if (!brut) return null
  if (/[^\d\s]/.test(brut)) {
    return 'Le R.I.B. n’est pas correct : il ne doit contenir que des chiffres.'
  }
  const n = chiffresSeuls(brut).length
  if (n !== 24) {
    return `Le R.I.B. n’est pas correct : il doit faire exactement 24 chiffres (ici ${n}).`
  }
  return null
}

/**
 * LA CLÉ DU R.I.B. (liste 8, idée 461). Les deux derniers chiffres se
 * calculent : les 24 chiffres, lus comme un seul nombre, se divisent par
 * 97. Un chiffre mal recopié casse la division. Vérifié sur les 679 R.I.B.
 * déjà en base le 26 décembre 2026 : tous passent.
 */
export function refusCleRib(rib: string | null | undefined): string | null {
  const c = chiffresSeuls(rib)
  if (c.length !== 24) return null
  return BigInt(c) % BigInt(97) === BigInt(0) ? null
    : 'La clé du R.I.B. ne correspond pas : un chiffre est faux. Relisez-le sur le relevé de banque.'
}

/** Le R.I.B. rangé sans espaces, comme le veulent les ordres de virement. */
export const ribRange = (rib: string) => chiffresSeuls(rib)

/** 24 chiffres lus par groupes : 007 640 0001234567890123 45. */
export function ribLisible(rib: string | null | undefined): string {
  const c = chiffresSeuls(rib)
  if (c.length !== 24) return rib ?? ''
  return `${c.slice(0, 3)} ${c.slice(3, 6)} ${c.slice(6, 22)} ${c.slice(22)}`
}

/* ═══════ LE TÉLÉPHONE ═══════ */

/**
 * Le numéro tel qu'on le lit au Maroc : « 06 12 34 56 78 ». La base le
 * range sous la forme « +212 6 12 34 56 78 » (inchangé) ; seul
 * l'affichage change. Un numéro qu'on ne reconnaît pas reste tel quel.
 */
export function telephoneEspace(saisi: string | null | undefined): string {
  const v = (saisi ?? '').trim()
  if (!v) return ''
  let c = v.replace(/[^\d+]/g, '')
  if (c.startsWith('+212')) c = '0' + c.slice(4)
  else if (c.startsWith('00212')) c = '0' + c.slice(5)
  else if (c.startsWith('212') && c.length === 12) c = '0' + c.slice(3)
  else if (/^[567]\d{8}$/.test(c)) c = '0' + c
  if (!/^0[567]\d{8}$/.test(c)) return v
  return c.replace(/(\d{2})(?=\d)/g, '$1 ')
}

/**
 * La frappe d'un numéro, espacée au fil des chiffres : « 0612 » devient
 * « 06 12 ». Au-delà de dix chiffres on ne coupe rien : le message dit
 * ce qui ne va pas.
 */
export function espacerEnTapant(saisi: string): string {
  if (/^\s*\+/.test(saisi)) return saisi
  const c = chiffresSeuls(saisi)
  if (c.length > 10) return c
  return c.replace(/(\d{2})(?=\d)/g, '$1 ')
}

/** Dix chiffres commençant par 05, 06 ou 07 (ou le même avec +212). */
export function refusTelephone(saisi: string | null | undefined): string | null {
  const v = (saisi ?? '').trim()
  if (!v) return null
  let c = v.replace(/[^\d+]/g, '')
  if (c.startsWith('+212')) c = '0' + c.slice(4)
  else if (c.startsWith('00212')) c = '0' + c.slice(5)
  if (/^0[567]\d{8}$/.test(c)) return null
  const n = chiffresSeuls(c).length
  if (n !== 10) return `Le téléphone doit faire 10 chiffres (ici ${n}), par exemple 06 12 34 56 78.`
  return 'Le téléphone doit commencer par 05, 06 ou 07.'
}

/* ═══════ LA C.N.S.S. ET LA C.I.N. ═══════ */

/** Le numéro d'immatriculation C.N.S.S. : 9 chiffres. */
export function refusCnss(cnss: string | null | undefined): string | null {
  const v = (cnss ?? '').trim()
  if (!v) return null
  if (/[^\d\s]/.test(v)) return 'Le numéro C.N.S.S. ne doit contenir que des chiffres.'
  const n = chiffresSeuls(v).length
  if (n !== 9) return `Le numéro C.N.S.S. doit faire 9 chiffres (ici ${n}).`
  return null
}

/** La C.I.N. rangée : majuscules, sans espace. « ab 12345 » → « AB12345 ». */
export const cinRangee = (cin: string) => cin.replace(/\s+/g, '').toUpperCase()

/** Une ou deux lettres, puis des chiffres (1 à 8). */
export function refusCin(cin: string | null | undefined): string | null {
  const v = cinRangee(cin ?? '')
  if (!v) return null
  if (/^[A-Z]{1,2}\d{1,8}$/.test(v)) return null
  if (/^\d/.test(v)) return 'La C.I.N. commence par une ou deux lettres, par exemple K123456 ou AB123456.'
  if (/^[A-Z]{3,}/.test(v)) return 'La C.I.N. commence par une ou deux lettres seulement, puis des chiffres.'
  return 'La C.I.N. doit être une ou deux lettres suivies de chiffres, par exemple AB123456.'
}

/* ═══════ LES NOMS ═══════ */

/** Majuscules, espaces en trop retirés : «  el  amrani  ahmed » → « EL AMRANI AHMED ». */
export const nomNettoye = (nom: string) => nom.trim().replace(/\s+/g, ' ').toUpperCase()

/* ═══════ LES DATES RAPIDES ═══════ */

/**
 * Six ou huit chiffres tapés d'affilée deviennent une date française :
 * « 151226 » → « 15/12/2026 », « 15122026 » → « 15/12/2026 ». Deux
 * chiffres d'année : 00 à 49 → 2000, 50 à 99 → 1900 (une date de
 * naissance de 1985 se tape 120385). Rend null si ce n'est pas le cas.
 */
export function dateRapide(saisi: string): string | null {
  const c = saisi.trim()
  let j: string, m: string, a: string
  if (/^\d{8}$/.test(c)) { j = c.slice(0, 2); m = c.slice(2, 4); a = c.slice(4) }
  else if (/^\d{6}$/.test(c)) {
    j = c.slice(0, 2); m = c.slice(2, 4)
    const aa = Number(c.slice(4))
    a = String(aa < 50 ? 2000 + aa : 1900 + aa)
  } else return null
  const d = new Date(Number(a), Number(m) - 1, Number(j))
  if (d.getFullYear() !== Number(a) || d.getMonth() !== Number(m) - 1 || d.getDate() !== Number(j)) {
    return null
  }
  return `${j}/${m}/${a}`
}

/* ═══════ LA RECHERCHE TOLÉRANTE ═══════ */

/**
 * La clé de recherche d'un nom : sans accents, en minuscules, lettres
 * doublées ramenées à une, tirets et apostrophes retirés, « ou » et « o » ramenés à « u ». « Mohammed », « MOHAMED » et
 * « Mouhamed » donnent la même clé ; « Youssef » et « Yousef » aussi.
 *
 * LA MÊME RÈGLE EXISTE EN BASE (fonction cle_recherche, BLOC 119) : les
 * deux doivent rester identiques, un test le vérifie.
 */
export function cleRecherche(v: string | null | undefined): string {
  let s = (v ?? '').toLowerCase()
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  s = s.replace(/[’'`\-_.]/g, '')
  s = s.replace(/ou/g, 'u').replace(/o/g, 'u')
  s = s.replace(/([a-z])\1+/g, '$1')
  s = s.replace(/\s+/g, ' ').trim()
  return s
}

/**
 * Les clauses d'une recherche d'agent (nom, C.I.N., matricule), à passer
 * à `.or(...)`. Tolérante (option), elle cherche aussi sur la clé du nom
 * (colonne nom_cle, BLOC 119), mot par mot et dans n'importe quel ordre :
 * « ahmed el amrani » trouve « EL AMRANI AHMED ».
 */
export function clausesRecherche(brut: string, tolerante: boolean): string {
  const terme = brut.replaceAll('%', '\\%').replaceAll(',', ' ').replaceAll('(', ' ').replaceAll(')', ' ')
  const clauses = [`nom_prenom.ilike.%${terme}%`, `cin.ilike.%${terme}%`]
  if (/^\d+$/.test(terme.trim())) clauses.push(`matricule.eq.${terme.trim()}`)
  if (tolerante) {
    const mots = cleRecherche(terme).split(' ').filter(Boolean)
    if (mots.length === 1) clauses.push(`nom_cle.ilike.%${mots[0]}%`)
    else if (mots.length > 1) clauses.push(`and(${mots.map((m) => `nom_cle.ilike.%${m}%`).join(',')})`)
  }
  return clauses.join(',')
}

/** MAJUSCULES AUTOMATIQUES (option, liste 6) : le nom en majuscules pendant
    la frappe, sans espace en tête ni espaces doublés (l'espace de fin reste,
    pour pouvoir taper le mot suivant). */
export const nomEnMajuscules = (v: string) => v.toLocaleUpperCase('fr-FR').replace(/^\s+/, '').replace(/\s{2,}/g, ' ')
