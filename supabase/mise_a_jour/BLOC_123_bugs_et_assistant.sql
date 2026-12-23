-- ═══════════════════════════════════════════════════════════════════
-- 138 — LA LISTE DES BUGS ET LES 22 IDÉES DE L'ASSISTANT (23 déc. 2026, BLOC 123)
--
-- 1. « Enregistré » visible est retiré (demande d'AYOUB, 14h20).
-- 2. 22 interrupteurs pour les idées de l'assistant, allumés.
-- 3. La mémoire de l'assistant : les échanges ne gardent que le mois en
--    cours (effacés au changement de mois) ; les habitudes restent ;
--    deux colonnes neuves pour les rappels et les questions favorites.
--
-- Ni la paie ni le pointage ne changent.
--
-- Annuler : rejouer parametres_programme_connus() du BLOC 121 ;
--   drop trigger assistant_memoire_mois on public.assistant_memoire;
-- ═══════════════════════════════════════════════════════════════════

-- ═══════ 1. LES INTERRUPTEURS ═══════

create or replace function public.parametres_programme_connus()
returns table (cle text, libelle text, aide text, defaut text, genre text, secret boolean)
language sql
immutable
as $$
  select * from (values
    ('champs_obligatoires', 'Tous les champs obligatoires pour les nouveaux agents',
     'À partir du moment où vous l''activez, chaque champ de la fiche d''un NOUVEL agent devient obligatoire et porte une étoile. Les agents déjà enregistrés ne sont pas touchés : leur fiche s''ouvre et se modifie comme avant.',
     'non', 'oui_non', false),
    ('cle_google_maps', 'Clé Google Maps',
     'Sans elle, la vue carte du Pointage reste fermée et le dit. Elle ne s''écrit pas dans le code : une clé dans un fichier finit sur un dépôt public.',
     '', 'texte', true),
    -- BLOC 104 — les options de confort.
    ('opt_impression_periode', 'Impression sur une période choisie',
     'Fiches de pointage : choisir une date de début et une date de fin, et sortir une feuille par jour de cette période.',
     'non', 'oui_non', false),
    ('opt_resume_cloture', 'Résumé avant la clôture du mois',
     'En validant un mois, un résumé de ce qui manque s''affiche d''abord : jours non pointés, agents sans ligne de paie, heures au-delà du plafond, demandes non traitées.',
     'non', 'oui_non', false),
    ('opt_alertes', 'Alertes automatiques (la cloche)',
     'Une cloche en haut de l''écran : sites sans pointage, C.I.N. et contrats qui expirent dans 30 jours, demandes en attente depuis plus de 48 heures.',
     'non', 'oui_non', false),
    ('opt_cin_validite', 'Date de validité de la C.I.N.',
     'Un champ « Date de validité » sous la C.I.N. dans la fiche de l''agent. Les alertes s''en servent.',
     'non', 'oui_non', false),
    ('opt_journal_admin', 'Journal des modifications pour les administrateurs',
     'Les administrateurs lisent le journal dans Gestion : qui a changé quoi, quand, l''ancienne et la nouvelle valeur, avec une recherche par agent, site ou date.',
     'non', 'oui_non', false),
    ('opt_pointage_position', 'Pointage avec position (téléphone du superviseur)',
     'Le téléphone du superviseur note sa position avec la fiche du jour. Un pointage fait loin du site est marqué en orange pour l''administrateur, sans rien bloquer. À activer seulement après avoir prévenu les employés et fait la déclaration à la CNDP (loi 09-08).',
     'non', 'oui_non', false),
    ('opt_position_distance', 'Distance au-delà de laquelle le pointage est « loin du site » (mètres)',
     'Utilisée par le pointage avec position. 300 mètres par défaut.',
     '300', 'nombre', false),
    ('opt_remplacement_absent', 'Proposer un remplaçant pour un absent',
     'Quand un agent est marqué absent, la liste des agents libres du même site ou de la même ville s''affiche, avec leur téléphone.',
     'non', 'oui_non', false),
    ('opt_pointage_hors_ligne', 'Pointage hors ligne (superviseur)',
     'Le superviseur peut pointer sans réseau : ce qu''il saisit attend sur son téléphone et part dès que la connexion revient.',
     'non', 'oui_non', false),
    ('opt_sauvegarde_mois', 'Sauvegarde Excel à la validation du mois',
     'À la validation d''un mois, un fichier Excel de la paie et du pointage se télécharge sur l''ordinateur, à ranger dans Google Drive.',
     'non', 'oui_non', false),
    ('opt_fiche_historique', 'Fiche historique de l''agent',
     'Dans Employés : une page imprimable avec les sites, les absences, les avances et les congés de l''agent sur les 12 derniers mois.',
     'non', 'oui_non', false),
    ('opt_recherche_rapide', 'Recherche rapide (Ctrl+F)',
     'Ctrl+F ouvre une recherche d''agent par nom ou C.I.N. ; un clic ouvre sa fiche. Dans un champ de saisie, Ctrl+F garde son effet habituel.',
     'non', 'oui_non', false),
    ('opt_annuler_pointage', 'Bouton Annuler du pointage (Ctrl+Z)',
     'Dans la grille du pointage, « Annuler » et Ctrl+Z défont le dernier changement de case. Pas sur un mois validé, jamais dans un champ de saisie, et chaque annulation est notée au journal.',
     'non', 'oui_non', false),
    -- BLOC 119 — les nouvelles idées (22 déc. 2026). Allumées au départ :
    -- AYOUB les a demandées. Aucune ne change le pointage ni la paie ;
    -- éteinte, chacune se cache et l'écran est celui d'avant.
    ('opt_fin_marche', 'Fin des marchés',
     'Chaque site garde la date de fin de son marché client (Sites, fiche du site). La cloche prévient 60 jours avant, pour préparer le renouvellement.',
     'oui', 'oui_non', false),
    ('opt_corbeille', 'Corbeille de 30 jours',
     'Un agent, un site ou des cases de pointage supprimés par erreur se restaurent pendant 30 jours, depuis Gestion > Corbeille (administrateurs). Les suppressions restent notées même option éteinte ; seule la page se cache.',
     'oui', 'oui_non', false),
    ('opt_arabe_complet', 'Tout le logiciel en arabe',
     'Avec la langue arabe choisie dans les Réglages du poste, toute l’interface passe en arabe, pas seulement l’espace superviseur. Les noms, montants et documents ne changent pas.',
     'oui', 'oui_non', false),
    ('opt_sites_favoris', 'Sites favoris',
     'Chaque compte épingle (étoile) les sites qu’il ouvre le plus ; ils restent en haut de la liste.',
     'oui', 'oui_non', false),
    ('opt_ecarts_paie', 'Écarts avec le mois d’avant',
     'Dans La Paie, avant de valider : la liste des agents dont le net change beaucoup par rapport au mois précédent, pour repérer une erreur avant de payer.',
     'oui', 'oui_non', false),
    ('opt_filtres_memorises', 'Filtres mémorisés',
     'Employés, Sites, La Paie et le Pointage rouvrent avec les filtres et le tri de la dernière fois (sur ce poste, pour ce compte).',
     'oui', 'oui_non', false),
    ('opt_brouillon_fiche', 'Brouillon de la fiche employé',
     'Si la fenêtre de la fiche se ferme avant l’enregistrement, ce qui avait été tapé revient à la prochaine ouverture (gardé sur ce poste 7 jours).',
     'oui', 'oui_non', false),
    ('opt_son_fiche', 'Son à l’arrivée d’une fiche',
     'Un petit son et un compteur sur le menu quand un superviseur soumet la fiche du jour.',
     'oui', 'oui_non', false),
    ('opt_rib_verifie', 'R.I.B. vérifié à la saisie',
     'Le R.I.B. doit faire exactement 24 chiffres, sinon la fiche ne s’enregistre pas et un message le dit. La banque est reconnue d’après le R.I.B.',
     'oui', 'oui_non', false),
    ('opt_telephone_verifie', 'Téléphone vérifié',
     'Le numéro doit faire 10 chiffres et commencer par 05, 06 ou 07, sinon la fiche ne s’enregistre pas.',
     'oui', 'oui_non', false),
    ('opt_cnss_verifie', 'N° C.N.S.S. vérifié',
     'Le numéro C.N.S.S. doit faire 9 chiffres, sinon la fiche ne s’enregistre pas et un message le dit.',
     'oui', 'oui_non', false),
    ('opt_cin_format', 'Format de la C.I.N. vérifié',
     'Une ou deux lettres suivies de chiffres (ex. AB123456), rangées en majuscules sans espace.',
     'oui', 'oui_non', false),
    ('opt_noms_nettoyes', 'Noms nettoyés',
     'Les noms sont enregistrés en majuscules, espaces en trop retirés.',
     'oui', 'oui_non', false),
    ('opt_dates_rapides', 'Dates rapides',
     'Dans un champ de date, taper 151226 donne 15/12/2026.',
     'oui', 'oui_non', false),
    ('opt_entree_suivant', 'Entrée = champ suivant',
     'Dans la fiche employé, la touche Entrée passe au champ suivant, comme dans Excel.',
     'oui', 'oui_non', false),
    ('opt_telephone_espace', 'Téléphone espacé',
     'Les numéros s’affichent 06 12 34 56 78. La façon dont ils sont gardés en base ne change pas.',
     'oui', 'oui_non', false),
    ('opt_carte_survol', 'Carte au survol',
     'En passant la souris sur le nom d’un agent (Employés, Pointage), une petite carte montre sa photo, sa C.I.N., son téléphone et son site.',
     'oui', 'oui_non', false),
    ('opt_ctrl_s', 'Ctrl+S enregistre',
     'Dans la fiche employé, Ctrl+S enregistre sans aller chercher le bouton.',
     'oui', 'oui_non', false),
    ('opt_echap_ferme', 'Échap ferme',
     'La touche Échap ferme la fiche employé, et demande d’abord si quelque chose n’est pas enregistré.',
     'oui', 'oui_non', false),
    ('opt_ligne_colonne', 'Ligne et colonne surlignées',
     'Dans la grille de pointage, la ligne et le jour sous la souris s’éclairent.',
     'oui', 'oui_non', false),
    ('opt_aujourdhui', 'Aujourd’hui marqué',
     'Dans la grille de pointage, la colonne du jour se distingue.',
     'oui', 'oui_non', false),
    ('opt_compteur', 'Compteur de résultats',
     'Chaque liste affiche son nombre de lignes (ex. 142 agents), mis à jour avec les filtres.',
     'oui', 'oui_non', false),
    ('opt_champ_manquant', 'Aller au champ manquant',
     'Quand une fiche ne s’enregistre pas, le curseur va directement au premier champ vide ou incorrect.',
     'oui', 'oui_non', false),
    ('opt_photos_listes', 'Photos dans les listes',
     'Une petite photo à côté de chaque nom dans la liste des employés.',
     'oui', 'oui_non', false),
    ('opt_recherche_tolerante', 'Recherche tolérante',
     'Chercher Mohamed trouve aussi Mohammed, avec ou sans accents, et les mots dans n’importe quel ordre.',
     'oui', 'oui_non', false),
    -- BLOC 120 — le nouveau look.
    ('opt_nouveau_look', 'Nouveau look',
     'L’apparence moderne : nouvelle police, menu sombre affiné, barre du haut avec la recherche, cartes et tableaux plus lisibles. Rien ne change dans les chiffres, le pointage ou la paie. Éteint, le logiciel garde son apparence d’avant.',
     'non', 'oui_non', false),
    -- BLOC 121 — la troisième liste (23 déc. 2026). Aucune ne change le
    -- pointage ni la paie ; éteinte, chacune se cache.
    ('opt_synchro_instantanee', 'Synchronisation instantanée',
     'Ce qu’un autre poste enregistre (pointage, employés, sites, paie, fiches des superviseurs, demandes) apparaît aussitôt à l’écran, sans recharger la page. Ce qu’on est en train de taper n’est jamais effacé.',
     'oui', 'oui_non', false),
    ('opt_chargement_moderne', 'Chargement moderne',
     'Pendant qu’une page se charge, une petite animation (anneau qui tourne et lignes qui se dessinent) au lieu d’un écran vide.',
     'oui', 'oui_non', false),
    ('opt_noms_menu', 'Noms au survol du menu',
     'Quand le menu est réduit en icônes, le nom de chaque section s’affiche en passant la souris.',
     'oui', 'oui_non', false),
    ('opt_nouveautes', 'Panneau « Nouveautés »',
     'Après une mise à jour, une courte liste des nouvelles fonctions s’affiche une fois. Elle se relit depuis le bouton « Nouveautés » du menu.',
     'oui', 'oui_non', false),
    ('opt_visite_guidee', 'Visite guidée',
     'Un nouvel utilisateur voit une courte visite des écrans à sa première connexion. Elle se relance depuis les Réglages du poste.',
     'oui', 'oui_non', false),
    ('opt_calendrier_mois', 'Calendrier pour choisir le mois',
     'Dans le Pointage et La Paie, le mois se choisit sur un petit calendrier visuel au lieu d’une liste déroulante.',
     'oui', 'oui_non', false),
    ('opt_zoom_grille', 'Zoom de la grille',
     'Dans le Pointage, Ctrl + molette grossit ou réduit seulement la grille. Le zoom choisi est gardé sur ce poste.',
     'oui', 'oui_non', false),
    ('opt_selection_cases', 'Sélection de plusieurs cases',
     'Dans le Pointage, Maj + clic choisit un bloc de cases, puis on le remplit d’une lettre ou on l’efface d’un coup. Mêmes règles qu’un clic : mois clos et sites tenus par un superviseur refusés.',
     'oui', 'oui_non', false),
    ('opt_colonnes_largeur', 'Colonnes redimensionnables',
     'Dans le tableau des employés, tirer le bord d’un titre élargit ou réduit la colonne. La largeur est gardée sur ce poste.',
     'oui', 'oui_non', false),
    ('opt_colonnes_choix', 'Choisir les colonnes',
     'Dans le tableau des employés, un bouton « Colonnes » affiche ou masque chaque colonne. Le choix est gardé sur ce poste.',
     'oui', 'oui_non', false),
    ('opt_rapport_a_corriger', 'Rapport « À corriger »',
     'Dans Employés, une liste imprimable des agents aux informations fausses ou manquantes, avec ce qu’il faut corriger pour chacun.',
     'oui', 'oui_non', false),
    ('opt_liste_cin', 'Liste des C.I.N. qui expirent',
     'Dans Employés, une liste imprimable des agents dont la C.I.N. est expirée ou expire dans les 60 jours.',
     'oui', 'oui_non', false),
    ('opt_photo_deposer', 'Photo par glisser-déposer',
     'Dans la fiche de l’agent, on dépose une photo directement sur le cadre de la photo.',
     'oui', 'oui_non', false),
    ('opt_alerte_quitter', 'Alerte avant de quitter',
     'Un message prévient si l’on ferme la fiche employé, ou l’onglet pendant qu’elle est ouverte, avec des changements non enregistrés.',
     'oui', 'oui_non', false),
    ('opt_masquer_montants', 'Masquer les montants',
     'Un bouton œil dans La Paie cache les salaires et montants à l’écran, quand quelqu’un regarde. Rien ne change dans la paie ni dans les impressions.',
     'oui', 'oui_non', false),
    ('opt_deplacer_sites', 'Déplacer entre sites',
     'Dans le Pointage, vue kanban, glisser un agent vers une autre annexe le déplace, après confirmation. Mêmes règles que « Affecter quelqu’un » sous la grille.',
     'oui', 'oui_non', false),
    ('opt_graphiques_interactifs', 'Graphiques interactifs',
     'Dans Analytics, cliquer sur une barre montre la liste des agents derrière ce chiffre.',
     'oui', 'oui_non', false),
    ('opt_fete_cloture', 'Fête de clôture du mois',
     'Une courte animation de confettis quand un mois est validé.',
     'oui', 'oui_non', false),
    ('opt_assistant', 'Assistant intégré',
     'Un bouton rond en bas à droite ouvre un assistant qui répond aux questions sur Pointage et fait des actions dans le logiciel, toujours après confirmation. Il ne connaît que ce qui est dans Pointage : rien ne sort du serveur. Il respecte les droits du compte, les mois clos et les sites tenus par un superviseur, et chaque action est notée au journal.',
     'oui', 'oui_non', false),
    ('opt_assistant_tous', 'Assistant ouvert à tous les utilisateurs',
     'Éteint : seuls les administrateurs voient l’assistant (le temps de l’essayer). Allumé : chaque utilisateur a le sien, limité à ses droits.',
     'non', 'oui_non', false),
    -- BLOC 123 — les 22 idées pour l’assistant (23 déc. 2026). Allumées :
    -- AYOUB les a demandées. L’assistant reste réservé aux administrateurs
    -- tant que « Assistant ouvert à tous » est éteint.
    ('opt_asst_ici', 'Assistant : il comprend « ici »',
     'Ouvert sur la grille d’un site, sur La Paie ou sur une fiche, l’assistant répond pour ce site, ce mois ou cet agent sans qu’on les nomme (« qui est absent aujourd’hui ? »).',
     'oui', 'oui_non', false),
    ('opt_asst_suggestions', 'Assistant : suggestions selon la page',
     'En ouvrant l’assistant, trois questions utiles pour l’écran en cours.',
     'oui', 'oui_non', false),
    ('opt_asst_suite', 'Assistant : suite de conversation',
     '« Et le mois dernier ? », « et pour Karim ? » reprend la question d’avant.',
     'oui', 'oui_non', false),
    ('opt_asst_darija', 'Assistant : darija et arabe',
     'L’assistant comprend aussi la darija écrite en lettres latines (« chkoun ghayb lyoum ») et les questions simples en arabe.',
     'oui', 'oui_non', false),
    ('opt_asst_voix', 'Assistant : commandes vocales',
     'Un micro pour parler à l’assistant. Il n’apparaît que si l’ordinateur sait reconnaître la voix lui-même, sans rien envoyer à un service extérieur.',
     'oui', 'oui_non', false),
    ('opt_asst_actions_groupees', 'Assistant : actions groupées',
     '« Mets tout le site Souissi en repos dimanche » : une seule carte à confirmer pour tout le site. Mêmes règles qu’un clic dans la grille.',
     'oui', 'oui_non', false),
    ('opt_asst_resume_site', 'Assistant : résumé du site',
     '« Résume ce site » : effectif, absents, malades, congés, remplaçants du jour et fiches en retard.',
     'oui', 'oui_non', false),
    ('opt_asst_comparaisons', 'Assistant : comparaisons',
     '« Compare les absences de novembre et décembre » : les chiffres côte à côte avec un petit graphique.',
     'oui', 'oui_non', false),
    ('opt_asst_tableaux', 'Assistant : réponses en tableau',
     'Les listes s’affichent en tableau, avec un bouton pour les exporter en Excel.',
     'oui', 'oui_non', false),
    ('opt_asst_noms_cliquables', 'Assistant : noms cliquables',
     'Chaque nom d’agent dans une réponse ouvre sa fiche.',
     'oui', 'oui_non', false),
    ('opt_asst_documents', 'Assistant : préparer un document RH',
     '« Prépare une attestation de travail pour Karim » ouvre le document déjà rempli pour lui.',
     'oui', 'oui_non', false),
    ('opt_asst_recherche_floue', 'Assistant : recherche floue des agents',
     'L’assistant retrouve un agent même avec un nom mal écrit, ou avec un bout de sa C.I.N.',
     'oui', 'oui_non', false),
    ('opt_asst_explications', 'Assistant : explications',
     '« Pourquoi Karim a 18 jours ? » : le détail des lettres du mois qui donnent ce chiffre.',
     'oui', 'oui_non', false),
    ('opt_asst_rappels', 'Assistant : rappels personnels',
     '« Rappelle-moi de valider la paie vendredi » : le rappel revient dans l’assistant le jour venu. Chacun ne voit que les siens.',
     'oui', 'oui_non', false),
    ('opt_asst_annuler', 'Assistant : annuler sa dernière action',
     '« Annule » défait la dernière action faite par l’assistant, après confirmation.',
     'oui', 'oui_non', false),
    ('opt_asst_raccourci', 'Assistant : raccourci clavier',
     'Ctrl + Espace ouvre ou ferme l’assistant depuis n’importe quel écran.',
     'oui', 'oui_non', false),
    ('opt_asst_favoris', 'Assistant : questions favorites',
     'Une étoile sur une question l’épingle ; elle se relance en un clic.',
     'oui', 'oui_non', false),
    ('opt_asst_anomalies', 'Assistant : détection d’anomalies',
     'L’assistant signale de lui-même un agent pointé sur deux sites le même jour.',
     'oui', 'oui_non', false),
    ('opt_asst_point_matin', 'Assistant : point du matin',
     'À la première ouverture du jour, un court message sur ce qui attend l’utilisateur.',
     'oui', 'oui_non', false),
    ('opt_asst_aide_logiciel', 'Assistant : aide au logiciel',
     '« Comment on sort un agent ? » : les étapes, et un bouton qui ouvre le bon écran.',
     'oui', 'oui_non', false),
    ('opt_asst_historique', 'Assistant : chercher dans ses échanges',
     'Retrouver une réponse en cherchant dans ses échanges du mois en cours (l’historique s’efface chaque mois).',
     'oui', 'oui_non', false),
    ('opt_asst_animation', 'Assistant : réponse animée',
     'Le texte de la réponse s’écrit progressivement.',
     'oui', 'oui_non', false)
  ) as t(cle, libelle, aide, defaut, genre, secret);
$$;


-- ═══════ 3. LA MÉMOIRE DE L'ASSISTANT ═══════

alter table public.assistant_memoire add column if not exists rappels jsonb not null default '[]'::jsonb;
alter table public.assistant_memoire add column if not exists favoris jsonb not null default '[]'::jsonb;

-- Les échanges d'un autre mois ne sont jamais gardés : l'assistant n'a
-- pas d'ancienne conversation où chercher.
create or replace function public.assistant_memoire_mois()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  mois text := to_char(now() at time zone 'Africa/Casablanca', 'YYYY-MM');
begin
  new.echanges := coalesce((
    select jsonb_agg(e order by n)
      from jsonb_array_elements(coalesce(new.echanges, '[]'::jsonb)) with ordinality as x(e, n)
     where jsonb_typeof(e) = 'object'
       and (e->>'quand') ~ '^\d{4}-\d{2}-\d{2}T'
       and to_char((e->>'quand')::timestamptz at time zone 'Africa/Casablanca', 'YYYY-MM') = mois
  ), '[]'::jsonb);
  return new;
end $$;

drop trigger if exists assistant_memoire_mois on public.assistant_memoire;
create trigger assistant_memoire_mois before insert or update on public.assistant_memoire
  for each row execute function public.assistant_memoire_mois();
