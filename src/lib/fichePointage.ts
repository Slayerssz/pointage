/**
 * LA FICHE DE POINTAGE DU MOIS — ce qu'elle contient, avant tout dessin.
 *
 * Le papier qu'on affiche au poste le 1er du mois et que le superviseur
 * remplit au stylo. Il ne porte aucune donnée saisie : seulement les
 * noms, et une case vide par jour.
 *
 * Ce fichier ne sait pas dessiner. Il décide seulement QUI figure sur la
 * fiche et QUELS JOURS lui appartiennent — c'est la seule partie où l'on
 * peut se tromper sans que cela se voie, et c'est donc celle qu'on
 * vérifie à part.
 *
 * Il ne dépend de rien : les essais le chargent seul.
 */

/** Une ligne de la fiche, telle que la base la rend. */
export interface LigneFiche {
  /** 'agent' ou 'remplacant' : le remplaçant s'imprime sous l'agent. */
  ligne_type: string
  personne_id: string
  nom_prenom: string
  matricule: number | null
  qualification: string | null
  annexe: string | null
  /** Premier et dernier jour où la personne figure, en ISO. */
  debut: string
  fin: string
  /** Pour un remplaçant : le nom de celui qu'il couvre. */
  remplace: string | null
}

/** Le nombre de jours d'un mois donné (mois de 1 à 12). */
export function joursDuMois(annee: number, mois: number): number {
  return new Date(annee, mois, 0).getDate()
}

/** Le jour n du mois, en ISO (yyyy-mm-dd). */
export function jourIso(annee: number, mois: number, jour: number): string {
  return `${annee}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`
}

/**
 * Les jours du mois qui appartiennent à cette ligne.
 *
 * Hors période, la case est barrée sur le papier : on ne signe pas un
 * jour où l'on n'était pas là. Un agent entré le 15 n'a donc rien à
 * remplir du 1er au 14, et son remplaçant non plus avant sa première
 * journée.
 */
export function joursDeLaLigne(
  ligne: Pick<LigneFiche, 'debut' | 'fin'>,
  annee: number,
  mois: number,
): boolean[] {
  const n = joursDuMois(annee, mois)
  const debut = (ligne.debut ?? '').slice(0, 10)
  const fin = (ligne.fin ?? '').slice(0, 10)
  return Array.from({ length: n }, (_, i) => {
    const jour = jourIso(annee, mois, i + 1)
    return (!debut || jour >= debut) && (!fin || jour <= fin)
  })
}

/** Vrai quand la ligne ne couvre pas le mois entier : on l'écrit alors. */
export function periodePartielle(
  ligne: Pick<LigneFiche, 'debut' | 'fin'>,
  annee: number,
  mois: number,
): boolean {
  const jours = joursDeLaLigne(ligne, annee, mois)
  return jours.some((j) => !j)
}

/**
 * « du 15 au 31 » — la mention portée sous le nom quand la personne ne
 * tient pas le mois entier. Vide quand elle le tient : l'écrire partout
 * reviendrait à ne plus le lire nulle part.
 */
export function mentionPeriode(
  ligne: Pick<LigneFiche, 'debut' | 'fin'>,
  annee: number,
  mois: number,
): string {
  if (!periodePartielle(ligne, annee, mois)) return ''
  const n = joursDuMois(annee, mois)
  const jours = joursDeLaLigne(ligne, annee, mois)
  const premier = jours.indexOf(true)
  const dernier = jours.lastIndexOf(true)
  if (premier < 0) return 'aucun jour ce mois-ci'
  const de = String(premier + 1).padStart(2, '0')
  const a = String(dernier + 1).padStart(2, '0')
  if (premier === 0) return `du 01 au ${a}`
  if (dernier === n - 1) return `du ${de} au ${String(n).padStart(2, '0')}`
  return `du ${de} au ${a}`
}

/**
 * Les lignes à faire figurer sur la fiche D'UN JOUR : celles dont la
 * période couvre ce jour-là. L'agent entré le 15 n'est pas sur la
 * feuille du 14, celui qui est parti le 14 n'est pas sur celle du 15,
 * et le remplaçant n'y est que les jours qu'il a tenus.
 */
export function lignesDuJour<T extends Pick<LigneFiche, 'debut' | 'fin'>>(
  lignes: T[],
  jour: string,
): T[] {
  const j = jour.slice(0, 10)
  return lignes.filter((l) => {
    const debut = (l.debut ?? '').slice(0, 10)
    const fin = (l.fin ?? '').slice(0, 10)
    return (!debut || j >= debut) && (!fin || j <= fin)
  })
}

/** Les jours d'un mois, en ISO : la série des feuilles à imprimer. */
export function joursDuMoisIso(annee: number, mois: number): string[] {
  return Array.from({ length: joursDuMois(annee, mois) },
                    (_, i) => jourIso(annee, mois, i + 1))
}

/** « Lundi 02/11/2026 » — l'en-tête de la feuille du jour. */
export function jourEnToutesLettres(iso: string): string {
  const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
  const d = new Date(iso.slice(0, 10) + 'T12:00:00')
  const [a, m, j] = iso.slice(0, 10).split('-')
  return `${JOURS[d.getDay()]} ${j}/${m}/${a}`
}

/** Les initiales du jour de la semaine, pour la ligne des dates. */
export const JOURS_LETTRE = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

/** La lettre du jour n du mois (lundi = L). */
export function lettreDuJour(annee: number, mois: number, jour: number): string {
  const d = new Date(annee, mois - 1, jour)
  return JOURS_LETTRE[(d.getDay() + 6) % 7]
}

/**
 * Les lignes rangées pour le papier : les agents d'abord, dans l'ordre
 * alphabétique, et chaque remplaçant juste sous la personne qu'il
 * couvre — c'est ainsi qu'on lit un poste tenu à deux dans le mois.
 * Un remplaçant dont on ignore qui il couvrait ferme la marche.
 */
export function rangerLignes(lignes: LigneFiche[]): LigneFiche[] {
  const agents = lignes.filter((l) => l.ligne_type === 'agent')
    .sort((a, b) => a.nom_prenom.localeCompare(b.nom_prenom, 'fr'))
  const jokers = lignes.filter((l) => l.ligne_type !== 'agent')
  const range: LigneFiche[] = []
  for (const a of agents) {
    range.push(a)
    for (const j of jokers) {
      if (j.remplace && j.remplace === a.nom_prenom) range.push(j)
    }
  }
  for (const j of jokers) {
    if (!j.remplace || !agents.some((a) => a.nom_prenom === j.remplace)) range.push(j)
  }
  return range
}
