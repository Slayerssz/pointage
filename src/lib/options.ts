import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'

/**
 * LES OPTIONS DE CONFORT (BLOC 104).
 *
 * Douze interrupteurs, réglés par l'administrateur dans Paramètres >
 * Paramètres Programme. Éteinte, une option ne montre RIEN : l'écran
 * est celui d'avant, au bouton près. C'est la seule règle de ce
 * fichier, et chaque écran la suit en demandant « est-elle allumée ? »
 * avant de dessiner quoi que ce soit de neuf.
 *
 * TANT QUE LE BLOC N'EST PAS LANCÉ, la base ne connaît pas la fonction :
 * on lit alors « tout éteint », et le logiciel marche comme avant.
 */
export type CleOption =
  | 'opt_impression_periode'
  | 'opt_resume_cloture'
  | 'opt_alertes'
  | 'opt_cin_validite'
  | 'opt_journal_admin'
  | 'opt_pointage_position'
  | 'opt_remplacement_absent'
  | 'opt_pointage_hors_ligne'
  | 'opt_sauvegarde_mois'
  | 'opt_fiche_historique'
  | 'opt_recherche_rapide'
  | 'opt_annuler_pointage'
  // Nouvelles idées (22 déc. 2026, BLOC 119)
  | 'opt_fin_marche'
  | 'opt_corbeille'
  | 'opt_arabe_complet'
  | 'opt_sites_favoris'
  | 'opt_ecarts_paie'
  | 'opt_filtres_memorises'
  | 'opt_brouillon_fiche'
  | 'opt_son_fiche'
  | 'opt_rib_verifie'
  | 'opt_telephone_verifie'
  | 'opt_cnss_verifie'
  | 'opt_cin_format'
  | 'opt_noms_nettoyes'
  | 'opt_dates_rapides'
  | 'opt_entree_suivant'
  | 'opt_telephone_espace'
  | 'opt_carte_survol'
  | 'opt_ctrl_s'
  | 'opt_echap_ferme'
  | 'opt_ligne_colonne'
  | 'opt_aujourdhui'
  | 'opt_compteur'
  | 'opt_champ_manquant'
  | 'opt_photos_listes'
  | 'opt_recherche_tolerante'
  | 'opt_nouveau_look'
  // Troisième liste (23 déc. 2026, BLOC 121)
  | 'opt_synchro_instantanee'
  | 'opt_chargement_moderne'
  | 'opt_noms_menu'
  | 'opt_nouveautes'
  | 'opt_visite_guidee'
  | 'opt_calendrier_mois'
  | 'opt_zoom_grille'
  | 'opt_selection_cases'
  | 'opt_colonnes_largeur'
  | 'opt_colonnes_choix'
  | 'opt_rapport_a_corriger'
  | 'opt_liste_cin'
  | 'opt_photo_deposer'
  | 'opt_alerte_quitter'
  | 'opt_masquer_montants'
  | 'opt_deplacer_sites'
  | 'opt_graphiques_interactifs'
  | 'opt_fete_cloture'
  | 'opt_assistant'
  | 'opt_assistant_tous'
  // Les 22 idées de l'assistant (23 déc. 2026, BLOC 122)
  | 'opt_asst_ici'
  | 'opt_asst_suggestions'
  | 'opt_asst_suite'
  | 'opt_asst_darija'
  | 'opt_asst_voix'
  | 'opt_asst_actions_groupees'
  | 'opt_asst_resume_site'
  | 'opt_asst_comparaisons'
  | 'opt_asst_tableaux'
  | 'opt_asst_noms_cliquables'
  | 'opt_asst_documents'
  | 'opt_asst_recherche_floue'
  | 'opt_asst_explications'
  | 'opt_asst_rappels'
  | 'opt_asst_annuler'
  | 'opt_asst_raccourci'
  | 'opt_asst_favoris'
  | 'opt_asst_anomalies'
  | 'opt_asst_point_matin'
  | 'opt_asst_aide_logiciel'
  | 'opt_asst_historique'
  | 'opt_asst_animation'
  // La deuxième liste de bugs et demandes (23 déc. 2026, BLOC 125)
  | 'opt_paie_photos'
  | 'opt_paie_colonnes'
  | 'opt_remplacants_photos'
  | 'opt_parametres_categories'
  | 'opt_asst_comprendre_tout'
  | 'opt_asst_resume_ecran'
  | 'opt_asst_cocher_pointage'
  | 'opt_asst_taches'
  | 'opt_asst_habitudes'
  | 'opt_fiches_sup_mois'
  | 'opt_menu_categories'
  | 'opt_annexe_tous'
  // Les 119 idées de l'assistant (23 déc. 2026, BLOC 130) : lues ensemble par lib/assistantIdees.ts.
  | 'opt_asst_postes_a_jour'
  // Les 210 idées de l'assistant (24 déc. 2026, BLOC 131) lues hors du panneau.
  | 'opt_asst_demander_selection' | 'opt_asst_expliquer_clic_droit' | 'opt_asst_cloche_assistant' | 'opt_asst_blocage_cloture'
  | 'opt_asst_rappels_fiche' | 'opt_asst_note_vocale' | 'opt_asst_orthographe_noms' | 'opt_asst_controle_remplacants'
  | 'opt_asst_documents_rh_imprimes' | 'opt_asst_documents_rh_attente' | 'opt_asst_documents_a_rendre' | 'opt_asst_reponses_direct'
  | 'opt_asst_rapport_sauvegarde'
  // Les 60 idées de l'assistant (24 déc. 2026, BLOC 133) lues hors du panneau.
  | 'opt_asst_especes_sans_recu' | 'opt_asst_sortie_preparee' | 'opt_asst_assistant_superviseurs' | 'opt_asst_remplacant_demande' | 'opt_asst_avant_partir'
  // La quatrième liste (24 déc. 2026, BLOC 132)
  | 'opt_non_pointes_haut' | 'opt_contraste_soleil' | 'opt_agent_suivant' | 'opt_confirmations_style'
  | 'opt_categorie_tout' | 'opt_clic_droit_agent' | 'opt_notification_fiche' | 'opt_recap_envoi'
  | 'opt_vibration_envoi' | 'opt_recherche_fiche_jour' | 'opt_etiquette_nouveau' | 'opt_modeles_rh_favoris'
  | 'opt_dernier_document_rh' | 'opt_mot_de_passe_oublie' | 'opt_mois_en_cours' | 'opt_brouillon_telephone'
  | 'opt_dernier_site' | 'opt_reponse_visible' | 'opt_ligne_paie_surlignee' | 'opt_f5_donnees'
  | 'opt_heure_envoi' | 'opt_fiche_renvoyee_haut' | 'opt_sites_faits_vert' | 'opt_tirer_actualiser'
  | 'opt_annuler_demande' | 'opt_langue_geste' | 'opt_valider_conformes' | 'opt_changer_mot_de_passe'
  | 'opt_rappel_note' | 'opt_tout_lu'
  // La cinquième liste (24 déc. 2026, BLOC 134)
  | 'opt_transfert_societes' | 'opt_candidat_superviseur' | 'opt_deconnexion_distance' | 'opt_lettre_client'
  | 'opt_rappel_cnss' | 'opt_remplacants_frequents' | 'opt_document_rh_pdf' | 'opt_recherche_remplacant'
  | 'opt_blocage_essais' | 'opt_desactiver_compte' | 'opt_lettre_transfert' | 'opt_sans_contrat_en_cours'
  | 'opt_dupliquer_modele_rh' | 'opt_piece_jointe_note' | 'opt_compte_temporaire' | 'opt_sites_confies'
  | 'opt_feries_a_venir' | 'opt_compte_a_rebours' | 'opt_superviseur_silencieux' | 'opt_reglages_utilisateur'
  | 'opt_motif_sortie' | 'opt_agents_par_superviseur' | 'opt_arrivee_remplacant' | 'opt_carte_fiches_jour'
  | 'opt_pyramide_ages' | 'opt_telephones_superviseurs' | 'opt_photo_note_telephone'
  // Listes 6 et 7 : vitesse et fluidité (26 déc. 2026, BLOC 135)
  | 'opt_synchro_legere' | 'opt_photos_compressees' | 'opt_employes_paquets' | 'opt_reprise_coupure'
  | 'opt_cache_nettoye' | 'opt_impression_a4' | 'opt_majuscules_auto' | 'opt_retour_place'
  | 'opt_barre_progression' | 'opt_prechargement_menu' | 'opt_dernieres_donnees' | 'opt_chargement_sans_sauts'
  | 'opt_reglages_une_fois' | 'opt_case_immediate' | 'opt_clics_groupes' | 'opt_ligne_seule'
  | 'opt_calculs_a_part' | 'opt_animations_coupees' | 'opt_remplacants_frappe' | 'opt_colonnes_utiles'
  | 'opt_synchro_reprise'
  // Liste 8 : fiches, notes et documents (26 déc. 2026, BLOC 136)
  | 'opt_rib_cle' | 'opt_cin_connue' | 'opt_rib_tel_pris' | 'opt_nom_arabe' | 'opt_duplicata'
  | 'opt_recherche_tel_cnss' | 'opt_resume_changements' | 'opt_notes_sur_fiche' | 'opt_derniere_societe'
  | 'opt_lettre_rappel_cin' | 'opt_cnss_pris' | 'opt_recherche_remplacants' | 'opt_recherche_sites'
  | 'opt_mention_note' | 'opt_lettre_pieces' | 'opt_remplacant_deja_agent' | 'opt_candidat_connu'
  | 'opt_note_a_faire' | 'opt_note_diese' | 'opt_certificat_travail' | 'opt_attestation_travail'
  | 'opt_lettre_affectation' | 'opt_notes_grille' | 'opt_lettre_fin_contrat' | 'opt_attestation_conge'
  | 'opt_attestation_travail_ar' | 'opt_recherche_modeles' | 'opt_recherche_notes'

export const CLE_OPTIONS = ['options-programme'] as const

export function useOptions() {
  return useQuery({
    queryKey: CLE_OPTIONS,
    // Une option qu'on vient d'allumer doit se voir au prochain écran,
    // sans recharger la page : on relit souvent, c'est un petit objet.
    // RÉGLAGES LUS UNE FOIS (option, liste 7) : avec la synchro instantanée,
    // c'est elle qui prévient d'un changement (lib/synchro.ts) ; on ne relit plus.
    staleTime: (q) => {
      const o = q.state.data as Record<string, string> | undefined
      return o?.opt_reglages_une_fois === 'oui' && o?.opt_synchro_instantanee === 'oui' ? Infinity : 15_000
    },
    retry: false,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase.rpc('options_programme')
      if (error) return {}
      return (data ?? {}) as Record<string, string>
    },
  })
}

/** Vrai seulement si l'option est allumée. En doute : éteinte. */
export function useOption(cle: CleOption): boolean {
  const { data } = useOptions()
  return data?.[cle] === 'oui'
}

/** Une valeur réglée (la distance du pointage avec position). */
export function useValeurOption(cle: string, defaut: string): string {
  const { data } = useOptions()
  return data?.[cle] ?? defaut
}
