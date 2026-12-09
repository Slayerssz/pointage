import type { LignePaie } from './types'

/**
 * COMMENT LE MOIS SE RÉPARTIT ENTRE LES LISTES IMPRIMÉES.
 *
 * ────────────────────────────────────────────────────────────────────
 * LE BUG QUI A COÛTÉ DE L'ARGENT
 *
 * Des agents n'ont pas été payés parce qu'ils ne figuraient sur AUCUNE
 * liste imprimée. La cause n'était pas la pagination, ni un filtre : la
 * page ne connaissait que trois modes de règlement — virement,
 * versement, espèces — et n'offrait un bouton d'impression que pour
 * ces trois-là.
 *
 * Un agent dont la fiche porte un mode vide (une reprise de fichier, un
 * arrivant saisi à la hâte) ou un mot inattendu tombait dans un
 * quatrième groupe, « Sans mode de règlement ». Ce groupe s'affichait à
 * l'écran — il était donc dans les totaux, et personne ne voyait
 * d'anomalie — mais il n'avait PAS DE BOUTON. Rien ne l'imprimait. Et
 * ce qui ne s'imprime pas ne se paie pas.
 *
 * ────────────────────────────────────────────────────────────────────
 * LA CORRECTION : UNE PARTITION, PROUVÉE
 *
 * Cette fonction est le seul endroit où le mois se découpe. Elle rend
 * une PARTITION au sens strict : chaque ligne du mois est dans une
 * catégorie et une seule, et la réunion des catégories est le mois
 * entier. « controlePaie » le vérifie sur les listes réellement
 * imprimées, et des tests l'exigent.
 *
 * La catégorie « sans_mode » existe précisément pour qu'il n'y ait plus
 * de reste. Elle s'imprime comme un reçu d'espèces — c'est la seule
 * façon de payer quelqu'un dont on n'a aucune coordonnée bancaire — et
 * l'écran la signale en rouge, parce qu'une fiche sans mode de
 * règlement est une fiche à corriger.
 */

export type CategoriePaie = 'virement' | 'versement' | 'especes' | 'sans_mode'

export interface Categorie {
  cle: CategoriePaie
  /** Le mode tel qu'il s'affiche, et tel que l'impression l'attend. */
  mode: string
  libelle: string
  lignes: LignePaie[]
}

/** Le mode d'une ligne, ramené à l'un des quatre cas. */
export function categorieDe(l: LignePaie): CategoriePaie {
  const v = (l.mode_reglement ?? '').trim().toLowerCase()
  if (v.startsWith('vir')) return 'virement'
  if (v.startsWith('vers')) return 'versement'
  if (v.startsWith('esp')) return 'especes'
  return 'sans_mode'
}

const LIBELLES: Record<CategoriePaie, { mode: string; libelle: string }> = {
  virement: { mode: 'Virement', libelle: 'Ordre de virement' },
  versement: { mode: 'Versement', libelle: 'Liste des versements' },
  especes: { mode: 'Espèces', libelle: 'Reçus d’espèces' },
  sans_mode: { mode: 'Espèces', libelle: 'Sans mode de règlement' },
}

const ORDRE: CategoriePaie[] = ['virement', 'versement', 'especes', 'sans_mode']

/**
 * Le mois réparti. Les catégories vides ne sont pas rendues : une
 * société qui ne paie qu'en espèces n'a pas à voir trois listes vides.
 */
export function repartir(lignes: LignePaie[]): Categorie[] {
  const par = new Map<CategoriePaie, LignePaie[]>()
  for (const l of lignes) {
    const c = categorieDe(l)
    par.set(c, [...(par.get(c) ?? []), l])
  }
  return ORDRE
    .filter((c) => (par.get(c) ?? []).length > 0)
    .map((c) => ({ cle: c, ...LIBELLES[c], lignes: par.get(c)! }))
}

export interface Controle {
  /** Ce que le mois compte, et ce qu'il doit. */
  agents: number
  total: number
  /** Ce que les listes comptent, et ce qu'elles portent. */
  agentsImprimes: number
  totalImprime: number
  /** Ceux du mois qui ne sont sur aucune liste. C'est le bug d'origine. */
  manquants: LignePaie[]
  /** Ceux qui figurent sur deux listes : ils seraient payés deux fois. */
  doublons: LignePaie[]
  /** Sans mode de règlement : payables, mais la fiche est à corriger. */
  sansMode: LignePaie[]
  /** Un virement sans R.I.B. ne part pas de la banque. */
  sansRib: LignePaie[]
  /** Vrai quand tout le monde est sur une liste, une seule fois. */
  complet: boolean
}

/**
 * LE RAPPROCHEMENT.
 *
 * On compare ce que le mois doit payer à ce que les listes portent
 * réellement. C'est le garde-fou qui manquait : il ne corrige rien,
 * mais il NOMME les agents oubliés, et un agent nommé finit payé.
 */
export function controlePaie(
  duMois: LignePaie[],
  listes: { lignes: LignePaie[] }[],
): Controle {
  const vus = new Map<string, number>()
  for (const liste of listes) {
    for (const l of liste.lignes) vus.set(l.id, (vus.get(l.id) ?? 0) + 1)
  }

  const somme = (xs: LignePaie[]) => xs.reduce((s, l) => s + Number(l.net_a_payer), 0)
  const manquants = duMois.filter((l) => !vus.has(l.id))
  const doublons = duMois.filter((l) => (vus.get(l.id) ?? 0) > 1)

  let agentsImprimes = 0
  let totalImprime = 0
  for (const liste of listes) {
    agentsImprimes += liste.lignes.length
    totalImprime += somme(liste.lignes)
  }

  return {
    agents: duMois.length,
    total: somme(duMois),
    agentsImprimes,
    totalImprime,
    manquants,
    doublons,
    sansMode: duMois.filter((l) => categorieDe(l) === 'sans_mode'),
    // Le versement se porte au guichet avec le R.I.B. du bénéficiaire :
    // lui aussi en a besoin. Les espèces, non.
    sansRib: duMois.filter((l) => {
      const c = categorieDe(l)
      return (c === 'virement' || c === 'versement')
        && String(l.rib ?? '').trim() === ''
    }),
    complet: manquants.length === 0 && doublons.length === 0,
  }
}
