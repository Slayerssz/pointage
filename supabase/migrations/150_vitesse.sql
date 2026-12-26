-- ═══════════════════════════════════════════════════════════════════
-- 150 — LISTES 6 ET 7 : VITESSE, FLUIDITÉ, SIMPLICITÉ (26 déc. 2026, BLOC 135)
--
-- Listes validées par AYOUB le 25 déc. (idees-liste-6.md, idees-liste-7.md).
-- Chaque idée visible a son interrupteur, allumé au départ ; éteinte,
-- l'écran est celui d'avant. La synchronisation instantanée reste
-- toujours active.
--
--  1. 21 interrupteurs neufs (Paramètres > Paramètres de programme).
--  2. marquer_plusieurs : plusieurs cases du pointage en un seul envoi
--     (idée 423). Elle appelle marquer_present case par case, avec les
--     droits de celui qui clique : mêmes règles, même résultat. Une case
--     refusée n'empêche pas les autres et revient avec son message.
--  3. La synchro prévient aussi quand un interrupteur change (idée 419).
--  4. Règles d'accès allégées (idée 434) : dans les 22 règles qui
--     relisaient auth.uid() à chaque ligne, l'appel est lu une fois par
--     requête — « (select auth.uid()) », la forme conseillée par
--     Supabase. Le sens de chaque règle ne change pas. Les définitions
--     d'avant sont gardées dans regles_acces_avant_135.
--  5. Index (idée 435) sur les clés étrangères des tables lues pour les
--     droits et la synchro.
--
-- Ni la paie ni le pointage ne changent : aucune fonction de paie ou de
-- pointage n'est réécrite, aucune ligne existante n'est modifiée.
--
-- Annuler :
--   do $$ begin execute replace(pg_get_functiondef(
--     'public.parametres_programme_connus_avant_135()'::regprocedure),
--     'parametres_programme_connus_avant_135', 'parametres_programme_connus'); end $$;
--   do $$ declare r record; begin for r in select * from public.regles_acces_avant_135 loop
--     execute format('alter policy %I on public.%I using (%s)', r.politique, r.table_nom, r.lecture)
--       where r.lecture is not null; end loop; end $$;   -- (et with check pour r.ecriture)
--   drop function public.marquer_plusieurs(jsonb);
--   drop trigger synchro_signal on public.parametres_programme;
--   les index *_fk135 peuvent rester (ils ne changent aucun résultat).
-- ═══════════════════════════════════════════════════════════════════

-- ═══════ 1. LES INTERRUPTEURS ═══════
do $$
declare d text := pg_get_functiondef('public.parametres_programme_connus()'::regprocedure);
begin
  if position('opt_synchro_legere' in d) > 0 then return; end if;
  execute replace(d, 'public.parametres_programme_connus()', 'public.parametres_programme_connus_avant_135()');
  d := replace(d, '  ) as t(cle, libelle, aide, defaut, genre, secret);', $v$,
    -- BLOC 135 — listes 6 et 7 : vitesse et fluidité (26 déc. 2026).
    ('opt_synchro_legere', 'Synchro instantanée plus légère',
     'La synchro reste toujours active. Fenêtre cachée ou réduite, les relectures attendent votre retour ; seul l’écran ouvert se relit.',
     'oui', 'oui_non', false),
    ('opt_photos_compressees', 'Photos compressées à l’envoi',
     'Une photo de fiche, de remplaçant ou de note est réduite (1 280 px, JPEG) avant d’être envoyée.',
     'oui', 'oui_non', false),
    ('opt_employes_paquets', 'Liste des employés par paquets',
     'Les Employés arrivent 50 par 50 ; la suite se charge toute seule en descendant, sans boutons de pages.',
     'oui', 'oui_non', false),
    ('opt_reprise_coupure', 'Reprise après coupure au bureau',
     'Une case du pointage changée sans internet attend sur le poste et part toute seule au retour de la connexion.',
     'oui', 'oui_non', false),
    ('opt_cache_nettoye', 'Cache nettoyé à chaque mise à jour',
     'À chaque nouvelle version, les anciennes données gardées par le navigateur sont effacées : le logiciel repart propre.',
     'oui', 'oui_non', false),
    ('opt_impression_a4', 'Impression A4 automatique',
     'Un bouton « Imprimer » dans la grille du pointage : elle s’ajuste à la largeur d’une page A4 en paysage.',
     'oui', 'oui_non', false),
    ('opt_majuscules_auto', 'Majuscules automatiques',
     'Le nom et prénom s’écrivent en majuscules pendant la saisie, sans espaces en trop.',
     'oui', 'oui_non', false),
    ('opt_retour_place', 'Retour à sa place',
     'En fermant une fiche employé, la liste revient sur l’agent qu’on regardait, surligné un instant.',
     'oui', 'oui_non', false),
    ('opt_barre_progression', 'Barre de progression',
     'Une barre en haut de l’écran pendant un enregistrement, la clôture, un export ou un PDF.',
     'oui', 'oui_non', false),
    ('opt_prechargement_menu', 'Écran préparé au survol du menu',
     'Quand la souris passe sur une ligne du menu, son écran se prépare avant le clic.',
     'oui', 'oui_non', false),
    ('opt_dernieres_donnees', 'Dernières données affichées tout de suite',
     'Un écran s’ouvre avec ce qu’il montrait la dernière fois sur ce poste, puis se met à jour. Rien n’est gardé après la déconnexion.',
     'oui', 'oui_non', false),
    ('opt_chargement_sans_sauts', 'Chargement sans sauts',
     'Pendant un chargement, des lignes grises gardent la place de la page : rien ne bouge quand les données arrivent.',
     'oui', 'oui_non', false),
    ('opt_reglages_une_fois', 'Réglages lus une fois',
     'Les interrupteurs sont lus à la connexion, puis tenus à jour par la synchro au lieu d’être relus toutes les 15 secondes.',
     'oui', 'oui_non', false),
    ('opt_case_immediate', 'Case changée sans attendre le serveur',
     'Dans la grille, la lettre s’affiche tout de suite et s’enregistre en silence derrière ; la case passe en rouge seulement si l’envoi échoue.',
     'oui', 'oui_non', false),
    ('opt_clics_groupes', 'Clics rapides envoyés ensemble',
     'Plusieurs cases changées vite partent en un seul envoi.',
     'oui', 'oui_non', false),
    ('opt_ligne_seule', 'Seule la ligne changée se redessine',
     'Dans la grille, survoler ou changer une case ne redessine que sa ligne.',
     'oui', 'oui_non', false),
    ('opt_calculs_a_part', 'Calculs lourds à part',
     'Les totaux sous les noms de la grille sont calculés une fois par changement, et la recherche ne fige plus l’écran.',
     'oui', 'oui_non', false),
    ('opt_animations_coupees', 'Animations coupées sur les grandes listes',
     'Au-delà de 200 lignes, les petites animations de la liste s’arrêtent toutes seules.',
     'oui', 'oui_non', false),
    ('opt_remplacants_frappe', 'Remplaçants cherchés à la frappe',
     'Pour un remplacement, la liste se charge quand on a tapé 2 lettres, au lieu de charger tous les remplaçants.',
     'oui', 'oui_non', false),
    ('opt_colonnes_utiles', 'Seules les colonnes utiles demandées',
     'La grille du pointage ne reçoit des agents que ce qu’elle affiche.',
     'oui', 'oui_non', false),
    ('opt_synchro_reprise', 'Synchro qui reprend seule',
     'Après une mise en veille ou une coupure du Wi-Fi, l’écran se remet à jour tout seul, sans recharger la page.',
     'oui', 'oui_non', false)
  ) as t(cle, libelle, aide, defaut, genre, secret);$v$);
  if position('opt_synchro_legere' in d) = 0 then
    raise exception 'BLOC 135 : la liste des interrupteurs n''a pas la forme attendue.';
  end if;
  execute d;
end $$;

-- ═══════ 2. PLUSIEURS CASES EN UN SEUL ENVOI (idée 423) ═══════
-- Droits de celui qui appelle (security invoker) : chaque case passe par
-- marquer_present, exactement comme un clic. Rend la liste des refus.
create or replace function public.marquer_plusieurs(p_cases jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  c jsonb;
  i int := 0;
  refus jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_cases) <> 'array' or jsonb_array_length(p_cases) > 500 then
    raise exception 'Envoi groupé : une liste de 500 cases au plus.';
  end if;
  for c in select * from jsonb_array_elements(p_cases) loop
    begin
      perform public.marquer_present((c->>'employee')::uuid, (c->>'date')::date, c->>'type');
    exception when others then
      refus := refus || jsonb_build_object('i', i, 'message', sqlerrm);
    end;
    i := i + 1;
  end loop;
  return refus;
end;
$$;

revoke all on function public.marquer_plusieurs(jsonb) from public;
grant execute on function public.marquer_plusieurs(jsonb) to authenticated;

-- ═══════ 3. LA SYNCHRO PRÉVIENT QUAND UN INTERRUPTEUR CHANGE (idée 419) ═══════
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'synchro_signal'
                  and tgrelid = 'public.parametres_programme'::regclass) then
    create trigger synchro_signal after insert or update or delete on public.parametres_programme
      for each statement execute function public.synchro_signaler();
  end if;
end $$;

-- ═══════ 4. RÈGLES D'ACCÈS ALLÉGÉES (idée 434) ═══════
create table if not exists public.regles_acces_avant_135 (
  table_nom text not null,
  politique text not null,
  lecture   text,
  ecriture  text,
  primary key (table_nom, politique)
);
alter table public.regles_acces_avant_135 enable row level security;
revoke all on public.regles_acces_avant_135 from anon, authenticated;

do $$
declare
  r record;
  l text; e text;
  -- Remplace auth.uid() par (select auth.uid()), sans toucher aux appels déjà enveloppés.
  enveloppe constant text := '( SELECT auth.uid() AS uid)';
begin
  for r in
    select tablename, policyname, qual, with_check from pg_policies
     where schemaname = 'public'
       and ((qual ~ 'auth\.uid\(\)' and qual !~ 'SELECT auth\.uid\(\)')
         or (with_check ~ 'auth\.uid\(\)' and with_check !~ 'SELECT auth\.uid\(\)'))
  loop
    insert into public.regles_acces_avant_135 values (r.tablename, r.policyname, r.qual, r.with_check)
      on conflict do nothing;
    l := replace(replace(replace(r.qual, enveloppe, '§'), 'auth.uid()', '(select auth.uid())'), '§', enveloppe);
    e := replace(replace(replace(r.with_check, enveloppe, '§'), 'auth.uid()', '(select auth.uid())'), '§', enveloppe);
    if l is not null and e is not null then
      execute format('alter policy %I on public.%I using (%s) with check (%s)', r.policyname, r.tablename, l, e);
    elsif l is not null then
      execute format('alter policy %I on public.%I using (%s)', r.policyname, r.tablename, l);
    else
      execute format('alter policy %I on public.%I with check (%s)', r.policyname, r.tablename, e);
    end if;
  end loop;
end $$;

-- ═══════ 5. INDEX SUR LES CLÉS ÉTRANGÈRES (idée 435) ═══════
-- Seulement les tables lues pour les droits, la cloche et la synchro ;
-- un index n'ajoute ni ne retire aucune ligne d'un résultat.
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass::text as tbl, a.attname as col, cl.relname as nom
      from pg_constraint c
      join pg_class cl on cl.oid = c.conrelid
      join pg_namespace n on n.oid = cl.relnamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and n.nspname = 'public' and array_length(c.conkey, 1) = 1
       and cl.relname in ('superviseur_societes', 'superviseur_sites', 'superviseur_permissions',
         'acces_societes', 'notes', 'demandes_conge', 'demandes_avance', 'demandes_sortie',
         'propositions_salaire', 'conges', 'contrats', 'sorties', 'fiches_presence',
         'fiches_presence_lignes', 'remplacant_journees', 'paiements_agents', 'bulletins_emis',
         'postes_connexion', 'automatisations_agents', 'delegations_superviseur', 'candidats')
       and not exists (select 1 from pg_index i where i.indrelid = c.conrelid
                        and i.indkey[0] = c.conkey[1])
  loop
    execute format('create index if not exists %I on %s (%I)',
                   left(r.nom || '_' || r.col, 50) || '_fk135', r.tbl, r.col);
  end loop;
end $$;
