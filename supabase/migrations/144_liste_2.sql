-- ═══════════════════════════════════════════════════════════════════
-- 144 — LA DEUXIÈME LISTE : LES INTERRUPTEURS ET LES FICHES DU MOIS
--        (23 déc. 2026, BLOC 129)
--
-- 1. Douze interrupteurs neufs, allumés (AYOUB : « lance en ligne »).
--    Éteint, chacun rend l'écran d'avant.
-- 2. fiches_a_verifier_periode : les fiches des superviseurs d'une
--    période (le mois), avec les mêmes contrôles que fiches_a_verifier.
--
-- Ni la paie ni le pointage ne changent.
--
-- Annuler : rejouer parametres_programme_connus() d'avant (sauvegardée
--   dans sauvegardes.fonctions_20261223_liste2 sur la base réelle) ;
--   drop function public.fiches_a_verifier_periode(uuid, date, date, text);
-- ═══════════════════════════════════════════════════════════════════

do $$
declare d text := pg_get_functiondef('public.parametres_programme_connus()'::regprocedure);
begin
  if position('opt_paie_photos' in d) > 0 then return; end if;
  d := replace(d, '  ) as t(cle, libelle, aide, defaut, genre, secret);', $v$,
    -- BLOC 129 — la deuxième liste de bugs et demandes (23 déc. 2026).
    ('opt_paie_photos', 'Photos dans la Paie',
     'La petite photo de chaque agent à côté de son nom dans le tableau de la Paie, comme dans Employés. Rien ne change aux montants ni aux impressions.',
     'oui', 'oui_non', false),
    ('opt_paie_colonnes', 'Colonnes de la Paie',
     'Le bouton « Colonnes » de la Paie pour cacher celles dont on n''a pas besoin, et le bord des titres à tirer pour les élargir. Gardé sur ce poste ; les montants et les impressions ne changent pas.',
     'oui', 'oui_non', false),
    ('opt_remplacants_photos', 'Photos des remplaçants',
     'La photo de chaque remplaçant dans la liste, et un cadre photo dans sa fiche pour l''ajouter ou la changer, comme pour un employé.',
     'oui', 'oui_non', false),
    ('opt_parametres_categories', 'Paramètres rangés par catégories',
     'Les onglets des Paramètres et les options de ce Paramètres Programme sont rangés par familles (Pointage, Paie, Affichage…), avec une recherche.',
     'oui', 'oui_non', false),
    ('opt_menu_categories', 'Menu latéral par catégories',
     'Le menu de gauche est rangé par familles (Personnel, Pointage et paie, Suivi, Administration) sur tous les postes, même quand l''ordre du menu a été changé ou le panneau réduit.',
     'oui', 'oui_non', false),
    ('opt_fiches_sup_mois', 'Fiches superviseurs : tout le mois',
     'Dans Fiche superviseurs, un bouton « Tout le mois » montre toutes les fiches du mois choisi d''un coup, au lieu de jour par jour.',
     'oui', 'oui_non', false),
    ('opt_annexe_tous', 'Annexe « Tous » et suppression des sites avec leurs annexes',
     'Supprimer un site principal supprime aussi ses annexes, gardées 30 jours dans la corbeille ; une annexe se supprime seule, aussi depuis le Pointage, et ses agents passent dans « Tous », l''annexe au nom du site. Le pointage et la paie ne changent pas.',
     'oui', 'oui_non', false),
    ('opt_asst_comprendre_tout', 'Assistant : comprendre toutes les façons d''écrire',
     'L''assistant comprend la darija en lettres latines ou arabes (« chkoun ghayb liouma », « 3tini l3ommal dial site… »), les fautes de frappe et beaucoup plus de tournures. Il refuse poliment ce qui ne concerne pas Pointage.',
     'oui', 'oui_non', false),
    ('opt_asst_resume_ecran', 'Assistant : résumé de l''écran',
     '« Donne-moi un résumé de ce que tu vois » : l''essentiel de la page ouverte (grille, fiche d''agent, paie, demandes…), en quelques lignes.',
     'oui', 'oui_non', false),
    ('opt_asst_cocher_pointage', 'Assistant : cocher le pointage',
     '« Marque Ahmed présent aujourd''hui » : l''assistant vérifie les règles de la grille et montre la case avant et après. Rien n''est écrit sans votre confirmation.',
     'oui', 'oui_non', false),
    ('opt_asst_taches', 'Assistant : tâches proposées',
     'À la première ouverture du jour, l''assistant propose lui-même ce qu''il y a à faire (sites sans pointage, demandes, C.I.N., fin du mois), avec un bouton pour chaque tâche.',
     'oui', 'oui_non', false),
    ('opt_asst_habitudes', 'Assistant : habitudes de chacun',
     'Vos questions les plus fréquentes reviennent en premier, et l''assistant retient ce que voulait dire une phrase qu''il n''avait pas comprise. Chacun ne voit que les siennes.',
     'oui', 'oui_non', false)
  ) as t(cle, libelle, aide, defaut, genre, secret);$v$);
  if position('opt_paie_photos' in d) = 0 then
    raise exception 'BLOC 129 : la liste des interrupteurs n''a pas la forme attendue.';
  end if;
  execute d;
end $$;

-- Les fiches des superviseurs d'une période (liste 2, point 6).
create or replace function public.fiches_a_verifier_periode(p_company uuid, p_du date, p_au date,
  p_statut text default null)
returns table(fiche_id uuid, site_id uuid, annexe text, site_principal text, jour date, statut text,
              superviseur_nom text, soumise_le timestamptz, verifiee_par_nom text, agents integer,
              pointes integer, absents integer, motif_retour text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.peut_voir_societe(p_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if p_du is null or p_au is null or p_au < p_du or p_au - p_du > 62 then
    raise exception 'Période invalide.';
  end if;

  return query
    select f.id, f.site_id, s.name, sp.name, f.jour, f.statut,
           coalesce(pr.full_name, pr.username),
           f.soumise_le,
           coalesce(pv.full_name, pv.username),
           (select count(*)::int from public.fiches_presence_lignes l
             where l.fiche_id = f.id),
           (select count(*)::int from public.fiches_presence_lignes l
             where l.fiche_id = f.id and l.type_garde is not null),
           (select count(*)::int from public.fiches_presence_lignes l
             where l.fiche_id = f.id and l.type_garde = 'A'),
           f.motif_retour
      from public.fiches_presence f
      join public.sites s on s.id = f.site_id
      left join public.sites_principaux sp on sp.id = s.site_principal_id
      left join public.profiles pr on pr.user_id = f.soumise_par
      left join public.profiles pv on pv.user_id = f.verifiee_par
     where f.company_id = p_company
       and f.jour between p_du and p_au
       and (p_statut is null or f.statut = p_statut)
     order by f.jour desc, sp.name nulls first, s.name;
end;
$$;
revoke all on function public.fiches_a_verifier_periode(uuid, date, date, text) from public, anon;
grant execute on function public.fiches_a_verifier_periode(uuid, date, date, text) to authenticated;
