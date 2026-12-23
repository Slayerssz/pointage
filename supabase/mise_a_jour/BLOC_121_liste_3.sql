-- ═══════════════════════════════════════════════════════════════════
-- 136 — LA TROISIÈME LISTE D'IDÉES (23 déc. 2026, BLOC 121)
--
-- Trois choses, toutes ajoutées, rien d'enlevé :
--   1. 21 interrupteurs neufs dans Paramètres > Paramètres de programme
--      (allumés, sauf « Assistant ouvert à tous les utilisateurs ») ;
--   2. la synchronisation instantanée : les tables que l'écran affiche
--      sont ajoutées à la publication « supabase_realtime ». Chaque poste
--      ne reçoit que les lignes que ses droits (RLS) lui laissent lire ;
--   3. la mémoire de l'assistant : une ligne par compte et par société,
--      que seul ce compte lit et écrit.
--
-- Ni la paie ni le pointage ne changent : aucune fonction de calcul,
-- aucune ligne existante n'est touchée.
--
-- Annuler : rejouer parametres_programme_connus() du fichier 135 ;
--   alter publication supabase_realtime drop table <chaque table ci-dessous>;
--   drop table public.assistant_memoire;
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
    ('opt_enregistre_visible', '« Enregistré » visible',
     'Après chaque changement enregistré, un petit texte « Enregistré il y a 2 s » s’affiche en haut de l’écran.',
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
     'non', 'oui_non', false)
  ) as t(cle, libelle, aide, defaut, genre, secret);
$$;


-- ═══════ 2. LA SYNCHRONISATION INSTANTANÉE ═══════
-- Seulement si la publication existe (elle existe sur Supabase ; pas dans
-- une base d'essai). Une table déjà publiée est sautée.
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach t in array array['pointages', 'employees', 'sites', 'sites_principaux', 'lignes_paie', 'periodes_paie', 'sorties', 'fiches_presence', 'fiches_presence_lignes', 'demandes_conge', 'demandes_avance', 'demandes_materiel', 'demandes_sortie', 'propositions_salaire', 'notes', 'remplacant_journees', 'paiements_agents', 'bulletins_emis', 'conges', 'contrats', 'remplacants'] loop
    if not exists (select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;


-- ═══════ 3. LA MÉMOIRE DE L'ASSISTANT ═══════
create table if not exists public.assistant_memoire (
  user_id    uuid not null default auth.uid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  echanges   jsonb not null default '[]'::jsonb,
  habitudes  jsonb not null default '{}'::jsonb,
  maj_le     timestamptz not null default now(),
  primary key (user_id, company_id)
);

comment on table public.assistant_memoire is
  'BLOC 121 — ce dont l''assistant se souvient pour un compte et une société : les derniers échanges et les commandes les plus utilisées. Chacun ne lit que la sienne.';

alter table public.assistant_memoire enable row level security;

drop policy if exists assistant_memoire_soi on public.assistant_memoire;
create policy assistant_memoire_soi on public.assistant_memoire
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.assistant_memoire to authenticated;
