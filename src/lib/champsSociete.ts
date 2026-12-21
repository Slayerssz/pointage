import type { ChampContrat, DepuisSociete } from './contratsModeles'
import { societeDe } from './societes'

/**
 * LES ZONES QUI SE REMPLISSENT TOUTES SEULES DEPUIS LA FICHE DE LA
 * SOCIÉTÉ. Posées dans un modèle (éditeur ou « Créer la zone » sur la
 * page), elles reprennent la fiche légale de la société ouverte — et
 * seulement d'elle : un modèle de GROUPE TRIPLE AAA imprimé chez
 * TRIMAX porte le R.C. de TRIMAX.
 */
export const CHAMPS_SOCIETE: ChampContrat[] = [
  { id: 'societe_raison', label: 'Société — raison sociale', type: 'texte', depuis: 'societe_raison' },
  { id: 'societe_forme', label: 'Société — forme juridique', type: 'texte', depuis: 'societe_forme' },
  { id: 'societe_capital', label: 'Société — capital', type: 'texte', depuis: 'societe_capital' },
  { id: 'societe_siege', label: 'Société — siège social', type: 'long', depuis: 'societe_siege' },
  { id: 'societe_siege_ar', label: 'Société — siège en arabe', type: 'long', depuis: 'societe_siege_ar' },
  { id: 'societe_ville', label: 'Société — ville', type: 'texte', depuis: 'societe_ville' },
  { id: 'societe_ville_ar', label: 'Société — ville en arabe', type: 'texte', depuis: 'societe_ville_ar' },
  { id: 'societe_tel', label: 'Société — téléphone', type: 'texte', depuis: 'societe_tel' },
  { id: 'societe_email', label: 'Société — e-mail', type: 'texte', depuis: 'societe_email' },
  { id: 'societe_rc', label: 'Société — R.C.', type: 'texte', depuis: 'societe_rc' },
  { id: 'societe_rc_tribunal', label: 'Société — tribunal du R.C.', type: 'texte', depuis: 'societe_rc_tribunal' },
  { id: 'societe_patente', label: 'Société — patente', type: 'texte', depuis: 'societe_patente' },
  { id: 'societe_if', label: 'Société — identifiant fiscal', type: 'texte', depuis: 'societe_if' },
  { id: 'societe_ice', label: 'Société — I.C.E.', type: 'texte', depuis: 'societe_ice' },
  { id: 'societe_cnss', label: 'Société — C.N.S.S.', type: 'texte', depuis: 'societe_cnss' },
  { id: 'societe_gerant', label: 'Société — gérant', type: 'texte', depuis: 'societe_gerant' },
  { id: 'societe_gerant_qualite', label: 'Société — qualité du gérant', type: 'texte', depuis: 'societe_gerant_qualite' },
  { id: 'societe_gerant_cin', label: 'Société — C.I.N. du gérant', type: 'texte', depuis: 'societe_gerant_cin' },
]

/** Ce que la fiche de la société donne à chacune de ces zones. */
export function valeursSociete(
  entreprise: string | null | undefined,
  modeleDocument?: string | null,
): Record<DepuisSociete, string> {
  const s = societeDe(entreprise, modeleDocument)
  return {
    societe_raison: s?.raisonSociale || entreprise || '',
    societe_forme: s?.formeJuridique ?? '',
    societe_capital: s?.capital ?? '',
    societe_siege: s?.siege ?? '',
    societe_siege_ar: s?.siegeAr ?? '',
    societe_ville: s?.ville ?? '',
    societe_ville_ar: s?.villeAr ?? '',
    societe_tel: s?.telephone ?? '',
    societe_email: s?.email ?? '',
    societe_rc: s?.rc ?? '',
    societe_rc_tribunal: s?.rcTribunal ?? '',
    societe_patente: s?.patente ?? '',
    societe_if: s?.if ?? '',
    societe_ice: s?.ice ?? '',
    societe_cnss: s?.cnss ?? '',
    societe_gerant: s?.gerant ?? '',
    societe_gerant_qualite: s?.gerantQualite ?? '',
    societe_gerant_cin: s?.gerantCin ?? '',
  }
}

export const estDepuisSociete = (d: ChampContrat['depuis']): d is DepuisSociete =>
  typeof d === 'string' && d.startsWith('societe_')
