-- ============================================================
-- BLOC 65 — Les raccourcis de pointage, les permissions par section
--       et les postes de travail
-- À exécuter après le BLOC 64. Une instruction à la fois.
--
-- TROIS CHANTIERS, UNE SEULE IDÉE : ce qui se répète doit se décider
-- une fois.
--
-- 1. LES RACCOURCIS. Pointer vingt-six fois « présent » pour un agent
--    qui fait tous ses jours, c'est vingt-six clics pour une
--    information qu'on connaissait le 1er du mois. Un raccourci écrit
--    ces journées à sa place — des journées ORDINAIRES, X et R, telles
--    qu'on les aurait saisies à la main. Il ne touche JAMAIS un montant
--    de paie : il remplit des cases, un point c'est tout.
--
--    Trois règles qui ne se discutent pas :
--      — la saisie manuelle l'emporte toujours : une case déjà remplie
--        n'est jamais écrasée, quelle que soit sa lettre ;
--      — on ne pointe pas l'avenir : chaque jour s'écrit le jour venu ;
--      — un agent sorti s'arrête de lui-même.
--
-- 2. LES PERMISSIONS PAR SECTION. L'administrateur décide, utilisateur
--    par utilisateur, quelles sections s'ouvrent. Caché dans le menu ne
--    suffit pas : les écritures de chaque section le vérifient en base.
--
-- 3. LES POSTES. Chaque PC qui se connecte est enregistré. Un poste
--    inconnu est signalé à l'administrateur — ou refusé, selon ce qu'il
--    a choisi. C'est le compte prêté à quelqu'un d'autre qu'on cherche.
-- ============================================================

-- ════════════════════════════════════════════════ 1. RACCOURCIS ═══

create table if not exists public.raccourcis_pointage (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (length(trim(nom)) > 0),
  /* Le nombre de jours visé dans le mois : 26, 22, autre. Il sert
     d'information, et devient les « jours de travail » de l'agent à
     qui on applique le raccourci. */
  jours_cible integer not null check (jours_cible between 1 and 31),
  /* La lettre des journées travaillées : X d'ordinaire. */
  statut_travail text not null default 'X',
  /* Les jours de repos de la semaine, en ISO (1 = lundi, 7 = dimanche).
     Vide : aucun repos automatique. */
  jours_repos smallint[] not null default '{7}',
  ordre integer not null default 0,
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  cree_par uuid references public.profiles(user_id)
);

comment on table public.raccourcis_pointage is
  'Les modèles de saisie proposés dans le menu « + » d''une ligne d''agent.';

alter table public.raccourcis_pointage enable row level security;

drop policy if exists raccourcis_select on public.raccourcis_pointage;
create policy raccourcis_select on public.raccourcis_pointage
  for select to authenticated using (true);

-- « 26 jours (dimanche repos) » existe d'office.
insert into public.raccourcis_pointage (nom, jours_cible, statut_travail, jours_repos, ordre)
select '26 jours (dimanche repos)', 26, 'X', '{7}'::smallint[], 1
 where not exists (select 1 from public.raccourcis_pointage);

create or replace function public.enregistrer_raccourci(
  p_id uuid,
  p_nom text,
  p_jours_cible integer,
  p_statut text default 'X',
  p_jours_repos smallint[] default '{7}',
  p_actif boolean default true,
  p_ordre integer default 0
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform public.exiger_role('admin');
  if coalesce(trim(p_nom), '') = '' then
    raise exception 'Donnez un nom au raccourci.';
  end if;
  if p_jours_cible is null or p_jours_cible < 1 or p_jours_cible > 31 then
    raise exception 'Les jours visés vont de 1 à 31.';
  end if;
  if coalesce(p_statut, '') not in ('X', 'XX', 'RT') then
    raise exception 'Un raccourci ne pose que des journées travaillées : X, XX ou RT.';
  end if;

  if p_id is null then
    insert into public.raccourcis_pointage
      (nom, jours_cible, statut_travail, jours_repos, actif, ordre, cree_par)
    values (trim(p_nom), p_jours_cible, p_statut, coalesce(p_jours_repos, '{}'::smallint[]),
            coalesce(p_actif, true), coalesce(p_ordre, 0), auth.uid())
    returning id into v_id;
  else
    update public.raccourcis_pointage
       set nom = trim(p_nom),
           jours_cible = p_jours_cible,
           statut_travail = p_statut,
           jours_repos = coalesce(p_jours_repos, '{}'::smallint[]),
           actif = coalesce(p_actif, true),
           ordre = coalesce(p_ordre, 0)
     where id = p_id
     returning id into v_id;
    if v_id is null then
      raise exception 'Raccourci introuvable.';
    end if;
  end if;

  return v_id;
end;
$$;

revoke all on function public.enregistrer_raccourci(uuid, text, integer, text, smallint[], boolean, integer) from public;
grant execute on function public.enregistrer_raccourci(uuid, text, integer, text, smallint[], boolean, integer) to authenticated;

-- ════════════════════════════════════ 2. PROGRAMMATION PAR AGENT ═══

create table if not exists public.programmations_pointage (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  raccourci_id uuid references public.raccourcis_pointage(id) on delete set null,
  /* Ce que le raccourci dit, recopié à la pose : si le modèle change
     plus tard, l'agent garde ce qu'on lui avait appliqué, jusqu'à ce
     qu'on le change exprès. */
  jours_cible integer not null check (jours_cible between 1 and 31),
  statut_travail text not null default 'X',
  jours_repos smallint[] not null default '{7}',
  /* Depuis quand elle écrit, et le dernier jour qu'elle a écrit. */
  depuis date not null default (now() at time zone 'Africa/Casablanca')::date,
  dernier_jour date,
  actif boolean not null default true,
  arrete_le timestamptz,
  cree_le timestamptz not null default now(),
  cree_par uuid references public.profiles(user_id)
);

create unique index if not exists programmations_un_par_agent
  on public.programmations_pointage (employee_id) where actif;

comment on table public.programmations_pointage is
  'Les agents dont le mois se remplit tout seul. Écrit des X et des R ordinaires ; ne touche aucun montant.';

alter table public.programmations_pointage enable row level security;

drop policy if exists programmations_select on public.programmations_pointage;
create policy programmations_select on public.programmations_pointage
  for select to authenticated
  using (exists (select 1 from public.employees e
                  where e.id = employee_id
                    and public.peut_voir_societe(e.company_id)));

/* Combien d'agents s'en servent : l'administrateur doit le savoir AVANT
   de le modifier ou de l'effacer. */
create or replace function public.agents_du_raccourci(p_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer from public.programmations_pointage
   where raccourci_id = p_id and actif;
$$;

create or replace function public.supprimer_raccourci(p_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer;
begin
  perform public.exiger_role('admin');
  select public.agents_du_raccourci(p_id) into v_n;

  if v_n > 0 then
    -- On n'efface pas sous les pieds de ceux qui s'en servent : leur
    -- programmation s'arrête proprement, et ce qui est déjà saisi reste.
    update public.programmations_pointage
       set actif = false, arrete_le = now()
     where raccourci_id = p_id and actif;
  end if;

  delete from public.raccourcis_pointage where id = p_id;
  return case when v_n > 0
    then format('supprimé — %s programmation(s) arrêtée(s), rien n''est effacé', v_n)
    else 'supprimé' end;
end;
$$;

revoke all on function public.supprimer_raccourci(uuid) from public;
grant execute on function public.supprimer_raccourci(uuid) to authenticated;

/* Poser un raccourci sur un agent — c'est le geste du bouton « + ». */
create or replace function public.programmer_agent(
  p_employee uuid,
  p_raccourci uuid default null,
  p_jours_cible integer default null,
  p_jours_repos smallint[] default null,
  p_statut text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  -- Typé, et non « record » : sans raccourci choisi, ses champs valent
  -- NULL au lieu de lever « record non assigné ».
  v_r public.raccourcis_pointage%rowtype;
  v_cible integer;
  v_repos smallint[];
  v_statut text;
  v_id uuid;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employé introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;

  if p_raccourci is not null then
    select * into v_r from public.raccourcis_pointage where id = p_raccourci;
    if v_r.id is null then
      raise exception 'Raccourci introuvable.';
    end if;
  end if;

  v_cible  := coalesce(p_jours_cible, v_r.jours_cible, 26);
  v_repos  := coalesce(p_jours_repos, v_r.jours_repos, '{7}'::smallint[]);
  v_statut := coalesce(p_statut, v_r.statut_travail, 'X');

  -- Une seule programmation vivante par agent : la nouvelle remplace
  -- l'ancienne, sans rien effacer de ce qui est déjà saisi.
  update public.programmations_pointage
     set actif = false, arrete_le = now()
   where employee_id = p_employee and actif;

  insert into public.programmations_pointage
    (employee_id, raccourci_id, jours_cible, statut_travail, jours_repos, cree_par)
  values (p_employee, p_raccourci, v_cible, v_statut, v_repos, auth.uid())
  returning id into v_id;

  -- Le raccourci porte aussi les « jours de travail » de l'agent :
  -- c'est la même décision, dite deux fois sinon.
  update public.employees set jours_travail = v_cible where id = p_employee;

  -- Et l'on remplit tout de suite ce qui est déjà derrière nous.
  perform public.appliquer_programmation(v_id);

  return v_id;
end;
$$;

revoke all on function public.programmer_agent(uuid, uuid, integer, smallint[], text) from public;
grant execute on function public.programmer_agent(uuid, uuid, integer, smallint[], text) to authenticated;

create or replace function public.arreter_programmation(p_employee uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_n integer;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employé introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;

  -- Arrêter, ce n'est pas effacer : les journées déjà posées restent.
  update public.programmations_pointage
     set actif = false, arrete_le = now()
   where employee_id = p_employee and actif;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.arreter_programmation(uuid) from public;
grant execute on function public.arreter_programmation(uuid) to authenticated;

-- ═══════════════════════ 3. LA POSE, JOUR APRÈS JOUR, TOUTE SEULE ═══

/* Une programmation, du dernier jour écrit jusqu'à aujourd'hui.
   Rend le nombre de journées posées. */
create or replace function public.appliquer_programmation(
  p_programmation uuid,
  p_jusqu_au date default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p record;
  v_e record;
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
  v_fin date;
  v_jour date;
  v_debut date;
  v_lettre text;
  v_n integer := 0;
begin
  select * into v_p from public.programmations_pointage where id = p_programmation;
  if v_p.id is null or not v_p.actif then
    return 0;
  end if;

  select * into v_e from public.employees where id = v_p.employee_id;
  if v_e.id is null or v_e.archive_le is not null then
    return 0;
  end if;

  v_fin := least(coalesce(p_jusqu_au, v_today), v_today);
  -- Un agent sorti s'arrête de lui-même, le jour de sa sortie.
  if v_e.date_sortie is not null then
    v_fin := least(v_fin, v_e.date_sortie);
  end if;

  -- D'où l'on repart : le lendemain du dernier jour écrit, sinon le
  -- début de la programmation. Jamais plus de deux mois en arrière —
  -- une programmation posée aujourd'hui ne réécrit pas l'an dernier.
  v_debut := greatest(
    coalesce(v_p.dernier_jour + 1, v_p.depuis),
    v_p.depuis,
    coalesce(v_e.date_embauche, v_p.depuis),
    v_today - 62
  );
  if v_debut > v_fin then
    return 0;
  end if;

  perform set_config('app.pointage_manuel', 'on', true);

  for v_jour in select generate_series(v_debut, v_fin, interval '1 day')::date loop
    -- Un mois clos ne se remplit plus.
    if exists (select 1 from public.periodes_paie pp
                where pp.company_id = v_e.company_id
                  and pp.annee = extract(year from v_jour)::int
                  and pp.mois = extract(month from v_jour)::int
                  and pp.statut <> 'ouvert') then
      continue;
    end if;

    -- LA SAISIE MANUELLE L'EMPORTE : une case remplie reste telle quelle.
    if exists (select 1 from public.pointages p
                where p.employee_id = v_e.id
                  and p.pointed_on = v_jour
                  and p.status <> 'refused') then
      continue;
    end if;

    v_lettre := case
      when extract(isodow from v_jour)::smallint = any (v_p.jours_repos) then 'R'
      else v_p.statut_travail
    end;

    insert into public.pointages
      (company_id, site_id, employee_id, agent_id, photo_path,
       pointed_at, pointed_on, status, type_garde, validated_by, validated_at)
    values
      (v_e.company_id, v_e.site_id, v_e.id, coalesce(auth.uid(), v_p.cree_par), null,
       now(), v_jour, 'validated', v_lettre,
       coalesce(auth.uid(), v_p.cree_par), now());

    if public.garde_valeur(v_lettre) > 0 then
      update public.employees
         set jours_travailles = jours_travailles + public.garde_valeur(v_lettre)
       where id = v_e.id;
    end if;
    v_n := v_n + 1;
  end loop;

  perform set_config('app.pointage_manuel', 'off', true);

  update public.programmations_pointage
     set dernier_jour = v_fin
   where id = p_programmation;

  -- La sortie met fin à la programmation : elle n'a plus rien à écrire.
  if v_e.date_sortie is not null and v_fin >= v_e.date_sortie then
    update public.programmations_pointage
       set actif = false, arrete_le = now()
     where id = p_programmation;
  end if;

  return v_n;
end;
$$;

revoke all on function public.appliquer_programmation(uuid, date) from public;
grant execute on function public.appliquer_programmation(uuid, date) to authenticated;

/* TOUTES les programmations, d'un coup. C'est ce que la tâche
   quotidienne appelle — et ce que l'écran de pointage appelle en
   s'ouvrant, pour rattraper les jours où personne n'a rien ouvert. */
create or replace function public.appliquer_programmations(
  p_company uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p record;
  v_n integer := 0;
begin
  for v_p in
    select pr.id
      from public.programmations_pointage pr
      join public.employees e on e.id = pr.employee_id
     where pr.actif
       and e.archive_le is null
       and (p_company is null or e.company_id = p_company)
  loop
    v_n := v_n + public.appliquer_programmation(v_p.id);
  end loop;
  return v_n;
end;
$$;

revoke all on function public.appliquer_programmations(uuid) from public;
grant execute on function public.appliquer_programmations(uuid) to authenticated;

/* La liste de l'onglet « Agents programmés » : toutes sociétés que
   l'administrateur peut voir, avec de quoi chercher et filtrer. */
create or replace function public.agents_programmes()
returns table (
  programmation_id uuid,
  employee_id uuid,
  nom_prenom text,
  matricule integer,
  societe text,
  site_principal text,
  annexe text,
  raccourci text,
  jours_cible integer,
  jours_repos smallint[],
  depuis date,
  dernier_jour date
)
language sql
stable
security definer
set search_path = public
as $$
  select pr.id, e.id, e.nom_prenom, e.matricule,
         c.name, sp.name, s.name,
         r.nom, pr.jours_cible, pr.jours_repos, pr.depuis, pr.dernier_jour
    from public.programmations_pointage pr
    join public.employees e on e.id = pr.employee_id
    join public.companies c on c.id = e.company_id
    left join public.sites s on s.id = e.site_id
    left join public.sites_principaux sp on sp.id = s.site_principal_id
    left join public.raccourcis_pointage r on r.id = pr.raccourci_id
   where pr.actif
     and public.peut_voir_societe(e.company_id)
   order by c.name, e.nom_prenom;
$$;

revoke all on function public.agents_programmes() from public;
grant execute on function public.agents_programmes() to authenticated;

-- ══════════════════════════════ 4. LES PERMISSIONS PAR SECTION ═══

/* Les sections telles qu'elles existent dans le menu. Un nom qui n'est
   pas dans cette liste n'est pas une section : on refuse de l'inscrire
   plutôt que de laisser une permission sans effet. */
create table if not exists public.sections_logiciel (
  code text primary key,
  libelle text not null,
  ordre integer not null default 0
);

insert into public.sections_logiciel (code, libelle, ordre) values
  ('employes',    'Employés',           1),
  ('sorties',     'Sorties',            2),
  ('remplacants', 'Remplaçants',        3),
  ('pointage',    'Pointage',           4),
  ('paie',        'Paie',               5),
  ('bulletins',   'Bulletins de paie',  6),
  ('sites',       'Sites',              7),
  ('fiches',      'Fiche de pointage',  8),
  ('notes',       'Notes',              9)
on conflict (code) do update set libelle = excluded.libelle, ordre = excluded.ordre;

alter table public.sections_logiciel enable row level security;
drop policy if exists sections_select on public.sections_logiciel;
create policy sections_select on public.sections_logiciel
  for select to authenticated using (true);

create table if not exists public.permissions_sections (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  section text not null references public.sections_logiciel(code) on delete cascade,
  accorde_le timestamptz not null default now(),
  accorde_par uuid references public.profiles(user_id),
  primary key (user_id, section)
);

comment on table public.permissions_sections is
  'Les sections ouvertes à un compte. AUCUNE ligne pour un compte = toutes celles de son rôle, comme avant.';

alter table public.permissions_sections enable row level security;
drop policy if exists permissions_select on public.permissions_sections;
create policy permissions_select on public.permissions_sections
  for select to authenticated using (true);

/* La règle, une fois pour toutes :
     — l'administrateur ouvre tout, toujours ;
     — un compte SANS aucune ligne garde ce que son rôle lui donnait —
       c'est la migration : personne ne perd rien le jour où l'on pose
       cette table ;
     — sinon, la section doit être inscrite. */
create or replace function public.peut_voir_section(p_section text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev') then true
    when not exists (select 1 from public.permissions_sections where user_id = auth.uid())
      then true
    else exists (select 1 from public.permissions_sections
                  where user_id = auth.uid() and section = p_section)
  end;
$$;

revoke all on function public.peut_voir_section(text) from public;
grant execute on function public.peut_voir_section(text) to authenticated;

create or replace function public.exiger_section(p_section text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.peut_voir_section(p_section) then
    raise exception 'La section « % » ne vous a pas été confiée.',
      coalesce((select libelle from public.sections_logiciel where code = p_section),
               p_section);
  end if;
end;
$$;

revoke all on function public.exiger_section(text) from public;
grant execute on function public.exiger_section(text) to authenticated;

/* Les sections d'un compte, pour dresser son menu. */
create or replace function public.mes_sections()
returns table (code text, libelle text, ouverte boolean)
language sql
stable
security definer
set search_path = public
as $$
  select s.code, s.libelle, public.peut_voir_section(s.code)
    from public.sections_logiciel s
   order by s.ordre;
$$;

revoke all on function public.mes_sections() from public;
grant execute on function public.mes_sections() to authenticated;

create or replace function public.admin_definir_sections(
  p_user uuid,
  p_sections text[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_inconnue text;
begin
  perform public.exiger_role('admin');

  select role::text into v_role from public.profiles where user_id = p_user;
  if v_role is null then
    raise exception 'Compte introuvable.';
  end if;
  if v_role in ('admin', 'owner', 'dev') then
    raise exception 'Un administrateur ouvre toutes les sections : il ne se restreint pas.';
  end if;

  select s into v_inconnue
    from unnest(coalesce(p_sections, '{}')) as s
   where not exists (select 1 from public.sections_logiciel where code = s)
   limit 1;
  if v_inconnue is not null then
    raise exception 'La section « % » n''existe pas.', v_inconnue;
  end if;

  delete from public.permissions_sections
   where user_id = p_user
     and section <> all (coalesce(p_sections, '{}'));

  insert into public.permissions_sections (user_id, section, accorde_par)
  select p_user, s, auth.uid()
    from unnest(coalesce(p_sections, '{}')) as s
  on conflict (user_id, section) do nothing;
end;
$$;

revoke all on function public.admin_definir_sections(uuid, text[]) from public;
grant execute on function public.admin_definir_sections(uuid, text[]) to authenticated;

/* Les sections d'un compte donné : ce que l'écran d'administration
   coche. */
create or replace function public.admin_sections_de(p_user uuid)
returns table (code text, libelle text, accordee boolean)
language sql
stable
security definer
set search_path = public
as $$
  select s.code, s.libelle,
         exists (select 1 from public.permissions_sections ps
                  where ps.user_id = p_user and ps.section = s.code)
    from public.sections_logiciel s
   order by s.ordre;
$$;

revoke all on function public.admin_sections_de(uuid) from public;
grant execute on function public.admin_sections_de(uuid) to authenticated;

-- ════════════════════════════════════ 5. LES POSTES DE TRAVAIL ═══

create table if not exists public.postes_connexion (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  /* L'empreinte du navigateur : un identifiant tiré au sort, gardé sur
     le poste. Changer de navigateur ou vider le poste en fait un
     nouveau — c'est voulu : on veut justement le remarquer. */
  empreinte text not null,
  nom text,
  navigateur text,
  autorise boolean not null default false,
  premiere_fois timestamptz not null default now(),
  derniere_fois timestamptz not null default now(),
  connexions integer not null default 1,
  decide_par uuid references public.profiles(user_id),
  decide_le timestamptz,
  unique (user_id, empreinte)
);

comment on table public.postes_connexion is
  'Les PC depuis lesquels chaque compte se connecte. Le compte prêté se voit ici.';

create index if not exists postes_user_idx on public.postes_connexion (user_id, derniere_fois desc);

alter table public.postes_connexion enable row level security;

drop policy if exists postes_select on public.postes_connexion;
create policy postes_select on public.postes_connexion
  for select to authenticated
  using (user_id = auth.uid()
      or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'));

/* Ce que l'administrateur a décidé pour tout le monde : signaler les
   postes inconnus, ou les refuser. */
create table if not exists public.reglages_postes (
  id boolean primary key default true check (id),
  mode text not null default 'signaler' check (mode in ('signaler', 'bloquer')),
  modifie_le timestamptz not null default now(),
  modifie_par uuid references public.profiles(user_id)
);
insert into public.reglages_postes (id, mode) values (true, 'signaler')
  on conflict (id) do nothing;

alter table public.reglages_postes enable row level security;
drop policy if exists reglages_postes_select on public.reglages_postes;
create policy reglages_postes_select on public.reglages_postes
  for select to authenticated using (true);

create or replace function public.mode_postes()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select mode from public.reglages_postes where id), 'signaler');
$$;

grant execute on function public.mode_postes() to authenticated;

create or replace function public.admin_mode_postes(p_mode text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');
  if coalesce(p_mode, '') not in ('signaler', 'bloquer') then
    raise exception 'Deux modes seulement : signaler, ou bloquer.';
  end if;
  update public.reglages_postes
     set mode = p_mode, modifie_le = now(), modifie_par = auth.uid()
   where id;
end;
$$;

revoke all on function public.admin_mode_postes(text) from public;
grant execute on function public.admin_mode_postes(text) to authenticated;

/* À chaque ouverture de session : le poste s'annonce. Le premier poste
   d'un compte est autorisé d'office — sans quoi personne ne pourrait
   plus entrer le jour où l'on pose cette table. Les suivants
   attendent, ou passent, selon le mode. */
create or replace function public.annoncer_poste(
  p_empreinte text,
  p_navigateur text default null
)
returns table (autorise boolean, connu boolean, mode text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_poste record;
  v_premier boolean;
  v_mode text := public.mode_postes();
begin
  if v_user is null then
    raise exception 'Connectez-vous d''abord.';
  end if;
  if coalesce(trim(p_empreinte), '') = '' then
    raise exception 'Poste sans empreinte.';
  end if;

  select * into v_poste from public.postes_connexion
   where user_id = v_user and empreinte = p_empreinte;

  if v_poste.id is not null then
    update public.postes_connexion
       set derniere_fois = clock_timestamp(),
           connexions = connexions + 1,
           navigateur = coalesce(p_navigateur, navigateur)
     where id = v_poste.id;
    return query select v_poste.autorise, true, v_mode;
    return;
  end if;

  v_premier := not exists (select 1 from public.postes_connexion where user_id = v_user);

  insert into public.postes_connexion
    (user_id, empreinte, navigateur, autorise, premiere_fois, derniere_fois,
     decide_par, decide_le)
  values (v_user, trim(p_empreinte), p_navigateur, v_premier,
          clock_timestamp(), clock_timestamp(),
          case when v_premier then v_user end,
          case when v_premier then clock_timestamp() end);

  return query select v_premier, false, v_mode;
end;
$$;

revoke all on function public.annoncer_poste(text, text) from public;
grant execute on function public.annoncer_poste(text, text) to authenticated;

create or replace function public.admin_postes(p_user uuid default null)
returns table (
  id uuid,
  user_id uuid,
  compte text,
  nom text,
  navigateur text,
  autorise boolean,
  premiere_fois timestamptz,
  derniere_fois timestamptz,
  connexions integer
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.user_id, coalesce(pr.full_name, pr.username),
         p.nom, p.navigateur, p.autorise, p.premiere_fois, p.derniere_fois, p.connexions
    from public.postes_connexion p
    left join public.profiles pr on pr.user_id = p.user_id
   where coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
     and (p_user is null or p.user_id = p_user)
   order by p.derniere_fois desc;
$$;

revoke all on function public.admin_postes(uuid) from public;
grant execute on function public.admin_postes(uuid) to authenticated;

create or replace function public.admin_decider_poste(
  p_poste uuid,
  p_autorise boolean,
  p_nom text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');
  update public.postes_connexion
     set autorise = coalesce(p_autorise, false),
         nom = coalesce(nullif(trim(coalesce(p_nom, '')), ''), nom),
         decide_par = auth.uid(),
         decide_le = now()
   where id = p_poste;
  if not found then
    raise exception 'Poste introuvable.';
  end if;
end;
$$;

revoke all on function public.admin_decider_poste(uuid, boolean, text) from public;
grant execute on function public.admin_decider_poste(uuid, boolean, text) to authenticated;

create or replace function public.admin_supprimer_poste(p_poste uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');
  delete from public.postes_connexion where id = p_poste;
  if not found then
    raise exception 'Poste introuvable.';
  end if;
end;
$$;

revoke all on function public.admin_supprimer_poste(uuid) from public;
grant execute on function public.admin_supprimer_poste(uuid) to authenticated;

-- ═══════════════ 6. LES DEUX CONTRÔLES, POSÉS SUR LES ÉCRITURES ═══
--
--  Cacher une section dans le menu ne protège rien : l'adresse suffit à
--  passer outre. Les écritures de chaque section vérifient donc la
--  permission EN BASE.
--
--  On ne récrit pas vingt fonctions à la main pour cela : on prend leur
--  définition, on glisse la vérification juste après leur « begin », et
--  on les repose telles quelles. Une fonction déjà munie du contrôle
--  est laissée tranquille — on peut relancer ce bloc sans risque.

/* Le poste d'où l'on écrit. En mode « bloquer », un compte dont le
   dernier poste annoncé n'est pas autorisé n'écrit rien.

   Ce que cela ne sait pas faire : distinguer deux sessions ouvertes au
   même instant depuis deux postes différents. C'est le dernier poste
   annoncé qui fait foi. */
create or replace function public.exiger_poste()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ok boolean;
begin
  if public.mode_postes() <> 'bloquer' then
    return;
  end if;
  if auth.uid() is null then
    return;
  end if;
  -- Un compte qui ne s'est jamais annoncé (ancienne session) passe :
  -- on bloque les postes inconnus, pas les gens déjà au travail.
  if not exists (select 1 from public.postes_connexion where user_id = auth.uid()) then
    return;
  end if;

  select p.autorise into v_ok
    from public.postes_connexion p
   where p.user_id = auth.uid()
   order by p.derniere_fois desc
   limit 1;

  if not coalesce(v_ok, false) then
    raise exception 'Ce poste n''est pas autorisé pour votre compte. Demandez à l''administrateur de l''autoriser.';
  end if;
end;
$$;

revoke all on function public.exiger_poste() from public;
grant execute on function public.exiger_poste() to authenticated;

do $pose$
declare
  v_f record;
  v_def text;
  v_pos integer;
  v_ajout text;
begin
  for v_f in
    select * from (values
      ('marquer_present', 'pointage'),
      ('changer_type_garde', 'pointage'),
      ('supprimer_pointage', 'pointage'),
      ('pointer_depuis_embauche', 'pointage'),
      ('valider_pointage_mois', 'pointage'),
      ('poser_remplacement', 'pointage'),
      ('retirer_remplacement', 'pointage'),
      ('programmer_agent', 'pointage'),
      ('arreter_programmation', 'pointage'),
      ('sortir_employe_depuis', 'sorties'),
      ('annuler_sortie_employe', 'sorties'),
      ('enregistrer_sortie', 'sorties'),
      ('valider_sortie', 'sorties'),
      ('enregistrer_remplacant', 'remplacants'),
      ('remplacant_depuis_employe', 'remplacants'),
      ('supprimer_remplacant', 'remplacants'),
      ('generer_lignes_paie', 'paie'),
      ('maj_ligne_paie', 'paie'),
      ('demander_validation_paie', 'paie'),
      ('repondre_validation_paie', 'paie'),
      ('creer_annexe', 'sites'),
      ('maj_site', 'sites'),
      ('supprimer_site', 'sites'),
      ('rattacher_annexe', 'sites'),
      ('lier_annexes', 'sites'),
      ('enregistrer_note', 'notes'),
      ('supprimer_note', 'notes')
    ) as t(nom, section)
  loop
    select pg_get_functiondef(p.oid) into v_def
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_f.nom
       and p.prolang = (select oid from pg_language where lanname = 'plpgsql')
     limit 1;

    if v_def is null then
      raise notice '% : absente ou pas en plpgsql, rien à poser.', v_f.nom;
      continue;
    end if;
    if position('exiger_section' in v_def) > 0 then
      continue;   -- déjà munie
    end if;

    -- Juste après le « begin » du corps : la première ligne exécutée.
    v_pos := position(E'\nbegin\n' in v_def);
    if v_pos = 0 then
      raise notice '% : pas de begin repérable, laissée telle quelle.', v_f.nom;
      continue;
    end if;

    v_ajout := format(E'\n  perform public.exiger_section(%L);\n  perform public.exiger_poste();',
                      v_f.section);
    v_def := overlay(v_def placing (E'\nbegin' || v_ajout)
                     from v_pos for length(E'\nbegin'));
    execute v_def;
  end loop;
end $pose$;

/* Les employés se créent et se modifient par les règles de lecture,
   non par une fonction : la section se vérifie donc dans la règle. */
drop policy if exists employees_insert on public.employees;
create policy employees_insert on public.employees
  for insert to authenticated
  with check (public.peut_gerer_employes() and public.peut_voir_section('employes'));

drop policy if exists employees_update on public.employees;
create policy employees_update on public.employees
  for update to authenticated
  using (public.peut_gerer_employes() and public.peut_voir_section('employes'))
  with check (public.peut_gerer_employes() and public.peut_voir_section('employes'));
