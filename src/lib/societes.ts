/**
 * L'identité légale des dix sociétés, telle qu'elle figure sur leurs
 * contrats : la raison sociale exacte et le siège. Les documents qui les
 * citent puisent ici, pour qu'une adresse ne soit pas écrite de deux
 * façons selon la pièce qu'on imprime.
 */
export interface Societe {
  raisonSociale: string
  siege: string
  /** Le siège en arabe, quand la société édite des pièces en arabe. */
  siegeAr?: string
  /** Les identifiants qui figurent sur le reçu pour solde de tout compte.
   *  Absents tant que la société ne les a pas communiqués : le reçu sort
   *  alors avec des pointillés, à compléter à la main. */
  rc?: string
  patente?: string
  if?: string
  ice?: string
  // ── Ce que la fiche « Infos de la société » (Gestion) ajoute ──
  formeJuridique?: string
  capital?: string
  ville?: string
  villeAr?: string
  telephone?: string
  email?: string
  rcTribunal?: string
  cnss?: string
  gerant?: string
  gerantQualite?: string
  gerantCin?: string
  /** Vrai quand le siège arabe vient de la fiche saisie, pas du code. */
  siegeArSaisi?: boolean
}

/** La fiche telle que la base la garde (companies.infos_legales). */
export interface InfosLegales {
  raison_sociale?: string
  forme_juridique?: string
  capital?: string
  siege?: string
  siege_ar?: string
  ville?: string
  ville_ar?: string
  telephone?: string
  email?: string
  rc?: string
  rc_tribunal?: string
  patente?: string
  identifiant_fiscal?: string
  ice?: string
  cnss?: string
  gerant?: string
  gerant_qualite?: string
  gerant_cin?: string
}

const SOCIETES: Record<string, Societe> = {
  'BO': {
    raisonSociale: 'B.O NETTOYAGE S.A.R.L',
    siege: 'Lot Florencia Imm10 Appt N°4, 2eme Etage Route de Rabat-Tanger',
  },
  'DUO MULTI SERVICE': {
    raisonSociale: 'DUO MULTI SERVICE SARL',
    siege: 'AV MLY YOUSSEF IMM AL FATH BLOC A 5EME ETG NO 17 TANGER',
  },
  'GROUPE TRIPLE A': {
    raisonSociale: 'GROUPE TRIPLE AAA',
    siege: 'Lot Florencia Imm 10 Apt 2 Etage 01 Rte de Rabat Av des F.A.R -Tanger',
  },
  'MEGAINTER SERVICE MAROC': {
    raisonSociale: 'MEGAINTER SERVICE MAROC',
    siege: 'Rés Chaouia Av Youssef Ibn Tachfine Rue Rachid Reda 4éme Etg N°21-Tanger',
  },
  'NORD PLANET': {
    raisonSociale: 'NORD PLANET NEGOCE S.A.R.L',
    siege: '05 Complexe Panamaribo Rés Rachid 2eme Etage Immb 09 Rte Asilah Tanger',
  },
  'TRIMAX': {
    raisonSociale: 'TRIMAX SURVEILLANCE SARL',
    siege: '12 COMP AL FIRDAOUS IMM 12 ETAGE 05 N°18 TANGER',
  },
  'SERCLEAN NEGOCE': {
    raisonSociale: 'SERCLEAN NEGOCE SARL AU',
    siege: 'Rue de Russie Rés Nil Bloc C N°06 B Tanger',
  },
  'VIGILMA GARD MAROC': {
    raisonSociale: 'VIGILMA GARD MAROC SARL',
    siege: 'DRADEB 1 RUE 2 N°35 2ème ÉTAGE, TANGER',
    rc: '135975', patente: '50211305', if: '53692100', ice: '003258325000054',
  },
  'AL SAFAE EL MAGHREB': {
    raisonSociale: 'Coopérative Al Safae el Maghreb',
    siege: 'Dradeb 1 Rue 2 N°35, 3ème étage, Tanger',
    siegeAr: 'درادب 1 زنقة 2 رقم 35 الطابق الثالث طنجة',
  },
  'EDEN VERT SERVICE': {
    raisonSociale: 'Coopérative Eden Vert Service',
    siege: 'Tanger',
    siegeAr: 'طنجة',
  },
}

function cle(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
}


/** Les autres façons dont une société s'écrit selon la pièce qu'on lit. */
const ALIAS: Record<string, string> = {
  'GROUPE TRIPLE AAA': 'GROUPE TRIPLE A',
  'GTA': 'GROUPE TRIPLE A',
  'MEGANTER SERVICE MAROC': 'MEGAINTER SERVICE MAROC',
  'BO NETTOYAGE': 'BO',
  'NORD PLANET NEGOCE': 'NORD PLANET',
  'SERCLEAN': 'SERCLEAN NEGOCE',
  'AL SAFAE EL MAGHRIB': 'AL SAFAE EL MAGHREB',
  'COOPERATIVE AL SAFAE EL MAGHRIB': 'AL SAFAE EL MAGHREB',
  'COOPERATIVE AL SAFAE EL MAGHREB': 'AL SAFAE EL MAGHREB',
  'COOPERATIVE EDEN VERT SERVICE': 'EDEN VERT SERVICE',
  'TRIMAX SURVEILLANCE': 'TRIMAX',
  'VIGILMA GARD': 'VIGILMA GARD MAROC',
}

const PAR_CLE = new Map(Object.entries(SOCIETES).map(([k, v]) => [cle(k), v]))
for (const [autre, officiel] of Object.entries(ALIAS)) {
  const s2 = SOCIETES[officiel]
  if (s2) PAR_CLE.set(cle(autre), s2)
}

/**
 * LA FICHE SAISIE DANS GESTION. Chargée au démarrage (useInfosSocietes),
 * rangée ici sous le nom de la société et sous sa clé de modèle. Ce qui
 * y est saisi prime sur ce que le code savait ; ce qui est laissé vide
 * garde la valeur du code — un document ne perd rien parce qu'une
 * case n'a pas encore été remplie.
 */
const SAISIES = new Map<string, InfosLegales>()

export function definirInfosSocietes(
  lignes: { name: string; modele_document?: string | null; infos_legales?: InfosLegales | null }[],
): void {
  SAISIES.clear()
  for (const l of lignes) {
    const infos = l.infos_legales ?? {}
    if (!Object.keys(infos).length) continue
    SAISIES.set(cle(l.name), infos)
    if (l.modele_document) SAISIES.set('modele:' + cle(l.modele_document), infos)
  }
}

function fusionner(base: Societe | null, f: InfosLegales | undefined): Societe | null {
  if (!f) return base
  const b: Societe = base ?? { raisonSociale: '', siege: '' }
  const v = (x?: string) => (x && x.trim() ? x.trim() : undefined)
  return {
    ...b,
    raisonSociale: v(f.raison_sociale) ?? b.raisonSociale,
    siege: v(f.siege) ?? b.siege,
    siegeAr: v(f.siege_ar) ?? b.siegeAr,
    siegeArSaisi: Boolean(v(f.siege_ar)),
    rc: v(f.rc) ?? b.rc,
    patente: v(f.patente) ?? b.patente,
    if: v(f.identifiant_fiscal) ?? b.if,
    ice: v(f.ice) ?? b.ice,
    formeJuridique: v(f.forme_juridique) ?? b.formeJuridique,
    capital: v(f.capital) ?? b.capital,
    ville: v(f.ville) ?? b.ville,
    villeAr: v(f.ville_ar) ?? b.villeAr,
    telephone: v(f.telephone) ?? b.telephone,
    email: v(f.email) ?? b.email,
    rcTribunal: v(f.rc_tribunal) ?? b.rcTribunal,
    cnss: v(f.cnss) ?? b.cnss,
    gerant: v(f.gerant) ?? b.gerant,
    gerantQualite: v(f.gerant_qualite) ?? b.gerantQualite,
    gerantCin: v(f.gerant_cin) ?? b.gerantCin,
  }
}

/** Ce que le code seul sait d'une société (sans la fiche saisie). */
export function societeDuCode(
  nom: string | null | undefined,
  modeleDocument?: string | null,
): Societe | null {
  if (modeleDocument) {
    const s = PAR_CLE.get(cle(modeleDocument))
    if (s) return s
  }
  if (!nom) return null
  return PAR_CLE.get(cle(nom)) ?? null
}

/** L'identité légale d'une société. La clé de modèle prime sur le nom ;
 *  la fiche saisie dans Gestion prime sur le code. */
export function societeDe(
  nom: string | null | undefined,
  modeleDocument?: string | null,
): Societe | null {
  const base = societeDuCode(nom, modeleDocument)
  const saisie = (nom ? SAISIES.get(cle(nom)) : undefined)
    ?? (modeleDocument ? SAISIES.get('modele:' + cle(modeleDocument)) : undefined)
  const s = fusionner(base, saisie)
  if (s && !s.raisonSociale) s.raisonSociale = nom ?? ''
  return s
}
