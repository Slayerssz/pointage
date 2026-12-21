import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { definirInfosSocietes, type InfosLegales } from './societes'

/**
 * LA FICHE LÉGALE DES SOCIÉTÉS, CHARGÉE UNE FOIS.
 *
 * Saisie dans Gestion → Entreprises → « Infos de la société », elle est
 * lue ici pour toutes les sociétés que le compte voit, puis rangée dans
 * `societes.ts` : chaque document qui demande « societeDe(...) » la
 * reçoit sans requête de plus.
 *
 * Renvoie un numéro qui change à chaque chargement : un écran qui bâtit
 * ses documents à partir de la fiche le met dans ses dépendances, et se
 * redessine quand elle arrive ou change.
 */
export function useInfosSocietes(): number {
  const { dataUpdatedAt } = useQuery({
    queryKey: ['infos-societes'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('companies')
        .select('id, name, modele_document, infos_legales')
      if (error) throw error
      const lignes = (data ?? []) as {
        id: string; name: string; modele_document: string | null
        infos_legales: InfosLegales | null
      }[]
      definirInfosSocietes(lignes)
      return lignes
    },
  })
  return dataUpdatedAt
}

/** Les cases de la fenêtre, dans l'ordre où on les lit sur un papier officiel. */
export const CASES_FICHE: { cle: keyof InfosLegales; label: string; aide?: string; ar?: boolean; groupe: string }[] = [
  { groupe: 'Identité', cle: 'raison_sociale', label: 'Raison sociale', aide: 'Le nom exact, tel qu’au registre du commerce.' },
  { groupe: 'Identité', cle: 'forme_juridique', label: 'Forme juridique', aide: 'SARL, SARL AU, SA, coopérative…' },
  { groupe: 'Identité', cle: 'capital', label: 'Capital social (DH)' },
  { groupe: 'Identité', cle: 'gerant', label: 'Gérant / représentant légal' },
  { groupe: 'Identité', cle: 'gerant_qualite', label: 'Qualité du représentant', aide: 'Gérant, directeur général…' },
  { groupe: 'Identité', cle: 'gerant_cin', label: 'C.I.N. du représentant' },
  { groupe: 'Adresse et contact', cle: 'siege', label: 'Siège social (français)' },
  { groupe: 'Adresse et contact', cle: 'siege_ar', label: 'Siège social (arabe)', ar: true, aide: 'Repris dans les documents en arabe.' },
  { groupe: 'Adresse et contact', cle: 'ville', label: 'Ville' },
  { groupe: 'Adresse et contact', cle: 'ville_ar', label: 'Ville (arabe)', ar: true, aide: 'Ex. طنجة — en tête des lettres en arabe.' },
  { groupe: 'Adresse et contact', cle: 'telephone', label: 'Téléphone' },
  { groupe: 'Adresse et contact', cle: 'email', label: 'E-mail' },
  { groupe: 'Identifiants légaux', cle: 'rc', label: 'Registre du commerce (R.C.)' },
  { groupe: 'Identifiants légaux', cle: 'rc_tribunal', label: 'Tribunal du R.C.', aide: 'Ex. Tribunal de commerce de Tanger.' },
  { groupe: 'Identifiants légaux', cle: 'patente', label: 'Patente / taxe professionnelle' },
  { groupe: 'Identifiants légaux', cle: 'identifiant_fiscal', label: 'Identifiant fiscal (I.F.)' },
  { groupe: 'Identifiants légaux', cle: 'ice', label: 'I.C.E.', aide: '15 chiffres.' },
  { groupe: 'Identifiants légaux', cle: 'cnss', label: 'N° d’affiliation C.N.S.S.' },
]
