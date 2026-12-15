/**
 * En-têtes des entreprises : logo et couleur, repris du modèle officiel
 * « Fiche d'informations personnelles ».
 *
 * Les logos sont dans `public/entetes/` — ils ne pèsent donc pas sur
 * l'application, le navigateur les met en cache.
 *
 * Les dix sociétés du groupe y figurent. Pour en ajouter une : déposez
 * son logo dans `public/entetes/` et ajoutez une ligne ci-dessous. Une
 * société absente de cette liste s'imprime avec son nom en toutes lettres
 * et un gris neutre — la fiche reste correcte, sans logo.
 */

/**
 * Le papier à en-tête de la société : une page A4 entière, avec son
 * bandeau en haut, son filigrane au milieu et ses mentions légales en
 * bas. Le document s'imprime par-dessus.
 *
 * `haut` et `bas` bornent la bande de papier libre, mesurée sur l'image
 * même, puis reculée de quelques millimètres : au-dessus de `haut` il y
 * a le bandeau, au-dessous de `bas` le pied. Le filigrane, lui, est fait
 * pour qu'on écrive dessus.
 */
export interface PapierEntete {
  /** Chemin de l'image, servie depuis /lettres */
  image: string
  /** Premier millimètre libre sous le bandeau */
  haut: number
  /** Dernier millimètre libre avant le pied */
  bas: number
}

export interface Entete {
  /** Chemin du logo, servi depuis /entetes */
  logo: string | null
  /** Couleur du bandeau et des libellés, prélevée sur le modèle */
  accent: string
  /** Ligne sous le nom, si le logo ne la contient pas déjà */
  sousTitre?: string
  /** Les mentions légales du bas de page. Absentes tant que la société
   *  ne nous les a pas communiquées : le document se passe alors de pied. */
  pied?: PiedDePage
  /** Son papier à en-tête, quand la société nous l'a fourni. */
  papier?: PapierEntete
}

/** Le bloc d'identification légale imprimé en bas des documents officiels. */
export interface PiedDePage {
  siegeSocial: string
  if?: string
  rc?: string
  patente?: string
  cnss?: string
  ice?: string
  banque?: string
  rib?: string
  tel?: string
  mail?: string
}

const ENTETES: Record<string, Entete> = {
  'EDEN VERT SERVICE': {
    papier: { image: '/lettres/eden-vert-service.jpg', haut: 53, bas: 271 },
    logo: '/entetes/eden-vert-service.png',
    accent: '#366d81',
  },
  'AL SAFAE EL MAGHREB': {
    // Le bas réservé l'est largement : les triangles du coin droit
    // descendent jusqu'au pied, et on n'écrit pas par-dessus.
    papier: { image: '/lettres/al-safae-el-maghreb.jpg', haut: 60, bas: 239 },
    logo: '/entetes/al-safae-el-maghreb.png',
    accent: '#0f2155',
  },
  'GROUPE TRIPLE A': {
    papier: { image: '/lettres/groupe-triple-a.jpg', haut: 43, bas: 271 },
    logo: '/entetes/groupe-triple-a.png',
    accent: '#94040d',
  },
  BO: {
    papier: { image: '/lettres/bo.jpg', haut: 40, bas: 271 },
    logo: '/entetes/bo.png',
    accent: '#0c6aa4',
  },
  TRIMAX: {
    papier: { image: '/lettres/trimax.jpg', haut: 46, bas: 265 },
    logo: '/entetes/trimax.png',
    accent: '#171b32',
  },
  'VIGILMA GARD MAROC': {
    papier: { image: '/lettres/vigilma-gard-maroc.jpg', haut: 45, bas: 268 },
    logo: '/entetes/vigilma-gard-maroc.png',
    accent: '#63656a',
    pied: {
      siegeSocial: 'DRADEB 1 RUE 2 N°35 2EME ETAGE TANGER',
      if: '53692100',
      rc: '135975',
      patente: '50211305',
      cnss: '4710553',
      ice: '003258325000054',
      banque: 'ATTIJARIWAFA BANK',
      rib: '007640000601200000078590',
      tel: '+212 6 66 29 65 33',
      mail: 'vigilmagardmaroc@gmail.com',
    },
  },
  'DUO MULTI SERVICE': {
    papier: { image: '/lettres/duo-multi-service.jpg', haut: 32, bas: 262 },
    logo: '/entetes/duo-multi-service.png',
    accent: '#a8070c',
  },
  'NORD PLANET': {
    papier: { image: '/lettres/nord-planet.jpg', haut: 43, bas: 271 },
    logo: '/entetes/nord-planet.png',
    accent: '#006f9d',
  },
  'SERCLEAN NEGOCE': {
    papier: { image: '/lettres/serclean-negoce.jpg', haut: 46, bas: 245 },
    logo: '/entetes/serclean-negoce.png',
    accent: '#2c2667',
  },
  // Arrivée avec son papier seul : le logo n'existe pas encore en
  // fichier propre, son en-tête tient donc sur sa couleur et son nom.
  'EXSERIA GROUPE': {
    // Le bas remonte haut : les losanges d'or et de gris du pied
    // mordent sur la page bien avant les mentions légales.
    papier: { image: '/lettres/exseria.jpg', haut: 36, bas: 258 },
    logo: '/entetes/exseria-groupe.png',
    accent: '#846c24',
  },
  // Son papier nous est venu en scan : le fond porte quelques grains de
  // gris, et le logo n'existe pas encore en fichier propre. Le document
  // s'imprime quand même sur son papier.
  'TRAITEUR AYA': {
    papier: { image: '/lettres/traiteur-aya.jpg', haut: 35, bas: 271 },
    logo: '/entetes/traiteur-aya.png',
    accent: '#b23a3a',
  },
  // ── LES SOCIÉTÉS RÉCENTES ──────────────────────────────────────
  // Leur papier est arrivé en PDF ; il est rendu à 150 points par pouce,
  // comme les autres, et les bornes « haut » et « bas » sont mesurées
  // sur l'image même : la première et la dernière ligne vraiment libres,
  // reculées de trois millimètres. Le filigrane pâle du milieu passe
  // sous le seuil — on écrit par-dessus, c'est fait pour.

  // Le bandeau noir et le losange de bronze descendent bas à droite.
  'AMARSI EVENT': {
    papier: { image: '/lettres/amarsi-event.jpg', haut: 42, bas: 262 },
    logo: '/entetes/amarsi-event.png',
    accent: '#8c7544',
  },
  // Papier sobre : le logo rond à gauche, le nom en italique, et un
  // filet pointillé qui ferme le bandeau.
  "AYA'S HOME NAILS & SPA": {
    papier: { image: '/lettres/ayas-home.jpg', haut: 46, bas: 268 },
    logo: '/entetes/ayas-home.png',
    accent: '#334155',
  },
  // L'objet social tient en six lignes rouges à droite du logo : le
  // bandeau est haut, et la bande libre commence tard.
  'BENSLAMA IMMOBILIER & CONSTRUCTIONS': {
    papier: { image: '/lettres/benslama-immobilier.jpg', haut: 41, bas: 267 },
    logo: '/entetes/benslama-immobilier.png',
    accent: '#c0272d',
  },
  // Le logo bilingue, et le pied qui porte les mentions de location.
  'MO ASSAFAE CAR': {
    papier: { image: '/lettres/mo-assafae-car.jpg', haut: 44, bas: 259 },
    logo: '/entetes/mo-assafae-car.png',
    accent: '#15317e',
  },
  // Le bandeau le plus léger du groupe : un filet et le nom. La bande
  // libre y est donc la plus grande.
  'TRAITEUR JANNAT': {
    // Mesuré à 30, reculé à 36 : le plateau doré du logo descend un peu
    // plus bas que le texte, et le document venait s'y poser.
    papier: { image: '/lettres/traiteur-jannat.jpg', haut: 36, bas: 274 },
    logo: '/entetes/traiteur-jannat.png',
    accent: '#b3272d',
  },

  // Le logo porte « MEGAINTER », la base « MEGANTER » : c'est bien la même société.
  'MEGAINTER SERVICE MAROC': {
    papier: { image: '/lettres/meganter-service-maroc.jpg', haut: 56, bas: 274 },
    logo: '/entetes/meganter-service-maroc.png',
    accent: '#616364',
  },
}

/** En-tête neutre, pour une entreprise dont le logo n'a pas encore été fourni. */
const NEUTRE: Entete = { logo: null, accent: '#3f4a55' }

/**
 * Les formes juridiques et les préfixes d'usage : ils changent d'un
 * document à l'autre sans changer la société. « B.O NETTOYAGE S.A.R.L »
 * et « BO » sont la même maison.
 */
const FORMES = ['SARL AU', 'SARLAU', 'SARL', 'S A R L', 'SNC', 'SAS', 'SA',
                'NV', 'EURL', 'COOPERATIVE', 'SOCIETE', 'STE']

/**
 * Comparaison insensible à la casse, aux accents et à la ponctuation.
 *
 * Deux précautions de plus, apprises à nos dépens : les initiales
 * pointées se recollent — « B.O » devient « BO », sinon le nom ne
 * ressemble plus à rien — et la forme juridique tombe, où qu'elle soit
 * dans le nom. Sans cela, une société enregistrée sous sa raison sociale
 * complète perdait silencieusement son papier à en-tête.
 */
function cle(nom: string): string {
  let n = nom
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
  // Les lettres isolées se recollent : « B O » → « BO », « S A R L » → « SARL ».
  n = n.replace(/\b(?:[A-Z] )+[A-Z]\b/g, (m) => m.replace(/ /g, ''))
  for (const forme of FORMES) {
    const f = forme.replace(/ /g, '')
    n = n.replace(new RegExp(`(^|\\s)${f}(\\s|$)`, 'g'), ' ')
  }
  return n.replace(/\s+/g, ' ').trim()
}

/** Les autres façons dont une société s'écrit selon la pièce qu'on lit. */
const ALIAS: Record<string, string> = {
  'GROUPE TRIPLE AAA': 'GROUPE TRIPLE A',
  GTA: 'GROUPE TRIPLE A',
  'MEGANTER SERVICE MAROC': 'MEGAINTER SERVICE MAROC',
  'BO NETTOYAGE': 'BO',
  'NORD PLANET NEGOCE': 'NORD PLANET',
  SERCLEAN: 'SERCLEAN NEGOCE',
  'AL SAFAE EL MAGHRIB': 'AL SAFAE EL MAGHREB',
  'COOPERATIVE AL SAFAE EL MAGHRIB': 'AL SAFAE EL MAGHREB',
  'COOPERATIVE AL SAFAE EL MAGHREB': 'AL SAFAE EL MAGHREB',
  'COOPERATIVE EDEN VERT SERVICE': 'EDEN VERT SERVICE',
  'TRIMAX SURVEILLANCE': 'TRIMAX',
  'VIGILMA GARD': 'VIGILMA GARD MAROC',
  EXSERIA: 'EXSERIA GROUPE',
  'TRAITEUR AYA SARL': 'TRAITEUR AYA',
  // Les sociétés récentes, telles que la base les nomme.
  'AMARSI EVENT SARL': 'AMARSI EVENT',
  'TRAITEUR JANNAT SARL': 'TRAITEUR JANNAT',
  'M O ASSAFAE CAR': 'MO ASSAFAE CAR',
  'ASSAFAE CAR': 'MO ASSAFAE CAR',
  "AYA S HOME": "AYA'S HOME NAILS & SPA",
  'BENSLAMA IMMOBILIER': 'BENSLAMA IMMOBILIER & CONSTRUCTIONS',
}

const PAR_CLE = new Map(Object.entries(ENTETES).map(([k, v]) => [cle(k), v]))
for (const [autre, officiel] of Object.entries(ALIAS)) {
  const e = ENTETES[officiel]
  if (e) PAR_CLE.set(cle(autre), e)
}

/**
 * L'en-tête d'une entreprise. La clé de modèle prime sur le nom : une
 * société renommée garde son en-tête.
 */
/**
 * Le plus long nom connu que celui-ci contient. Dernier recours, quand
 * ni le nom ni ses variantes ne tombent juste : « BO NETTOYAGE TANGER »
 * reste du BO. On prend le plus long pour éviter qu'un nom court
 * n'attrape à tort une société dont il n'est qu'un morceau.
 */
function parRessemblance(k: string): Entete | undefined {
  let meilleur: { taille: number; entete: Entete } | undefined
  for (const [connu, entete] of PAR_CLE) {
    if (connu.length < 3) continue
    const contenu = k === connu
      || k.startsWith(connu + ' ') || k.endsWith(' ' + connu)
      || k.includes(' ' + connu + ' ')
    if (contenu && (!meilleur || connu.length > meilleur.taille)) {
      meilleur = { taille: connu.length, entete }
    }
  }
  return meilleur?.entete
}

export function enteteDe(
  nomEntreprise: string | undefined | null,
  modeleDocument?: string | null,
): Entete {
  for (const candidat of [modeleDocument, nomEntreprise]) {
    if (!candidat) continue
    const k = cle(candidat)
    const e = PAR_CLE.get(k) ?? parRessemblance(k)
    if (e) return e
  }
  return NEUTRE
}

/** Les entreprises qui disposent d'un en-tête officiel. */
export function entreprisesAvecEntete(): string[] {
  return Object.keys(ENTETES)
}
