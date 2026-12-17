import { mot, langueDuPoste, refusTraduit } from './mots'
/**
 * TRADUIRE UN REFUS DE LA BASE EN PHRASE UTILE.
 *
 * ────────────────────────────────────────────────────────────────────
 * LE CAS QUI A COÛTÉ DU TEMPS
 *
 * « La fenêtre Agents automatisés affiche toujours une erreur rouge. »
 * La cause n'était pas dans l'écran : le logiciel déployé appelait une
 * fonction que la base n'avait pas encore — le bloc SQL correspondant
 * n'avait pas été lancé. PostgREST répond alors « PGRST202 : Could not
 * find the function public.xxx in the schema cache », ce qui ne dit
 * rien à personne et ressemble à une panne du logiciel.
 *
 * Désormais l'écran le dit en clair, et NOMME LE BLOC À LANCER. Le
 * message cesse d'être une impasse.
 * ────────────────────────────────────────────────────────────────────
 */

/** Quel bloc apporte quelle fonction. À compléter avec les suivants. */
const BLOC_DE: Record<string, string> = {
  agents_automatises: 'BLOC 73',
  enregistrer_automatisation: 'BLOC 73',
  supprimer_automatisation: 'BLOC 73',
  automatiser_agent: 'BLOC 73',
  automatiser_site: 'BLOC 73',
  appliquer_automatisation: 'BLOC 73',
  appliquer_automatisations: 'BLOC 73',
  retirer_automatisation_agent: 'BLOC 73',
  retirer_automatisation_site: 'BLOC 73',
  arreter_automatisation_agent: 'BLOC 73',
  site_saisie_avant_jour: 'BLOC 73',
  ranger_annexes: 'BLOC 73',
  enroler_sous_automatisation_du_site: 'BLOC 74',
  checklist_paiement: 'BLOC 72',
  cocher_paiement: 'BLOC 72',
  etat_validation_paiement: 'BLOC 72',
  valider_paiements: 'BLOC 72',
  roles_que_je_peux_donner: 'BLOC 82',
  roles_attribuables: 'BLOC 82',
  fiche_remplacer: 'BLOC 80',
  tableau_superviseurs: 'BLOC 79',
  superviseur_reglages_tableau: 'BLOC 79',
  regler_superviseur: 'BLOC 79',
  demander_sortie: 'BLOC 78',
  proposer_salaire: 'BLOC 78',
  planifier_jour: 'BLOC 78',
  mes_demandes_sortie: 'BLOC 78',
  mes_fiches: 'BLOC 79',
  agents_sortis: 'BLOC 72',
  cocher_sortie: 'BLOC 72',
  lire_notes: 'BLOC 71',
  enregistrer_note: 'BLOC 71',
  titulariser_remplacant: 'BLOC 68',
  // L'espace superviseur
  site_autonome: 'BLOC 76',
  superviseur_mes_sites: 'BLOC 76',
  superviseur_peut: 'BLOC 76',
  superviseur_permissions_connues: 'BLOC 76',
  ouvrir_fiche: 'BLOC 76',
  fiche_saisir: 'BLOC 76',
  fiche_soumettre: 'BLOC 76',
  fiche_verifier: 'BLOC 76',
  fiche_retourner: 'BLOC 76',
  fiche_corriger: 'BLOC 76',
  fiche_du_jour: 'BLOC 76',
  jour_de_casablanca: 'BLOC 76',
  liste_superviseurs: 'BLOC 77',
  affectations_superviseur: 'BLOC 77',
  affecter_superviseur_site: 'BLOC 77',
  affecter_superviseur_societe: 'BLOC 77',
  retirer_superviseur_site: 'BLOC 77',
  remplacer_superviseur: 'BLOC 77',
  permissions_superviseur: 'BLOC 77',
  regler_permission_superviseur: 'BLOC 77',
  fiches_a_verifier: 'BLOC 77',
  fiches_manquantes: 'BLOC 77',
  fiche_detail: 'BLOC 77',
}

interface ErreurBase {
  message?: string
  code?: string
  details?: string | null
  hint?: string | null
}

/**
 * Le message à montrer. Rend la phrase d'origine quand elle se suffit,
 * et la remplace quand elle ne dit rien d'utile.
 */
export function messageErreur(e: ErreurBase | Error | null | undefined): string {
  if (!e) return ''
  const brut = (e as ErreurBase).message ?? String(e)
  const code = (e as ErreurBase).code ?? ''

  // Une fonction absente : c'est un bloc SQL qui n'a pas été lancé.
  if (code === 'PGRST202' || /Could not find the function/i.test(brut)) {
    const nom = /public\.([a-z_]+)/i.exec(brut)?.[1] ?? ''
    const bloc = BLOC_DE[nom]
    return bloc
      ? `Cet écran a besoin du ${bloc}, qui n’a pas encore été lancé dans Supabase.`
        + ` (fonction manquante : ${nom})`
      : 'Cet écran appelle une fonction que la base n’a pas encore :'
        + ` un bloc SQL reste à lancer. (${nom || brut})`
  }

  // Une table absente : même histoire.
  if (code === '42P01' || /relation .* does not exist/i.test(brut)) {
    return 'Cet écran a besoin d’une table que la base n’a pas encore :'
      + ` un bloc SQL reste à lancer. (${brut})`
  }

  // Un refus de droit : dire que c'est un droit, pas une panne.
  if (code === '42501' || /row-level security|permission denied/i.test(brut)) {
    return mot('droitRefuse', langueDuPoste())
  }

  /* LE REFUS VIENT DE LA BASE, ÉCRIT EN FRANÇAIS, et c'est au moment
     précis où quelqu'un a besoin de comprendre ce qu'on lui refuse.
     On le traduit avant de le rendre ; celui qu'on ne reconnaît pas
     ressort en français — diminué, jamais perdu. */
  return refusTraduit(brut, langueDuPoste())
}
