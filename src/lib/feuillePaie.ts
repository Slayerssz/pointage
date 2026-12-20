import type { LignePaie } from './types'

/**
 * LA FEUILLE DE PAIE EXPORTÉE — ce qui s'y range, et où.
 *
 * MODULE PUR : il n'importe rien qui s'exécute. Il doit pouvoir être
 * éprouvé sans navigateur ni base, et c'est justement lui qu'on éprouve
 * — une ligne de total décalée d'une colonne ne se voit pas à l'écran,
 * elle se voit à la banque.
 */

/** Le format des montants, partagé avec l'export. */
export const MONTANT = { type: Number, format: '#,##0.00' } as const

/** Les colonnes de l'export de la paie, dans l'ordre de la feuille. */
export const COLONNES_PAIE_EXCEL: string[] = [
    'Matricule', 'Nom & Prénom', 'Annexe', 'Site principal', 'Qualification', 'CIN', 'CNSS',
    'Salaire (fiche)', 'Base (j)', 'Jours', 'Congé', 'Malade',
    'Jours payés', 'Fériés trav.', 'Heures', 'Heures sup.', 'Montant h. sup.',
    'Salaire brut', 'Frais transport',
    'Frais panier', 'Prime', 'Retenue dette',
    'Autres retenues', 'NET À PAYER', 'Règlement', 'Banque', 'RIB', 'Observations',
]

/**
 * LA LIGNE DE TOTAL, POSÉE PAR NOM DE COLONNE.
 *
 * Elle était écrite à la main, cellule après cellule : « null, null,
 * null… » entre deux totaux. Quand la colonne « Heures » est arrivée,
 * on a ajouté un « null » de trop — et TOUS les totaux suivants ont
 * glissé d'une colonne vers la droite. Le total du brut tombait sous
 * « Frais transport », et le NET À PAYER sous « Règlement ».
 *
 * Une feuille qu'on imprime pour la banque ne doit pas pouvoir mentir
 * ainsi. Chaque total va désormais sous la colonne qui porte son nom :
 * ajouter ou retirer une colonne ne peut plus rien décaler.
 */
export function ligneDeTotal(
  colonnes: string[],
  lignes: LignePaie[],
  money: typeof MONTANT = MONTANT,
): (Record<string, unknown> | null)[] {
  const somme = (f: (l: LignePaie) => number) =>
    lignes.reduce((s, l) => s + Number(f(l) ?? 0), 0)
  const totaux: Record<string, (l: LignePaie) => number> = {
    'Salaire (fiche)': (l) => Number(l.salaire_base),
    'Heures sup.': (l) => Number(l.heures_sup ?? 0),
    'Montant h. sup.': (l) => Number(l.montant_heures_sup ?? 0),
    'Salaire brut': (l) => Number(l.salaire_brut),
    'Frais transport': (l) => Number(l.frais_transport),
    'Frais panier': (l) => Number(l.frais_panier),
    'Prime': (l) => Number(l.prime),
    'Retenue dette': (l) => Number(l.retenue_dette),
    'Autres retenues': (l) => Number(l.autres_retenues),
    'NET À PAYER': (l) => Number(l.net_a_payer),
  }
  const ligne: (Record<string, unknown> | null)[] = colonnes.map(() => null)
  // L'intitulé couvre les sept colonnes d'identité ; les cellules qu'il
  // recouvre restent nulles, comme le veut la bibliothèque.
  ligne[0] = { value: 'TOTAL', fontWeight: 'bold', columnSpan: 7, backgroundColor: '#F1F5F9' } as never
  for (const [nom, f] of Object.entries(totaux)) {
    const i = colonnes.indexOf(nom)
    if (i < 0) continue
    ligne[i] = nom === 'Heures sup.'
      ? { type: Number, value: somme(f), fontWeight: 'bold' } as never
      : { ...money, value: somme(f), fontWeight: 'bold',
          ...(nom === 'NET À PAYER' ? { backgroundColor: '#D1FAE5' } : {}) } as never
  }
  return ligne
}

