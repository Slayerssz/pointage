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
  renvoyer_validation_paiements: 'BLOC 112',
  etat_cloture_paiements: 'BLOC 112',
  etablir_bulletin_depuis_fiche: 'BLOC 113',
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
  // Les documents importés
  importer_document: 'BLOC 95',
  modifier_document_importe: 'BLOC 95',
  retirer_document_importe: 'BLOC 95',
  documents_importes_liste: 'BLOC 95',
  document_importe_versions: 'BLOC 95',
  modifier_document_origine: 'BLOC 98',
  retablir_document_origine: 'BLOC 98',
  // Le net, le samedi, la majoration au-delà du plafond
  heures_du_rythme: 'BLOC 97',
  paie_depuis_heures: 'BLOC 97',
  // Le réglage des heures supplémentaires
  regler_heures_sup: 'BLOC 96',
  // Les heures supplémentaires et le simulateur
  heures_sup_du_mois: 'BLOC 94',
  montant_heures_sup: 'BLOC 94',
  valider_simulation: 'BLOC 94',
  // Les congés comptés, les demandes, les tenues
  regler_majoration_heures_sup: 'BLOC 101',
  soldes_conges: 'BLOC 101',
  demander_conge: 'BLOC 101',
  demander_avance: 'BLOC 101',
  decider_demande_conge: 'BLOC 101',
  decider_demande_avance: 'BLOC 101',
  deduire_avance: 'BLOC 101',
  demandes_conge_liste: 'BLOC 101',
  demandes_avance_liste: 'BLOC 101',
  mes_demandes_conge_avance: 'BLOC 101',
  annuler_ma_demande: 'BLOC 101',
  enregistrer_article_materiel: 'BLOC 101',
  stock_materiel: 'BLOC 101',
  mouvement_stock: 'BLOC 101',
  remettre_tenue: 'BLOC 101',
  recuperer_tenue: 'BLOC 101',
  tenues_detenues: 'BLOC 101',
  recuperer_tenues_agent: 'BLOC 101',
  enregistrer_inventaire_site: 'BLOC 101',
  regler_taux_paie: 'BLOC 102',
  inventaires_liste: 'BLOC 101',
  demander_materiel: 'BLOC 101',
  decider_demande_materiel: 'BLOC 101',
  demandes_materiel_liste: 'BLOC 101',
  mes_demandes_materiel: 'BLOC 101',
  photo_materiel: 'BLOC 101',
}

interface ErreurBase {
  message?: string
  code?: string
  details?: string | null
  hint?: string | null
}

/* ────────────────────────────────────────────────────────────────────
 *  LA TRADUCTION, INJECTÉE PLUTÔT QU'IMPORTÉE
 *
 *  CE FICHIER NE DOIT RIEN IMPORTER. Il est chargé tel quel par son
 *  essai, sans navigateur ni empaqueteur : un seul « import » relatif
 *  et l'essai ne peut plus le lire du tout.
 *
 *  L'application pose donc son traducteur au démarrage. Sans lui —
 *  dans l'essai, ou avant que l'écran ne soit monté — les messages
 *  ressortent en français, ce qui est exactement ce qu'on veut : une
 *  panne de traduction ne doit jamais effacer le message.
 * ──────────────────────────────────────────────────────────────────── */
let traducteur: ((message: string) => string) | null = null

export function poserTraducteurErreurs(f: (message: string) => string) {
  traducteur = f
}

const traduire = (m: string) => {
  try { return traducteur ? traducteur(m) : m } catch { return m }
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
    return traduire('Votre compte n’a pas le droit de lire ceci sur cette société.')
  }

  /* LE REFUS VIENT DE LA BASE, ÉCRIT EN FRANÇAIS, et c'est au moment
     précis où quelqu'un a besoin de comprendre ce qu'on lui refuse.
     On le traduit avant de le rendre ; celui qu'on ne reconnaît pas
     ressort en français — diminué, jamais perdu. */
  return traduire(brut)
}
