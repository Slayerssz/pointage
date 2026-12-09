/**
 * LES INTITULÉS DE LA FEUILLE, EN FRANÇAIS ET EN ARABE.
 *
 * SEULS LES INTITULÉS. Les noms des agents, le nom du site, celui de la
 * société, le logo et la date restent tels quels, dans l'une comme dans
 * l'autre : ce sont des noms propres et une date, ils ne se traduisent
 * pas. Un superviseur arabophone lit « الاسم الكامل » au-dessus d'une
 * colonne où les noms sont écrits comme sur les cartes d'identité.
 *
 * Pourquoi une table et non deux composants : la feuille est la même,
 * au mot près. Deux composants dériveraient l'un de l'autre au premier
 * changement de colonne.
 */
export type LangueFiche = 'fr' | 'ar'

export interface IntitulesFiche {
  titre: string
  colonnes: { num: string; nom: string; site: string; heure: string; signature: string; remplace: string }
  remarqueGenerale: string
  controlePar: string
  nom: string
  signature: string
  remplacantDe: (nom: string | null) => string
  personne: string
}

const FR: IntitulesFiche = {
  titre: 'FICHE DE CONTRÔLE QUOTIDIEN DES AGENTS',
  colonnes: {
    num: 'N°',
    nom: 'NOM & PRÉNOM',
    site: 'SITE / ANNEXE',
    heure: 'HEURE',
    signature: 'SIGNATURE / ÉTAT',
    remplace: 'REMPLACÉ PAR',
  },
  remarqueGenerale: 'REMARQUE GÉNÉRALE',
  controlePar: 'CONTRÔLÉ PAR',
  nom: 'Nom :',
  signature: 'Signature :',
  remplacantDe: (nom) => `remplaçant${nom ? ` de ${nom}` : ''}`,
  personne: 'Aucun agent sur ce site ce jour-là.',
}

const AR: IntitulesFiche = {
  titre: 'ورقة المراقبة اليومية للأعوان',
  colonnes: {
    num: 'رقم',
    nom: 'الاسم الكامل',
    site: 'الموقع / الملحقة',
    heure: 'الساعة',
    signature: 'التوقيع / الحالة',
    remplace: 'نائب عن',
  },
  remarqueGenerale: 'ملاحظات عامة',
  controlePar: 'تمت المراقبة من طرف',
  nom: 'الاسم :',
  signature: 'التوقيع :',
  remplacantDe: (nom) => (nom ? `نائب عن ${nom}` : 'نائب'),
  personne: 'لا يوجد أي عون في هذا الموقع في هذا اليوم.',
}

export function intitules(langue: LangueFiche): IntitulesFiche {
  return langue === 'ar' ? AR : FR
}
