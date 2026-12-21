import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { modeleSolde } from './soldeToutCompte'
import { documentRhDe } from './documentsRh'
import { relierChamps } from './relierChamps'
import { useModeleSociete } from './modeleSociete'
import type { ModeleContrat } from './contratsModeles'

/**
 * LES PAPIERS D'UN DÉPART — le reçu pour solde de tout compte et la
 * démission — avec les retouches que la société y a faites.
 *
 *  - le reçu de la section Sorties garde son propre texte ; ses
 *    retouches se rangent sous « sortie_solde », hors de la liste des
 *    Documents RH (qui a déjà son reçu) ;
 *  - la démission est celle des Documents RH (« demission ») : une
 *    retouche faite d'un côté se retrouve de l'autre.
 */
export type PapierSortie = 'solde' | 'demission'

/** La clé sous laquelle les retouches de chaque papier sont gardées. */
export const CLE_PAPIER: Record<PapierSortie, string> = {
  solde: 'sortie_solde',
  demission: 'demission',
}

interface Retouche {
  id: string
  company_id: string | null
  remplace_cle: string | null
  modele: ModeleContrat
}

/**
 * Le modèle d'un papier de départ, retouches comprises. La retouche
 * propre à la société passe avant celle commune à toutes.
 */
export function useModeleSortie(
  papier: PapierSortie,
  companyId: string | undefined,
  entreprise: string,
) {
  const { data: cleModele } = useModeleSociete(companyId)
  const cle = CLE_PAPIER[papier]
  const retouches = useQuery({
    // Sous « documents-importes » : l'éditeur et les Documents RH
    // invalident ce préfixe, et l'écran se met à jour tout seul.
    queryKey: ['documents-importes', companyId ?? null, 'retouches'],
    queryFn: async (): Promise<Retouche[]> => {
      const { data, error } = await supabase.rpc('documents_importes_liste',
        { p_societe: companyId ?? null })
      if (error) throw error
      return (data ?? []) as Retouche[]
    },
  })
  const retouche = useMemo(() => {
    const l = (retouches.data ?? []).filter((d) => d.remplace_cle === cle)
    return l.find((d) => d.company_id === companyId) ?? l.find((d) => !d.company_id) ?? null
  }, [retouches.data, cle, companyId])

  const modele = useMemo<ModeleContrat | null>(() => {
    if (retouche) return relierChamps(retouche.modele)
    if (papier === 'solde') return modeleSolde(entreprise, cleModele)
    const d = documentRhDe('demission')
    return d ? relierChamps(d.modele(entreprise)) : null
  }, [retouche, papier, entreprise, cleModele])

  return { modele, retouche, cle, chargement: retouches.isLoading }
}

