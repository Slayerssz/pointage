-- ═══════════════════════════════════════════════════════════════════
-- 145 — L'ASSISTANT : LES 119 IDÉES D'AYOUB (23 déc. 2026, BLOC 130)
--
-- Liste validée par AYOUB le 23 déc. (listes A à D, 1 à 120, la 26
-- retirée). Rien d'extérieur : pas d'IA, rien ne sort du serveur.
--
-- 1. 112 interrupteurs neufs, allumés ; les 7 idées déjà faites gardent
--    leur interrupteur d'avant (7, 10, 15, 21, 22, 58, 118).
-- 2. assistant_partage : ce que l'assistant garde entre les comptes
--    (notes et rappels pour un collègue, tableaux partagés, journal de
--    l'assistant, avis, signalements, objectifs, droits). Les comptes
--    cachés (propriétaire, développeurs) n'y apparaissent pour personne
--    d'autre qu'eux.
-- 3. assistant_memoire.preferences : surnoms, ton, longueur, répétitions
--    de chaque compte.
-- 4. La version de chaque poste (« quels postes ne sont pas à jour ? ») :
--    postes_connexion.version_app, noter_version_poste, versions_des_postes.
-- 5. assistant_tableau_de_bord : les questions et actions les plus faites.
--
-- Ni la paie ni le pointage ne changent : aucune fonction de paie ou de
-- pointage n'est touchée.
--
-- Annuler :
--   drop function public.assistant_tableau_de_bord(uuid);
--   drop function public.versions_des_postes();
--   drop function public.noter_version_poste(text, text);
--   alter table public.postes_connexion drop column version_app, drop column version_le;
--   alter table public.assistant_memoire drop column preferences;
--   drop table public.assistant_partage;
--   et rejouer parametres_programme_connus() d'avant (sauvegardée avant
--   le lancement sur la base réelle).
-- ═══════════════════════════════════════════════════════════════════

-- ═══════ 1. LES INTERRUPTEURS ═══════
do $$
declare d text := pg_get_functiondef('public.parametres_programme_connus()'::regprocedure);
begin
  if position('opt_asst_cloture_checklist' in d) > 0 then return; end if;
  d := replace(d, '  ) as t(cle, libelle, aide, defaut, genre, secret);', $v$,
    -- BLOC 130 — les 119 idées de l'assistant (23 déc. 2026).
    ('opt_asst_cloture_checklist', 'Assistant 1 : Checklist de clôture du mois',
     '« Le mois est prêt à clôturer ? » : jours vides, fiches manquantes, agents à corriger, demandes en attente.',
     'oui', 'oui_non', false),
    ('opt_asst_anomalies_motifs', 'Assistant 2 : Détecteur d’anomalies',
     '« Anomalies » : agents absents toujours le même jour de la semaine, sites dont les absences montent d’un coup.',
     'oui', 'oui_non', false),
    ('opt_asst_apercu_paie', 'Assistant 3 : Aperçu de paie par agent',
     '« Combien va toucher Karim ce mois ? » : jours, extras, retenues et net de sa ligne de paie. Rien n’est recalculé.',
     'oui', 'oui_non', false),
    ('opt_asst_changements', 'Assistant 4 : Ce qui a changé',
     '« Qu’est-ce qui a changé aujourd’hui sur Souissi ? » : les modifications du journal depuis le matin.',
     'oui', 'oui_non', false),
    ('opt_asst_qui_a_fait', 'Assistant 5 : Qui a fait quoi',
     '« Qui a modifié le pointage de Karim le 12 ? » : la réponse du journal.',
     'oui', 'oui_non', false),
    ('opt_asst_remplir_semaine', 'Assistant 6 : Remplir une semaine',
     '« Marque la semaine présente pour ce site » : toutes les cases vides de la semaine, avec une confirmation.',
     'oui', 'oui_non', false),
    ('opt_asst_trouver_remplacant', 'Assistant 8 : Trouver un remplaçant',
     '« Qui peut remplacer Nadia demain ? » : les agents et remplaçants libres, les plus proches d’abord.',
     'oui', 'oui_non', false),
    ('opt_asst_alertes_echeances', 'Assistant 9 : Alertes contrats et C.I.N.',
     '« Échéances du mois » : contrats qui finissent et C.I.N. qui expirent ce mois, ensemble.',
     'oui', 'oui_non', false),
    ('opt_asst_fin_journee', 'Assistant 11 : Vérification de fin de journée',
     'Après 17 h, une fois par jour : les sites sans pointage aujourd’hui.',
     'oui', 'oui_non', false),
    ('opt_asst_graphiques', 'Assistant 12 : Graphiques à la demande',
     '« Montre les absences par site en graphique » : dessiné dans la conversation.',
     'oui', 'oui_non', false),
    ('opt_asst_imprimer', 'Assistant 13 : Imprimer depuis la conversation',
     '« Imprime le bulletin de Karim » : ouvre les bulletins sur lui, prêts à imprimer.',
     'oui', 'oui_non', false),
    ('opt_asst_boutons_suite', 'Assistant 14 : Réponses avec boutons',
     'Sous les réponses : ouvrir l’écran, exporter, imprimer.',
     'oui', 'oui_non', false),
    ('opt_asst_rapports_programmes', 'Assistant 16 : Rapports programmés',
     '« Chaque lundi, donne-moi les absences de la semaine passée » : la réponse arrive le jour venu, à l’ouverture.',
     'oui', 'oui_non', false),
    ('opt_asst_carte_agent', 'Assistant 17 : Carte profil agent',
     '« Parle-moi de Karim » : site, ancienneté, contrat, absences, dernière paie.',
     'oui', 'oui_non', false),
    ('opt_asst_classements', 'Assistant 18 : Classements',
     '« Top 10 des agents avec le plus d’absences cette année ».',
     'oui', 'oui_non', false),
    ('opt_asst_comparer_sites', 'Assistant 19 : Comparaison de sites',
     '« Compare Souissi et Agdal ce mois » : côte à côte.',
     'oui', 'oui_non', false),
    ('opt_asst_dates_libres', 'Assistant 20 : Dates et nombres écrits librement',
     '« 15 dec », « lkhmis jay », « fin du mois », « dans deux jours ».',
     'oui', 'oui_non', false),
    ('opt_asst_surnoms', 'Assistant 23 : Surnoms',
     '« Karim c’est Abdelkarim Benali » : retenu pour ce compte, et compris ensuite.',
     'oui', 'oui_non', false),
    ('opt_asst_garde_fou', 'Assistant 24 : Garde-fou',
     'Avant une action, il prévient si elle semble fausse : jour de repos, jour férié, agent sorti, date à venir.',
     'oui', 'oui_non', false),
    ('opt_asst_expliquer_ecran', 'Assistant 25 : Expliquer l’écran',
     '« Que veut dire la colonne RT ? » : les colonnes et les boutons expliqués.',
     'oui', 'oui_non', false),
    ('opt_asst_suggestions_saisie', 'Assistant 27 : Suggestions de saisie',
     'Pendant qu’on tape, il propose la fin de la question.',
     'oui', 'oui_non', false),
    ('opt_asst_grande_fenetre', 'Assistant 28 : Grande fenêtre',
     'Un bouton pour ouvrir l’assistant en grand ou sur le côté de la page.',
     'oui', 'oui_non', false),
    ('opt_asst_journal_assistant', 'Assistant 29 : Journal de l’assistant',
     '« Journal de l’assistant » : ce qu’il a fait, pour qui et quand.',
     'oui', 'oui_non', false),
    ('opt_asst_droits', 'Assistant 30 : Droits par utilisateur',
     '« Droits de l’assistant » : l’administrateur choisit qui peut le laisser agir.',
     'oui', 'oui_non', false),
    ('opt_asst_controle_paie', 'Assistant 31 : Contrôle de la paie avant validation',
     '« Contrôle la paie » : les lignes qui changent beaucoup par rapport au mois dernier.',
     'oui', 'oui_non', false),
    ('opt_asst_pourquoi_rouge', 'Assistant 32 : Pourquoi c’est rouge',
     '« Pourquoi la fiche de Karim est orange ? » : ce qui manque ou ne va pas.',
     'oui', 'oui_non', false),
    ('opt_asst_corriger', 'Assistant 33 : Corrige-le pour moi',
     'Après l’explication, il propose de corriger ce qui peut l’être (espaces, majuscules), avec confirmation.',
     'oui', 'oui_non', false),
    ('opt_asst_motifs_absence', 'Assistant 34 : Motifs d’absence',
     '« Pourquoi Karim était absent le 9 ? » : le congé, la note ou le document enregistré.',
     'oui', 'oui_non', false),
    ('opt_asst_surveillance_heures', 'Assistant 35 : Surveillance des heures',
     '« Qui approche son plafond d’heures ? » : les agents à 90 % ou plus de leur plafond du mois.',
     'oui', 'oui_non', false),
    ('opt_asst_manque_effectif', 'Assistant 36 : Manque d’effectif',
     '« Quels sites manquent d’agents aujourd’hui ? » : effectif comparé au pointage du jour.',
     'oui', 'oui_non', false),
    ('opt_asst_suivi_superviseurs', 'Assistant 37 : Suivi des superviseurs',
     '« Quel superviseur n’a pas envoyé la fiche du jour ? »',
     'oui', 'oui_non', false),
    ('opt_asst_a_faire_admin', 'Assistant 38 : À faire du jour pour chaque admin',
     '« Mes tâches » : vos rappels, notes reçues et ce qui est en retard, pour vous seul.',
     'oui', 'oui_non', false),
    ('opt_asst_reporter_rappel', 'Assistant 39 : Reporter un rappel',
     '« Rappelle-moi dans une heure » sur n’importe quelle alerte ou rappel.',
     'oui', 'oui_non', false),
    ('opt_asst_brouillons_messages', 'Assistant 40 : Brouillons de messages',
     '« Écris un message à Karim pour… » : un court message WhatsApp à copier. Rien n’est envoyé.',
     'oui', 'oui_non', false),
    ('opt_asst_recherche_documents', 'Assistant 41 : Recherche de documents',
     '« Trouve le contrat de Karim » : ouvre le document enregistré.',
     'oui', 'oui_non', false),
    ('opt_asst_documents_manquants', 'Assistant 42 : Documents manquants',
     '« Quels agents n’ont pas de contrat ou de photo ? »',
     'oui', 'oui_non', false),
    ('opt_asst_anniversaires', 'Assistant 43 : Anniversaires et ancienneté',
     '« Anniversaires du mois » : naissances et années de service.',
     'oui', 'oui_non', false),
    ('opt_asst_jours_feries', 'Assistant 44 : Jours fériés',
     '« Le 11 janvier est férié ? », « Prochain férié » : les fériés marocains de Pointage.',
     'oui', 'oui_non', false),
    ('opt_asst_et_si', 'Assistant 45 : Et si',
     '« Et si Karim travaille 3 jours de plus ? » : l’écart estimé, sans rien enregistrer.',
     'oui', 'oui_non', false),
    ('opt_asst_tendances', 'Assistant 46 : Tendances d’un mois à l’autre',
     '« Les absences augmentent ? » : six mois en petit graphique.',
     'oui', 'oui_non', false),
    ('opt_asst_chiffre_rapide', 'Assistant 47 : Chiffre rapide',
     '« Combien d’agents aujourd’hui ? » : un grand chiffre.',
     'oui', 'oui_non', false),
    ('opt_asst_filtres_parles', 'Assistant 48 : Filtres en langage naturel',
     '« Montre seulement les agents de Souissi » : la liste filtrée, ou le filtre posé sur la Paie.',
     'oui', 'oui_non', false),
    ('opt_asst_trier_parle', 'Assistant 49 : Trier en parlant',
     '« Trie par salaire le plus haut » : le tableau trié dans la conversation.',
     'oui', 'oui_non', false),
    ('opt_asst_aller_date', 'Assistant 50 : Aller à une date',
     '« Ouvre le pointage de mardi dernier » : la journée, et le bouton pour la grille.',
     'oui', 'oui_non', false),
    ('opt_asst_plusieurs_etapes', 'Assistant 51 : Commandes en plusieurs étapes',
     '« Transfère Karim à Agdal et marque-le présent aujourd’hui » : une seule confirmation.',
     'oui', 'oui_non', false),
    ('opt_asst_resume_avant', 'Assistant 52 : Résumé avant confirmation',
     'Avant une grosse action, la liste case par case : avant → après.',
     'oui', 'oui_non', false),
    ('opt_asst_lecture_seule', 'Assistant 53 : Mode lecture seule',
     'Pour un utilisateur donné : il peut poser des questions, jamais agir (réglé dans « Droits de l’assistant »).',
     'oui', 'oui_non', false),
    ('opt_asst_reponses_rapides', 'Assistant 54 : Réponses rapides',
     'Une question déjà posée dans la minute répond tout de suite.',
     'oui', 'oui_non', false),
    ('opt_asst_hors_connexion', 'Assistant 55 : Réponses hors connexion',
     'Sans connexion, il redonne la dernière réponse connue à la même question, avec son heure.',
     'oui', 'oui_non', false),
    ('opt_asst_ton', 'Assistant 56 : Ton des réponses',
     '« Parle-moi en darija », « en français simple », « formel » : retenu pour vous.',
     'oui', 'oui_non', false),
    ('opt_asst_longueur', 'Assistant 57 : Longueur des réponses',
     '« Réponses courtes » ou « détaillées » : retenu pour vous.',
     'oui', 'oui_non', false),
    ('opt_asst_copier', 'Assistant 59 : Copier la réponse',
     'Un bouton pour copier une réponse ou un tableau.',
     'oui', 'oui_non', false),
    ('opt_asst_avis', 'Assistant 60 : Boutons d’avis',
     'Pouce en haut ou en bas sous chaque réponse.',
     'oui', 'oui_non', false),
    ('opt_asst_alerte_proactive', 'Assistant 61 : Alerte proactive',
     'Après 10 h, il prévient le premier s’il reste des sites sans pointage, même fermé.',
     'oui', 'oui_non', false),
    ('opt_asst_routine', 'Assistant 62 : Apprend la routine',
     'Si vous regardez souvent le même site, il commence la journée par son résumé.',
     'oui', 'oui_non', false),
    ('opt_asst_bilan_hebdo', 'Assistant 63 : Bilan hebdomadaire',
     'Le lundi : le résumé de la semaine passée sur tous les sites.',
     'oui', 'oui_non', false),
    ('opt_asst_paie_guidee', 'Assistant 64 : Validation de la paie guidée',
     '« Guide-moi pour valider la paie » : les étapes, avec où on en est.',
     'oui', 'oui_non', false),
    ('opt_asst_doublons', 'Assistant 65 : Doublons',
     '« Doublons » : agents saisis deux fois ou avec la même C.I.N.',
     'oui', 'oui_non', false),
    ('opt_asst_nettoyage', 'Assistant 66 : Nettoyage des données',
     '« Fiches sans téléphone ou sans RIB » : la liste à corriger.',
     'oui', 'oui_non', false),
    ('opt_asst_sante_site', 'Assistant 67 : Note de santé du site',
     '« Note des sites » : un score simple par site (absences, fiches en retard, jours vides).',
     'oui', 'oui_non', false),
    ('opt_asst_fiabilite_agent', 'Assistant 68 : Note de fiabilité de l’agent',
     '« Fiabilité de Karim » : sa présence sur trois mois.',
     'oui', 'oui_non', false),
    ('opt_asst_prevision', 'Assistant 69 : Prévision',
     '« Combien d’absences en janvier ? » : d’après les mois passés.',
     'oui', 'oui_non', false),
    ('opt_asst_cout_site', 'Assistant 70 : Coût par site',
     '« Combien coûte Souissi ce mois ? » : d’après les lignes de paie.',
     'oui', 'oui_non', false),
    ('opt_asst_renouvellements', 'Assistant 71 : Renouvellements',
     '« Qui dois-je renouveler le mois prochain ? »',
     'oui', 'oui_non', false),
    ('opt_asst_solde_conges', 'Assistant 72 : Solde de congés',
     '« Combien de jours de congé reste-t-il à Karim ? »',
     'oui', 'oui_non', false),
    ('opt_asst_planning_conges', 'Assistant 73 : Planning des congés',
     '« Qui est en congé la semaine prochaine ? » : un petit calendrier.',
     'oui', 'oui_non', false),
    ('opt_asst_conflits_conges', 'Assistant 74 : Conflit de congés',
     '« Conflits de congés » : deux agents du même poste et du même site en congé le même jour.',
     'oui', 'oui_non', false),
    ('opt_asst_sources', 'Assistant 75 : Réponses avec sources',
     'Chaque réponse dit d’où viennent les chiffres, avec un bouton pour ouvrir l’écran.',
     'oui', 'oui_non', false),
    ('opt_asst_doute', 'Assistant 76 : Doute exprimé',
     'Quand un nom de site est deviné, il le dit et propose les autres.',
     'oui', 'oui_non', false),
    ('opt_asst_question_retour', 'Assistant 77 : Question de retour',
     'S’il manque un nom, il le demande, et votre réponse complète la question.',
     'oui', 'oui_non', false),
    ('opt_asst_langues_melangees', 'Assistant 78 : Langues mélangées',
     'Une phrase qui mélange français, darija et anglais (« chkoun absent today ? »).',
     'oui', 'oui_non', false),
    ('opt_asst_lecture_voix', 'Assistant 79 : Réponses à voix haute',
     'Un bouton 🔊 lit la réponse, avec les voix de l’ordinateur seulement.',
     'oui', 'oui_non', false),
    ('opt_asst_pointage_liste', 'Assistant 80 : Pointage à la voix',
     '« Karim présent, Nadia absente » : plusieurs cases d’un coup, avec confirmation (dicté si l’ordinateur reconnaît la voix).',
     'oui', 'oui_non', false),
    ('opt_asst_photo_pointage', 'Assistant 81 : Photo vers pointage',
     'Photo d’une fiche imprimée : les noms et lettres lus, à vérifier avant d’écrire. L’écriture à la main est mal lue.',
     'oui', 'oui_non', false),
    ('opt_asst_excel_pointage', 'Assistant 82 : Excel vers pointage',
     'Déposer un Excel ou un CSV (nom, lettre ou une colonne par jour) : aperçu, puis import confirmé.',
     'oui', 'oui_non', false),
    ('opt_asst_exporter', 'Assistant 83 : Tout exporter',
     'Sous un tableau : PDF ou Excel.',
     'oui', 'oui_non', false),
    ('opt_asst_partager', 'Assistant 84 : Partager une réponse',
     'Envoyer un tableau à un autre utilisateur de Pointage : il le voit à l’ouverture de son assistant.',
     'oui', 'oui_non', false),
    ('opt_asst_notes_equipe', 'Assistant 85 : Notes d’équipe',
     '« Note pour Hasnae : … » : affichée quand elle ouvre l’assistant.',
     'oui', 'oui_non', false),
    ('opt_asst_resume_retour', 'Assistant 86 : Résumé de retour',
     '« Qu’est-ce qui s’est passé pendant mon absence ? » depuis votre dernière visite.',
     'oui', 'oui_non', false),
    ('opt_asst_periode', 'Assistant 87 : Recherche par période',
     '« Absences entre le 5 et le 15 ».',
     'oui', 'oui_non', false),
    ('opt_asst_taches_recurrentes', 'Assistant 88 : Tâches récurrentes',
     '« Chaque 25, rappelle-moi de préparer le virement ».',
     'oui', 'oui_non', false),
    ('opt_asst_tutoriels', 'Assistant 89 : Mini tutoriels',
     '« Comment clôturer un mois ? » : le guide pas à pas, une étape à la fois.',
     'oui', 'oui_non', false),
    ('opt_asst_tour_nouveautes', 'Assistant 90 : Tour des nouveautés',
     'Après une mise à jour, un message dit ce qui est nouveau.',
     'oui', 'oui_non', false),
    ('opt_asst_controle_cnss', 'Assistant 91 : Contrôle CNSS',
     '« Contrôle CNSS » : jours payés de la paie qui ne collent pas au pointage.',
     'oui', 'oui_non', false),
    ('opt_asst_virement', 'Assistant 92 : Préparation du virement',
     '« Prépare l’ordre de virement de décembre » : ouvre les paiements du mois, à vérifier.',
     'oui', 'oui_non', false),
    ('opt_asst_avances', 'Assistant 93 : Avances sur salaire',
     '« Combien d’avances a pris Karim ce mois ? » et leur effet sur le net.',
     'oui', 'oui_non', false),
    ('opt_asst_solde_depart', 'Assistant 94 : Fin de contrat expliquée',
     '« Que doit-on payer à Karim s’il part ? » : aperçu estimé du solde de tout compte.',
     'oui', 'oui_non', false),
    ('opt_asst_fiche_vs_pointage', 'Assistant 95 : Comparaison fiches superviseurs',
     '« Écarts fiche et pointage hier » : ce que la fiche dit et ce que la grille porte.',
     'oui', 'oui_non', false),
    ('opt_asst_retards_superviseurs', 'Assistant 96 : Retards récurrents',
     '« Superviseurs souvent en retard » : sur les 30 derniers jours.',
     'oui', 'oui_non', false),
    ('opt_asst_site_sans_superviseur', 'Assistant 97 : Site sans superviseur',
     '« Sites sans superviseur » : avec des agents mais personne pour la fiche.',
     'oui', 'oui_non', false),
    ('opt_asst_agents_sans_site', 'Assistant 98 : Agents sans site',
     '« Agents sans site » : ceux qui attendent dans une annexe « Tous ».',
     'oui', 'oui_non', false),
    ('opt_asst_annexes_vides', 'Assistant 99 : Annexes vides',
     '« Annexes vides » : sans agent, avec la proposition de les supprimer (confirmation, corbeille 30 jours).',
     'oui', 'oui_non', false),
    ('opt_asst_corbeille', 'Assistant 100 : Corbeille',
     '« Qu’est-ce qui a été supprimé ce mois ? » et « restaure … », avec confirmation.',
     'oui', 'oui_non', false),
    ('opt_asst_sauvegarde', 'Assistant 101 : Sauvegarde à la demande',
     '« Fais une sauvegarde maintenant » : le classeur Excel du mois (paie et pointage).',
     'oui', 'oui_non', false),
    ('opt_asst_etat_logiciel', 'Assistant 102 : État du logiciel',
     '« Tout marche bien ? » : vitesse, connexion, version de ce poste et des autres.',
     'oui', 'oui_non', false),
    ('opt_asst_postes_a_jour', 'Assistant 103 : Postes pas à jour',
     '« Quels postes n’ont pas la dernière version ? »',
     'oui', 'oui_non', false),
    ('opt_asst_qui_connecte', 'Assistant 104 : Qui est connecté',
     '« Qui travaille sur Pointage en ce moment ? »',
     'oui', 'oui_non', false),
    ('opt_asst_resume_utilisateur', 'Assistant 105 : Résumé par utilisateur',
     '« Qu’a fait Hasnae aujourd’hui ? » d’après le journal.',
     'oui', 'oui_non', false),
    ('opt_asst_rappel_utilisateur', 'Assistant 106 : Rappel à un utilisateur',
     '« Rappelle à Hasnae de vérifier Souissi demain » : affiché à sa connexion.',
     'oui', 'oui_non', false),
    ('opt_asst_objectifs', 'Assistant 107 : Objectifs du mois',
     '« Objectif : zéro fiche en retard » et « Où en sont les objectifs ? »',
     'oui', 'oui_non', false),
    ('opt_asst_questions_du_jour', 'Assistant 108 : Questions du jour',
     'Chaque matin, 3 questions utiles selon ce qui se passe.',
     'oui', 'oui_non', false),
    ('opt_asst_mode_reunion', 'Assistant 109 : Mode réunion',
     '« Mode réunion » : un résumé d’une page à imprimer.',
     'oui', 'oui_non', false),
    ('opt_asst_agenda_semaine', 'Assistant 110 : Agenda de la semaine',
     '« Agenda de la semaine » : fins de contrat, congés, fériés, fin du mois.',
     'oui', 'oui_non', false),
    ('opt_asst_recherche_notes', 'Assistant 111 : Recherche dans les notes',
     '« Cherche “clé” dans les notes ».',
     'oui', 'oui_non', false),
    ('opt_asst_parcours_agent', 'Assistant 112 : Historique d’un agent',
     '« Raconte le parcours de Karim » : sites, sorties, salaires, absences.',
     'oui', 'oui_non', false),
    ('opt_asst_bulletin_explique', 'Assistant 113 : Explication d’un bulletin',
     '« Explique le bulletin de Karim » : ligne par ligne, en mots simples.',
     'oui', 'oui_non', false),
    ('opt_asst_questions_chaine', 'Assistant 114 : Questions en chaîne sur un groupe',
     '« Et parmi eux, lesquels sont à Agdal ? »',
     'oui', 'oui_non', false),
    ('opt_asst_memoire_jour', 'Assistant 115 : Mémoire de la conversation du jour',
     '« Qu’est-ce que je t’ai demandé ce matin ? », et « lui » pour le dernier agent cité.',
     'oui', 'oui_non', false),
    ('opt_asst_raccourcis_mots', 'Assistant 116 : Raccourcis de mots',
     '« ARR veut dire Arrondissement Souissi » : retenu pour ce compte.',
     'oui', 'oui_non', false),
    ('opt_asst_sites_mal_ecrits', 'Assistant 117 : Noms de sites mal écrits',
     '« Absents à Souisi » : le site est trouvé même mal écrit, sans le mot « site ».',
     'oui', 'oui_non', false),
    ('opt_asst_signaler', 'Assistant 119 : Signaler une mauvaise réponse',
     'Un bouton garde la question et la réponse pour l’améliorer.',
     'oui', 'oui_non', false),
    ('opt_asst_tableau_bord', 'Assistant 120 : Tableau de bord de l’assistant',
     '« Tableau de bord de l’assistant » : questions et actions les plus faites (administrateurs).',
     'oui', 'oui_non', false)
  ) as t(cle, libelle, aide, defaut, genre, secret);$v$);
  if position('opt_asst_cloture_checklist' in d) = 0 then
    raise exception 'BLOC 130 : la liste des interrupteurs n''a pas la forme attendue.';
  end if;
  execute d;
end $$;

-- ═══════ 2. CE QUE L'ASSISTANT GARDE ENTRE LES COMPTES ═══════
create table if not exists public.assistant_partage (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  de_user    uuid not null default auth.uid(),
  /* Pour qui (une note, un rappel, un partage, un droit) ; vide : pour l'équipe. */
  pour_user  uuid,
  genre      text not null check (genre in ('note', 'rappel', 'partage', 'journal', 'avis', 'signalement', 'objectif', 'droits')),
  contenu    jsonb not null default '{}'::jsonb,
  /* Le jour où un rappel doit paraître. */
  quand      date,
  cree_le    timestamptz not null default now(),
  lu_le      timestamptz
);
create index if not exists assistant_partage_pour on public.assistant_partage (pour_user, company_id) where lu_le is null;
create index if not exists assistant_partage_genre on public.assistant_partage (company_id, genre, cree_le desc);

comment on table public.assistant_partage is
  'BLOC 130 — l''assistant entre les comptes : notes et rappels pour un collègue, tableaux partagés, journal de l''assistant, avis, signalements, objectifs du mois, droits (lecture seule).';

alter table public.assistant_partage enable row level security;

drop policy if exists assistant_partage_lire on public.assistant_partage;
create policy assistant_partage_lire on public.assistant_partage for select to authenticated
  using (public.peut_voir_societe(company_id)
         and (pour_user = auth.uid() or de_user = auth.uid()
              or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'))
         and ((select public.voit_comptes_caches()) or de_user not in (select public.comptes_caches())));

drop policy if exists assistant_partage_ecrire on public.assistant_partage;
create policy assistant_partage_ecrire on public.assistant_partage for insert to authenticated
  with check (de_user = auth.uid() and public.peut_voir_societe(company_id)
              and (genre not in ('droits', 'objectif')
                   or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')));

drop policy if exists assistant_partage_lu on public.assistant_partage;
create policy assistant_partage_lu on public.assistant_partage for update to authenticated
  using (pour_user = auth.uid() or de_user = auth.uid())
  with check (pour_user = auth.uid() or de_user = auth.uid());

drop policy if exists assistant_partage_retirer on public.assistant_partage;
create policy assistant_partage_retirer on public.assistant_partage for delete to authenticated
  using (de_user = auth.uid()
         or (public.peut_voir_societe(company_id)
             and coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
             and genre in ('droits', 'objectif')));

grant select, insert, update, delete on public.assistant_partage to authenticated;

-- ═══════ 3. LES RÉGLAGES DE CHAQUE COMPTE ═══════
alter table public.assistant_memoire add column if not exists preferences jsonb not null default '{}'::jsonb;

-- ═══════ 4. LA VERSION DE CHAQUE POSTE ═══════
alter table public.postes_connexion add column if not exists version_app text;
alter table public.postes_connexion add column if not exists version_le timestamptz;

create or replace function public.noter_version_poste(p_empreinte text, p_version text)
returns void language sql security definer set search_path = public as $$
  update public.postes_connexion
     set version_app = left(p_version, 40), version_le = now()
   where user_id = auth.uid() and empreinte = p_empreinte
     and version_app is distinct from left(p_version, 40);
$$;
revoke all on function public.noter_version_poste(text, text) from public, anon;
grant execute on function public.noter_version_poste(text, text) to authenticated;

create or replace function public.versions_des_postes()
returns table(compte text, nom text, navigateur text, derniere_fois timestamptz, version_app text, version_le timestamptz)
language sql stable security definer set search_path = public as $$
  select coalesce(pr.full_name, pr.username), p.nom, p.navigateur, p.derniere_fois, p.version_app, p.version_le
    from public.postes_connexion p
    left join public.profiles pr on pr.user_id = p.user_id
   where coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
     and ((select public.voit_comptes_caches()) or p.user_id not in (select public.comptes_caches()))
   order by p.derniere_fois desc;
$$;
revoke all on function public.versions_des_postes() from public, anon;
grant execute on function public.versions_des_postes() to authenticated;

-- ═══════ 5. LE TABLEAU DE BORD DE L'ASSISTANT ═══════
create or replace function public.assistant_tableau_de_bord(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if coalesce(public.current_user_role()::text, '') not in ('admin', 'owner', 'dev')
     or not public.peut_voir_societe(p_company) then
    raise exception 'Réservé aux administrateurs.';
  end if;
  with m as (
    select am.habitudes from public.assistant_memoire am
     where am.company_id = p_company
       and ((select public.voit_comptes_caches()) or am.user_id not in (select public.comptes_caches()))
  ), cles as (
    select e.key, sum((e.value)::text::numeric) n
      from m, jsonb_each(m.habitudes) e
     where jsonb_typeof(e.value) = 'number'
     group by e.key
  ), p as (
    select ap.genre, ap.contenu from public.assistant_partage ap
     where ap.company_id = p_company
       and ((select public.voit_comptes_caches()) or ap.de_user not in (select public.comptes_caches()))
  )
  select jsonb_build_object(
    'comptes', (select count(*) from m),
    'genres', coalesce((select jsonb_object_agg(key, n) from cles where key not like 'q:%' and key not like 'a:%'), '{}'::jsonb),
    'questions', coalesce((select jsonb_object_agg(substr(key, 3), n) from (select * from cles where key like 'q:%' order by n desc limit 15) x), '{}'::jsonb),
    'actions', (select count(*) from p where genre = 'journal'),
    'avis_plus', (select count(*) from p where genre = 'avis' and contenu->>'avis' = 'plus'),
    'avis_moins', (select count(*) from p where genre = 'avis' and contenu->>'avis' = 'moins'),
    'signalements', (select count(*) from p where genre = 'signalement')
  ) into v;
  return v;
end $$;
revoke all on function public.assistant_tableau_de_bord(uuid) from public, anon;
grant execute on function public.assistant_tableau_de_bord(uuid) to authenticated;
