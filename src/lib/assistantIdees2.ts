/**
 * L'ASSISTANT — LES 210 IDÉES DE LA LISTE 2 (24 déc. 2026, BLOC 131).
 *
 * Liste : /mnt/project-files/pointage/idees-assistant-2.md (E à K, 121 à
 * 330). Même règle que les 119 premières (lib/assistantIdees.ts) : un
 * interrupteur par idée dans Paramètres de programme, administrateurs
 * seulement au début, aucune IA extérieure, et une action attend toujours
 * une confirmation.
 *
 * Ce fichier ne contient que des fonctions pures (essais :
 * supabase/tests/assistant-210.test.mjs). Les lectures et les actions
 * sont dans lib/assistantPlus2.ts, chargé avec le panneau.
 */
import { decaler, decouper, lireJour, lireLettre, moisDuMot, normaliser, reste, VIDES, type Lettre, type OptionsComprendre } from './assistant.ts'
import type { Idee, Plus } from './assistantIdees.ts'

const I = (n: number, cle: string, libelle: string, aide: string, existant?: string): Idee =>
  ({ n, cle: existant ?? `opt_asst_${cle}`, libelle, aide, existant })

export const IDEES2: Idee[] = [
  // ── Liste E ──
  I(121, 'demander_selection', 'Demander sur la sélection', 'Clic droit sur une case de la grille : « Demander à l’assistant » vérifie ce qui ne va pas ici.'),
  I(122, 'expliquer_clic_droit', 'Clic droit « Expliquer »', 'Clic droit sur un champ, un bouton ou un interrupteur : l’assistant dit à quoi il sert.'),
  I(123, 'meme_mois_an_passe', 'Même mois l’an dernier', '« Compare décembre avec décembre 2025 » : jours, absences, effectif côte à côte.'),
  I(124, 'rapport_client', 'Rapport de fin de mois rédigé', '« Rapport de fin de mois pour Souissi » : un texte court par site, prêt à envoyer au client.'),
  I(125, 'controle_bulletins', 'Contrôle avant impression des bulletins', '« Contrôle avant impression » : RIB, C.I.N. ou adresse manquants avant d’imprimer en lot.'),
  I(126, 'recherche_floue_agent', 'Recherche floue d’agent', '« L’agent de Souissi dont le nom commence par K ».'),
  I(127, 'calculatrice', 'Calculatrice', '« 22 agents × 2 800 » : le résultat tout de suite.'),
  I(128, 'dates_religieuses', 'Dates religieuses', '« Avant l’Aïd », « pendant le Ramadan » : compris comme des dates (calendrier hégirien de l’ordinateur).'),
  I(129, 'expliquer_interrupteur', 'Expliquer un interrupteur', '« À quoi sert l’interrupteur Corbeille ? » : son explication, dans Paramètres de programme.'),
  I(130, 'alertes_regroupees', 'Alertes regroupées', 'Plusieurs messages d’alerte au même moment : un seul message récapitulatif.'),
  I(131, 'ne_pas_deranger', 'Ne pas déranger', 'Pendant la saisie du pointage, l’assistant garde ses messages et les montre une fois la saisie finie.'),
  I(132, 'prevenir_fini', 'Prévenir quand c’est fini', '« Préviens-moi quand Souissi sera rempli » : un message quand toutes les cases du jour sont posées.'),
  I(133, 'checklist_perso', 'Checklist personnalisée', '« Ma checklist : … ; … » : vérifiée chaque jour, les points connus cochés tout seuls.'),
  I(134, 'questions_role', 'Questions proposées selon le rôle', 'Suggestions différentes pour un superviseur, la paie, les RH et l’administrateur.'),
  I(135, 'recherche_numero', 'Recherche par numéro', '« À qui est ce numéro 06… » : téléphone, C.I.N. ou CNSS.'),
  I(136, 'epingler', 'Épingler une réponse', 'Un bouton garde un tableau ou un chiffre de l’assistant en haut de l’accueil.'),
  I(137, 'recherche_conversations', 'Recherche dans les conversations du mois', 'Déjà fait : interrupteur « Assistant : historique » (« cherche … dans mes échanges »).', 'opt_asst_historique'),
  I(138, 'memoire_equipe', 'Mémoire d’équipe', '« Partage mes surnoms avec l’équipe » : les autres administrateurs les comprennent aussi.'),
  I(139, 'mode_debutant', 'Mode débutant', '« Mode débutant » : réponses plus guidées, avec les étapes et où cliquer.'),
  I(140, 'orthographe_noms', 'Orthographe des noms', '« Comment s’écrit Mohamed ? » et, sur la fiche, l’écriture la plus utilisée proposée.'),
  I(141, 'liste_client', 'Liste du client', '« Compare la liste du client avec Souissi » puis déposer la liste : qui manque, qui est en trop.'),
  I(142, 'comparer_agents', 'Comparer deux agents', '« Compare Karim et Nadia ce trimestre ».'),
  I(143, 'calendrier_agent', 'Calendrier d’un agent', '« Montre le mois de Karim » : un petit calendrier dans la conversation.'),
  I(144, 'pourquoi_net', 'Pourquoi le net a changé', '« Pourquoi le net de Karim a changé ? » : l’écart entre ses deux dernières lignes de paie.'),
  I(145, 'commandes_slash', 'Commandes « / »', '/absents, /paie, /cloture, /alertes… pour aller vite.'),
  I(146, 'montants_masques', 'Montants masqués dans l’assistant', 'Quand « masquer les montants » est actif, les montants de l’assistant sont floutés aussi.'),
  I(147, 'blocage_cloture', 'Blocage avant clôture', 'Avant de valider le mois, l’assistant bloque si un problème grave reste ; un administrateur peut forcer.'),
  I(148, 'accueil_heure', 'Accueil selon l’heure', '« Bonjour » le matin avec le point du jour, « Bonsoir » le soir avec ce qui reste à faire.'),
  I(149, 'annuler_plusieurs', 'Annuler plusieurs étapes', '« Annule encore », « annule les 2 dernières actions » : pas seulement la dernière.'),
  I(150, 'temps_gagne', 'Temps gagné', '« Temps gagné » : combien d’actions l’assistant a faites pour vous ce mois.'),
  // ── Liste F ──
  I(151, 'etape_suivante', 'Étape suivante', 'Après une réponse, un bouton propose la question suivante la plus utile.'),
  I(152, 'resume_fichier', 'Résumé d’un fichier déposé', 'Déposer un PDF (un contrat) : les dates importantes en sortent.'),
  I(153, 'rappels_fiche', 'Rappels sur une fiche', '« Rappelle-moi le 5 janvier de renouveler Karim » : le rappel paraît aussi sur sa fiche.'),
  I(154, 'site_oublie', 'Site oublié', '« Sites oubliés » : sites avec des agents et aucun pointage depuis 3 jours.'),
  I(155, 'agent_revient', 'Agent qui revient', '« Agents qui reviennent » : absents longtemps, à nouveau présents, à vérifier.'),
  I(156, 'controle_remplacants', 'Contrôle des remplaçants', '« Remplacements sans reçu » : journées du mois dont le reçu n’a pas été imprimé (enregistré à partir de cette version).'),
  I(157, 'documents_rh_imprimes', 'Questions sur les Documents RH', '« Quels documents RH ont été imprimés ce mois ? » (enregistrés à partir de cette version).'),
  I(158, 'controle_transferts', 'Contrôle des transferts', '« Contrôle des transferts » : agents sur deux sites ce mois, jours qui se chevauchent ou manquent.'),
  I(159, 'statut_mois', 'Statut du mois', '« Novembre est clôturé ? » : l’état, qui a validé et quand.'),
  I(160, 'trouver_reglage', 'Trouver un réglage', '« Où je change le plafond d’heures ? » : ouvre le bon écran.'),
  I(161, 'navigation_voix', 'Navigation à la voix', '« Ouvre la paie de Souissi » (tapé ou dicté) : la Paie filtrée sur ce site.'),
  I(162, 'apparence', 'Apparence de l’assistant', '« Assistant en bleu », « texte plus grand » : retenu pour vous.'),
  I(163, 'taille_memorisee', 'Taille de fenêtre mémorisée', 'L’assistant se rouvre comme vous l’avez laissé (grand, petit, flottant).'),
  I(164, 'tableaux_triables', 'Tableaux triables', 'Un clic sur une colonne trie le tableau ; un champ le filtre.'),
  I(165, 'export_conversation', 'Exporter la conversation du jour', '« Exporte la conversation en PDF ».'),
  I(166, 'jamais_absents', 'Jamais absents', '« Qui n’a eu aucune absence cette année ? »'),
  I(167, 'agents_remercier', 'Agents à remercier', '« Agents à remercier » : les plus fiables, et un mot de remerciement à copier.'),
  I(168, 'superviseur_du_jour', 'Superviseur du jour', '« Qui supervise Souissi aujourd’hui ? »'),
  I(169, 'contacts_rapides', 'Contacts rapides', '« Téléphone du superviseur d’Agdal », « numéro de Karim ».'),
  I(170, 'fin_sans_remplacant', 'Fin de contrat sans remplaçant', '« Fins de contrat sans remplaçant » : agents qui partent bientôt sans personne de prévu.'),
  I(171, 'resume_patron', 'Résumé pour le patron', '« Résumé pour le patron » : un paragraphe sur le mois, prêt à envoyer.'),
  I(172, 'plusieurs_societes', 'Questions sur plusieurs sociétés', '« Combien d’agents a SERCLEAN ? » (sociétés ouvertes à votre compte).'),
  I(173, 'changer_societe', 'Changer de société', '« Passe à la société SERCLEAN ».'),
  I(174, 'cloche_assistant', 'De la cloche à l’assistant', 'Dans la cloche, « Demander » sur une alerte : l’assistant explique et propose la correction.'),
  I(175, 'suivi_correction', 'Suivi d’une correction', 'Après une correction faite avec l’assistant, il revérifie le lendemain.'),
  I(176, 'remplacements_site', 'Remplacements par site', '« Remplacements par site ce mois ».'),
  I(177, 'apres_import', 'Après un import', '« Agents à compléter » : ajoutés ces 7 derniers jours avec une fiche incomplète.'),
  I(178, 'mode_test', 'Mode test', '« Essayer d’abord » sur une action : le résultat sur les totaux du mois, sans rien écrire.'),
  I(179, 'mes_questions', 'Mes questions passées', '« Mes questions passées » : à relancer d’un clic.'),
  I(180, 'heures_chargees', 'Heures chargées', '« Heures chargées » : quand l’équipe utilise le plus Pointage, et les heures calmes.'),
  // ── Liste G ──
  I(181, 'deux_questions', 'Deux questions à la fois', '« Absents aujourd’hui et fiches manquantes » : deux réponses.'),
  I(182, 'son_sa', 'Comprend « son » et « sa »', 'Une fiche ouverte : « son salaire ? » vise cet agent.'),
  I(183, 'serie_presence', 'Série de présence', '« Qui a travaillé le plus de jours d’affilée ? »'),
  I(184, 'raccourcis_periode', 'Raccourcis de période', '« Ce trimestre », « premier semestre », « depuis septembre ».'),
  I(185, 'reponses_arabe', 'Réponses en lettres arabes', 'Une question écrite en arabe : les mots connus de la réponse en arabe (les noms restent tels quels).'),
  I(186, 'nombres_darija', 'Nombres en darija', '« khmsin », « tlata d lyam » compris comme des nombres.'),
  I(187, 'ce_qu_il_a_appris', 'Ce qu’il a appris', '« Ce que tu as appris » : surnoms et raccourcis, modifiables par un administrateur.'),
  I(188, 'capacites', '« Qu’est-ce que tu sais faire ? »', 'Le catalogue de ce qu’il sait faire, par module.'),
  I(189, 'exemples_page', 'Exemples de questions sur chaque page', 'Les suggestions changent selon l’écran ouvert.'),
  I(190, 'pourquoi_refus', 'Pourquoi il refuse', 'Une action refusée : il dit pourquoi (droits, mois clôturé, site tenu) et qui peut débloquer.'),
  I(191, 'accord_deux_admins', 'Accord d’un deuxième admin', 'Une grosse action (50 cases ou plus) peut attendre l’accord d’un autre administrateur.'),
  I(192, 'actions_futur', 'Actions dans le futur', '« Mets Karim en congé du 2 au 10 » : les cases à l’avance, avec confirmation.'),
  I(193, 'deplacer_annexe', 'Déplacer toute une annexe', '« Déplace tous les agents de l’annexe A vers B » : une confirmation.'),
  I(194, 'combler_trous', 'Combler les trous', '« Comble les trous de Souissi » : les jours vides selon l’habitude de chaque agent, avec confirmation.'),
  I(195, 'rythme_semaine', 'Rythme de la semaine', '« Karim travaille du lundi au vendredi » : appliqué aux cases vides du mois après aperçu.'),
  I(196, 'photos_manquantes', 'Photos manquantes', 'Déjà fait : interrupteur « Assistant 42 : Documents manquants » (« agents sans photo »).', 'opt_asst_documents_manquants'),
  I(197, 'fiche_complete', 'Fiche complète', '« Fiches complètes » : un score par agent ; « la fiche de Karim est complète ? ».'),
  I(198, 'carte_site', 'Carte du site', '« Parle-moi de Souissi » : agents, superviseur, absences, marché.'),
  I(199, 'carte_societe', 'Carte de la société', '« Parle-moi de SERCLEAN » : sites, agents, effectif.'),
  I(200, 'pas_de_repos', 'Pas de repos', '« Agents sans repos » : aucun jour R depuis 7 jours.'),
  I(201, 'nouveaux_mois', 'Nouveaux du mois', '« Nouveaux du mois ».'),
  I(202, 'departs_mois', 'Départs du mois', '« Départs du mois ».'),
  I(203, 'effectif_annee', 'Effectif sur l’année', '« Effectif sur l’année » : le nombre d’agents mois par mois, en graphique.'),
  I(204, 'file_hors_ligne', 'File d’attente hors connexion', 'Une action confirmée sans connexion attend, et part au retour après une nouvelle confirmation.'),
  I(205, 'clavier_reponses', 'Clavier dans les réponses', 'Flèches et Entrée pour utiliser les boutons d’une réponse.'),
  I(206, 'question_rapide', 'Question rapide', 'Ctrl + Maj + Espace : une petite barre pour poser une question sans ouvrir la fenêtre.'),
  I(207, 'reponses_bulle', 'Réponses en bulle', 'Les réponses courtes s’affichent dans une petite bulle, sans ouvrir la conversation.'),
  I(208, 'astuce_jour', 'Astuce du jour', 'Une astuce Pointage chaque matin.'),
  I(209, 'donnees_masquees', 'Données privées masquées', 'Téléphone et C.I.N. masqués dans les réponses, sauf si on les demande.'),
  I(210, 'faq_maison', 'FAQ maison', '« FAQ : question ? réponse » : l’assistant répond ensuite avec la réponse de l’équipe.'),
  // ── Liste H ──
  I(211, 'expliquer_total', 'Expliquer un total', 'Un clic sur un chiffre ou un total montre comment il a été compté.'),
  I(212, 'reponses_direct', 'Réponses en direct', 'Le dernier tableau se met à jour tout seul quand les données changent.'),
  I(213, 'surveiller_agent', 'Surveiller un agent', '« Surveille Karim » : un message à chaque changement de son pointage.'),
  I(214, 'sites_superviseur', 'Comparer les sites d’un superviseur', '« Compare les sites du superviseur Hassan ».'),
  I(215, 'plus_remplaces', 'Agents les plus remplacés', '« Agents les plus remplacés ce mois ».'),
  I(216, 'absences_jour_semaine', 'Absences par jour de la semaine', '« Quel jour a le plus d’absences à Souissi ? »'),
  I(217, 'avancement_jour', 'Avancement du jour', '« Combien de cases restent à remplir aujourd’hui ? » avec une barre.'),
  I(218, 'avancement_superviseurs', 'Avancement par superviseur', '« Avancement par superviseur » : où en est chacun dans le pointage du jour.'),
  I(219, 'accueil_nouveau', 'Accueil d’un nouvel utilisateur', 'À la première ouverture : un mot d’accueil et la visite guidée.'),
  I(220, 'aide_compte', 'Aide sur le compte', '« Comment changer mon mot de passe ? » : les étapes.'),
  I(221, 'qui_peut', 'Qui peut faire quoi', '« Qui peut valider la paie ? » d’après les rôles.'),
  I(222, 'changements_reglages', 'Changements de réglages', '« Qui a changé un interrupteur cette semaine ? »'),
  I(223, 'signaler_bug', 'Signaler un bug', '« Signale un bug : … » : enregistré dans la liste des bugs de l’administrateur.'),
  I(224, 'capture_bug', 'Capture avec le bug', 'Le signalement peut emporter une image de l’écran.'),
  I(225, 'qui_travaille_ferie', 'Qui travaille un jour férié', '« Qui travaille le 1er janvier ? »'),
  I(226, 'feries_du_mois', 'Liste des jours fériés', '« Fériés du mois et qui travaille » : agents prévus sur chaque férié.'),
  I(227, 'totaux_societes', 'Totaux toutes sociétés', '« Total des agents de toutes les sociétés ».'),
  I(228, 'export_phrase', 'Export en une phrase', '« Exporte les agents de Souissi avec leur téléphone en Excel ».'),
  I(229, 'feuille_vierge', 'Imprimer une feuille vierge', '« Imprime la feuille de présence de demain pour Agdal » : avec les noms.'),
  I(230, 'telephones_double', 'Téléphones en double', '« Téléphones en double ».'),
  I(231, 'formats_faux', 'Formats faux', '« RIB ou CNSS faux » : mauvaise longueur.'),
  I(232, 'proche_retraite', 'Proche de la retraite', '« Proches de la retraite » : 63 ans ou plus (retraite à 65 ans).'),
  I(233, 'moins_18', 'Moins de 18 ans', '« Agents mineurs » : date de naissance de moins de 18 ans.'),
  I(234, 'minuteur_annulation', 'Minuteur d’annulation', 'Après une action : « Annuler (30 s) ».'),
  I(235, 'taper_oui', 'Taper pour confirmer', 'Une action dangereuse (50 cases ou plus, déplacement d’annexe) demande de taper « OUI ».'),
  I(236, 'rapport_sauvegarde', 'Rapport de sauvegarde', '« La sauvegarde a marché ? » : la dernière sauvegarde Excel faite sur ce poste.'),
  I(237, 'installer_pc', 'Installer sur un nouveau PC', '« Comment installer Pointage sur un nouvel ordinateur ? » avec l’installateur.'),
  I(238, 'envoyer_ecran', 'Envoyer un écran', '« Envoie cet écran à Hasnae » : un bouton l’ouvre chez elle.'),
  I(239, 'bilan_vendredi', 'Bilan du vendredi', 'Le vendredi après 14 h : un court résumé de la semaine.'),
  I(240, 'papier_imprime', 'Papier imprimé', '« Contrat 2026-012 », « matricule 245 » : ouvre l’enregistrement.'),
  // ── Liste I ──
  I(241, 'dictee_darija', 'Dictée en darija', 'Le micro peut écouter en darija (si l’ordinateur reconnaît cette langue).'),
  I(242, 'variantes_noms', 'Variantes de noms', 'Mohamed, Mohammed et Mohamad reconnus comme le même nom.'),
  I(243, 'histoire_journee', 'L’histoire d’une journée', '« Que s’est-il passé le 15 ? » : le résumé complet de ce jour.'),
  I(244, 'noms_identiques', 'Noms identiques', 'Deux agents du même nom : leurs photos sont montrées pour choisir.'),
  I(245, 'agents_suivis', 'Mes agents suivis', '« Mes agents suivis » : votre liste, avec leur case du jour.'),
  I(246, 'a_appeler', 'Personnes à appeler aujourd’hui', '« Personnes à appeler » : absents sans motif aujourd’hui, avec leur téléphone.'),
  I(247, 'note_appel', 'Note après un appel', '« Karim malade, revient lundi » : enregistré sur sa fiche comme motif d’absence.'),
  I(248, 'date_retour', 'Date de retour prévue', 'Suit la date de retour notée et prévient si l’agent ne revient pas.'),
  I(249, 'certificat', 'Certificat reçu', '« Le certificat de Karim est arrivé ? », « malades sans certificat ».'),
  I(250, 'autres_echeances', 'Autres documents qui expirent', '« Le permis de Karim expire le 3 mars » : suivi avec les C.I.N.'),
  I(251, 'contact_client', 'Contact du client', '« Contact client de Souissi » (et « le contact client de Souissi est … »).'),
  I(252, 'adresse_site', 'Adresse du site', '« Adresse du site Agdal » avec un lien vers la carte.'),
  I(253, 'message_site', 'Message à tout un site', '« Message pour les agents de Souissi : … » : à copier, avec leurs numéros.'),
  I(254, 'resume_arabe', 'Résumés en arabe à imprimer', '« Résumé en arabe de Souissi » : une page en arabe à imprimer.'),
  I(255, 'rapport_hebdo', 'Rapport hebdomadaire à imprimer', '« Rapport de la semaine » prêt à imprimer.'),
  I(256, 'alertes_perso', 'Alertes personnelles', '« Préviens-moi si Souissi a plus de 3 absents ».'),
  I(257, 'seuils_site', 'Seuils par site', '« Seuil de Souissi : 3 » : chaque site a son seuil d’alerte.'),
  I(258, 'simulation_transfert', 'Simulation de transfert', '« Et si je déplace Karim à Agdal ? » : l’effectif des deux sites avant et après.'),
  I(259, 'manques_semaine', 'Manques de la semaine prochaine', '« Manques de la semaine prochaine » : sites touchés par les congés.'),
  I(260, 'agent_mois_mois', 'Agent mois par mois', '« Karim ce mois et le mois dernier ».'),
  I(261, 'correction_rapide', 'Correction rapide', '« Non, Karim était présent » : corrige la case que l’assistant vient de changer.'),
  I(262, 'coller_liste', 'Coller une liste de noms', 'Une liste de noms collée : la situation de chaque personne.'),
  I(263, 'format_whatsapp', 'Format WhatsApp', 'Un bouton copie la réponse déjà mise en forme pour WhatsApp.'),
  I(264, 'revenir_agent', 'Revenir au dernier agent', '« Reviens à Karim » : rouvre la fiche qu’on vient de quitter.'),
  I(265, 'agents_recents', 'Agents récents', 'Les agents consultés récemment, en un clic.'),
  I(266, 'heure_donnees', 'Heure des données', 'Chaque réponse dit quand les chiffres ont été lus (« données de 10h42 »).'),
  I(267, 'vide_explique', 'Résultat vide expliqué', 'Rien trouvé : il dit pourquoi et propose une question plus large.'),
  I(268, 'noms_saisie', 'Noms proposés pendant la saisie', 'Les noms de sites, sociétés et agents se complètent dans la question.'),
  I(269, 'grand_texte', 'Grand texte', '« Grand texte » : lettres plus grandes dans l’assistant.'),
  I(270, 'raccourci_telephone', 'Raccourci sur le téléphone', 'Une icône « Assistant » sur l’écran d’accueil du téléphone (appli installée).'),
  // ── Liste J ──
  I(271, 'carte_superviseur', 'Carte du superviseur', '« Parle-moi du superviseur Hassan » : ses sites et ses fiches en retard.'),
  I(272, 'fiches_incompletes', 'Fiches superviseurs incomplètes', '« Fiches incomplètes aujourd’hui » : fiches du jour où il manque des agents.'),
  I(273, 'deux_mois_site', 'Deux mois d’un site', '« Compare novembre et décembre à Souissi » en tableau.'),
  I(274, 'remplacants_demain', 'Remplaçants de demain', '« Remplaçants de demain » : d’après les congés et absences connus.'),
  I(275, 'agents_disponibles', 'Agents disponibles', '« Agents disponibles » : agents sans site proposés pour les sites qui manquent.'),
  I(276, 'lettre_inconnue', 'Lettre inconnue', '« Que veut dire la lettre K ? » : la lettre n’existe pas, voici la plus proche.'),
  I(277, 'saisie_bizarre', 'Saisie bizarre', '« Saisies bizarres » : cases inhabituelles pour l’agent.'),
  I(278, 'remplir_colonne', 'Remplir une colonne', '« Tout le monde présent le 24 à Agdal », avec confirmation.'),
  I(279, 'copier_rythme', 'Copier un agent sur un autre', '« Copie le rythme de Karim sur Nadia » : les jours vides de Nadia reprennent ceux de Karim.'),
  I(280, 'anciennete', 'Ancienneté', '« Qui a plus de 5 ans dans la société ? »'),
  I(281, 'sans_cnss', 'Sans numéro CNSS', '« Agents sans CNSS ».'),
  I(282, 'par_quartier', 'Par quartier', '« Agents par ville » ou « par quartier ».'),
  I(283, 'transferts_mois', 'Transferts du mois', '« Transferts du mois ».'),
  I(284, 'transferts_repetes', 'Transferts répétés', '« Transferts répétés » : déplacés plusieurs fois en 60 jours.'),
  I(285, 'rotation_site', 'Rotation par site', '« Rotation par site » : arrivées et départs sur 3 mois.'),
  I(286, 'nouveau_sans_site', 'Nouvel agent sans site', 'Un nouvel agent sans site après 2 jours est signalé.'),
  I(287, 'rappel_cloture', 'Rappel de clôture', '3 jours avant la fin du mois : la liste de ce qui reste à faire.'),
  I(288, 'mode_sombre', 'Mode sombre', '« Mode sombre » : l’assistant en couleurs sombres.'),
  I(289, 'fenetre_flottante', 'Petite fenêtre flottante', '« Petite fenêtre » : l’assistant en petit, déplaçable.'),
  I(290, 'reponse_image', 'Réponse en image', 'Un bouton enregistre la réponse en image.'),
  I(291, 'etapes_cocher', 'Étapes à cocher', 'Les réponses pas à pas se cochent au fur et à mesure.'),
  I(292, 'erreurs_expliquees', 'Messages d’erreur expliqués', '« Que veut dire l’erreur … » : en mots simples, avec quoi faire.'),
  I(293, 'ca_a_enregistre', '« Ça a enregistré ? »', 'Vérifie que votre dernière modification est bien enregistrée.'),
  I(294, 'utilisateurs_inactifs', 'Utilisateurs inactifs', '« Utilisateurs inactifs » : pas de connexion depuis 30 jours.'),
  I(295, 'comptes_desactiver', 'Comptes à désactiver', '« Comptes à désactiver » : comptes encore actifs de personnes parties ou absentes depuis 60 jours.'),
  I(296, 'note_vocale', 'Note vocale sur une fiche', 'Un court message audio enregistré sur la fiche d’un agent.'),
  I(297, 'traduction', 'Traduction français ⇄ arabe', '« Traduis en arabe : … » : les mots et phrases que Pointage connaît (pas un traducteur général).'),
  I(298, 'montant_lettres', 'Montant en lettres', '« Écris 2 345,50 en lettres ».'),
  I(299, 'glossaire_rh', 'Glossaire RH', '« C’est quoi l’AMO ? » : CNSS, AMO, SMIG et les autres termes.'),
  I(300, 'question_hier', 'Question d’hier', '« Refais la question d’hier ».'),
  // ── Liste K ──
  I(301, 'qui_a_remplace', 'Qui a remplacé qui', '« Qui a remplacé Nadia ce mois ? »'),
  I(302, 'jours_remplacement', 'Jours de remplacement', '« Jours de remplacement par remplaçant ».'),
  I(303, 'documents_a_rendre', 'Documents à rendre', '« Documents à rendre » : contrats signés et documents RH pas revenus.'),
  I(304, 'contrats_non_signes', 'Contrats non signés', '« Contrats non signés » : sans pièce signée déposée.'),
  I(305, 'documents_rh_attente', 'Documents RH en attente', '« Documents RH en attente » : imprimés et pas revenus (enregistrés à partir de cette version).'),
  I(306, 'telephones_invalides', 'Téléphones invalides', '« Téléphones invalides » : pas au format marocain.'),
  I(307, 'rib_double', 'RIB en double', '« RIB en double ».'),
  I(308, 'age_moyen', 'Âge moyen par site', '« Âge moyen par site ».'),
  I(309, 'repartition_poste', 'Répartition par poste', '« Répartition par poste » : qualifications par site.'),
  I(310, 'postes_vacants', 'Postes vacants', '« Postes vacants » : places prévues au marché sans agent (« Souissi a 12 places » pour les noter).'),
  I(311, 'site_termine', 'Site terminé', '« Sites terminés » : agents encore sur un site dont le marché est fini.'),
  I(312, 'nouveau_marche', 'Nouveau marché', '« Nouveau site Hay Riad avec 10 agents » : le site préparé après confirmation.'),
  I(313, 'fin_marche_guide', 'Fin d’un marché', '« Fin du marché de Souissi » : le guide pas à pas.'),
  I(314, 'releve_presence', 'Relevé de présence', '« Relevé de présence de Karim du 1 au 15 » : à imprimer.'),
  I(315, 'historique_fiche', 'Historique d’une fiche', '« Historique de la fiche de Karim » : qui a changé le RIB, le téléphone ou l’adresse.'),
  I(316, 'alerte_rib', 'Alerte changement de RIB', 'Un message dès qu’un RIB est modifié.'),
  I(317, 'controle_virement', 'Contrôle avant virement', '« Contrôle avant virement » : RIB modifiés depuis 60 jours.'),
  I(318, 'recherche_matricule', 'Recherche par matricule', '« Agent matricule 245 ».'),
  I(319, 'memos', 'Mémos épinglés', '« Mémo : … » : affiché en haut de l’assistant pour toute l’équipe.'),
  I(320, 'etat_couleur', 'État du site en couleur', '« État des sites » : vert, orange ou rouge aujourd’hui.'),
  I(321, 'pourquoi_couleur', 'Pourquoi cette couleur', '« Pourquoi Souissi est orange ? »'),
  I(322, 'conseils_absences', 'Conseils sur les absences', '« Comment réduire les absences à Souissi ? » d’après les tendances.'),
  I(323, 'comparer_superviseurs', 'Comparer les superviseurs', '« Compare les superviseurs » : fiches à l’heure, absences, trous.'),
  I(324, 'corrections_cloture', 'Corrections après clôture', '« Corrections après clôture » : changements faits après la validation du mois.'),
  I(325, 'qui_touche_mois', 'Qui a touché un mois validé', '« Qui a touché novembre ? » : nom, date et case.'),
  I(326, 'admin_conge', 'Admin en congé', '« Transfère mes alertes à Hasnae jusqu’au 5 ».'),
  I(327, 'delegation', 'Délégation', '« Donne mes droits d’assistant à Hasnae jusqu’au 10 ».'),
  I(328, 'conge_phrase', 'Congé en une phrase', '« Congé annuel pour Karim du 2 au 15 », avec confirmation.'),
  I(329, 'conflit_conge_presence', 'Congé et présence en conflit', '« Conflits congé présence » : agent en congé marqué présent.'),
  I(330, 'calendrier_conges', 'Calendrier des congés à imprimer', '« Calendrier des congés » : le mois sur une page.'),
]

/** Les interrupteurs neufs (sans ceux des idées déjà faites). */
export const CLES_NEUVES2 = IDEES2.filter((i) => !i.existant).map((i) => i.cle)

/** Les idées 121 à 330 allumées, d'après les options lues. */
export function ideesActives2(options: Record<string, string> | undefined): Set<number> {
  return new Set(IDEES2.filter((i) => options?.[i.cle] === 'oui').map((i) => i.n))
}

/* ═══════ L'INTENTION ═══════ */

export interface Plus2 extends Omit<Plus, 'genre'> {
  genre: 'plus2'
  agent2?: string
  annee2?: number
  mois2?: number
  liste?: string[]
  libelle?: string
}

/* ═══════ 127 — LA CALCULATRICE ═══════ */

/** « 22 agents × 2 800 », « 15% de 3200 », « (3+4)*2 ». Null : ce n'est pas un calcul. */
export function calculer(texte: string): number | null {
  let t = texte.toLowerCase().replace(/^(calcule|combien font|combien fait|ch7al|chhal)\s*:?\s*/i, '')
  // « 15 % de 3200 »
  const pc = /^\s*(\d+(?:[.,]\d+)?)\s*%\s*(?:de|du|of)\s*([\d\s.,]+)\s*$/.exec(t)
  if (pc) return arrondir((Number(pc[1].replace(',', '.')) / 100) * nombreLu(pc[2]))
  t = t.replace(/\b[a-zéèêàçù]{2,}\b/g, ' ')                         // « agents », « dh » : retirés
    .replace(/(\d)\s+(?=\d{3}\b)/g, '$1')                             // « 2 800 » → 2800
    .replace(/(\d),(\d)/g, '$1.$2').replace(/[×x]/g, '*').replace(/÷/g, '/')
    .replace(/\s+/g, '')
  if (!/^[\d.+\-*/()]+$/.test(t) || !/\d[+\-*/]+[\d(]/.test(t)) return null
  try {
    const v = evaluer(t)
    return Number.isFinite(v) ? arrondir(v) : null
  } catch { return null }
}
const arrondir = (v: number) => Math.round(v * 100) / 100
const nombreLu = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'))

/** Un petit lecteur d'expressions : + - * / et parenthèses, sans eval. */
function evaluer(s: string): number {
  let k = 0
  const somme = (): number => {
    let v = produit()
    while (s[k] === '+' || s[k] === '-') { const o = s[k++]; const w = produit(); v = o === '+' ? v + w : v - w }
    return v
  }
  const produit = (): number => {
    let v = facteur()
    while (s[k] === '*' || s[k] === '/') { const o = s[k++]; const w = facteur(); v = o === '*' ? v * w : v / w }
    return v
  }
  const facteur = (): number => {
    if (s[k] === '-') { k++; return -facteur() }
    if (s[k] === '(') { k++; const v = somme(); if (s[k++] !== ')') throw new Error('('); return v }
    const m = /^\d+(?:\.\d+)?/.exec(s.slice(k))
    if (!m) throw new Error('nombre')
    k += m[0].length
    return Number(m[0])
  }
  const v = somme()
  if (k !== s.length) throw new Error('fin')
  return v
}

/* ═══════ 186 — LES NOMBRES EN DARIJA ═══════ */

const DARIJA_NOMBRES: Record<string, number> = {
  wahed: 1, wa7ed: 1, wahd: 1, jouj: 2, jooj: 2, zouj: 2, tlata: 3, tlate: 3, rb3a: 4, rebaa: 4, arba3a: 4, rba3: 4,
  khamsa: 5, khmsa: 5, setta: 6, sta: 6, sb3a: 7, seba: 7, tmnya: 8, tmanya: 8, ts3od: 9, tes3ood: 9, tsa3od: 9,
  '3achra': 10, achra: 10, 'l3achra': 10, '3chrin': 20, achrin: 20, 'tlatin': 30, tlatine: 30, 'rb3in': 40, rebain: 40,
  khmsin: 50, khamsin: 50, 'stin': 60, settin: 60, 'sb3in': 70, sebain: 70, tmanin: 80, 'ts3in': 90, miya: 100, mya: 100, alf: 1000,
}

/** « tlata d lyam » → « 3 jours » ; « khmsin » → « 50 ». */
export function nombresDarija(texte: string): string {
  return texte
    .replace(/\b(\S+)\s+(?:d|dyal)\s+(?:lyam|liyam|ayam)\b/gi, (m, n) => DARIJA_NOMBRES[n.toLowerCase()] != null ? `${DARIJA_NOMBRES[n.toLowerCase()]} jours` : m)
    // Un nombre seulement devant une unité, ou après « plus de » : « chhal mn wa7ed » reste « combien ».
    .replace(/\b([\p{L}\d]+)(?=\s+(?:jours|ans|3am|mois|chhor|agents?|3ommal|dh|dirhams?|derham|absents?|ghaybin|places?|nhar|sa3a|sa3at|heures?|semaines?|simana)\b)/giu,
      (m) => DARIJA_NOMBRES[m.toLowerCase()] != null && !/^\d+$/.test(m) ? String(DARIJA_NOMBRES[m.toLowerCase()]) : m)
    .replace(/\b(plus de|moins de|ktar mn|kter mn|9el mn|qel mn)\s+([\p{L}\d]+)/giu,
      (m, x, n) => DARIJA_NOMBRES[n.toLowerCase()] != null ? `${x} ${DARIJA_NOMBRES[n.toLowerCase()]}` : m)
    .replace(/^\s*([\p{L}\d]+)\s*$/u, (m) => DARIJA_NOMBRES[m.trim().toLowerCase()] != null ? String(DARIJA_NOMBRES[m.trim().toLowerCase()]) : m)
}

/* ═══════ 184 — LES RACCOURCIS DE PÉRIODE ═══════ */

const p2 = (n: number) => String(n).padStart(2, '0')
const finDuMois = (a: number, m: number) => `${a}-${p2(m)}-${p2(new Date(Date.UTC(a, m, 0)).getUTCDate())}`

export interface Periode { du: string; au: string; libelle: string }

/** « ce trimestre », « premier semestre », « depuis septembre », « cette année », « la semaine dernière ». */
export function periodeNommee(texte: string, jour: string): Periode | null {
  const t = ` ${normaliser(texte)} `
  const [a, m] = jour.split('-').map(Number)
  const trimestre = (q: number, an: number): Periode => ({ du: `${an}-${p2(q * 3 - 2)}-01`, au: finDuMois(an, q * 3), libelle: `${q === 1 ? '1er' : `${q}e`} trimestre ${an}` })
  if (/ (ce|cet) trimestre /.test(t)) return trimestre(Math.ceil(m / 3), a)
  if (/ trimestre (dernier|passe|precedent) | dernier trimestre /.test(t)) {
    const q = Math.ceil(m / 3) - 1
    return q >= 1 ? trimestre(q, a) : trimestre(4, a - 1)
  }
  const qn = / (premier|1er|deuxieme|2e|troisieme|3e|quatrieme|4e) trimestre /.exec(t)
  if (qn) return trimestre({ premier: 1, '1er': 1, deuxieme: 2, '2e': 2, troisieme: 3, '3e': 3, quatrieme: 4, '4e': 4 }[qn[1]]!, a)
  if (/ (premier|1er) semestre /.test(t)) return { du: `${a}-01-01`, au: `${a}-06-30`, libelle: `1er semestre ${a}` }
  if (/ (deuxieme|second|2e) semestre /.test(t)) return { du: `${a}-07-01`, au: `${a}-12-31`, libelle: `2e semestre ${a}` }
  if (/ (ce|cet) semestre /.test(t)) return m <= 6 ? { du: `${a}-01-01`, au: `${a}-06-30`, libelle: `1er semestre ${a}` } : { du: `${a}-07-01`, au: `${a}-12-31`, libelle: `2e semestre ${a}` }
  if (/ (cette annee|l annee|depuis janvier|had l3am|hadi l3am) /.test(t)) return { du: `${a}-01-01`, au: jour, libelle: `depuis le 1er janvier ${a}` }
  if (/ (l annee derniere|l an dernier|l an passe|3am lowel) /.test(t)) return { du: `${a - 1}-01-01`, au: `${a - 1}-12-31`, libelle: `${a - 1}` }
  const depuis = / depuis (?:le mois de |le )?([a-z]+) /.exec(t)
  if (depuis) {
    const mm = moisDuMot(depuis[1])
    if (mm) {
      const an = mm > m ? a - 1 : a
      return { du: `${an}-${p2(mm)}-01`, au: jour, libelle: `depuis ${depuis[1]} ${an}` }
    }
  }
  if (/ (cette semaine|had simana|had semaine) /.test(t)) {
    const d = (new Date(Date.UTC(a, m - 1, Number(jour.slice(8)))).getUTCDay() + 6) % 7
    return { du: decaler(jour, -d), au: decaler(jour, 6 - d), libelle: 'cette semaine' }
  }
  if (/ (semaine derniere|semaine passee|simana li fatet) /.test(t)) {
    const d = (new Date(Date.UTC(a, m - 1, Number(jour.slice(8)))).getUTCDay() + 6) % 7
    return { du: decaler(jour, -d - 7), au: decaler(jour, -d - 1), libelle: 'la semaine dernière' }
  }
  if (/ (semaine prochaine|simana jaya) /.test(t)) {
    const d = (new Date(Date.UTC(a, m - 1, Number(jour.slice(8)))).getUTCDay() + 6) % 7
    return { du: decaler(jour, 7 - d), au: decaler(jour, 13 - d), libelle: 'la semaine prochaine' }
  }
  if (/ (mois dernier|mois passe|chhar li fat) /.test(t)) {
    const [aa, mm] = m === 1 ? [a - 1, 12] : [a, m - 1]
    return { du: `${aa}-${p2(mm)}-01`, au: finDuMois(aa, mm), libelle: 'le mois dernier' }
  }
  return null
}

/** Un intervalle écrit : « du 2 au 10 [janvier] », « du 02/01 au 10/01 », « entre le 5 et le 15 ». */
export function lireIntervalle(texte: string, jour: string): { du: string; au: string } | null {
  const t = normaliser(texte).replace(/\b1er\b/g, '1')
  const [a, m] = jour.split('-').map(Number)
  const r = /(?:du|de|entre le|entre|mn|men)\s+(\d{1,2})(?:\s*\/\s*(\d{1,2}))?(?:\s+([a-z]+))?\s+(?:au|a|jusqu au|et le|et|l|hta)\s+(\d{1,2})(?:\s*\/\s*(\d{1,2}))?(?:\s+([a-z]+))?/.exec(t)
  if (!r) return null
  const m2 = r[5] ? Number(r[5]) : (r[6] && moisDuMot(r[6])) || (r[3] && moisDuMot(r[3])) || m
  const m1 = r[2] ? Number(r[2]) : (r[3] && moisDuMot(r[3])) || m2
  const an1 = m1 < m - 6 ? a + 1 : a
  const an2 = m2 < m1 ? an1 + 1 : an1
  const du = `${an1}-${p2(m1)}-${p2(Number(r[1]))}`
  const au = `${an2}-${p2(m2)}-${p2(Number(r[4]))}`
  if (!dateOk(du) || !dateOk(au) || au < du) return null
  return { du, au }
}
const dateOk = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso }

/* ═══════ 128 — LES DATES RELIGIEUSES ═══════ */

/** Le mois et le jour hégiriens d'une date (calendrier Umm al-Qura de l'ordinateur). */
function hegire(iso: string): { m: number; j: number } | null {
  try {
    const f = new Intl.DateTimeFormat('fr-u-ca-islamic-umalqura', { month: 'numeric', day: 'numeric', timeZone: 'UTC' })
    const parts = f.formatToParts(new Date(`${iso}T12:00:00Z`))
    const m = Number(parts.find((p) => p.type === 'month')?.value)
    const j = Number(parts.find((p) => p.type === 'day')?.value)
    return m && j ? { m, j } : null
  } catch { return null }
}

/** Ramadan, Aïd al-Fitr et Aïd al-Adha les plus proches de `jour` (à venir, ou en cours). */
export function datesReligieuses(jour: string): { ramadan: { du: string; au: string }; fitr: string; adha: string } | null {
  if (!hegire(jour)) return null
  let ramadanDu: string | null = null, ramadanAu: string | null = null, fitr: string | null = null, adha: string | null = null
  // On cherche à partir de 40 jours avant : un Ramadan en cours est trouvé.
  for (let k = -40; k < 400 && !(fitr && adha && ramadanDu); k++) {
    const d = decaler(jour, k)
    const h = hegire(d)!
    if (h.m === 9 && h.j === 1 && !ramadanDu) ramadanDu = d
    if (h.m === 10 && h.j === 1 && ramadanDu && !fitr) { fitr = d; ramadanAu = decaler(d, -1) }
    if (h.m === 12 && h.j === 10 && !adha && decaler(d, 1) >= jour) adha = d
  }
  if (!ramadanDu || !ramadanAu || !fitr || !adha) return null
  if (ramadanAu < jour) return datesReligieuses(decaler(fitr, 1)) && { ...datesReligieuses(decaler(fitr, 1))!, adha }
  return { ramadan: { du: ramadanDu, au: ramadanAu }, fitr, adha }
}

const jjmm = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

/** « pendant le Ramadan » → « entre le 18/02/2027 et le 19/03/2027 » ; « avant l'Aïd » → « le 19/03/2027 ». */
export function reecrireReligieux(texte: string, jour: string): string {
  if (!/ramadan|rmdan|ramadane|a[iï]d|l3id|3id|عيد|رمضان/i.test(texte)) return texte
  const d = datesReligieuses(jour)
  if (!d) return texte
  const aid = (s: string) => /kbir|kebir|adha|mouton|sacrifice|الأضحى|الكبير/i.test(s) ? d.adha : d.fitr
  return texte
    .replace(/(pendant|durant|en|f|fi|au cours du)\s+(le\s+)?(mois\s+de\s+)?(ramadan|ramadane|rmdan|رمضان)/gi, () => `entre le ${jjmm(d.ramadan.du)} et le ${jjmm(d.ramadan.au)}`)
    .replace(/(avant|9bel|qbel|قبل)\s+(l['’ ]?\s*)?(a[iï]d|3id|l3id|عيد)(\s+(el\s+)?(kbir|kebir|adha|fitr|sghir|seghir|الأضحى|الفطر))?/gi,
      (_m, ...g) => `le ${jjmm(decaler(aid(String(g[5] ?? '')), -1))}`)
    .replace(/(apres|mn b3d|ba3d|بعد)\s+(l['’ ]?\s*)?(a[iï]d|3id|l3id|عيد)(\s+(el\s+)?(kbir|kebir|adha|fitr|sghir|seghir|الأضحى|الفطر))?/gi,
      (_m, ...g) => `le ${jjmm(decaler(aid(String(g[5] ?? '')), 2))}`)
}

/* ═══════ 242 — LES VARIANTES DE NOMS ═══════ */

const VARIANTES: string[][] = [
  ['mohamed', 'mohammed', 'mohamad', 'mohammad', 'muhammad', 'mohamd', 'mhamed', 'mouhamed', 'muhamed', 'mohemed'],
  ['ahmed', 'ahmad', 'ahmmed'], ['youssef', 'yousef', 'youssouf', 'yusuf', 'youcef', 'yousuf'],
  ['fatima', 'fatema', 'fatna', 'fadma'], ['khadija', 'khadidja', 'khadeeja', 'khaddouj'], ['aicha', 'aisha', 'aycha', 'aiche'],
  ['hassan', 'hasan'], ['hussein', 'houssine', 'hussain', 'houcine', 'hocine', 'husain'], ['karim', 'kareem', 'krim'],
  ['said', 'saeed', 'saaid'], ['rachid', 'rashid', 'rachide'], ['mustapha', 'mustafa', 'moustapha', 'mostafa'],
  ['abdelkarim', 'abdelkrim', 'abdel karim'], ['abderrahim', 'abderahim', 'abderrahime'], ['abdellah', 'abdallah', 'abdellatif-x'],
  ['abdelaziz', 'abdelaziz', 'abdelaaziz'], ['brahim', 'ibrahim', 'ebrahim'], ['ismail', 'smail', 'ismael'],
  ['zineb', 'zaynab', 'zainab', 'zeinab'], ['meryem', 'maryam', 'mariam', 'meriem', 'mariem'], ['nadia', 'nadya'],
  ['hamid', 'hamide'], ['omar', 'omer', 'umar'], ['othmane', 'otmane', 'othman', 'outhmane', 'osman'],
  ['khalid', 'khaled'], ['jamal', 'jamel'], ['hicham', 'hisham', 'hichame'], ['driss', 'idriss', 'idris'],
  ['naima', 'naeema', 'naeima'], ['latifa', 'latefa'], ['salma', 'selma'], ['souad', 'soaad'], ['bouchra', 'bushra', 'boushra'],
  ['el', 'al'], ['ait', 'aît'], ['ben', 'bin', 'ibn'],
]
const CANON = new Map<string, string>()
for (const g of VARIANTES) for (const v of g) CANON.set(v, g[0])

/** Le nom sous sa forme commune : « MOHAMMED EL ALAOUI » → « mohamed el alaoui ». */
export function cleNom(nom: string): string {
  return normaliser(nom).split(' ').map((m) => CANON.get(m) ?? m).join(' ')
}

/** Les autres écritures d'un mot de nom (pour chercher). */
export function variantesDe(mot: string): string[] {
  const c = CANON.get(normaliser(mot))
  if (!c) return []
  return (VARIANTES.find((g) => g[0] === c) ?? []).filter((v) => v !== normaliser(mot) && !v.includes('-'))
}

/** 140 — l'écriture la plus utilisée de chaque mot du nom, parmi les noms déjà en base. */
export function orthographeProposee(nom: string, nomsExistants: string[]): string | null {
  const compte = new Map<string, Map<string, number>>()
  for (const n of nomsExistants) {
    for (const m of n.trim().toUpperCase().split(/\s+/)) {
      const c = CANON.get(normaliser(m))
      if (!c) continue
      const x = compte.get(c) ?? new Map<string, number>()
      x.set(m, (x.get(m) ?? 0) + 1)
      compte.set(c, x)
    }
  }
  let change = false
  const sortie = nom.trim().toUpperCase().split(/\s+/).map((m) => {
    const c = CANON.get(normaliser(m))
    const x = c ? compte.get(c) : undefined
    if (!x) return m
    const [meilleur] = [...x.entries()].sort((p, q) => q[1] - p[1])[0]
    if (meilleur !== m) change = true
    return meilleur
  }).join(' ')
  return change ? sortie : null
}

/* ═══════ LES CONTRÔLES DE FICHES (230, 231, 232, 233, 306, 307, 197) ═══════ */

/** 306 — un numéro marocain : 05, 06, 07 ou 08 suivi de 8 chiffres (ou +212 / 00212). */
export function telephoneMarocain(t: string | null | undefined): boolean {
  const c = (t ?? '').replace(/[\s.\-()]/g, '')
  return /^(?:0|\+212|00212)[5-8]\d{8}$/.test(c)
}

/** L'âge en années pleines à une date. */
export function age(naissance: string | null | undefined, jour: string): number | null {
  if (!naissance) return null
  const [a, m, j] = naissance.split('-').map(Number)
  const [A, M, J] = jour.split('-').map(Number)
  return A - a - (M < m || (M === m && J < j) ? 1 : 0)
}

/** 197 — le score d'une fiche : la part des renseignements remplis. */
export const CHAMPS_FICHE: [string, string][] = [
  ['cin', 'C.I.N.'], ['cin_valide_jusqu_au', 'validité C.I.N.'], ['cnss', 'CNSS'], ['date_naissance', 'naissance'],
  ['date_embauche', 'embauche'], ['telephone', 'téléphone'], ['adresse', 'adresse'], ['ville', 'ville'],
  ['rib', 'RIB'], ['banque', 'banque'], ['photo_path', 'photo'], ['site_id', 'site'],
]
export function scoreFiche(e: Record<string, unknown>): { score: number; manque: string[] } {
  const virement = String(e.mode_reglement ?? e.mode_paiement ?? '').toLowerCase().includes('vir')
  const champs = CHAMPS_FICHE.filter(([c]) => virement || !['rib', 'banque'].includes(c))
  const manque = champs.filter(([c]) => e[c] == null || String(e[c]).trim() === '').map(([, l]) => l)
  return { score: Math.round(((champs.length - manque.length) / champs.length) * 100), manque }
}

/* ═══════ 145 — LES COMMANDES « / » ═══════ */

export const COMMANDES: [string, string, string][] = [
  ['/absents', 'Qui est absent aujourd’hui ?', 'les absents du jour'],
  ['/presents', 'Combien d’agents aujourd’hui ?', 'le chiffre du jour'],
  ['/paie', 'Ouvre la paie', 'la Paie'],
  ['/cloture', 'Le mois est prêt à clôturer ?', 'la checklist de clôture'],
  ['/alertes', 'Alertes du jour', 'les alertes'],
  ['/taches', 'Mes tâches', 'vos tâches'],
  ['/manques', 'Quels sites manquent d’agents aujourd’hui ?', 'les manques du jour'],
  ['/fiches', 'Quel superviseur n’a pas envoyé la fiche du jour ?', 'les fiches en retard'],
  ['/avancement', 'Combien de cases restent à remplir aujourd’hui ?', 'l’avancement du jour'],
  ['/appeler', 'Personnes à appeler aujourd’hui', 'les absents à appeler'],
  ['/semaine', 'Agenda de la semaine', 'l’agenda'],
  ['/etat', 'État des sites', 'la couleur des sites'],
  ['/aide', 'Qu’est-ce que tu sais faire ?', 'ce que je sais faire'],
]
export function commandeSlash(texte: string): string | null {
  const t = texte.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (!t.startsWith('/')) return null
  const c = COMMANDES.find(([k]) => k === t.split(/\s+/)[0])
  return c ? c[1] : null
}

/* ═══════ 181 — DEUX QUESTIONS À LA FOIS ═══════ */

/** Les deux morceaux d'une phrase « … et … » (null s'il n'y a pas de « et » qui sépare). */
export function deuxMorceaux(texte: string): [string, string] | null {
  const m = /^(.{6,}?)\s+(?:et|w|ainsi que|puis|و)\s+(.{6,})$/i.exec(texte.trim())
  if (!m) return null
  const [a, b] = [m[1].trim(), m[2].trim()]
  // « Karim et Nadia », « Souissi et Agdal » : un seul sujet, pas deux questions.
  if (a.split(/\s+/).length < 2 || b.split(/\s+/).length < 2) return null
  return [a, b]
}

/* ═══════ 209 — LES DONNÉES PRIVÉES ═══════ */

/** Masque téléphones et C.I.N. : « 06 •• •• •• 21 », « AB••••7 ». */
export function masquerPrive(texte: string): string {
  return texte
    .replace(/(?<![\d])(0[5-8])[\s.]?(\d{2})[\s.]?(\d{2})[\s.]?(\d{2})[\s.]?(\d{2})(?!\d)/g, (_m, a, _b, _c, _d, e) => `${a} •• •• •• ${e}`)
    .replace(/(?<![\p{L}\d])([A-Z]{1,2})(\d{3,7})(?![\p{L}\d])/gu, (_m, l: string, d: string) => `${l}${'•'.repeat(Math.max(1, d.length - 2))}${d.slice(-2)}`)
}
/** La question demande-t-elle un téléphone ou une C.I.N. ? */
export const demandePrive = (q: string) => /t[eé]l[eé]phone|num[eé]ro|tel\b|portable|c\.?\s?i\.?\s?n|carte nationale|contact|appeler|nmra|raqm/i.test(q)

/* ═══════ 263 — LE FORMAT WHATSAPP ═══════ */

export function pourWhatsApp(r: { texte: string; lignes?: string[]; tableau?: { colonnes: string[]; lignes: (string | number)[][] } }): string {
  const sortie = [`*${r.texte.replace(/\*/g, '')}*`]
  for (const l of r.lignes ?? []) sortie.push(`• ${l}`)
  if (r.tableau) {
    for (const l of r.tableau.lignes.slice(0, 40)) {
      sortie.push(`• *${l[0]}* — ${l.slice(1).map((c, k) => `${r.tableau!.colonnes[k + 1]} : ${c}`).join(', ')}`)
    }
    if (r.tableau.lignes.length > 40) sortie.push(`… et ${r.tableau.lignes.length - 40} de plus`)
  }
  return sortie.join('\n')
}

/* ═══════ 190 / 292 — LES REFUS ET LES ERREURS EXPLIQUÉS ═══════ */

const ERREURS: [RegExp, string][] = [
  [/clos|cl[oô]tur|valid[ée]|ferm[ée]|period/i, 'Le mois est validé (ou clôturé) : plus aucune case ne change. Un administrateur peut demander la réouverture dans La Paie.'],
  [/superviseur|tenu|tenue par/i, 'Le site est tenu par un superviseur ce jour-là : c’est sa fiche qui fait foi. Retirez l’affectation dans Superviseurs, ou corrigez la fiche.'],
  [/permission|denied|row-level|rls|droit|not allowed|42501/i, 'Votre compte n’a pas le droit de faire cela. Un administrateur peut l’ouvrir dans Gestion > Utilisateurs (Permissions).'],
  [/expir/i, 'La C.I.N. est expirée : mettez à jour sa date de validité sur la fiche avant d’enregistrer.'],
  [/mineur|18 ans/i, 'La date de naissance donne moins de 18 ans : Pointage refuse un agent mineur. Vérifiez la date.'],
  [/duplicate|unique|existe d[ée]j[aà]|23505/i, 'Cette information existe déjà (doublon) : une autre fiche porte le même numéro.'],
  [/fetch|network|r[ée]seau|failed|timeout|d[ée]lai/i, 'La connexion a coupé. Vérifiez internet et recommencez : rien n’a été perdu de ce qui était déjà enregistré.'],
  [/sortie|sorti/i, 'L’agent est sorti à cette date : on ne pointe pas après la sortie. Annulez la sortie si elle est fausse.'],
  [/jwt|session|auth/i, 'La session a expiré : reconnectez-vous, puis recommencez.'],
  [/check constraint|23514|violates/i, 'Une valeur ne respecte pas une règle de la base (format ou valeur interdite). Vérifiez le champ indiqué.'],
  [/null value|not-null|23502/i, 'Un champ obligatoire est vide.'],
  [/version|obsol/i, 'Cette version de l’application est trop ancienne : mettez-la à jour.'],
]
export function expliquerErreur(message: string): string | null {
  const e = ERREURS.find(([re]) => re.test(message))
  return e ? e[1] : null
}

/* ═══════ 185 — LES RÉPONSES EN LETTRES ARABES ═══════ */

export const ecritEnArabe = (t: string) => (t.match(/[\u0600-\u06FF]/g)?.length ?? 0) >= Math.max(3, t.replace(/\s/g, '').length * 0.4)

const VERS_ARABE: [RegExp, string][] = [
  [/Qui est absent aujourd’hui\s*\?/gi, 'شكون غايب اليوم؟'], [/aujourd’hui|aujourd'hui/gi, 'اليوم'], [/hier/gi, 'البارح'], [/demain/gi, 'غدا'],
  [/\babsents?\b/gi, 'غائبين'], [/\bprésents?\b/gi, 'حاضرين'], [/\bmalades?\b/gi, 'مرضى'], [/\ben congé\b/gi, 'في عطلة'],
  [/\bagents?\b/gi, 'عمال'], [/\bsites?\b/gi, 'المواقع'], [/\bannexes?\b/gi, 'الملحقات'], [/\bsalaire\b/gi, 'الأجرة'],
  [/\bnet à payer\b/gi, 'الصافي'], [/\bjours?\b/gi, 'أيام'], [/\bce mois\b/gi, 'هاد الشهر'], [/\bmois\b/gi, 'الشهر'],
  [/\bAucun(e)?\b/g, 'لا أحد'], [/\bPersonne\b/g, 'لا أحد'], [/\bsur\b/gi, 'في'], [/\bet\b/gi, 'و'], [/\bde\b/gi, 'ديال'],
  [/C’est fait/gi, 'تم'], [/Je n’ai pas compris/gi, 'ما فهمتش'], [/Combien/gi, 'شحال'], [/\btotal\b/gi, 'المجموع'],
  [/\bsuperviseurs?\b/gi, 'المراقب'], [/\bfiches?\b/gi, 'البطاقة'], [/\bpointage\b/gi, 'التنقيط'], [/\bcongés?\b/gi, 'العطل'],
  [/\babsences?\b/gi, 'الغياب'], [/\brepos\b/gi, 'راحة'], [/\bpaie\b/gi, 'الأجور'], [/\bremplaçants?\b/gi, 'المعوضين'],
]
/** Les mots connus de la réponse passés en arabe ; les noms et les chiffres restent tels quels. */
export function versArabe(texte: string): string {
  let t = texte
  for (const [re, ar] of VERS_ARABE) t = t.replace(re, ar)
  return t
}

/* ═══════ 189 / 134 / 208 / 151 — CE QUE L'ASSISTANT PROPOSE ═══════ */

export const EXEMPLES_PAGES: Record<string, string[]> = {
  pointage: ['Combien de cases restent à remplir aujourd’hui ?', 'Saisies bizarres', 'Comble les trous de ce site', 'Qui supervise ce site aujourd’hui ?'],
  employes: ['Fiches complètes', 'Agents sans CNSS', 'Téléphones en double', 'Nouveaux du mois'],
  paie: ['Contrôle avant virement', 'Contrôle avant impression', 'Novembre est clôturé ?', 'Pourquoi le net de … a changé ?'],
  sites: ['État des sites', 'Sites oubliés', 'Postes vacants', 'Rotation par site'],
  remplacants: ['Jours de remplacement par remplaçant', 'Remplacements sans reçu', 'Agents les plus remplacés ce mois'],
  documents: ['Documents RH imprimés ce mois', 'Documents à rendre', 'Contrats non signés'],
  superviseurs: ['Avancement par superviseur', 'Compare les superviseurs', 'Fiches incomplètes aujourd’hui'],
  parametres: ['À quoi sert l’interrupteur … ?', 'Où je change le plafond d’heures ?', 'Qui a changé un interrupteur cette semaine ?'],
  gestion: ['Utilisateurs inactifs', 'Comptes à désactiver', 'Heures chargées'],
}
export const SUGGESTIONS_ROLE: Record<string, string[]> = {
  superviseur: ['Qui supervise mes sites aujourd’hui ?', 'Combien de cases restent à remplir aujourd’hui ?', 'Personnes à appeler aujourd’hui', 'Agents sans repos'],
  paie: ['Contrôle avant virement', 'Pourquoi le net de … a changé ?', 'Novembre est clôturé ?', 'Contrôle avant impression'],
  rh: ['Fiches complètes', 'Documents à rendre', 'Contrats non signés', 'Proches de la retraite'],
  validator: ['Avancement du jour', 'Saisies bizarres', 'Fiches incomplètes aujourd’hui', 'État des sites'],
  admin: ['État des sites', 'Résumé pour le patron', 'Heures chargées', 'Qu’est-ce que tu sais faire ?'],
}
export const ASTUCES: string[] = [
  'Tapez « / » dans l’assistant pour voir les commandes rapides (/absents, /paie, /cloture).',
  'Clic droit sur une case de la grille : « Demander à l’assistant » vérifie ce qui ne va pas.',
  '« Préviens-moi quand Souissi sera rempli » : un message dès que toutes les cases du jour sont posées.',
  '« Karim malade, revient lundi » : le motif et la date de retour sont notés, et je préviens s’il ne revient pas.',
  '« Exporte les agents de Souissi avec leur téléphone en Excel » : le fichier est prêt en une phrase.',
  '« Compare novembre et décembre à Souissi » : le tableau des deux mois.',
  '« Combien de cases restent à remplir aujourd’hui ? » : la barre d’avancement du jour.',
  '« Surveille Karim » : je vous préviens à chaque changement de son pointage.',
  'Ctrl + Maj + Espace : une petite barre pour poser une question sans ouvrir la fenêtre.',
  'Un bouton 📌 sous une réponse la garde en haut de l’accueil.',
  '« Qui a touché novembre ? » : les cases changées après la validation du mois.',
  '« Comment changer mon mot de passe ? » : les étapes, une à une.',
  '« Seuil de Souissi : 3 » puis « État des sites » : la couleur suit votre seuil.',
  '« Mets Karim en congé du 2 au 10 » : les cases sont posées à l’avance après confirmation.',
  '« 22 × 2 800 » : je calcule tout de suite.',
  '« Écris 2 345,50 en lettres » : le montant en toutes lettres pour un document.',
  '« Qui a remplacé Nadia ce mois ? » : les remplaçants et les jours.',
  '« Contrôle avant virement » : les RIB modifiés ces 60 derniers jours.',
  '« Mode sombre » ou « grand texte » : l’assistant s’adapte à vos yeux.',
  '« Ça a enregistré ? » : je vérifie votre dernière modification.',
  '« Personnes à appeler aujourd’hui » : les absents sans motif, avec leur numéro.',
  '« Que s’est-il passé le 15 ? » : toute la journée résumée.',
  '« Agents à remercier » : les plus fiables, et un mot de remerciement à copier.',
  '« Mémo : … » : un message affiché en haut de l’assistant pour toute l’équipe.',
]
export function astuceDuJour(jour: string): string {
  const n = Number(jour.replace(/-/g, '')) % ASTUCES.length
  return ASTUCES[n]
}
/** 151 — la question suivante la plus utile, d'après l'idée qui vient de répondre. */
export const ETAPE_SUIVANTE: Record<number, string> = {
  154: 'Quel superviseur n’a pas envoyé la fiche du jour ?', 217: 'Avancement par superviseur', 246: 'Personnes à appeler aujourd’hui',
  166: 'Agents à remercier', 159: 'Le mois est prêt à clôturer ?', 125: 'Contrôle avant virement', 317: 'Prépare l’ordre de virement',
  230: 'RIB en double', 307: 'Formats faux', 231: 'Téléphones invalides', 306: 'Sans numéro CNSS', 281: 'Fiches complètes',
  201: 'Nouveaux agents sans site', 202: 'Fins de contrat sans remplaçant', 320: 'Pourquoi … est orange ?', 198: 'Qui supervise … aujourd’hui ?',
  183: 'Agents sans repos', 200: 'Agents à remercier', 176: 'Agents les plus remplacés ce mois', 215: 'Qui a remplacé … ce mois ?',
  324: 'Qui a touché le mois ?', 274: 'Agents disponibles', 259: 'Remplaçants de demain', 1: 'Corrections après clôture',
  272: 'Personnes à appeler aujourd’hui', 248: 'Malades sans certificat', 304: 'Documents à rendre',
}
/** Les réglages connus (160) : mots → écran. */
export const REGLAGES: [string[], string, string][] = [
  [['plafond', 'heures', 'heure sup', 'heures sup', 'majoration'], 'Plafond d’heures et majorations : Paramètres > Paramètres de paie (et l’heure par jour de chaque agent sur sa fiche).', 'parametres?vue=paie'],
  [['smig', 'taux', 'cnss', 'amo', 'ir', 'impot', 'bareme'], 'SMIG, taux CNSS, AMO et barème I.R. : Paramètres > Paramètres de paie.', 'parametres?vue=paie'],
  [['samedi'], 'Le samedi en heures : Paramètres > Paramètres de paie.', 'parametres?vue=paie'],
  [['interrupteur', 'option', 'assistant', 'masquer', 'corbeille', 'look'], 'Les options du logiciel : Paramètres > Paramètres de programme.', 'parametres?vue=programme'],
  [['taille du texte', 'texte', 'fond', 'densite', 'langue', 'arabe', 'menu', 'accueil'], 'Fond, taille du texte, langue et menu : Réglages (votre compte, en haut à droite).', 'parametres?vue=reglages'],
  [['mot de passe', 'password', 'compte', 'utilisateur', 'utilisateurs', 'permission', 'permissions', 'droits', 'role'], 'Comptes, rôles et permissions : Gestion > Utilisateurs.', 'gestion?vue=utilisateurs'],
  [['societe', 'entreprise', 'ice', 'siege', 'rc', 'patente', 'logo'], 'Les infos de chaque société : Gestion > Entreprises.', 'gestion?vue=entreprises'],
  [['repos', 'automatisation', 'automatique'], 'Les jours de repos automatiques : Pointage > Automatisation.', 'pointage'],
  [['ferie', 'feries'], 'Les jours fériés : Pointage > Jours fériés.', 'feries'],
  [['superviseur', 'heure limite', 'affectation'], 'Affectations et réglages des superviseurs : Superviseurs.', 'espace-superviseur'],
  [['poste', 'postes', 'ordinateur', 'pc'], 'Les postes (PC) autorisés : Gestion > Connexions.', 'gestion?vue=connexions'],
]
export function trouverReglage(texte: string): [string, string] | null {
  const n = ` ${normaliser(texte)} `
  let meilleur: [number, string, string] | null = null
  for (const [mots, rep, route] of REGLAGES) {
    for (const m of mots) if (n.includes(` ${m} `) && (!meilleur || m.length > meilleur[0])) meilleur = [m.length, rep, route]
  }
  return meilleur ? [meilleur[1], meilleur[2]] : null
}

/** Les termes RH (299) qui manquaient au glossaire de l'idée 25. */
export const GLOSSAIRE_RH: [string[], string][] = [
  [['smig'], 'SMIG : le salaire minimum légal (par heure ou par jour), réglé dans les Paramètres de paie. Aucun salaire ne doit être en dessous.'],
  [['cnss'], 'CNSS : la Caisse nationale de sécurité sociale. L’agent paie sa part (retenue sur le brut, plafonnée) ; elle ouvre la retraite et les allocations.'],
  [['amo'], 'AMO : l’assurance maladie obligatoire, gérée par la CNSS. Une petite retenue sur le brut, sans plafond.'],
  [['ir', 'igr', 'impot sur le revenu'], 'I.R. : l’impôt sur le revenu, retenu selon le barème. Éteint par défaut dans Pointage : la plupart des salaires n’en paient pas.'],
  [['brut'], 'Brut : le salaire avant les retenues.'], [['net'], 'Net : ce que l’agent touche après les retenues.'],
  [['solde de tout compte', 'stc'], 'Solde de tout compte : ce qu’on paie à un agent qui part (jours dus, congés non pris), signé par lui.'],
  [['attestation de travail'], 'Attestation de travail : un document qui dit que la personne travaille (ou a travaillé) dans la société.'],
  [['cdd'], 'CDD : contrat à durée déterminée, avec une date de fin.'], [['cdi'], 'CDI : contrat à durée indéterminée, sans date de fin.'],
  [['periode d essai'], 'Période d’essai : le début du contrat où chacun peut arrêter plus simplement.'],
  [['anciennete'], 'Ancienneté : le temps passé dans la société depuis l’embauche.'],
  [['rib'], 'RIB : les 24 chiffres du compte bancaire, pour le virement du salaire.'],
  [['ice'], 'I.C.E. : l’identifiant commun de l’entreprise, sur les documents officiels.'],
  [['abandon de poste'], 'Abandon de poste : l’agent ne vient plus sans prévenir ; une procédure (lettres) précède le départ.'],
  [['blame', 'avertissement'], 'Avertissement, blâme : sanctions écrites, dans les Documents RH.'],
]
export function expliquerRH(sujet: string): string | null {
  const n = ` ${normaliser(sujet)} `
  let meilleur: [number, string] | null = null
  for (const [cles, texte] of GLOSSAIRE_RH) for (const c of cles) if (n.includes(` ${c} `) && (!meilleur || c.length > meilleur[0])) meilleur = [c.length, texte]
  return meilleur?.[1] ?? null
}

/* ═══════ 247 — LA NOTE APRÈS UN APPEL ═══════ */

const MOTIFS: [RegExp, string, Lettre][] = [
  [/malade|mrid|mrida|maladie|مريض/i, 'malade', 'M'], [/conge|congé|cong[eé]|3otla/i, 'en congé', 'C'],
  [/absent|ghayeb|ghayb|غايب/i, 'absent', 'AJ'], [/accident/i, 'accident', 'M'], [/deces|décès|deuil|mout/i, 'décès dans la famille', 'AJ'],
  [/voyage|safar|msafer/i, 'en voyage', 'AJ'],
]
/** « Karim malade, revient lundi » → l'agent, le motif, la lettre et la date de retour. */
export function lireNoteAppel(texte: string, jour: string, o: OptionsComprendre = {}): { agent: string; motif: string; lettre: Lettre; retour: string | null } | null {
  const m = /^(.+?)[,;:]?\s+(?:est\s+)?(malade|mrid[a]?|absente?|ghayeb|ghayb|en cong[eé]|accident[ée]?|en voyage|msafer|deuil)\b[,;.]?\s*(?:(?:il|elle)\s+)?(?:revient|reviendra|rentre|retour|retourne|yrja3|terja3|ghadi yrja3|jusqu['’ ]?au)\s+(.+)$/i.exec(texte.trim())
  if (!m) return null
  const motif = MOTIFS.find(([re]) => re.test(m[2]))
  if (!motif) return null
  const mots = decouper(m[3], { ...o, darija: true })
  const j = lireJour(mots, jour, true)
  return { agent: m[1].trim(), motif: motif[1], lettre: motif[2], retour: j.date }
}

/* ═══════ LA PHRASE RÉÉCRITE (128, 145, 182, 186, 278, 299) ═══════ */

export function reecrire2(texte: string, jour: string, actives: Set<number>, agentOuvert?: string | null): string {
  const a = (n: number) => actives.has(n)
  let t = texte
  if (a(145)) { const c = commandeSlash(t); if (c) return c }
  if (a(186)) t = nombresDarija(t)
  if (a(128)) t = reecrireReligieux(t, jour)
  if (a(299)) t = t.replace(/^\s*(?:c['’]?\s*est\s+quoi|qu['’]?\s*est[- ]ce\s+que|chno\s+hiya|chno\s+howa|explique[- ]moi|explique)\s+(?:la\s+|le\s+|l['’]\s*|les\s+)?(.+?)\s*\??$/i,
    (m, x: string) => (expliquerRH(x) ? `glossaire ${x}` : m))
  // 278 : « tout le monde présent le 24 à Agdal » → la phrase des actions groupées.
  if (a(278)) t = t.replace(/^\s*(?:tout le monde|tous les agents|tout le site|kolchi|kamlin)\s+(.+?)\s+(?:a|à|au|sur|f)\s+(?:site\s+|l['’]annexe\s+)?(.+?)\s*$/i,
    (_m, quoi: string, site: string) => `marque tout le site ${site.replace(/\s+(le|nhar)\s+\d.*$/i, '')} ${quoi}${/\b(le|nhar)\s+\d/.test(site) ? ` ${site.match(/(?:le|nhar)\s+\d.*$/i)![0]}` : ''}`)
  // 182 : « son salaire ? » avec une fiche ouverte vise cet agent.
  if (a(182) && agentOuvert && /(^|\s)(son|sa|ses|dyalo|dyalha|dialo|dialha)(\s|$)/i.test(t) && !new RegExp(agentOuvert.split(' ')[0], 'i').test(t)) {
    t = t.replace(/(^|\s)(?:son|sa|ses)\s+([\p{L}’']+)/iu, `$1$2 de ${agentOuvert}`).replace(/\s+(dyalo|dyalha|dialo|dialha)\b/i, ` de ${agentOuvert}`)
  }
  return t
}

/* ═══════ LA PHRASE → L'INTENTION ═══════ */

export interface NomsConnus { societes?: string[]; sites?: string[] }

/**
 * Comprend les phrases des 210 idées. Null : la phrase suit les règles
 * d'avant (les 119 idées, puis assistant.ts). `actives` : les idées 121 à
 * 330 allumées.
 */
/**
 * LA DARIJA DES NOUVELLES IDÉES : la phrase est ramenée au français
 * (« wach novembre tsdd ? » → « novembre est clôturé ? »), puis comprise
 * comme une phrase française. Ce n'est qu'un dictionnaire, sans service
 * extérieur ; essayé seulement quand la phrase telle quelle n'est pas comprise.
 */
const DARIJA2_PHRASES: [RegExp, string][] = [
  [/\bwach (\S+) (tsdd|tsed|tsedd|tsad|tsdat|msdod|msdoud|tsakkar|tsekker)\b/g, '$1 est clôturé'],
  [/\bwach (tsjjel|tsjel|tsejjel|tsjlat|tsjjlat|tsejlat|tsajal)\b/g, 'ça a enregistré'],
  [/\bchkoun (li )?(bdel|beddel|bddel|khlef|khelef)\b/g, 'qui a remplacé'],
  [/\bchkoun (li )?(ghadi )?(ykhdem|ykhdm|khddam|khdam|kaykhdem)\b/g, 'qui travaille'],
  [/\bchkoun (li )?(3ndo|3ando|3endo|3ndou|andou) (kter|ktar|kther|ktr) (mn|men) (\d+) (snin|sanawat|3am|ans)\b/g, 'qui a plus de $5 snin'],
  [/\b(chno|achno|chnou) (ma3na|m3na|kat3ni|kay3ni)\b/g, 'que veut dire'],
  [/\b(kteb|ktb|ktab|ktebli|ktbli) (\S+) (b|bl) ?(lhrouf|l7rouf|hrouf|7rouf)\b/g, 'écris $2 en lettres'],
  [/\b(tarjem|terjem|trjem|tarjamli|terjemli)( l| b|l|b)? ?(3arbiya|l3arbiya|el3arbiya|arabiya)\b/g, 'traduis en arabe'],
  [/\b(tarjem|terjem|trjem|tarjamli|terjemli)( l| b|l|b)? ?(fransawiya|lfransawiya|lfransiya|fransiya)\b/g, 'traduis en français'],
  [/\bsites? (li )?(tnsaw|tnsat|mnsiyin|mansiyin|tnsa)\b/g, 'sites oubliés'],
  [/\b(ch7al|chhal|ch3al) (bqa|bqat|baqi|b9a|b9at) (mn|men) cases?\b/g, 'combien de cases restent à remplir'],
  [/\b(fin|fayn|fein) (kayn|kayen|kaina|kayna) (lsite|site|l site)\b/g, 'adresse du site'],
  [/\b(dir|diri|dirlo|dirli|7et|hett)\b/g, 'mets'],
  [/\b(mn|men) (\d+) (l|ila|hta|7ta) (\d+)\b/g, 'du $2 au $4'],
  [/\b(ghadi |gha )?(yrje3|yrj3|yerje3|yrjaa|raje3|rje3)\b/g, 'revient'],
  [/\bhad (simana|smana|sem3a)\b/g, 'cette semaine'],
  [/\b(l?fiche|lfich) (dyal|dial|d) (\S+) (kamla|kamel|kamlin)\b/g, 'la fiche de $3 est complète'],
  [/\b(werini|wrini|wariya|werrini|3tini|a3tini|atini)\b/g, 'montre'],
  [/\bf (conge|raha|repos)\b/g, 'en $1'],
  [/\b(ans|snin|sanawat) (f|fi|m3a|fl) ?(charika|chirka|lcharika|societe)\b/g, 'ans dans la société'],
  [/\b(snin|sanawat)\b/g, 'ans'], [/\b(charika|chirka|charikat|lcharika)\b/g, 'société'],
  [/\b(l7arf|7arf|lharf|harf)\b/g, 'la lettre'], [/\b(nmra|nemra|nimro|raqm)\b/g, 'numéro'],
  [/\b(lithnin|letnin|tnin|ltnin)\b/g, 'lundi'], [/\b(tlat|tlata|ltlat)\b/g, 'mardi'], [/\b(larb3a|larba)\b/g, 'mercredi'],
  [/\b(lkhmis|khmis)\b/g, 'jeudi'], [/\b(jem3a|ljem3a|ljm3a)\b/g, 'vendredi'], [/\b(sebt|ssebt)\b/g, 'samedi'], [/\bl7ed\b/g, 'dimanche'],
  [/\b(jdid|jdida|jdad)\b/g, 'nouveau'], [/\b(koulchi|kolchi|kulchi)\b/g, 'tout le monde'],
  [/\b(7adir|hadir|7adr|7adrin|hadrin)\b/g, 'présent'],
]

/** La phrase en français si elle contenait de la darija connue ; null sinon. */
export function darija2(texte: string): string | null {
  // Un montant garde ses virgules : « ktb 2 345,50 b lhrouf ».
  const montant = /^\s*(kteb|ktb|ktab|ktebli|ktbli)\s+(\d[\d\s.,]*?)\s+(b|bl)\s?(lhrouf|l7rouf|hrouf|7rouf)\b/i.exec(texte)
  if (montant) return `écris ${montant[2]} en lettres`
  const n = normaliser(texte)
  let s = ` ${n} `
  for (const [re, fr] of DARIJA2_PHRASES) s = s.replace(re, fr)
  s = decouper(s.trim(), { darija: true }).join(' ')
  return s && s !== n ? s : null
}

export function comprendre2(texte: string, jour: string, actives: Set<number>, o: OptionsComprendre = {}, noms: NomsConnus = {}): Plus2 | null {
  const r = comprendre2Brut(texte, jour, actives, o, noms)
  if (r) return r
  const fr = darija2(texte)
  return fr ? comprendre2Brut(fr, jour, actives, o, noms) : null
}

function comprendre2Brut(texte: string, jour: string, actives: Set<number>, o: OptionsComprendre = {}, noms: NomsConnus = {}): Plus2 | null {
  const a = (n: number) => actives.has(n)
  const brut = texte.trim()
  if (!brut) return null
  o = { ...o, lexique: undefined, tout: false, darija: true }
  const mots = decouper(brut.replace(/\b1er\b/gi, '1'), o)
  if (mots.length === 0) return null
  const t = ` ${mots.join(' ')} `
  const P = (n: number, x: Omit<Plus2, 'genre' | 'n'> = {}): Plus2 => ({ genre: 'plus2', n, ...x })
  const [an, mo] = jour.split('-').map(Number)
  const periode = periodeNommee(brut, jour)
  const intervalle = lireIntervalle(brut, jour)
  const moisDe = () => {
    for (let k = 0; k < mots.length; k++) {
      const mm = moisDuMot(mots[k])
      if (mm) { const y = /^\d{4}$/.test(mots[k + 1] ?? '') ? Number(mots[k + 1]) : (mm > mo ? an - 1 : an); return { annee: y, mois: mm } }
    }
    if (/ mois (dernier|passe|precedent) /.test(t)) return mo === 1 ? { annee: an - 1, mois: 12 } : { annee: an, mois: mo - 1 }
    return { annee: an, mois: mo }
  }
  /** Une date sans année déjà passée : la prochaine (le mois suivant pour un jour seul de ce mois). */
  const futur = (d: string | null | undefined) => {
    if (!d || d >= jour) return d ?? undefined
    return Number(d.slice(5, 7)) === mo ? decaler(d, new Date(Date.UTC(an, mo, 0)).getUTCDate()) : `${Number(d.slice(0, 4)) + 1}${d.slice(4)}`
  }
  const apres = (re: RegExp) => { const m = re.exec(t); return m ? m[m.length - 1].trim() : '' }
  const siteNomme = () => { const m = / site (.+?)(?= (aujourdhui|hier|demain|ce|cette|en|le|du|depuis|pour|avec|et|a|au|sur|dont)\b| ?$)/.exec(t); return m ? m[1].trim() : undefined }
  const nomPropre = (s: string) => s.replace(/\b(le|la|les|l|de|du|des|d|a|au|sur|pour|ce|cette|mois|aujourdhui|trimestre|semestre|annee|cette annee)\b/g, ' ').replace(/\s+/g, ' ').trim()
  const societe = (x: string) => (noms.societes ?? []).find((s) => normaliser(s) === normaliser(x) || normaliser(s).startsWith(normaliser(x)) && normaliser(x).length >= 4)
  const estSite = (x: string) => (noms.sites ?? []).some((s) => normaliser(s) === normaliser(x))

  // 127 : un calcul.
  if (a(127)) { const v = calculer(brut); if (v != null) return P(127, { texte: brut, nombre: v }) }

  // 210 : la FAQ de l'équipe (écrire, lire).
  if (a(210)) {
    const f = /^faq\s*:\s*(.+?)\s*\?\s*(.+)$/i.exec(brut)
    if (f) return P(210, { quoi: 'ecrire', texte: f[1], pour: f[2] })
    if (/^(la )?faq( maison| de l['’]?equipe)?\s*\??$/i.test(normaliser(brut))) return P(210, { quoi: 'voir' })
  }
  // 223 : un bug.
  if (a(223)) {
    const b = /^(?:signale(?:r)?\s+(?:un\s+)?bug|bug)\s*:?\s*(.+)$/i.exec(brut)
    if (b && b[1].length > 3) return P(223, { texte: b[1].trim() })
    if (/ (liste des|les|mes) bugs? /.test(t)) return P(223, { quoi: 'liste' })
  }
  // 319 : les mémos.
  if (a(319)) {
    const m = /^m[ée]mo\s*:\s*(.+)$/i.exec(brut)
    if (m) return P(319, { texte: m[1].trim() })
    if (/^ (les )?memos? (de l equipe )?$/.test(t)) return P(319, { quoi: 'voir' })
  }
  // 133 : ma checklist.
  if (a(133)) {
    const c = /^ma\s+check[- ]?list\s*:\s*(.+)$/i.exec(brut)
    if (c) return P(133, { quoi: 'ecrire', liste: c[1].split(/[;\n]|,(?=\s)/).map((x) => x.trim()).filter(Boolean) })
    if (/ (ma|la) check ?list /.test(t)) return P(133, { quoi: 'voir' })
  }
  // 297 : traduire.
  if (a(297)) {
    const tr = /^tradui[st]?(?:-moi)?\s+(?:en\s+|vers\s+l['’])?(arabe|fran[cç]ais)\s*:?\s*(.+)$/i.exec(brut)
    if (tr) return P(297, { quoi: /arabe/i.test(tr[1]) ? 'ar' : 'fr', texte: tr[2].trim() })
  }
  // 298 : un montant en lettres.
  if (a(298)) {
    const ml = /(?:[ée]cris|montant)\s+(?:en\s+lettres\s*:?\s*)?([\d\s.,]+)\s*(?:dh|dirhams?)?\s*(?:en\s+(?:toutes\s+)?lettres)?/i.exec(brut)
    if (ml && /lettre/i.test(brut) && /\d/.test(ml[1])) return P(298, { texte: ml[1].trim() })
  }
  // 299 : le glossaire RH (phrase réécrite en « glossaire … »).
  if (a(299) && /^ glossaire /.test(t)) return P(299, { texte: brut.replace(/^glossaire\s*/i, '') })
  // 292 : une erreur à expliquer.
  if (a(292)) {
    const e = /(?:que\s+veut\s+dire|explique|c['’]?est\s+quoi)\s+(?:l['’]\s*|cette\s+)?erreur\s*:?\s*[«"“]?(.+?)[»"”]?\s*\??$/i.exec(brut) ?? /^erreur\s*:\s*(.+)$/i.exec(brut)
    if (e) return P(292, { texte: e[1] })
  }
  // 276 : une lettre qui n'existe pas.
  if (a(276)) {
    const l = / (?:que veut dire|c est quoi|signifie|veut dire) (?:la )?lettre ([a-z0-9]{1,3}) /.exec(t) ?? / lettre ([a-z0-9]{1,3}) (?:veut dire|ca existe|existe) /.exec(t)
    if (l && !['x', 'xx', 'rt', 'r', 'm', 'c', 'aj', 'a', 'f', 'xf', 'x05'].includes(l[1])) return P(276, { texte: l[1].toUpperCase() })
  }

  // 247 : « Karim malade, revient lundi ».
  if (a(247)) { const n = lireNoteAppel(brut, jour, o); if (n) return P(247, { agent: n.agent, quoi: n.motif, lettre: n.lettre, date: n.retour ?? undefined }) }

  // 261 : « non, Karim était présent ».
  if (a(261)) {
    const c = /^(?:non|nn|la|lla|pas du tout)[,.!]?\s+(.+?)\s+(?:[ée]tait|etait|kan|kant|est)\s+(.+)$/i.exec(brut)
    if (c) {
      const pris = new Set<number>()
      const lettre = lireLettre(decouper(c[2], o), pris, true)
      if (lettre) return P(261, { agent: c[1].trim(), lettre })
    }
  }

  // 262 : une liste de noms collée (3 lignes ou plus, de 1 à 4 mots).
  if (a(262)) {
    const lignes = brut.split(/\n+/).map((l) => l.replace(/^[\s\-•*\d.)]+/, '').trim()).filter(Boolean)
    if (lignes.length >= 3 && lignes.every((l) => l.split(/\s+/).length <= 5 && /^[\p{L}' .-]+$/u.test(l))) return P(262, { liste: lignes })
  }

  // 135 / 318 / 240 : un numéro.
  if (a(318)) { const m = / matricule (?:n )?(\d{1,6}) /.exec(t); if (m) return P(318, { nombre: Number(m[1]) }) }
  if (a(240)) {
    const d = / (contrat|recu|document|bulletin|reçu) (?:n|numero|no)? ?([a-z0-9][a-z0-9/-]{1,20}) /.exec(t)
    if (d && /\d/.test(d[2])) return P(240, { quoi: d[1], texte: d[2] })
  }
  if (a(135)) {
    const chiffres = brut.replace(/[^\dA-Za-z]/g, '')
    if (/ (a qui|qui a|chkoun|qui est|appartient|de qui) /.test(t) && /\d{6,}|[a-z]{1,2}\d{4,}/i.test(chiffres)) {
      return P(135, { texte: (brut.match(/[A-Za-z]{1,2}\s?\d{4,7}|[\d\s.+]{8,}/)?.[0] ?? chiffres).replace(/[\s.]/g, '') })
    }
  }

  // 149 : annuler plusieurs.
  if (a(149)) {
    if (/ annule (encore|aussi l avant derniere|l avant derniere) /.test(t)) return P(149, { nombre: 1, quoi: 'encore' })
    const n = / annule (?:les )?(\d+|deux|trois) (?:dernieres )?actions /.exec(t)
    if (n) return P(149, { nombre: /^\d+$/.test(n[1]) ? Number(n[1]) : n[1] === 'deux' ? 2 : 3 })
  }

  // 153 : « rappelle-moi le 5 janvier de renouveler Karim ».
  if (a(153)) {
    const r = /^rappelle[- ]?moi\s+(.+?)\s+(?:de|d['’])\s*(renouveler|appeler|contacter|voir|v[ée]rifier|payer|sortir|rappeler|relancer|convoquer)\s+(.+?)\s*\.?$/i.exec(brut)
    if (r) {
      const j = lireJour(decouper(r[1], o), jour, true)
      if (j.date) return P(153, { date: futur(j.date), texte: `${r[2]} ${r[3]}`, agent: r[3].replace(/\b(pour|demain|le|la)\b.*$/i, '').trim() })
    }
  }

  // 192 / 328 : un congé ou des lettres sur une période.
  if ((a(192) || a(328)) && intervalle) {
    const cg = /^cong[ée]\s+(annuel|maladie|sans solde|exceptionnel)?\s*(?:pour|de|à|a)\s+(.+?)\s+(?:du|de|entre)\s/i.exec(brut)
    if (cg && a(328)) return P(328, { agent: cg[2].trim(), du: intervalle.du, au: intervalle.au, quoi: (cg[1] ?? 'annuel').toLowerCase() })
    const mp = /^(?:mets|met|marque|pose)\s+(.+?)\s+(?:en|a|à|comme)?\s*(cong[ée]|malade|maladie|absent|repos|pr[ée]sent)\s+(?:du|de|entre)\s/i.exec(brut)
      ?? /^(.+?)\s+(cong[ée]|malade|absent)\s+(?:du|de|entre)\s/i.exec(brut)
    if (mp && a(192)) {
      const lettre = lireLettre(decouper(mp[2], o), new Set(), true)
      if (lettre) return P(192, { agent: mp[1].trim(), lettre, du: intervalle.du, au: intervalle.au })
    }
  }

  // 193 : déplacer toute une annexe.
  if (a(193)) {
    const d = /(?:d[ée]place|transf[eè]re|bouge)\s+tou[st]\s+(?:les\s+agents\s+)?(?:de\s+)?(?:l['’]\s*annexe|du\s+site|le\s+site|l['’]\s*site)?\s*(.+?)\s+(?:vers|a|à|au|sur)\s+(?:l['’]\s*annexe\s+|le\s+site\s+)?(.+?)\s*$/i.exec(brut)
    if (d) return P(193, { site: d[1].replace(/^site\s+/i, '').trim(), site2: d[2].replace(/^site\s+/i, '').trim() })
  }
  // 195 : « Karim travaille du lundi au vendredi ».
  if (a(195)) {
    const r = /^(.+?)\s+(?:travaille|bosse|khdam|kaykhdem|yekhdem)\s+(?:du|de)\s+(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\s+(?:au|a|à|hta)\s+(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)/i.exec(brut)
    if (r) return P(195, { agent: r[1].trim(), texte: `${r[2].toLowerCase()}-${r[3].toLowerCase()}` })
  }
  // 279 : copier le rythme.
  if (a(279)) {
    const c = /(?:copie|applique|reprends?)\s+(?:le\s+)?rythme\s+(?:de\s+)?(.+?)\s+(?:sur|a|à|pour)\s+(.+?)\s*$/i.exec(brut)
      ?? /^(.+?)\s+reprend\s+(?:le\s+)?rythme\s+(?:de\s+)?(.+?)\s*$/i.exec(brut)
    if (c) return /reprend\s/i.test(brut) && !/^(copie|applique)/i.test(brut) ? P(279, { agent: c[2].trim(), agent2: c[1].trim() }) : P(279, { agent: c[1].trim(), agent2: c[2].trim() })
  }
  // 194 : combler les trous.
  if (a(194) && / (comble|combler|remplis|remplir) (les )?(trous|jours vides|cases vides) /.test(t)) {
    const nom = apres(/ (?:trous|jours vides|cases vides) (?:de |du |d )?(.+?) $/)
    const site = siteNomme() ?? (/ ce site | ici /.test(t) ? '@ici' : undefined)
    return P(194, { site, agent: site ? undefined : nomPropre(nom) || undefined })
  }
  // 256 / 257 : alertes et seuils.
  if (a(256)) {
    const s = /pr[ée]viens[- ]?moi\s+(?:si|quand)\s+(?:le\s+site\s+)?(.+?)\s+a\s+plus\s+de\s+(\d+)\s+absents?/i.exec(brut)
    if (s) return P(256, { site: s[1].replace(/^site\s+/i, ''), nombre: Number(s[2]) })
    if (/ mes alertes (personnelles|perso)? /.test(t) && !/ alertes du jour /.test(t)) return P(256, { quoi: 'voir' })
  }
  if (a(257)) { const s = /seuil\s+(?:d['’]alerte\s+)?(?:de|du|pour)\s+(?:site\s+)?(.+?)\s*[:=]\s*(\d+)/i.exec(brut); if (s) return P(257, { site: s[1], nombre: Number(s[2]) }) }
  // 251 / 310 : la fiche du site de l'assistant.
  if (a(251)) {
    const s = /contact\s+(?:du\s+)?client\s+(?:de|du|à|a|pour)\s+(?:site\s+)?(.+?)\s+(?:est|c['’]est)\s*:?\s*(.+)$/i.exec(brut)
    if (s) return P(251, { site: s[1], texte: s[2], quoi: 'ecrire' })
    if (/ contact (du )?client /.test(t)) return P(251, { site: siteNomme() ?? (apres(/ client (?:de |du |a |pour )?(.+?) $/) || undefined) })
  }
  if (a(310)) {
    const s = /^(?:le\s+site\s+)?(.+?)\s+a\s+(\d+)\s+places?(?:\s+pr[ée]vues?)?\s*\.?$/i.exec(brut)
    if (s) return P(310, { site: s[1].replace(/^site\s+/i, ''), nombre: Number(s[2]), quoi: 'ecrire' })
    if (/ (postes|places) (vacants?|vacantes?|libres?) /.test(t)) return P(310)
  }
  // 312 : nouveau marché.
  if (a(312)) {
    const n = /nouveau\s+(?:site|march[ée])\s+(.+?)\s+avec\s+(\d+)\s+(?:agents?|places?)/i.exec(brut)
    if (n) return P(312, { texte: n[1].trim(), nombre: Number(n[2]) })
  }
  // 313 : fin d'un marché.
  if (a(313)) { const f = /fin\s+(?:du|de)\s+march[ée]\s+(?:de|du|à|a)\s+(?:site\s+)?(.+?)\s*\??$/i.exec(brut); if (f && !/^ (sites|marches) /.test(t)) return P(313, { site: f[1] }) }
  // 326 / 327 : congé de l'admin, délégation.
  if (a(326)) {
    const d = /transf[eè]re\s+mes\s+alertes\s+(?:a|à)\s+(.+?)(?:\s+jusqu['’ ]?au\s+(.+))?\s*$/i.exec(brut)
    if (d) return P(326, { pour: d[1].replace(/[,.].*$/, '').trim(), date: d[2] ? futur(lireJour(decouper(d[2], o), jour, true).date) : undefined })
  }
  if (a(327)) {
    const d = /donne\s+mes\s+droits\s+(?:d['’]\s*assistant\s+)?(?:a|à)\s+(.+?)(?:\s+jusqu['’ ]?au\s+(.+))?\s*$/i.exec(brut)
    if (d) return P(327, { pour: d[1].trim(), date: d[2] ? futur(lireJour(decouper(d[2], o), jour, true).date) : undefined })
  }
  // 238 : envoyer un écran.
  if (a(238)) { const e = /(?:envoie|montre|partage)\s+(?:cet|cette|l['’])\s*[ée]cran\s+(?:a|à)\s+(.+?)\s*$/i.exec(brut); if (e) return P(238, { pour: e[1].trim() }) }
  // 213 / 245 : surveiller.
  if (a(213)) {
    const s = /^(arr[eê]te\s+de\s+)?surveill(?:e|er)\s+(.+?)\s*$/i.exec(brut)
    if (s && !/^(les|mes)\s/i.test(s[2])) return P(213, { agent: s[2], quoi: s[1] ? 'arreter' : 'suivre' })
  }
  if (a(245) && / mes agents (suivis|surveilles) /.test(t)) return P(245)

  // 132 : prévenir quand c'est fini.
  if (a(132)) {
    const p = /pr[ée]viens[- ]?moi\s+quand\s+(?:le\s+site\s+)?(.+?)\s+(?:sera|est)\s+(?:rempli|fini|complet|termin[ée])/i.exec(brut)
    if (p) return P(132, { site: p[1].replace(/^site\s+/i, '') })
  }
  // 256 en darija simple : rien de plus.

  // 129 : un interrupteur.
  if (a(129) && / (a quoi sert|ca sert a quoi|sert a quoi|explique) (cet |l |le |la )?(interrupteur|option|reglage) /.test(t)) {
    return P(129, { texte: apres(/ (?:interrupteur|option|reglage) (.+?) $/) || undefined })
  }
  // 160 : trouver un réglage.
  if (a(160) && / (ou (je |on )?(change|modifie|regle|trouve)|comment (changer|modifier|regler)|fin (nbedel|nbeddel)) /.test(t) && !/ mot de passe /.test(t)) {
    return P(160, { texte: brut })
  }
  // 220 / 237 : l'aide sur le compte, installer.
  if (a(220) && / (mot de passe|password|mon compte|me deconnecter|deconnexion|changer ma langue) /.test(t) && / (comment|ou|changer|modifier|oublie) /.test(t)) return P(220, { texte: brut })
  if (a(237) && / install(er|ation)? /.test(t) && / (ordinateur|pc|poste|windows|mac) /.test(t)) return P(237)

  // 161 : « ouvre la paie de Souissi ».
  if (a(161)) {
    const o2 = / (?:ouvre|va a|affiche|montre|7el|hel) (?:la )?(paie|pointage) (?:de |du |a |sur |pour )(?:site )?(.+?) $/.exec(t)
    if (o2 && !/ (mois|aujourdhui|hier|demain) /.test(o2[2])) return P(161, { quoi: o2[1], site: o2[2] })
  }
  // 173 : changer de société.
  if (a(173)) {
    const c = / (?:passe a|change (?:de|pour)|ouvre) (?:la )?societe (.+?) $/.exec(t) ?? / (?:passe a|bdel l) (.+?) $/.exec(t)
    if (c && (societe(c[1]) || / societe /.test(t))) return P(173, { texte: c[1] })
  }
  // 172 / 199 / 227 : les sociétés.
  if (a(227) && / (toutes les societes|tous les societes|toutes societes|groupe entier|kamlin les societes) /.test(t)) return P(227)
  if (a(199)) {
    const s = / (?:parle moi de|carte de|carte de la societe|resume de la societe|hdar 3la) (?:la societe )?(.+?) $/.exec(t)
    if (s && societe(s[1])) return P(199, { texte: societe(s[1]) })
  }
  if (a(172)) {
    const s = / combien (?:d agents|de personnes|de salaries|d employes) (?:a|chez|dans|pour|sur) (?:la societe )?(.+?) $/.exec(t)
    if (s && societe(s[1])) return P(172, { texte: societe(s[1]) })
  }
  // 271 : carte du superviseur.
  if (a(271)) { const s = / (?:parle moi du|carte du|resume du) superviseur (.+?) $/.exec(t); if (s) return P(271, { texte: s[1] }) }
  // 214 / 323 : superviseurs comparés.
  if (a(214)) { const s = / compare (?:les )?sites du superviseur (.+?) $/.exec(t); if (s) return P(214, { texte: s[1] }) }
  if (a(323) && / compare (?:les )?superviseurs /.test(t)) return P(323, periode ?? {})
  // 198 : carte du site.
  if (a(198)) {
    const s = / (?:parle moi d[ue]?|carte du|carte de|resume de) site (.+?) $/.exec(t)
    if (s) return P(198, { site: s[1] })
  }
  // 168 / 169 : superviseur du jour, contacts.
  if (a(169)) {
    const s = / (?:telephone|numero|tel|nmra|contact) (?:du |de la )?superviseur (?:d |de |du |a )?(?:site )?(.+?) $/.exec(t)
    if (s) return P(169, { site: s[1], quoi: 'superviseur' })
    const g = / (?:telephone|numero|tel|nmra) (?:de |d )(.+?) $/.exec(t)
    if (g && !/ (client|site) /.test(g[1])) return P(169, { agent: g[1], quoi: 'agent' })
  }
  if (a(168)) {
    const s = / (?:qui supervise|qui est le superviseur (?:de |du |d )?|superviseur (?:de |du |d )|chkoun superviseur (?:de )?) (?:site )?(.+?)(?: aujourdhui| demain)? $/.exec(t)
    if (s && !/ (sites|fiche|fiches) /.test(s[1])) return P(168, { site: s[1].replace(/^site /, ''), date: / demain /.test(t) ? decaler(jour, 1) : jour })
  }
  // 321 : pourquoi un site a sa couleur.
  if (a(321)) {
    const c = / pourquoi (?:le )?(?:site )?(.+?) (?:est|a) (?:orange|rouge|vert|en rouge|en orange) /.exec(t)
    if (c && !/ (fiche|fiches|net|salaire) /.test(` ${c[1]} `)) return P(321, { site: c[1].replace(/^site /, '') })
  }
  // 252 : adresse du site.
  if (a(252)) { const s = / (?:adresse|localisation|position|fin kayn) (?:du |de )?(?:site )?(.+?) $/.exec(t); if (s && / (adresse|localisation|position|site) /.test(t)) return P(252, { site: s[1].replace(/^site /, '') }) }
  // 253 : message à tout un site.
  if (a(253)) {
    const m = /message\s+(?:pour|a|à)\s+(?:tous\s+)?(?:les\s+agents\s+)?(?:de|du|d['’])?\s*(?:site\s+)?(.+?)\s*(?::|pour|pour leur dire)\s*(.+)$/i.exec(brut)
    if (m) return P(253, { site: m[1], texte: m[2] })
  }

  // 123 / 273 : deux mois.
  if (a(123) || a(273)) {
    const deux = [...t.matchAll(/ (janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)(?: (\d{4}))?/g)]
    const anPasse = / (meme mois l an (dernier|passe)|l an dernier|par rapport a l an dernier|annee derniere) /.test(t)
    if (/ compare|comparer|par rapport | (deux|2) mois /.test(t) && (deux.length >= 2 || anPasse)) {
      const mm = (m: RegExpMatchArray) => moisDuMot(m[1])!
      let m1: number, y1: number, m2: number, y2: number
      if (deux.length >= 2) {
        m1 = mm(deux[0]); m2 = mm(deux[1])
        y2 = deux[1][2] ? Number(deux[1][2]) : (m2 > mo ? an - 1 : an)
        y1 = deux[0][2] ? Number(deux[0][2]) : (m1 > mo ? an - 1 : an)
        if (!deux[0][2] && y1 === y2 && m1 === m2) y1 = y2 === an ? an - 1 : an
        if (!deux[0][2] && !deux[1][2] && m1 > m2) y1 = y2 - 1
      } else {
        const c = moisDe(); m2 = c.mois; y2 = c.annee; m1 = m2; y1 = y2 - 1
      }
      const site = siteNomme() ?? apres(/ (?:a|au|sur|pour) (?!l an)(.+?) $/)
      const s = site && !/^(l |le |la )?(annee|an|mois)/.test(site) && !moisDuMot(site.split(' ')[0]) ? site : undefined
      return P(s && a(273) ? 273 : 123, { annee: y1, mois: m1, annee2: y2, mois2: m2, site: s })
    }
  }
  // 142 : comparer deux agents (pas deux sites : « site » marqué par l'idée 117).
  if (a(142)) {
    const c = / compare (.+?) (?:et|avec|w) (.+?)(?: (ce|cette|le|la|du|depuis|en|sur|premier|deuxieme) .*)? $/.exec(t)
    if (c && !/ site /.test(t) && !estSite(c[1]) && !estSite(c[2]) && !moisDuMot(c[1].split(' ')[0]) && !/superviseur|societe/.test(c[1])) {
      return P(142, { agent: c[1], agent2: c[2], ...(periode ?? {}) })
    }
  }
  // 143 : le calendrier d'un agent.
  if (a(143)) {
    const c = / (?:montre|affiche|donne) (?:moi )?(?:le )?(?:mois|calendrier|planning) (?:de |d )(.+?) $/.exec(t) ?? / calendrier (?:de |d )(.+?) $/.exec(t)
    if (c && !/ site /.test(t)) {
      const m = moisDe()
      return P(143, { agent: nomPropre(c[1].replace(/ (janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)( \d{4})?/, '')), ...m })
    }
  }
  // 144 : pourquoi le net a changé.
  if (a(144)) {
    const c = / (?:pourquoi|ach mn sbab|3lach) (?:le )?(?:net|salaire|paie|khlas) (?:de |d )?(.+?) (?:a change|a baisse|a augmente|change|tbedel|nqes|zad)/.exec(t) ?? / ecart de (?:paie|net|salaire) (?:de |d )(.+?) $/.exec(t)
    if (c) return P(144, { agent: c[1] })
  }
  // 260 : agent mois par mois.
  if (a(260)) {
    const c = / (.+?) ce mois (?:et|compare au|par rapport au|vs) (?:le )?mois (?:dernier|passe) /.exec(t)
    if (c && c[1].split(' ').length <= 4) return P(260, { agent: nomPropre(c[1].replace(/^(jours de|presence de) /, '')) })
  }
  // 258 : simulation de transfert.
  if (a(258)) {
    const s = /(?:et\s+si\s+je\s+d[ée]place|simule\s+(?:le\s+)?(?:transfert|d[ée]placement)\s+(?:de\s+)?)\s*(.+?)\s+(?:a|à|au|vers|sur)\s+(?:site\s+|l['’]annexe\s+)?(.+?)\s*\??$/i.exec(brut)
    if (s) return P(258, { agent: s[1], site: s[2] })
  }
  // 301 : qui a remplacé qui.
  if (a(301)) { const r = / (?:qui a remplace|chkoun 3awed|remplacant de|remplacants de) (.+?)(?: ce mois| le mois dernier| en .+)? $/.exec(t); if (r) return P(301, { agent: r[1], ...moisDe() }) }
  // 314 : relevé de présence.
  if (a(314)) {
    const r = / releve (?:de presence )?(?:de |d )(.+?)(?: (du|de|entre|ce|le|depuis) .*)? $/.exec(t)
    if (r) return P(314, { agent: r[1], du: intervalle?.du ?? periode?.du ?? `${an}-${p2(mo)}-01`, au: intervalle?.au ?? periode?.au ?? jour })
  }
  // 315 : historique d'une fiche.
  if (a(315)) {
    const r = / (?:historique de la fiche (?:de |d )|qui a change (?:le |l )?(?:rib|telephone|adresse) (?:de |d ))(.+?) $/.exec(t)
    if (r) return P(315, { agent: r[1] })
  }
  // 197 : fiche complète.
  if (a(197)) {
    const r = / fiche (?:de |d )(.+?) (?:est )?complete /.exec(t)
    if (r) return P(197, { agent: r[1] })
    if (/ (fiches completes|score des fiches|completude|fiches les moins completes) /.test(t)) return P(197)
  }
  // 249 : certificat.
  if (a(249)) {
    const r = / certificat (?:medical |d arret )?(?:de |d )(.+?) (?:recu|arrive|est la|est arrive) /.exec(t)
    if (r) return P(249, { agent: r[1] })
    if (/ (malades sans certificat|certificats manquants|sans certificat) /.test(t)) return P(249)
  }
  // 250 : autres échéances.
  if (a(250)) {
    const e = /^(?:le|la|l['’])\s*(permis|certificat m[ée]dical|visite m[ée]dicale|assurance|carte de s[ée]jour|habilitation|attestation)\s+(?:de|d['’])\s*(.+?)\s+(?:expire|finit|se termine|est valable jusqu['’ ]?au)\s+(?:le\s+)?(.+)$/i.exec(brut)
    if (e) { const d = lireJour(decouper(e[3], o), jour, true).date; if (d) return P(250, { quoi: e[1], agent: e[2], date: futur(d) }) }
    if (/ (autres )?(documents|papiers) qui expirent /.test(t)) return P(250, { quoi: 'voir' })
  }
  // 153 encore : « mes rappels sur les fiches ».

  // 296 : note vocale.
  if (a(296)) { const n = / note vocale (?:pour|sur|a) (?:la fiche de )?(.+?) $/.exec(t); if (n) return P(296, { agent: n[1] }) }
  // 264 / 265 : agents récents.
  if (a(264) && / (reviens|retourne|rja3) (a|au|l) /.test(t)) return P(264, { agent: nomPropre(apres(/ (?:reviens|retourne|rja3) (?:a|au|l) (?:la fiche de |dernier agent)?(.*?) $/)) || undefined })
  if (a(265) && / agents (recents|consultes|vus recemment) /.test(t)) return P(265)

  // Les listes et les comptes, sans nom.
  const siteOuIci = siteNomme() ?? (/ (ce site|ici) /.test(t) ? '@ici' : undefined)
  const liste: [number, RegExp, Omit<Plus2, 'genre' | 'n'>?][] = [
    [125, / (controle|verifie|verification) (avant|pour) (l |d )?(impression|imprimer) /],
    [125, / avant (d )?imprimer les bulletins /],
    [124, / rapport (de fin de mois|du mois|mensuel) (pour (le )?client)?/, { site: siteOuIci, ...moisDe() }],
    [154, / (sites? oublies?|sites? sans pointage depuis) /],
    [155, / (agents qui reviennent|retours? d absence|reviennent apres) /],
    [156, / (remplacements|remplacants) sans recus? /, moisDe()],
    [157, / documents rh imprimes /, moisDe()],
    [158, / (controle des transferts|transferts a verifier|verifie les transferts) /, moisDe()],
    [150, / (temps gagne|combien d actions (as tu|tu as)|ce que tu as fait pour moi) /],
    [165, / (exporte|telecharge|enregistre) (la )?conversation /],
    [166, / (aucune absence|jamais absents?|zero absence|sans aucune absence) /, periode ?? { du: `${an}-01-01`, au: jour }],
    [167, / (agents? a remercier|agents? les plus fiables|remercier) /],
    [170, / (fins? de contrat sans remplacant|partent sans remplacant|departs sans remplacant) /],
    [171, / resume pour (le )?(patron|directeur|gerant|chef|boss) /, moisDe()],
    [175, / suivi des corrections /],
    [176, / remplacements par site /, moisDe()],
    [177, / (agents? a completer|apres (l )?import) /],
    [179, / (mes questions (passees|precedentes|d avant)|historique de mes questions) /],
    [180, / (heures chargees|heures calmes|quand (l equipe|on) utilise) /],
    [183, / (jours d affilee|serie de presence|plus longue serie|sans interruption) /, periode ?? { du: `${an}-01-01`, au: jour }],
    [187, / (ce que tu as appris|tu as appris|tes surnoms|surnoms appris) /],
    [188, / (que sais tu faire|tu sais faire|tes capacites|qu est ce que tu sais|t9der dir|tu peux faire quoi) /],
    [190, / pourquoi (tu refuses|tu as refuse|c est bloque|refuse|bloque) /],
    [200, / (sans repos|pas de repos|aucun repos|sans jour r) /],
    [201, / (nouveaux du mois|nouveaux agents|arrives ce mois|embauches du mois) /, moisDe()],
    [202, / (departs du mois|partis ce mois|sortis ce mois|sorties du mois) /, moisDe()],
    [203, / effectif (sur l annee|mois par mois|par mois|de l annee) /, { annee: an }],
    [208, / astuce /],
    [215, / (agents? les plus remplaces|plus remplaces) /, moisDe()],
    [216, / (quel jour (a |de la semaine )?(le )?plus d absences|absences par jour de la semaine) /, { site: siteOuIci, ...(periode ?? {}) }],
    [217, / (cases (restent|reste|a remplir|vides)|avancement du jour|combien reste a remplir) /, { site: siteOuIci }],
    [218, / (avancement par superviseur|ou en (sont|est) (les |chaque )?superviseurs?) /],
    [221, / qui (peut|a le droit de|peut faire) /, { texte: brut }],
    [222, / (qui a change (un |les |des )?(interrupteur|reglage|option)s?|changements de reglages) /],
    [225, / qui travaille (le )?(1|premier|\d{1,2}) /, { date: futur(lireJour(mots, jour, true).date) }],
    [226, / (feries? du mois et qui travaille|prevus (les|sur les) (jours )?feries|agents? (prevus )?(les |sur les )?jours feries) /, moisDe()],
    [228, / (exporte|export|sors) (les |la liste des )?agents /, { site: siteOuIci, texte: brut }],
    [229, / (imprime|imprimer|sors) (la )?(feuille|fiche) (de presence|vierge|de controle) /, { site: siteOuIci ?? (apres(/ (?:pour|a|au|sur) (?!demain|aujourdhui)(?!.* (?:pour|a|au|sur) )(.+?) $/) || undefined), date: lireJour(mots, jour, false).date ?? jour }],
    [230, / telephones? en double /], [231, / (formats? faux|mauvaise longueur|rib ou cnss faux|cnss faux|rib faux) /],
    [232, / (proches? de la retraite|bientot (a la )?retraite) /], [233, / (moins de 18|mineurs?) /],
    [236, / (sauvegarde a marche|rapport de sauvegarde|derniere sauvegarde) /], [239, / bilan du vendredi /],
    [243, / (que s est il passe|ce qui s est passe|quoi w9e3|quoi wqe3|quoi wq3|histoire de la journee|resume de la journee) /, { date: lireJour(mots, jour, true).date ?? undefined }],
    [246, / (personnes a appeler|qui appeler|a appeler aujourdhui|absents sans motif) /],
    [248, / (dates de retour|qui doit revenir|retours prevus|pas revenus) /],
    [254, / resume en arabe /, { site: siteOuIci }],
    [255, / rapport (hebdomadaire|de la semaine) /],
    [259, / (manques de la semaine|risquent de manquer|manques? la semaine prochaine) /],
    [266, / heure des donnees /],
    [272, / fiches (des superviseurs )?(du jour )?incompletes? /],
    [274, / remplacants (de|pour) demain /],
    [275, / (agents disponibles|qui peut combler|agents libres pour) /],
    [277, / (saisies? bizarres?|cases? inhabituelles?|saisies? inhabituelles?) /, moisDe()],
    [280, / (plus de|au moins) (\d+) ans (dans la societe|d anciennete|de service|chez nous) /, { nombre: Number(/ (?:plus de|au moins) (\d+) ans/.exec(t)?.[1] ?? 5) }],
    [281, / sans (numero )?cnss /], [282, / (par quartier|par ville|par lieu d habitation|habitent ou) /],
    [283, / transferts du mois /, moisDe()], [284, / transferts repetes /], [285, / (rotation par site|arrivees et departs) /],
    [286, / nouveaux? agents? sans site /], [287, / rappel de cloture /],
    [293, / (ca a enregistre|c est enregistre|bien enregistre|wach tsejjel|wach tsajel|tsajlat) /],
    [294, / utilisateurs inactifs /], [295, / comptes a desactiver /],
    [300, / (question d hier|meme question qu hier|refais la question) /],
    [302, / (jours de remplacement|remplacements par remplacant) /, moisDe()],
    [303, / (documents a rendre|pas rendu|n ont pas rendu) /], [304, / contrats? non signes? /], [305, / documents rh en attente /],
    [306, / telephones? (invalides?|faux|pas marocains?) /], [307, / rib en double /], [308, / age moyen /], [309, / repartition par poste /],
    [311, / (sites? termines?|marches? (finis|termines)) /], [316, / (changements de rib|rib modifies) /], [317, / controle avant (le )?virement /, moisDe()],
    [320, / (etat des sites|couleur des sites|sites en couleur) /],
    [322, / (reduire les absences|conseils? (sur les )?absences) /, { site: siteOuIci }],
    [324, / corrections apres (la )?cloture /, moisDe()], [325, / qui a touche /, moisDe()],
    [329, / (conflits? conge presence|en conge marques? presents?|conge et presence) /, moisDe()],
    [330, / calendrier des conges /, moisDe()],
    [289, / (petite fenetre|fenetre flottante) /], [288, / mode (sombre|nuit|clair|jour) /, { quoi: / mode (clair|jour) /.test(t) ? 'clair' : 'sombre' }],
    [269, / (grand texte|texte plus grand|plus gros|texte normal) /, { quoi: / texte normal / .test(t) ? 'normal' : 'grand' }],
    [139, / mode (debutant|normal|expert) /, { quoi: / debutant /.test(t) ? 'oui' : 'non' }],
    [138, / partage (mes|ce|les) (surnoms?|raccourcis?) /],
    [140, / (comment s ecrit|orthographe de|comment on ecrit) /, { texte: apres(/ (?:comment s ecrit|orthographe de|comment on ecrit) (.+?) $/) }],
    [141, / liste du client /, { site: siteOuIci ?? (apres(/ (?:avec|a|pour|de) (.+?) $/) || undefined) }],
    [152, / (resume (ce|le) (fichier|contrat|pdf)|dates (importantes )?du (contrat|fichier)) /],
    [126, / (commence par|dont le nom commence) /, { site: siteOuIci ?? apres(/ (?:de|a|sur) (.+?) dont /), texte: apres(/ commence par (\S+)/) }],
    [128, / (c est quand|quand (est|tombe|commence)|date (de |du )) (le )?(ramadan|l aid|aid|3id|aid el) /],
    [136, / (mes )?epingles /], [162, / assistant en (bleu|vert|violet|orange|rose|gris|noir) /, { quoi: apres(/ assistant en (\S+)/) }],
    [159, / (est (cloture|valide|ferme|paye)|statut du mois|mois (est )?valide|wach (tsed|tsala)) /, moisDe()],
  ]
  for (const [n, re, x] of liste) if (a(n) && re.test(t)) return P(n, x ?? {})
  // 135 sans « à qui » : un numéro seul de 10 chiffres.
  if (a(135) && /^\s*0[5-8][\d\s.]{8,12}\s*$/.test(brut)) return P(135, { texte: brut.replace(/[\s.]/g, '') })
  return null
}

/** Exemples (suggestions) des idées 121 à 330. */
export const EXEMPLES_IDEES2: [number, string][] = [
  [123, 'Compare décembre avec décembre 2025'], [124, 'Rapport de fin de mois pour …'], [125, 'Contrôle avant impression des bulletins'],
  [126, 'L’agent de … dont le nom commence par K'], [127, '22 × 2 800'], [129, 'À quoi sert l’interrupteur … ?'], [132, 'Préviens-moi quand … sera rempli'],
  [133, 'Ma checklist : …'], [135, 'À qui est le numéro 06…'], [139, 'Mode débutant'], [142, 'Compare … et … ce trimestre'],
  [143, 'Montre le mois de …'], [144, 'Pourquoi le net de … a changé ?'], [150, 'Temps gagné'], [154, 'Sites oubliés'], [155, 'Agents qui reviennent'],
  [156, 'Remplacements sans reçu'], [157, 'Documents RH imprimés ce mois'], [158, 'Contrôle des transferts'], [159, 'Novembre est clôturé ?'],
  [160, 'Où je change le plafond d’heures ?'], [161, 'Ouvre la paie de …'], [165, 'Exporte la conversation en PDF'], [166, 'Qui n’a eu aucune absence cette année ?'],
  [167, 'Agents à remercier'], [168, 'Qui supervise … aujourd’hui ?'], [169, 'Téléphone du superviseur de …'], [170, 'Fins de contrat sans remplaçant'],
  [171, 'Résumé pour le patron'], [172, 'Combien d’agents a … ?'], [176, 'Remplacements par site'], [177, 'Agents à compléter'], [179, 'Mes questions passées'],
  [180, 'Heures chargées'], [183, 'Qui a travaillé le plus de jours d’affilée ?'], [187, 'Ce que tu as appris'], [188, 'Qu’est-ce que tu sais faire ?'],
  [192, 'Mets … en congé du 2 au 10'], [193, 'Déplace tous les agents de l’annexe … vers …'], [194, 'Comble les trous de ce site'], [195, '… travaille du lundi au vendredi'],
  [197, 'Fiches complètes'], [198, 'Parle-moi du site …'], [200, 'Agents sans repos'], [201, 'Nouveaux du mois'], [202, 'Départs du mois'], [203, 'Effectif sur l’année'],
  [210, 'FAQ'], [213, 'Surveille …'], [215, 'Agents les plus remplacés ce mois'], [216, 'Quel jour a le plus d’absences à … ?'],
  [217, 'Combien de cases restent à remplir aujourd’hui ?'], [218, 'Avancement par superviseur'], [220, 'Comment changer mon mot de passe ?'], [221, 'Qui peut valider la paie ?'],
  [222, 'Qui a changé un interrupteur cette semaine ?'], [223, 'Signale un bug : …'], [225, 'Qui travaille le 1er janvier ?'], [226, 'Fériés du mois et qui travaille'],
  [227, 'Total des agents de toutes les sociétés'], [228, 'Exporte les agents de … avec leur téléphone en Excel'], [229, 'Imprime la feuille de présence de demain pour …'],
  [230, 'Téléphones en double'], [231, 'RIB ou CNSS faux'], [232, 'Proches de la retraite'], [233, 'Agents mineurs'], [236, 'La sauvegarde a marché ?'],
  [237, 'Comment installer Pointage sur un nouvel ordinateur ?'], [243, 'Que s’est-il passé hier ?'], [245, 'Mes agents suivis'], [246, 'Personnes à appeler aujourd’hui'],
  [247, '… malade, revient lundi'], [248, 'Dates de retour'], [249, 'Malades sans certificat'], [251, 'Contact client de …'], [252, 'Adresse du site …'],
  [254, 'Résumé en arabe de …'], [255, 'Rapport de la semaine'], [256, 'Préviens-moi si … a plus de 3 absents'], [259, 'Manques de la semaine prochaine'],
  [272, 'Fiches incomplètes aujourd’hui'], [274, 'Remplaçants de demain'], [275, 'Agents disponibles'], [277, 'Saisies bizarres'], [280, 'Qui a plus de 5 ans dans la société ?'],
  [281, 'Agents sans CNSS'], [282, 'Agents par ville'], [283, 'Transferts du mois'], [285, 'Rotation par site'], [288, 'Mode sombre'], [293, 'Ça a enregistré ?'],
  [294, 'Utilisateurs inactifs'], [295, 'Comptes à désactiver'], [297, 'Traduis en arabe : …'], [298, 'Écris 2 345,50 en lettres'], [299, 'C’est quoi l’AMO ?'],
  [300, 'Refais la question d’hier'], [301, 'Qui a remplacé … ce mois ?'], [302, 'Jours de remplacement par remplaçant'], [303, 'Documents à rendre'],
  [304, 'Contrats non signés'], [306, 'Téléphones invalides'], [307, 'RIB en double'], [308, 'Âge moyen par site'], [309, 'Répartition par poste'], [310, 'Postes vacants'],
  [311, 'Sites terminés'], [314, 'Relevé de présence de … du 1 au 15'], [315, 'Historique de la fiche de …'], [317, 'Contrôle avant virement'], [318, 'Agent matricule …'],
  [319, 'Mémo : …'], [320, 'État des sites'], [322, 'Comment réduire les absences à … ?'], [323, 'Compare les superviseurs'], [324, 'Corrections après clôture'],
  [325, 'Qui a touché novembre ?'], [328, 'Congé annuel pour … du 2 au 15'], [329, 'Conflits congé présence'], [330, 'Calendrier des congés'],
]

// Ce qui reste exporté pour les essais.
export { VIDES as _VIDES, reste as _reste }
