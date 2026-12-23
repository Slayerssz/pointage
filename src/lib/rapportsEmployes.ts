/**
 * DEUX LISTES DE CONTRÔLE (options) : les fiches « À corriger » et les
 * C.I.N. qui expirent. Elles ne font que lire : rien n'est modifié, ni
 * la fiche, ni le pointage, ni la paie.
 */
import type { Employee } from './types'
import { champsManquants } from './ficheIncomplete'
import { isoDuJour, refusCinExpiree } from './maroc'
import { banqueAccordeAuRib, banqueDuRib, refusCin, refusCnss, refusRib, refusTelephone } from './verifications'

/** Les vérifications allumées, pour dire la même chose que la fiche. */
export interface VerificationsActives {
  cin: boolean
  cnss: boolean
  telephone: boolean
  rib: boolean
  cinValidite: boolean
}

/**
 * Ce qu'il faut corriger sur une fiche : les champs qui manquent (le
 * rouge de la liste) et les avertissements orange de la fiche. Une
 * vérification éteinte dans les Réglages ne compte pas ici non plus.
 */
export function aCorriger(e: Employee, v: VerificationsActives): string[] {
  const out: string[] = []
  const manquants = champsManquants(e)
  if (manquants.length > 0) out.push(`Manque : ${manquants.join(', ')}`)
  if (v.cin && e.cin?.trim() && refusCin(e.cin)) out.push('C.I.N. mal écrite')
  if (v.cinValidite && e.cin_valide_jusqu_au && refusCinExpiree(e.cin_valide_jusqu_au)) {
    out.push('C.I.N. expirée')
  }
  if (v.cnss && e.cnss?.trim() && refusCnss(e.cnss)) out.push('N° C.N.S.S. incorrect (9 chiffres)')
  if (v.telephone && e.telephone?.trim() && refusTelephone(e.telephone)) out.push('Téléphone incorrect')
  if (v.rib && e.rib?.trim()) {
    if (refusRib(e.rib)) out.push('R.I.B. incorrect (24 chiffres)')
    else if (e.banque?.trim() && !banqueAccordeAuRib(e.banque, e.rib)) {
      out.push(`Banque à vérifier (le R.I.B. est à ${banqueDuRib(e.rib)})`)
    }
  }
  return out
}

/** Jours entre aujourd'hui et une date AAAA-MM-JJ (négatif : passée). */
export function joursAvant(date: string, aujourdhui: string = isoDuJour()): number {
  return Math.round((Date.parse(date) - Date.parse(aujourdhui)) / 86_400_000)
}

/** « Expirée », « Expire aujourd'hui » ou « Expire dans N jours ». */
export function etatCin(jours: number): string {
  if (jours < 0) return 'Expirée'
  if (jours === 0) return 'Expire aujourd’hui'
  return `Expire dans ${jours} jour${jours > 1 ? 's' : ''}`
}
