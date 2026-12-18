-- ============================================================================
--  QUELS BLOCS SONT DÉJÀ PASSÉS ?
--  ============================================================
--  Supabase → SQL Editor → coller → Run. Ne modifie rien.
--
--  Chaque bloc laisse une trace en base : une table, une colonne, une
--  fonction. On les cherche. Ce qui manque est à lancer, dans l'ordre.
-- ============================================================================

with attendu (numero, bloc, objet, present) as (
  values
  (1,  'Paie et contrats',            'table contrats',
       to_regclass('public.contrats') is not null),
  (2,  'Rôle paie',                   'rôle « paie »',
       exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                where t.typname = 'user_role' and e.enumlabel = 'paie')),
  (3,  'Droits et verrouillage',      'fonction assert_mois_ouvert',
       to_regproc('public.assert_mois_ouvert') is not null),
  (4,  'Sécurité (urgent)',           'fonction exiger_role',
       to_regproc('public.exiger_role') is not null),
  (5,  'Gestion des comptes',         'colonne profiles.actif',
       exists (select 1 from information_schema.columns
                where table_name = 'profiles' and column_name = 'actif')),
  (6,  'Supprimer un employé',        'fonction supprimer_employe',
       to_regproc('public.supprimer_employe') is not null),
  (7,  'Sites principaux',            'table sites_principaux',
       to_regclass('public.sites_principaux') is not null),
  (8,  'Dossier employé',             'table documents',
       to_regclass('public.documents') is not null),
  (9,  'Dette simplifiée',            'colonne employees.dette',
       exists (select 1 from information_schema.columns
                where table_name = 'employees' and column_name = 'dette')),
  (10, 'Rôle personnel (RH)',         'rôle « rh »',
       exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                where t.typname = 'user_role' and e.enumlabel = 'rh')),
  (11, 'Département',                 'colonne employees.departement',
       exists (select 1 from information_schema.columns
                where table_name = 'employees' and column_name = 'departement')),
  (12, 'Matricule croissant',         'table matricule_compteur',
       to_regclass('public.matricule_compteur') is not null),
  (13, 'Verrou Analytics',            'fonction verifier_mon_mot_de_passe',
       to_regproc('public.verifier_mon_mot_de_passe') is not null),
  (14, 'Analytics de la paie',        'fonction analytics_paie',
       to_regproc('public.analytics_paie') is not null),
  (15, 'Bulletin de paie',            'table bareme_igr',
       to_regclass('public.bareme_igr') is not null),
  (16, 'Champs des documents',        'colonne contrats.champs_document',
       exists (select 1 from information_schema.columns
                where table_name = 'contrats' and column_name = 'champs_document')),
  (17, 'Sorties',                     'table sorties',
       to_regclass('public.sorties') is not null),
  (18, 'Archivage des sorties',       'colonne employees.archive_le',
       exists (select 1 from information_schema.columns
                where table_name = 'employees' and column_name = 'archive_le')),
  (19, 'Jours par mois',              'fonction jours_du_mois',
       to_regproc('public.jours_du_mois') is not null),
  (20, 'Le bureau fait la paie',      'exiger_role connaît le bureau',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'exiger_role'
                  and p.prosrc like '%validator%')),
  (21, 'Deux types de contrat',       'contrainte CONTRAT / STAGE',
       exists (select 1 from pg_constraint
                where conname = 'contrats_type_contrat_check'
                  and pg_get_constraintdef(oid) like '%CONTRAT%')),
  (22, 'Date de fin obligatoire',     'contrats.date_fin non nulle',
       exists (select 1 from information_schema.columns
                where table_name = 'contrats' and column_name = 'date_fin'
                  and is_nullable = 'NO')),
  (23, 'Validation par le scan',      'colonne conges.valide_le',
       exists (select 1 from information_schema.columns
                where table_name = 'conges' and column_name = 'valide_le')),
  (24, 'Effet au dépôt du scan',      'fonction appliquer_conge',
       to_regproc('public.appliquer_conge') is not null),
  (25, 'Modèle par société',          'colonne companies.modele_document',
       exists (select 1 from information_schema.columns
                where table_name = 'companies' and column_name = 'modele_document')),
  (26, 'Net jamais négatif',          'contrainte lignes_paie_net_positif',
       exists (select 1 from pg_constraint where conname = 'lignes_paie_net_positif')),
  (27, 'Horaire matin / nuit',        'colonne employees.horaire',
       exists (select 1 from information_schema.columns
                where table_name = 'employees' and column_name = 'horaire')),
  (28, 'Photo pour le personnel',     'fonction peut_gerer_employes()',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'peut_gerer_employes')),
  (29, 'Jours fériés',               'table jours_feries',
       exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'jours_feries')),
  (30, 'Transport et panier',        'colonne lignes_paie.frais_transport',
       exists (select 1 from information_schema.columns
                where table_name = 'lignes_paie' and column_name = 'frais_transport')),
  (31, 'R.I.B. de la société',       'colonne companies.rib_ordinateur',
       exists (select 1 from information_schema.columns
                where table_name = 'companies' and column_name = 'rib_ordinateur')),
  (32, 'État validation demandée',  'valeur validation_demandee',
       exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                where t.typname = 'periode_statut' and e.enumlabel = 'validation_demandee')),
  (33, 'Paie toujours ouverte',      'fonction periode_du_mois()',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'periode_du_mois')),
  (34, 'Suppression rétablie',      'supprimer_employe ne regarde que les mois validés',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'supprimer_employe'
                  and pg_get_functiondef(p.oid) like '%paie_validee%')),
  -- Le BLOC 38 en a ajouté deux : on vérifie qu'il en reste au moins cinq.
  (35, 'Bulletin saisi à la main', 'bulletin_paie prend les chiffres saisis',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'bulletin_paie'
                  and p.pronargs >= 5)),
  (36, 'Bulletin pour tous',       'bulletin_paie ne filtre plus les virements',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'bulletin_paie'
                  and pg_get_functiondef(p.oid) not like '%like ''vir%%')),
  (37, 'Bulletins conservés',      'table bulletins_emis',
       exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'bulletins_emis')),
  (38, 'Gain saisi au bulletin',   'bulletin_paie prend un intitulé',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'bulletin_paie'
                  and pg_get_function_identity_arguments(p.oid) like '%text%')),
  (39, 'Accès du personnel',      'table acces_societes',
       exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'acces_societes')),
  (40, 'Rôles owner et dev',       'valeurs d''énumération',
       (select count(*) from pg_enum e join pg_type t on t.oid = e.enumtypid
         where t.typname = 'user_role' and e.enumlabel in ('dev', 'owner')) = 2),
  (41, 'Journal des gestes',       'table journal',
       exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'journal')),
  (42, 'Propriétaire invisible',   'fonction profil_visible',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'profil_visible')),
  (43, 'Détail des changements',   'colonne journal.details',
       exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'journal'
                  and column_name = 'details')),
  (44, 'Jours payés bornés',       'generer_lignes_paie plafonne',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'generer_lignes_paie'
                  -- Le plafond lui-même, quelle que soit la suite : le
                  -- BLOC 47 ajoute le supplément derrière, sur la même ligne.
                  and pg_get_functiondef(p.oid) like '%v_p.jours_base%jours_payes%')),
  (45, 'Pointer un arrivant',      'fonction pointer_depuis_embauche',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'pointer_depuis_embauche')),
  (46, 'Départ et journées',       'la paie borne au contrat',
       -- Depuis le BLOC 60, le compte du mois vit dans
       -- compte_pointage_mois : c'est là que les bornes du contrat se
       -- lisent, et la paie n'a plus d'autre compte.
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public'
                  and p.proname in ('compte_pointage_mois', 'generer_lignes_paie')
                  and pg_get_functiondef(p.oid) like '%pointed_on <= e.date_sortie%')),
  (47, 'Repos travaillé',          'le RT vaut deux journées',
       public.garde_valeur('RT') = 2
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'generer_lignes_paie'
                      and pg_get_functiondef(p.oid) like '%jours_supplementaires%')),
  (48, 'Base du brut saisi',       'la ligne SALAIRE BRUT porte sa propre base',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'bulletin_paie'
                  and pg_get_functiondef(p.oid) like '%base_brut%')),
  (49, 'Heures du mois',          'la paie compte 191 heures, pas 26 × 8',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'generer_lignes_paie'
                  and pg_get_functiondef(p.oid) like '%v_heures_mois%')),
  (50, 'Reprise',                 'on peut remettre un sorti au travail',
       exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'employees'
                  and column_name = 'date_reprise')
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'reprendre_employe')),
  (51, 'Repos au jour le jour',   'la lettre R existe et ne vaut rien',
       public.garde_valeur('R') = 0
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public'
                      and p.proname in ('compte_pointage_mois', 'generer_lignes_paie')
                      and pg_get_functiondef(p.oid) like '%type_garde = ''R''%')),
  (52, 'Remplaçants',             'la section partagée existe, sans société',
       exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'remplacants')
       and not exists (select 1 from information_schema.columns
                        where table_schema = 'public' and table_name = 'remplacants'
                          and column_name = 'company_id')),
  (53, 'Annexes au pointage',     'renommer et supprimer passent à l''administrateur',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'affecter_employe_annexe')
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'maj_site'
                      and pg_get_functiondef(p.oid) like '%exiger_role(''admin'')%')),
  (54, 'Sortie depuis la case',   'sortir quelqu''un en pointant',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'sortir_employe_depuis')),
  (55, 'Poser la journée',        'une case se corrige au lieu de se refuser',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'marquer_present'
                  and pg_get_functiondef(p.oid) not like '%déjà un pointage ce jour-là%')),
  (56, 'L''absence est une lettre', 'le vide ne compte plus comme absence, et le matricule du remplaçant passe',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'remplacants_assign_matricule'
                  and pg_get_functiondef(p.oid) like '%where id%')
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'generer_lignes_paie'
                      and pg_get_functiondef(p.oid) like '%jours_absents%')),
  (57, 'Annuler la sortie',       'la date cliquée est la date de sortie, et les journées retirées sont gardées',
       exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'pointages_retires')
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'annuler_sortie_employe')),
  (58, 'Remplaçant depuis un employé', 'on reprend un agent du groupe sans le retaper',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'remplacant_depuis_employe')
       and not exists (select 1 from information_schema.columns
                        where table_schema = 'public' and table_name = 'remplacants'
                          and column_name = 'notes')),
  (59, 'Accès par société',      'un compte ne lit que les sociétés qu''on lui confie',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'peut_voir_societe')
       and exists (select 1 from pg_policies
                    where schemaname = 'public' and tablename = 'employees'
                      and policyname = 'employees_select'
                      and coalesce(qual, '') like '%peut_voir_societe%')),
  (60, 'Un seul compte',         'le pointage et la paie comptent au même endroit',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'compte_pointage_mois')
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'generer_lignes_paie'
                      and pg_get_functiondef(p.oid) like '%compte_pointage_mois%')),
  (61, 'Annexes et tarif joker', 'une annexe vide se supprime, le remplaçant vaut 100 DH',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'effectif_annexe')
       and public.tarif_remplacant_defaut() = 100
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'poser_remplacement'
                      and pg_get_functiondef(p.oid) like '%tarif_remplacant_defaut%')),
  (62, 'Notes et fiche de pointage', 'chacun ses notes, et la fiche du mois se calcule',
       exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'notes')
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'fiche_pointage_mois')),
  (63, 'Annexes, sites, remplaçants', 'le pointage suit l''agent, les sites cachés reparaissent',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'sites_du_pointage')
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'supprimer_remplacant')
       and exists (select 1 from pg_indexes
                    where schemaname = 'public' and indexname = 'sites_nom_sous_principal')),
  (64, 'Garde double et sortie', 'le XX se paie en plus, la sortie part de la case cliquée',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'compte_pointage_mois'
                  and pg_get_functiondef(p.oid) like '%''XX'',''RT'',''XF''%')
       and exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'employees'
                      and column_name = 'jours_travail')),
  (65, 'Raccourcis, permissions, postes', 'le « + », les sections et les PC enregistrés',
       exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'raccourcis_pointage')
       and exists (select 1 from information_schema.tables
                    where table_schema = 'public' and table_name = 'permissions_sections')
       and exists (select 1 from information_schema.tables
                    where table_schema = 'public' and table_name = 'postes_connexion')
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'marquer_present'
                      and pg_get_functiondef(p.oid) like '%exiger_section%')),
  (66, 'Dette et validation admin', 'la retenue ne bloque plus, l''admin valide seul',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'valider_paie'
                  and pg_get_functiondef(p.oid) not like '%alors que sa dette%')
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'peut_imprimer_paie')),
  (67, 'Coopératives', 'les deux coopératives portent leur nom entier',
       not exists (select 1 from public.companies
                    where upper(name) in ('EDEN VERT SERVICE', 'AL SAFAE EL MAGHREB',
                                          'AL SAFAE EL MAGHRIB'))),
  (68, 'Titulariser un remplaçant', 'le joker peut prendre un poste fixe',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'titulariser_remplacant')),
  (69, 'Programmations à zéro', 'chaque case dit si une main l''a écrite',
       exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'pointages'
                  and column_name = 'origine')
       and exists (select 1 from pg_trigger
                    where tgname = 'pointages_origine_insert')),
  (70, 'Titularisation du mois', 'le mois du passage se paie des deux côtés',
       exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'remplacants'
                  and column_name = 'titularise_le')),
  (71, 'Notes typées', 'une note dit son type et qui elle concerne',
       exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'notes'
                  and column_name = 'type')
       and exists (select 1 from public.sections_logiciel where code = 'documents_rh')),
  (72, 'Validation de paiement', 'qui a été payé, et les agents sortis',
       exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'paiements_agents')
       and exists (select 1 from information_schema.tables
                    where table_schema = 'public' and table_name = 'sorties_controles')),
  (73, 'Automatisation de pointage', 'un nom, des jours de repos, des lettres au choix',
       exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'automatisations')
       and exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'sites'
                      and column_name = 'saisie_avant_jour')),
  (74, 'Héritage du site', 'l''arrivant reçoit l''automatisation de son site',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public'
                  and p.proname = 'enroler_sous_automatisation_du_site')),
  (75, 'Titularisé puis sorti', 'avoir quitté ensuite ne remet pas dans les jokers',
       not exists (select 1 from public.remplacants r
                    where r.archive_le is null and not r.actif
                      and r.titularise_le is null
                      and exists (select 1 from public.employees e
                                   where e.archive_le is null
                                     and e.date_embauche is not null
                                     and upper(trim(e.nom_prenom))
                                         = upper(trim(r.nom_prenom))))),
  (76, 'Espace superviseur', 'le rôle, les affectations et les fiches',
       exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'fiches_presence')
       and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'site_autonome')),
  (77, 'Superviseur : administration', 'affecter, régler, vérifier',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'fiches_a_verifier')),
  (78, 'Superviseur : demandes', 'sorties, salaires, planning',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'demander_sortie')),
  (79, 'Superviseur : réglages', 'heure limite, porte de secours, tableau',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'tableau_superviseurs')),
  (80, 'Superviseur : permissions réelles', 'les six qui ne gardaient rien',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'superviseur_peut_remplacants')),
  (81, 'Superviseur : la lettre de l''absent', 'remplacer ne dit plus « présent »',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'fiche_remplacer'
                  and pg_get_function_arguments(p.oid) like '%p_type text DEFAULT NULL%')),
  (82, 'Rôles : le superviseur attribuable', 'et le Pointeur retiré',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'roles_attribuables')),
  (83, 'Paie : heure, jour, mois', 'les trois modes et leurs taux',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'paie_depuis_brut')),
  (84, 'Superviseur : l''accès à sa société', 'les deux tables se parlent',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'controle_acces_superviseurs')),
  (85, 'Superviseur : annuler une saisie', 'et la proposition de salaire rangée',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'fiche_annuler_saisie')),
  (86, 'Jours fériés : le calendrier', 'fixes et lunaires, sans rien marquer',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'feries_de_annee')),
  (87, 'Paramètres Programme', 'la carte et la fiche complète',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'regler_programme')),
  (88, 'Le repos tenu par un joker', 'la journée retirée à l''agent',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'generer_lignes_paie'
                  and pg_get_functiondef(p.oid) like '%repos_remplaces%')),
  (89, 'Documents RH : le rangement', 'dossiers, noms et ordre',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'ranger_document_rh')),
  (90, 'Pointage : où sont les sites', 'et le tableau des six vues',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'sites_tableau')),
  (91, 'La langue du superviseur', 'français ou arabe, son choix',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'choisir_ma_langue')),
  (92, 'Les heures plafonnées à 191', 'et le mode Jour retiré',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'heures_payees')),
  (93, 'Connexions et postes', 'le registre, et la règle de visibilité',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'liste_connexions')),
  (94, 'Les heures supplémentaires', 'XX et RT, à part et majorables',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'heures_sup_du_mois')),
  (95, 'Documents importés',           'table documents_importes',
       to_regclass('public.documents_importes') is not null),
  (96, 'Réglage des heures sup.',     'fonction regler_heures_sup',
       to_regproc('public.regler_heures_sup') is not null),
  (97, 'Net, samedi, majoration',     'colonne employees.salaire_net',
       exists (select 1 from information_schema.columns
                where table_name = 'employees' and column_name = 'salaire_net')),
  (98, 'Modifier les documents',      'fonction modifier_document_origine',
       to_regproc('public.modifier_document_origine') is not null),
  (99, 'Une règle des heures',        'colonne periodes_paie.majoration_heures_sup lue par la paie',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'generer_lignes_paie'
                  and pg_get_functiondef(p.oid) like '%unites_samedi%'))
)
select numero,
       bloc,
       objet as ce_qu_on_cherche,
       case when present then 'PASSÉ' else '⚠ À LANCER' end as etat
  from attendu
 order by numero;


-- ▶ Le résumé, en une ligne
-- select count(*) filter (where present) as passes,
--        count(*) filter (where not present) as a_lancer from attendu;


-- ▶ Et si le BLOC 25 est passé : quelles sociétés n'ont pas de clé de modèle ?
--   Une société sans clé n'affichera pas son contrat.
--   (En commentaire : Supabase n'affiche que le dernier résultat, et c'est
--    la liste des blocs ci-dessus qu'on veut voir. Sélectionnez ces trois
--    lignes seules pour la lancer.)
-- select name as societe, coalesce(modele_document, '⚠ AUCUNE CLÉ') as cle_de_modele
--   from public.companies
--  order by (modele_document is null) desc, name;
