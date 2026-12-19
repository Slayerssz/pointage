/**
 * LES DEMANDES DU TERRAIN, CÔTÉ ÉCRAN — congés, avances, matériel.
 *
 * Les règles vivent en base (BLOC 101) : qui demande, qui tranche, le
 * plafond des 18 jours, la retenue dans la colonne Dette. Ce fichier ne
 * fait que nommer les états et les couleurs, une fois pour tous les
 * écrans qui les montrent.
 */

/** Le compteur de congés démarre ici, et pas avant. */
export const DEBUT_COMPTEUR_CONGES = '2027-01-01'
export const PLAFOND_CONGES = 18

export type StatutDemande = 'en_attente' | 'approuvee' | 'refusee' | 'acceptee' | 'livree'

export const LIBELLE_STATUT_DEMANDE: Record<string, string> = {
  en_attente: 'En attente',
  approuvee: 'Approuvée',
  acceptee: 'Acceptée',
  refusee: 'Refusée',
  livree: 'Livrée',
}

export const TEINTE_STATUT_DEMANDE: Record<string, string> = {
  en_attente: 'bg-amber-100 text-amber-800',
  approuvee: 'bg-emerald-100 text-emerald-800',
  acceptee: 'bg-sky-100 text-sky-800',
  refusee: 'bg-red-100 text-red-800',
  livree: 'bg-emerald-100 text-emerald-800',
}

export interface SoldeConge {
  employee_id: string
  matricule: number | null
  nom_prenom: string
  site_id: string | null
  site_nom: string | null
  date_embauche: string | null
  acquis: number
  pris: number
  prevus: number
  reste: number
  demandes_en_attente: number
}

export interface DemandeConge {
  id: string
  employee_id: string
  matricule: number | null
  agent: string
  site_id: string | null
  site: string
  date_debut: string
  date_fin: string
  jours: number
  motif: string | null
  statut: string
  demande_par: string
  demande_le: string
  decide_par: string | null
  decide_le: string | null
  motif_decision: string | null
  conge_id: string | null
}

export interface DemandeAvance {
  id: string
  employee_id: string
  matricule: number | null
  agent: string
  site_id: string | null
  site: string
  montant: number
  date_avance: string
  motif: string | null
  statut: string
  demande_par: string
  demande_le: string
  decide_par: string | null
  decide_le: string | null
  motif_decision: string | null
  deduction: 'deduite' | 'a_deduire' | null
  dette_actuelle: number
}

/** L'année que le suivi ouvre par défaut : jamais avant celle du compteur. */
export function anneeParDefaut(aujourdhui = new Date()): number {
  return Math.max(Number(DEBUT_COMPTEUR_CONGES.slice(0, 4)), aujourdhui.getFullYear())
}

/** Le ton d'un solde : rouge au plafond, orange à trois jours ou moins. */
export function toneSolde(reste: number): 'red' | 'amber' | 'green' {
  if (reste <= 0) return 'red'
  if (reste <= 3) return 'amber'
  return 'green'
}

/** Une image réduite, prête à partir en base (JPEG, 1024 px au plus). */
export async function photoReduite(fichier: File, cote = 1024, qualite = 0.7): Promise<string> {
  const url = URL.createObjectURL(fichier)
  try {
    const img = await new Promise<HTMLImageElement>((ok, ko) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => ko(new Error('Image illisible.'))
      i.src = url
    })
    const r = Math.min(1, cote / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * r)
    c.height = Math.round(img.height * r)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    let q = qualite
    let data = c.toDataURL('image/jpeg', q)
    // La base refuse au-delà de 700 000 caractères : on serre jusqu'à passer.
    while (data.length > 650_000 && q > 0.3) {
      q -= 0.1
      data = c.toDataURL('image/jpeg', q)
    }
    return data
  } finally {
    URL.revokeObjectURL(url)
  }
}
