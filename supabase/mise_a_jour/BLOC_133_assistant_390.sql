-- ═══════════════════════════════════════════════════════════════════
-- 148 — L'ASSISTANT : LES 60 IDÉES DE LA LISTE 3 (24 déc. 2026, BLOC 133)
--
-- Liste validée par AYOUB le 24 déc. (« Garde les 60 », idées 331 à 390,
-- fichier idees-assistant-3.md). Rien d'extérieur : pas d'IA, rien ne
-- sort du serveur. L'assistant comprend le français et la darija, et
-- reste réservé aux administrateurs (opt_assistant_tous n'est pas touché).
--
-- 1. 60 interrupteurs neufs « Assistant N : … », allumés, sauf
--    « Assistant 383 » (l'assistant des superviseurs), éteint.
-- 2. assistant_partage reçoit le genre « remplacant » : la demande de
--    remplaçant qu'un superviseur envoie au bureau (384). Deux fonctions :
--    assistant_demander_remplacant (le superviseur de ce site, ou un
--    administrateur) et assistant_remplacant_traite (un administrateur
--    marque la demande traitée quand il répond, 385). Les règles de
--    lecture et d'écriture de la table ne changent pas.
--
-- Ni la paie ni le pointage ne changent : aucune fonction de paie ou de
-- pointage n'est touchée.
--
-- Annuler :
--   do $$ begin execute replace(pg_get_functiondef(
--     'public.parametres_programme_connus_avant_133()'::regprocedure),
--     'parametres_programme_connus_avant_133', 'parametres_programme_connus'); end $$;
--   drop function if exists public.assistant_demander_remplacant(uuid, date, text);
--   drop function if exists public.assistant_remplacant_traite(uuid[]);
--   delete from public.assistant_partage where genre = 'remplacant';
--   puis remettre la contrainte assistant_partage_genre_check sans
--   'remplacant' (sa liste est celle de pg_get_constraintdef, moins ce mot).
-- ═══════════════════════════════════════════════════════════════════

-- ═══════ 1. LES INTERRUPTEURS ═══════
do $$
declare d text := pg_get_functiondef('public.parametres_programme_connus()'::regprocedure);
begin
  if position('opt_asst_deux_sites_jour' in d) > 0 then return; end if;
  -- La liste d'avant, gardée pour revenir en arrière.
  execute replace(d, 'public.parametres_programme_connus()', 'public.parametres_programme_connus_avant_133()');
  d := replace(d, '  ) as t(cle, libelle, aide, defaut, genre, secret);', $v$,
    -- BLOC 133 — les 60 idées de la liste 3 de l'assistant (24 déc. 2026).
    ('opt_asst_deux_sites_jour', 'Assistant 331 : Pointé sur deux sites',
     '« Pointés sur deux sites » : agents portés sur les fiches de deux sites le même jour (la grille n’a qu’une case par jour : on lit les fiches des superviseurs).',
     'oui', 'oui_non', false),
    ('opt_asst_pointe_apres_sortie', 'Assistant 332 : Pointé après la sortie',
     '« Pointés après la sortie » : cases remplies après la date de sortie (12 derniers mois).',
     'oui', 'oui_non', false),
    ('opt_asst_pointe_avant_embauche', 'Assistant 333 : Pointé avant l’embauche',
     '« Pointés avant l’embauche » : cases remplies avant la date d’entrée (12 derniers mois).',
     'oui', 'oui_non', false),
    ('opt_asst_conge_au_dela_solde', 'Assistant 334 : Congé au-delà du solde',
     '« Congés au-delà du solde » : congés posés ou demandés qui dépassent les jours acquis.',
     'oui', 'oui_non', false),
    ('opt_asst_malades_longtemps', 'Assistant 335 : Malades longtemps',
     '« Malades depuis longtemps » : agents en M depuis plus de 10 jours d’affilée.',
     'oui', 'oui_non', false),
    ('opt_asst_absences_feries', 'Assistant 336 : Absences autour des fériés',
     '« Absences autour des fériés » : agents souvent absents (AJ) la veille ou le lendemain d’un férié cette année.',
     'oui', 'oui_non', false),
    ('opt_asst_remplacant_deux_sites', 'Assistant 337 : Remplaçant sur deux sites',
     '« Remplaçants sur deux sites » : même remplaçant posé à deux endroits le même jour.',
     'oui', 'oui_non', false),
    ('opt_asst_avance_sup_net', 'Assistant 338 : Avance plus grande que le net',
     '« Avances plus grandes que le net » : demandes d’avance en attente qui dépassent le net de la dernière ligne de paie.',
     'oui', 'oui_non', false),
    ('opt_asst_pointe_sans_paie', 'Assistant 339 : Pointé mais sans paie',
     '« Pointés sans paie » : agents qui ont travaillé ce mois sans ligne de paie.',
     'oui', 'oui_non', false),
    ('opt_asst_total_virement', 'Assistant 340 : Total du virement vérifié',
     '« Total du virement » : net des agents payés par virement, avec et sans R.I.B. (ceux sans R.I.B. ne partent pas dans l’ordre).',
     'oui', 'oui_non', false),
    ('opt_asst_especes_sans_recu', 'Assistant 341 : Espèces sans reçu',
     '« Espèces sans reçu » : agents payés en espèces dont le reçu n’a pas été imprimé (enregistré à partir de cette version).',
     'oui', 'oui_non', false),
    ('opt_asst_recus_phrase', 'Assistant 342 : Reçus en une phrase',
     '« Prépare les reçus d’espèces de décembre » : La Paie s’ouvre sur ce mois, filtrée sur les espèces, prête à imprimer.',
     'oui', 'oui_non', false),
    ('opt_asst_payes_sans_bulletin', 'Assistant 343 : Payés sans bulletin',
     '« Payés sans bulletin » : agents cochés payés ce mois sans bulletin établi.',
     'oui', 'oui_non', false),
    ('opt_asst_dossier_agent', 'Assistant 344 : Dossier de l’agent',
     '« Dossier de Karim » : fiche, contrats et derniers bulletins réunis en un PDF, pour l’usage interne (les pièces scannées restent sur la fiche).',
     'oui', 'oui_non', false),
    ('opt_asst_avertissement_prepare', 'Assistant 345 : Avertissement préparé',
     '« Prépare un avertissement d’absence pour Karim » : le document RH s’ouvre déjà rempli, à vérifier et imprimer.',
     'oui', 'oui_non', false),
    ('opt_asst_sortie_preparee', 'Assistant 346 : Sortie préparée en une phrase',
     '« Prépare la sortie de Karim au 31 » : l’écran Sortie s’ouvre sur lui avec la date ; rien n’est enregistré avant votre clic.',
     'oui', 'oui_non', false),
    ('opt_asst_tenues_non_rendues', 'Assistant 347 : Tenues non rendues',
     '« Qui n’a pas rendu sa tenue ? » parmi les agents sortis.',
     'oui', 'oui_non', false),
    ('opt_asst_materiel_par_site', 'Assistant 348 : Demandes de matériel par site',
     '« Demandes de matériel » : tenues et matériel demandés ce mois, par site.',
     'oui', 'oui_non', false),
    ('opt_asst_demandes_trancher', 'Assistant 349 : Demandes à trancher',
     '« Demandes à trancher » : congés, avances et matériel en attente, avec Accepter et Refuser (confirmation à chaque fois).',
     'oui', 'oui_non', false),
    ('opt_asst_avis_demande', 'Assistant 350 : Avis sur une demande',
     '« Avis sur la demande de Karim » : le solde de congé et qui est déjà absent ces jours-là sur son site.',
     'oui', 'oui_non', false),
    ('opt_asst_motif_renvoi', 'Assistant 351 : Motif de renvoi rédigé',
     '« Renvoie la fiche de Souissi d’hier » : le motif est écrit d’après ce qui manque, puis la fiche repart après confirmation.',
     'oui', 'oui_non', false),
    ('opt_asst_fiches_renvoyees', 'Assistant 352 : Fiches renvoyées pas corrigées',
     '« Fiches renvoyées » : fiches retournées aux superviseurs qui ne sont pas revenues.',
     'oui', 'oui_non', false),
    ('opt_asst_heure_envoi', 'Assistant 353 : Heure d’envoi par superviseur',
     '« Heure d’envoi des fiches » : l’heure moyenne à laquelle chacun envoie sa fiche (30 derniers jours).',
     'oui', 'oui_non', false),
    ('opt_asst_pointages_loin', 'Assistant 354 : Pointages loin du site',
     '« Pointages loin du site » : fiches faites loin du site cette semaine (seulement si la position au pointage est allumée).',
     'oui', 'oui_non', false),
    ('opt_asst_fiches_hors_ligne', 'Assistant 355 : Fiches hors ligne en retard',
     '« Fiches arrivées en retard » : fiches envoyées après la fin de leur journée (Pointage ne note pas si c’était hors ligne, seulement l’heure d’arrivée).',
     'oui', 'oui_non', false),
    ('opt_asst_planning_semaine', 'Assistant 356 : Planning de la semaine prochaine',
     '« Planning de la semaine prochaine à Souissi » : qui travaille quel jour, d’après l’automatisation.',
     'oui', 'oui_non', false),
    ('opt_asst_automatisation_revoir', 'Assistant 357 : Automatisation à revoir',
     '« Automatisations à revoir » : agents automatisés dont aucune case n’a été touchée à la main depuis 30 jours.',
     'oui', 'oui_non', false),
    ('opt_asst_couper_automatisation', 'Assistant 358 : Couper l’automatisation',
     '« Arrête l’automatisation de Karim » : avec confirmation ; les cases déjà posées restent.',
     'oui', 'oui_non', false),
    ('opt_asst_feries_annee', 'Assistant 359 : Fériés de l’an prochain',
     '« Quels sont les jours fériés l’an prochain ? » : la liste de l’année (fêtes religieuses calculées, à confirmer à l’annonce).',
     'oui', 'oui_non', false),
    ('opt_asst_nouvel_agent', 'Assistant 360 : Nouvel agent guidé',
     '« Ajoute un agent » : nom, C.I.N., site, embauche et téléphone demandés un par un, puis la fiche créée après confirmation.',
     'oui', 'oui_non', false),
    ('opt_asst_completer_fiche', 'Assistant 361 : Compléter une fiche en parlant',
     '« Ajoute le téléphone de Karim 06… » : le champ est rempli après confirmation (téléphone, adresse, ville, C.I.N., CNSS, RIB, banque).',
     'oui', 'oui_non', false),
    ('opt_asst_nom_corrige', 'Assistant 362 : Nom corrigé partout',
     '« Corrige le nom de Karim Benaly en Karim Benali » : la fiche après confirmation ; les documents à venir prennent le nouveau nom (les bulletins déjà établis gardent l’ancien).',
     'oui', 'oui_non', false),
    ('opt_asst_equilibrer_sites', 'Assistant 363 : Équilibrer les sites',
     '« Équilibre les sites » : un transfert proposé d’un site en trop vers un site en manque, d’après les places notées (« Souissi a 12 places »).',
     'oui', 'oui_non', false),
    ('opt_asst_quiz', 'Assistant 364 : Quiz pour les nouveaux utilisateurs',
     '« Quiz » : quelques questions pour apprendre le logiciel.',
     'oui', 'oui_non', false),
    ('opt_asst_resume_superviseur', 'Assistant 365 : Résumé pour un superviseur',
     '« Résumé pour le superviseur Hassan » : sa semaine en quelques lignes, à copier et lui envoyer.',
     'oui', 'oui_non', false),
    ('opt_asst_droit_travail', 'Assistant 366 : Questions de droit du travail simples',
     '« Quel est le préavis ? », « congé maternité » : le Code du travail marocain en bref, à vérifier auprès d’un spécialiste.',
     'oui', 'oui_non', false),
    ('opt_asst_jours_ouvrables', 'Assistant 367 : Jours ouvrables d’un mois',
     '« Combien de jours de travail en février ? » : du lundi au samedi, sans les fériés.',
     'oui', 'oui_non', false),
    ('opt_asst_ecart_dates', 'Assistant 368 : Écart entre deux dates',
     '« Combien de jours entre le 3 et le 28 ? »',
     'oui', 'oui_non', false),
    ('opt_asst_mode_fin_mois', 'Assistant 369 : Mode fin de mois',
     'Du 25 au 5, les questions de clôture sont proposées en premier.',
     'oui', 'oui_non', false),
    ('opt_asst_cloture_pourcentage', 'Assistant 370 : Clôture en pourcentage',
     '« Où en est la clôture ? » : le pourcentage de chaque société.',
     'oui', 'oui_non', false),
    ('opt_asst_cloture_comparee', 'Assistant 371 : Clôture comparée',
     '« Quelle société est la plus avancée ? » ce mois.',
     'oui', 'oui_non', false),
    ('opt_asst_tableau_validations', 'Assistant 372 : Tableau des validations',
     '« Tableau des validations » : qui a validé pointage, paie et paiements, et quand.',
     'oui', 'oui_non', false),
    ('opt_asst_mois_ouverts', 'Assistant 373 : Anciens mois encore ouverts',
     '« Anciens mois ouverts » : mois passés qui ne sont pas clôturés.',
     'oui', 'oui_non', false),
    ('opt_asst_reouvertures', 'Assistant 374 : Réouvertures expliquées',
     '« Réouvertures » : qui a demandé de rouvrir un mois, et pourquoi.',
     'oui', 'oui_non', false),
    ('opt_asst_recherche_modeles', 'Assistant 375 : Recherche dans le texte des modèles RH',
     '« Quel modèle parle du tabac ? » : dans le texte d’origine des Documents RH.',
     'oui', 'oui_non', false),
    ('opt_asst_document_deux_langues', 'Assistant 376 : Document RH en deux langues',
     '« Avertissement d’absence en deux langues » : le titre et le but en français à côté du texte arabe (les modèles n’existent qu’en une langue).',
     'oui', 'oui_non', false),
    ('opt_asst_bulletin_passe', 'Assistant 377 : Bulletin d’un mois passé',
     '« Montre le bulletin de novembre de Karim ».',
     'oui', 'oui_non', false),
    ('opt_asst_comparer_societes', 'Assistant 378 : Comparer deux sociétés',
     '« Compare SERCLEAN et GTA » : effectifs, absences et masse salariale côte à côte.',
     'oui', 'oui_non', false),
    ('opt_asst_masse_mois_prochain', 'Assistant 379 : Masse salariale du mois prochain',
     '« Masse salariale du mois prochain » : estimation d’après la dernière paie des agents encore en poste.',
     'oui', 'oui_non', false),
    ('opt_asst_agents_heure_jour', 'Assistant 380 : Agents à l’heure ou à la journée',
     '« Agents à l’heure », « agents à la journée » : la liste de chaque mode de paie.',
     'oui', 'oui_non', false),
    ('opt_asst_dettes_ouvertes', 'Assistant 381 : Dettes ouvertes',
     '« Dettes ouvertes » : qui doit combien, et depuis quand.',
     'oui', 'oui_non', false),
    ('opt_asst_dette_depart', 'Assistant 382 : Dette et départ',
     '« Dettes et départs » : agents avec une dette qui partent bientôt.',
     'oui', 'oui_non', false),
    ('opt_asst_assistant_superviseurs', 'Assistant 383 : Assistant pour les superviseurs',
     'Sur le téléphone du superviseur : « qui manque à mon site ? » et la demande de remplaçant. Éteint au départ.',
     'non', 'oui_non', false),
    ('opt_asst_remplacant_demande', 'Assistant 384 : Remplaçant demandé par la conversation',
     'Le superviseur écrit « il me faut un remplaçant pour Karim demain » : après confirmation, le bureau reçoit la demande.',
     'oui', 'oui_non', false),
    ('opt_asst_repondre_superviseurs', 'Assistant 385 : Répondre aux superviseurs',
     '« Demandes des superviseurs », puis « réponds à Hassan : … » : la réponse part après confirmation.',
     'oui', 'oui_non', false),
    ('opt_asst_certificat_classe', 'Assistant 386 : Certificat classé',
     '« Dépose le certificat de Karim du 2 au 10 » : le fichier rangé sur sa fiche et M posé sur les jours, après confirmation.',
     'oui', 'oui_non', false),
    ('opt_asst_bilan_annee', 'Assistant 387 : Bilan de l’année',
     '« Bilan de l’année » : par société, effectifs, absences, arrivées et départs.',
     'oui', 'oui_non', false),
    ('opt_asst_mois_record', 'Assistant 388 : Mois record',
     '« Mois record » : le mois avec le plus et le moins d’absences de l’année.',
     'oui', 'oui_non', false),
    ('opt_asst_sites_stables', 'Assistant 389 : Sites stables',
     '« Sites stables » : sites sans aucun départ depuis 6 mois.',
     'oui', 'oui_non', false),
    ('opt_asst_avant_partir', 'Assistant 390 : Ce qui reste à faire avant de partir',
     'À la déconnexion, un rappel des fiches et demandes encore ouvertes ; « avant de partir » le donne aussi.',
     'oui', 'oui_non', false)
  ) as t(cle, libelle, aide, defaut, genre, secret);$v$);
  if position('opt_asst_deux_sites_jour' in d) = 0 then
    raise exception 'BLOC 133 : la liste des interrupteurs n''a pas la forme attendue.';
  end if;
  execute d;
end $$;

-- ═══════ 2. LA DEMANDE DE REMPLAÇANT DU SUPERVISEUR ═══════
-- Le genre « remplacant » s'ajoute à la liste en place, quelle qu'elle
-- soit : un autre bloc qui y a ajouté les siens les garde.
do $$
declare d text;
begin
  select pg_get_constraintdef(oid) into d from pg_constraint
   where conname = 'assistant_partage_genre_check' and conrelid = 'public.assistant_partage'::regclass;
  if d is null or position('''remplacant''' in d) > 0 then return; end if;
  if position('''note''::text' in d) = 0 then
    raise exception 'BLOC 133 : la liste des genres d''assistant_partage n''a pas la forme attendue.';
  end if;
  alter table public.assistant_partage drop constraint assistant_partage_genre_check;
  execute 'alter table public.assistant_partage add constraint assistant_partage_genre_check '
       || replace(d, '''note''::text', '''note''::text, ''remplacant''::text');
end $$;

/* Le superviseur du site (ou un administrateur) envoie la demande au bureau. */
create or replace function public.assistant_demander_remplacant(p_site uuid, p_jour date, p_texte text)
returns uuid
language plpgsql
security definer
set search_path = public
as $f$
declare
  v_company uuid;
  v_nom text;
  v_id uuid;
  v_role text := coalesce(public.current_user_role()::text, '');
begin
  select company_id, name into v_company, v_nom from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Site introuvable.';
  end if;
  if not ((v_role = 'superviseur' and public.superviseur_voit_site(p_site))
          or (v_role in ('admin', 'owner', 'dev') and public.peut_voir_societe(v_company))) then
    raise exception 'Réservé au superviseur de ce site.';
  end if;
  if length(trim(coalesce(p_texte, ''))) = 0 then
    raise exception 'La demande est vide.';
  end if;
  insert into public.assistant_partage (company_id, de_user, genre, contenu, quand)
  values (v_company, auth.uid(), 'remplacant',
          jsonb_build_object('site_id', p_site, 'site', v_nom, 'jour', p_jour, 'texte', left(trim(p_texte), 500)),
          p_jour)
  returning id into v_id;
  return v_id;
end;
$f$;

revoke all on function public.assistant_demander_remplacant(uuid, date, text) from public;
grant execute on function public.assistant_demander_remplacant(uuid, date, text) to authenticated;

/* Un administrateur marque des demandes de remplaçant comme traitées. */
create or replace function public.assistant_remplacant_traite(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public
as $f$
declare n integer;
begin
  if coalesce(public.current_user_role()::text, '') not in ('admin', 'owner', 'dev') then
    raise exception 'Réservé aux administrateurs.';
  end if;
  update public.assistant_partage set lu_le = now()
   where id = any(p_ids) and genre = 'remplacant' and lu_le is null
     and public.peut_voir_societe(company_id);
  get diagnostics n = row_count;
  return n;
end;
$f$;

revoke all on function public.assistant_remplacant_traite(uuid[]) from public;
grant execute on function public.assistant_remplacant_traite(uuid[]) to authenticated;
