-- ============================================================
-- BLOC 73 — L'automatisation de pointage, reprise à neuf
-- À exécuter après le BLOC 72. Une instruction à la fois.
--
-- CE BLOC FAIT QUATRE CHOSES :
--
--   A. « Raccourcis de pointage » devient « Automatisation de
--      pointage », avec un vrai modèle : un nom libre, les jours de
--      repos modifiables, la lettre des jours travaillés et celle des
--      jours de repos, au choix. Une automatisation peut porter sur un
--      AGENT ou sur un SITE ENTIER — annexes comprises.
--
--   B. Les journées déjà écrites DANS L'AVENIR sont effacées, dans
--      toutes les sociétés. La Présidence de l'Université de Tétouan et
--      le Ministère avaient leur mois entier rempli d'avance : un mois
--      posé d'avance affirme ce que personne n'a encore fait. Tout est
--      recopié avant suppression, avec la société, le site, l'agent et
--      la date — de quoi relire ce qui a été retiré.
--
--   C. Un agent titularisé quitte la liste des remplaçants. Les
--      titularisations d'avant le BLOC 70 n'inscrivaient pas la date :
--      on la retrouve, et ils s'en vont.
--
--   D. Les annexes se rangent dans l'ordre qu'on veut, et n'importe
--      quel compte peut créer une annexe.
--
-- RIEN N'EST PERDU. Chaque suppression est précédée d'une copie, et
-- les mois passés ne sont jamais touchés.
-- ============================================================

-- ════════════════════════ A. L'AUTOMATISATION ════════════════════════

-- A.1 Le modèle : ce qu'on configure une fois et qu'on applique ensuite
create table if not exists public.automatisations (
  id uuid primary key default gen_random_uuid(),
  /* Nulle : l'automatisation sert à toutes les sociétés. Renseignée :
     elle n'appartient qu'à celle-là. */
  company_id uuid references public.companies(id) on delete cascade,
  /* Le nom qu'on écrit soi-même : « 26 jours repos samedi ». */
  nom text not null check (length(trim(nom)) > 0),
  /* Les jours de repos de la semaine, en ISO (1 = lundi, 7 = dimanche).
     Vide : aucun repos — on travaille tous les jours. MODIFIABLE à tout
     moment, et c'est le point : un site change de jour de repos, on
     corrige l'automatisation plutôt que trente lignes. */
  jours_repos smallint[] not null default '{7}',
  /* La lettre écrite dans la case un jour travaillé, et un jour de
     repos. Les deux se choisissent : une société compte en « X », une
     autre en « XX » parce qu'elle fait des gardes de vingt-quatre
     heures. */
  lettre_travail text not null default 'X',
  lettre_repos text not null default 'R',
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  cree_par uuid references public.profiles(user_id)
);

comment on table public.automatisations is
  'Automatisation de pointage : ce qui remplit les journées, jour après jour.';

-- A.2 À qui elle s'applique : un agent, ou un site entier
create table if not exists public.automatisations_agents (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  automatisation_id uuid not null references public.automatisations(id) on delete cascade,
  /* Depuis quand elle écrit, et le dernier jour qu'elle a écrit. */
  depuis date not null default
    (date_trunc('month', (now() at time zone 'Africa/Casablanca')::date))::date,
  dernier_jour date,
  actif boolean not null default true,
  /* Vrai quand elle vient du site et non d'un choix fait sur l'agent :
     un agent qui a SA propre automatisation garde la sienne. */
  herite boolean not null default false,
  pose_le timestamptz not null default now(),
  pose_par uuid references public.profiles(user_id)
);

create table if not exists public.automatisations_sites (
  site_id uuid primary key references public.sites(id) on delete cascade,
  automatisation_id uuid not null references public.automatisations(id) on delete cascade,
  depuis date not null default
    (date_trunc('month', (now() at time zone 'Africa/Casablanca')::date))::date,
  actif boolean not null default true,
  pose_le timestamptz not null default now(),
  pose_par uuid references public.profiles(user_id)
);

-- A.3 LA SAISIE AVANT L'ARRIVÉE DU JOUR, par site — fermée par défaut
--
-- C'est l'option qui manquait. Sans elle, un site se retrouvait rempli
-- jusqu'au 31 le 3 du mois, et la paie comptait des journées que
-- personne n'avait faites. Ouverte pour un site, l'automatisation peut
-- y poser le mois entier d'avance — parce que ce site-là le demande, et
-- que quelqu'un l'a décidé exprès.
alter table public.sites
  add column if not exists saisie_avant_jour boolean not null default false;

comment on column public.sites.saisie_avant_jour is
  'Ouvert : l''automatisation peut écrire les jours à venir. Fermé (défaut) : jamais.';

-- A.4 L'ordre d'affichage des annexes, par société
alter table public.sites
  add column if not exists ordre integer not null default 0;

alter table public.automatisations enable row level security;
alter table public.automatisations_agents enable row level security;
alter table public.automatisations_sites enable row level security;

drop policy if exists automatisations_select on public.automatisations;
create policy automatisations_select on public.automatisations
  for select to authenticated
  using (company_id is null or public.peut_voir_societe(company_id));

drop policy if exists automatisations_agents_select on public.automatisations_agents;
create policy automatisations_agents_select on public.automatisations_agents
  for select to authenticated
  using (exists (select 1 from public.employees e
                  where e.id = employee_id and public.peut_voir_societe(e.company_id)));

drop policy if exists automatisations_sites_select on public.automatisations_sites;
create policy automatisations_sites_select on public.automatisations_sites
  for select to authenticated
  using (exists (select 1 from public.sites s
                  where s.id = site_id and public.peut_voir_societe(s.company_id)));

-- A.5 LA REMISE À ZÉRO DE L'ANCIENNE AUTOMATISATION
--
-- Les raccourcis et les programmations d'avant sont recopiés, puis
-- supprimés. Leurs JOURNÉES ne sont pas touchées ici : celles qui sont
-- dans l'avenir partent au chapitre B, celles du passé restent — elles
-- sont déclarées manuelles depuis le BLOC 69, et mieux vaut un mois à
-- corriger qu'un mois effacé.
create table if not exists public.raccourcis_avant_bloc_73
  as select *, now() as copie_le from public.raccourcis_pointage;
insert into public.raccourcis_avant_bloc_73
select r.*, now() from public.raccourcis_pointage r
 where not exists (select 1 from public.raccourcis_avant_bloc_73 a where a.id = r.id);
alter table public.raccourcis_avant_bloc_73 enable row level security;

create table if not exists public.programmations_avant_bloc_73
  as select *, now() as copie_le from public.programmations_pointage;
insert into public.programmations_avant_bloc_73
select p.*, now() from public.programmations_pointage p
 where not exists (select 1 from public.programmations_avant_bloc_73 a where a.id = p.id);
alter table public.programmations_avant_bloc_73 enable row level security;

delete from public.programmations_pointage;
delete from public.raccourcis_pointage;

-- Et le modèle d'usage, celui que tout le monde emploie, est posé une
-- fois pour toutes : vingt-six jours, repos le dimanche.
insert into public.automatisations (nom, jours_repos, lettre_travail, lettre_repos)
select '26 jours — repos le dimanche', '{7}'::smallint[], 'X', 'R'
 where not exists (select 1 from public.automatisations);

-- Les lettres qu'une case peut porter. La contrainte de la table les
-- connaît déjà ; cette fonction les dit, pour qu'on puisse refuser une
-- lettre AVANT de s'en servir trente jours de suite.
create or replace function public.types_de_garde()
returns text[]
language sql
immutable
as $$
  select array['X05', 'X', 'X15', 'XX', 'RT', 'M', 'C', 'CS', 'AJ', 'F', 'XF',
               'R']::text[];
$$;

grant execute on function public.types_de_garde() to authenticated;

-- A.6 Créer, modifier, dupliquer, supprimer une automatisation
create or replace function public.enregistrer_automatisation(
  p_id uuid,
  p_nom text,
  p_jours_repos smallint[],
  p_lettre_travail text default 'X',
  p_lettre_repos text default 'R',
  p_company uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_nom text := trim(coalesce(p_nom, ''));
begin
  perform public.exiger_role('validator', 'rh', 'paie', 'admin', 'owner', 'dev');
  if v_nom = '' then
    raise exception 'Donnez un nom à l''automatisation : c''est ainsi qu''on la retrouve.';
  end if;
  -- Les lettres doivent exister dans les types de garde, sinon la base
  -- refuserait la case au moment de l'écrire — trente jours plus tard,
  -- et sans qu'on sache pourquoi. « garde_valeur » ne suffit pas : elle
  -- rend 0 pour tout ce qu'elle ne connaît pas.
  if p_lettre_travail <> all (public.types_de_garde()) then
    raise exception 'La lettre « % » n''est pas un type de garde connu.', p_lettre_travail;
  end if;
  if p_lettre_repos <> all (public.types_de_garde()) then
    raise exception 'La lettre « % » n''est pas un type de garde connu.', p_lettre_repos;
  end if;

  if p_id is null then
    insert into public.automatisations
      (company_id, nom, jours_repos, lettre_travail, lettre_repos, cree_par)
    values (p_company, v_nom, coalesce(p_jours_repos, '{7}'::smallint[]),
            p_lettre_travail, p_lettre_repos, auth.uid())
    returning id into v_id;
  else
    update public.automatisations
       set nom = v_nom,
           jours_repos = coalesce(p_jours_repos, '{7}'::smallint[]),
           lettre_travail = p_lettre_travail,
           lettre_repos = p_lettre_repos
     where id = p_id
     returning id into v_id;
    if v_id is null then
      raise exception 'Automatisation introuvable.';
    end if;
  end if;

  return v_id;
end;
$$;

revoke all on function public.enregistrer_automatisation(
  uuid, text, smallint[], text, text, uuid) from public;
grant execute on function public.enregistrer_automatisation(
  uuid, text, smallint[], text, text, uuid) to authenticated;

create or replace function public.supprimer_automatisation(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('validator', 'rh', 'paie', 'admin', 'owner', 'dev');
  -- Les agents qui la portaient sont d'abord défaits, chacun de ses
  -- journées automatiques : sans cela elles resteraient orphelines.
  perform public.retirer_automatisation_agent(employee_id, true)
    from public.automatisations_agents where automatisation_id = p_id;
  delete from public.automatisations_sites where automatisation_id = p_id;
  delete from public.automatisations where id = p_id;
end;
$$;

revoke all on function public.supprimer_automatisation(uuid) from public;
grant execute on function public.supprimer_automatisation(uuid) to authenticated;

-- A.7 Poser l'automatisation : sur un agent, ou sur un site entier
create or replace function public.automatiser_agent(
  p_employee uuid,
  p_automatisation uuid,
  p_herite boolean default false
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employé introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;
  if not exists (select 1 from public.automatisations where id = p_automatisation) then
    raise exception 'Automatisation introuvable.';
  end if;

  -- UN AGENT QUI A LA SIENNE GARDE LA SIENNE. Une automatisation de
  -- site n'écrase pas un choix fait sur la personne.
  if p_herite and exists (select 1 from public.automatisations_agents
                           where employee_id = p_employee and not herite and actif) then
    return 0;
  end if;

  insert into public.automatisations_agents
    (employee_id, automatisation_id, depuis, herite, pose_par)
  values (p_employee, p_automatisation, date_trunc('month', v_today)::date,
          coalesce(p_herite, false), auth.uid())
  on conflict (employee_id) do update set
    automatisation_id = excluded.automatisation_id,
    herite = excluded.herite,
    actif = true,
    -- On repart du premier du mois : changer d'automatisation en cours
    -- de mois doit rattraper les jours déjà écoulés.
    depuis = least(automatisations_agents.depuis, excluded.depuis),
    pose_par = excluded.pose_par,
    pose_le = now();

  return public.appliquer_automatisation(p_employee);
end;
$$;

revoke all on function public.automatiser_agent(uuid, uuid, boolean) from public;
grant execute on function public.automatiser_agent(uuid, uuid, boolean) to authenticated;

create or replace function public.automatiser_site(
  p_site uuid,
  p_automatisation uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_n integer := 0;
  v_e uuid;
begin
  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Site introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;

  insert into public.automatisations_sites (site_id, automatisation_id, pose_par)
  values (p_site, p_automatisation, auth.uid())
  on conflict (site_id) do update set
    automatisation_id = excluded.automatisation_id, actif = true,
    pose_par = excluded.pose_par, pose_le = now();

  -- LE SITE EMPORTE SES ANNEXES. On automatise un lieu, pas une liste
  -- de lignes : le site principal choisi, toutes ses annexes avec lui.
  for v_e in
    select e.id from public.employees e
     where e.archive_le is null and e.date_sortie is null
       and (e.site_id = p_site
         or e.site_id in (select s.id from public.sites s
                           where s.site_principal_id = (
                             select sp.site_principal_id from public.sites sp
                              where sp.id = p_site)
                             and s.site_principal_id is not null)
         or e.site_id in (select s.id from public.sites s
                           where s.site_principal_id = p_site))
  loop
    v_n := v_n + case when public.automatiser_agent(v_e, p_automatisation, true) >= 0
                      then 1 else 0 end;
  end loop;

  return v_n;
end;
$$;

revoke all on function public.automatiser_site(uuid, uuid) from public;
grant execute on function public.automatiser_site(uuid, uuid) to authenticated;

-- A.8 Poser les journées — jusqu'à aujourd'hui, sauf si le site l'ouvre
create or replace function public.appliquer_automatisation(p_employee uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a record;
  v_e record;
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
  v_avant boolean;
  v_fin date;
  v_debut date;
  v_jour date;
  v_lettre text;
  v_n integer := 0;
begin
  select aa.*, au.jours_repos, au.lettre_travail, au.lettre_repos
    into v_a
    from public.automatisations_agents aa
    join public.automatisations au on au.id = aa.automatisation_id
   where aa.employee_id = p_employee and aa.actif and au.actif;
  if v_a.employee_id is null then
    return 0;
  end if;

  select * into v_e from public.employees where id = p_employee;
  if v_e.id is null or v_e.archive_le is not null then
    return 0;
  end if;

  -- LA SAISIE AVANT L'ARRIVÉE DU JOUR : fermée, on s'arrête à
  -- aujourd'hui ; ouverte pour ce site, on va jusqu'au bout du mois.
  select coalesce(s.saisie_avant_jour, false) into v_avant
    from public.sites s where s.id = v_e.site_id;

  v_fin := case when coalesce(v_avant, false)
                then (date_trunc('month', v_today) + interval '1 month - 1 day')::date
                else v_today end;
  if v_e.date_sortie is not null then
    v_fin := least(v_fin, v_e.date_sortie);
  end if;

  v_debut := greatest(
    coalesce(v_a.dernier_jour + 1, v_a.depuis),
    v_a.depuis,
    coalesce(v_e.date_embauche, v_a.depuis),
    v_today - 62
  );
  if v_debut > v_fin then
    return 0;
  end if;

  perform set_config('app.pointage_manuel', 'on', true);
  perform set_config('app.pointage_auto', 'on', true);

  for v_jour in select generate_series(v_debut, v_fin, interval '1 day')::date loop
    -- Un mois clos ne se remplit plus.
    if exists (select 1 from public.periodes_paie pp
                where pp.company_id = v_e.company_id
                  and pp.annee = extract(year from v_jour)::int
                  and pp.mois = extract(month from v_jour)::int
                  and pp.statut <> 'ouvert') then
      continue;
    end if;
    -- UNE CASE QUI EXISTE NE SE TOUCHE PAS : c'est ce qui garantit
    -- qu'on garde la main.
    if exists (select 1 from public.pointages p
                where p.employee_id = v_e.id and p.pointed_on = v_jour
                  and p.status <> 'refused') then
      continue;
    end if;

    v_lettre := case
      when extract(isodow from v_jour)::smallint = any (v_a.jours_repos)
        then v_a.lettre_repos
      else v_a.lettre_travail
    end;

    insert into public.pointages
      (company_id, site_id, employee_id, agent_id, photo_path,
       pointed_at, pointed_on, status, type_garde, validated_by, validated_at)
    values
      (v_e.company_id, v_e.site_id, v_e.id, coalesce(auth.uid(), v_a.pose_par), null,
       now(), v_jour, 'validated', v_lettre,
       coalesce(auth.uid(), v_a.pose_par), now());

    if public.garde_valeur(v_lettre) > 0 then
      update public.employees
         set jours_travailles = jours_travailles + public.garde_valeur(v_lettre)
       where id = v_e.id;
    end if;
    v_n := v_n + 1;
  end loop;

  perform set_config('app.pointage_auto', 'off', true);
  perform set_config('app.pointage_manuel', 'off', true);

  update public.automatisations_agents set dernier_jour = v_fin where employee_id = p_employee;

  if v_e.date_sortie is not null and v_fin >= v_e.date_sortie then
    update public.automatisations_agents set actif = false where employee_id = p_employee;
  end if;

  return v_n;
end;
$$;

revoke all on function public.appliquer_automatisation(uuid) from public;
grant execute on function public.appliquer_automatisation(uuid) to authenticated;

/* Toutes, d'un coup : ce que l'écran de pointage appelle en s'ouvrant
   pour rattraper les jours où personne n'a rien ouvert. */
create or replace function public.appliquer_automatisations(p_company uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_e uuid;
  v_n integer := 0;
begin
  for v_e in
    select aa.employee_id
      from public.automatisations_agents aa
      join public.employees e on e.id = aa.employee_id
     where aa.actif and e.archive_le is null
       and (p_company is null or e.company_id = p_company)
  loop
    v_n := v_n + public.appliquer_automatisation(v_e);
  end loop;
  return v_n;
end;
$$;

revoke all on function public.appliquer_automatisations(uuid) from public;
grant execute on function public.appliquer_automatisations(uuid) to authenticated;

-- A.9 Arrêter, ou retirer en défaisant
--
-- Deux gestes distincts : « arrêter » cesse d'écrire la suite,
-- « retirer » efface en plus les journées que le logiciel a posées — et
-- seulement celles-là, dans les mois encore ouverts.
create or replace function public.retirer_automatisation_agent(
  p_employee uuid,
  p_defaire boolean default false
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_depuis date;
  v_retirees integer := 0;
  v_periode uuid;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employé introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;

  select depuis into v_depuis from public.automatisations_agents
   where employee_id = p_employee;

  if p_defaire and v_depuis is not null then
    update public.employees e
       set jours_travailles = greatest(0, e.jours_travailles - coalesce((
             select sum(public.garde_valeur(p.type_garde))
               from public.pointages p
               join public.periodes_paie pp
                 on pp.company_id = p.company_id
                and pp.annee = extract(year from p.pointed_on)::int
                and pp.mois = extract(month from p.pointed_on)::int
              where p.employee_id = p_employee and p.origine = 'auto'
                and p.pointed_on >= v_depuis and pp.statut = 'ouvert'), 0))
     where e.id = p_employee;

    delete from public.pointages p
     using public.periodes_paie pp
     where p.employee_id = p_employee
       and p.origine = 'auto'
       and p.pointed_on >= v_depuis
       and pp.company_id = p.company_id
       and pp.annee = extract(year from p.pointed_on)::int
       and pp.mois = extract(month from p.pointed_on)::int
       and pp.statut = 'ouvert';
    get diagnostics v_retirees = row_count;

    for v_periode in
      select pp.id from public.periodes_paie pp
       where pp.company_id = v_company and pp.statut = 'ouvert'
         and make_date(pp.annee, pp.mois, 1) >= date_trunc('month', v_depuis)::date
    loop
      perform public.generer_lignes_paie(v_periode);
    end loop;
  end if;

  delete from public.automatisations_agents where employee_id = p_employee;
  return v_retirees;
end;
$$;

revoke all on function public.retirer_automatisation_agent(uuid, boolean) from public;
grant execute on function public.retirer_automatisation_agent(uuid, boolean) to authenticated;

create or replace function public.arreter_automatisation_agent(p_employee uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employé introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;
  update public.automatisations_agents set actif = false where employee_id = p_employee;
end;
$$;

revoke all on function public.arreter_automatisation_agent(uuid) from public;
grant execute on function public.arreter_automatisation_agent(uuid) to authenticated;

/* Retirer l'automatisation d'un SITE : ceux qui l'avaient héritée la
   perdent ; ceux qui avaient la leur la gardent. */
create or replace function public.retirer_automatisation_site(
  p_site uuid,
  p_defaire boolean default false
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_e uuid;
  v_n integer := 0;
begin
  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Site introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;

  for v_e in
    select aa.employee_id from public.automatisations_agents aa
      join public.employees e on e.id = aa.employee_id
     where aa.herite
       and (e.site_id = p_site
         or e.site_id in (select s.id from public.sites s where s.site_principal_id = p_site))
  loop
    v_n := v_n + public.retirer_automatisation_agent(v_e, p_defaire);
  end loop;

  delete from public.automatisations_sites where site_id = p_site;
  return v_n;
end;
$$;

revoke all on function public.retirer_automatisation_site(uuid, boolean) from public;
grant execute on function public.retirer_automatisation_site(uuid, boolean) to authenticated;

-- A.10 La fenêtre « Agents automatisés »
create or replace function public.agents_automatises()
returns table (
  employee_id uuid,
  nom_prenom text,
  matricule integer,
  societe text,
  site_principal text,
  annexe text,
  automatisation_id uuid,
  automatisation text,
  jours_repos smallint[],
  lettre_travail text,
  lettre_repos text,
  depuis date,
  dernier_jour date,
  actif boolean,
  herite boolean,
  saisie_avant_jour boolean,
  journees_auto integer
)
language sql
stable
security definer
set search_path = public
as $$
  select e.id, e.nom_prenom, e.matricule,
         c.name, sp.name, s.name,
         au.id, au.nom, au.jours_repos, au.lettre_travail, au.lettre_repos,
         aa.depuis, aa.dernier_jour, aa.actif, aa.herite,
         coalesce(s.saisie_avant_jour, false),
         (select count(*)::int from public.pointages p
           where p.employee_id = e.id and p.origine = 'auto'
             and p.pointed_on >= aa.depuis)
    from public.automatisations_agents aa
    join public.employees e on e.id = aa.employee_id
    join public.automatisations au on au.id = aa.automatisation_id
    join public.companies c on c.id = e.company_id
    left join public.sites s on s.id = e.site_id
    left join public.sites_principaux sp on sp.id = s.site_principal_id
   where e.archive_le is null
     and public.peut_voir_societe(e.company_id)
   order by c.name, e.nom_prenom;
$$;

revoke all on function public.agents_automatises() from public;
grant execute on function public.agents_automatises() to authenticated;

-- A.11 Ouvrir ou fermer la saisie avant l'arrivée du jour, pour un site
create or replace function public.site_saisie_avant_jour(
  p_site uuid,
  p_ouvert boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
begin
  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Site introuvable.';
  end if;
  -- C'est une décision qui engage la paie : elle reste à l'administrateur.
  perform public.exiger_role('admin', 'owner', 'dev');
  update public.sites set saisie_avant_jour = coalesce(p_ouvert, false) where id = p_site;
end;
$$;

revoke all on function public.site_saisie_avant_jour(uuid, boolean) from public;
grant execute on function public.site_saisie_avant_jour(uuid, boolean) to authenticated;

-- ════════════ B. LES JOURNÉES DE L'AVENIR, EFFACÉES PARTOUT ════════════
--
-- La Présidence de l'Université de Tétouan et le Ministère avaient leur
-- mois entier rempli d'avance. Un mois posé d'avance affirme ce que
-- personne n'a encore fait : la paie compte des journées non faites, et
-- la fiche de contrôle sort déjà remplie.
--
-- ON NE TOUCHE NI AU PRÉSENT NI AU PASSÉ : seulement les dates
-- STRICTEMENT postérieures à aujourd'hui (heure de Casablanca). Et tout
-- est recopié avant d'être retiré, avec de quoi relire : la société, le
-- site, l'agent, la date, la lettre, l'origine.
create table if not exists public.pointages_futurs_retires (
  id uuid,
  company_id uuid,
  societe text,
  site_id uuid,
  site text,
  employee_id uuid,
  agent text,
  pointed_on date,
  type_garde text,
  origine text,
  status text,
  retire_le timestamptz not null default now()
);

alter table public.pointages_futurs_retires enable row level security;

insert into public.pointages_futurs_retires (
  id, company_id, societe, site_id, site, employee_id, agent,
  pointed_on, type_garde, origine, status
)
select p.id, p.company_id, c.name, p.site_id, s.name, p.employee_id, e.nom_prenom,
       p.pointed_on, p.type_garde, p.origine, p.status
  from public.pointages p
  left join public.companies c on c.id = p.company_id
  left join public.sites s on s.id = p.site_id
  left join public.employees e on e.id = p.employee_id
 where p.pointed_on > (now() at time zone 'Africa/Casablanca')::date;

-- Les jours de travail comptés sur les fiches se défont d'abord :
-- après la suppression, on ne saurait plus combien retirer.
update public.employees e
   set jours_travailles = greatest(0, e.jours_travailles - coalesce((
         select sum(public.garde_valeur(p.type_garde))
           from public.pointages p
          where p.employee_id = e.id
            and p.pointed_on > (now() at time zone 'Africa/Casablanca')::date), 0))
 where exists (select 1 from public.pointages p
                where p.employee_id = e.id
                  and p.pointed_on > (now() at time zone 'Africa/Casablanca')::date);

delete from public.pointages
 where pointed_on > (now() at time zone 'Africa/Casablanca')::date;

-- Et la paie des mois encore ouverts est refaite : elle comptait ces
-- journées.
do $refaire$
declare v_p uuid;
begin
  for v_p in select id from public.periodes_paie where statut = 'ouvert' loop
    begin
      perform public.generer_lignes_paie(v_p);
    exception when others then
      raise notice 'Paie non refaite pour %, à relancer depuis l''écran : %', v_p, sqlerrm;
    end;
  end loop;
end $refaire$;

-- ═══════ C. UN TITULARISÉ QUITTE LES REMPLAÇANTS ═══════
--
-- LA CAUSE : avant le BLOC 70, titulariser posait « actif = false » sur
-- la fiche de joker, sans inscrire de date. L'écran, lui, ne masque que
-- ceux dont la date de titularisation est antérieure au mois affiché —
-- sans date, personne n'était masqué. Adnane Khalife est resté dans la
-- liste des mois après avoir pris son poste.
--
-- LA CORRECTION : on retrouve la date. Un joker inactif dont le nom ou
-- le C.I.N. correspond à un employé en poste a été titularisé le jour de
-- l'embauche de cet employé. Les mois passés continuent de le montrer
-- comme joker — c'est ce qu'il était.
update public.remplacants r
   set titularise_le = t.date_embauche,
       titularise_employee_id = t.id
  from (
    select distinct on (r2.id) r2.id as remplacant_id, e.id, e.date_embauche
      from public.remplacants r2
      join public.employees e
        on e.archive_le is null
       and e.date_sortie is null
       and (upper(trim(e.nom_prenom)) = upper(trim(r2.nom_prenom))
         or (e.cin is not null and r2.cin is not null
             and upper(trim(e.cin)) = upper(trim(r2.cin))))
     where r2.titularise_le is null
       and not r2.actif
       and e.date_embauche is not null
     order by r2.id, e.date_embauche
  ) t
 where r.id = t.remplacant_id;

-- Et ceux dont on ne retrouve pas la date d'embauche : ils sont rangés
-- au premier du mois en cours, faute de mieux. Mieux vaut une date
-- approchée qu'une fiche qui reste dans la liste pour toujours.
update public.remplacants r
   set titularise_le = date_trunc('month',
         (now() at time zone 'Africa/Casablanca')::date)::date,
       titularise_employee_id = e.id
  from public.employees e
 where r.titularise_le is null
   and not r.actif
   and e.archive_le is null
   and e.date_sortie is null
   and (upper(trim(e.nom_prenom)) = upper(trim(r.nom_prenom))
     or (e.cin is not null and r.cin is not null
         and upper(trim(e.cin)) = upper(trim(r.cin))));

-- ═══════ D. L'ORDRE DES ANNEXES, ET QUI PEUT EN CRÉER UNE ═══════

-- D.1 Ranger les annexes dans l'ordre qu'on veut
--
-- L'ordre est celui de la SOCIÉTÉ, et non d'un compte : le bureau se
-- parle, et deux personnes qui regardent le même site doivent voir la
-- même liste. Un ordre par compte aurait donné deux vérités au
-- téléphone.
create or replace function public.ranger_annexes(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_n integer := 0;
  v_i integer;
begin
  if p_ids is null or array_length(p_ids, 1) is null then
    return 0;
  end if;

  select company_id into v_company from public.sites where id = p_ids[1];
  if v_company is null then
    raise exception 'Site introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;

  -- Tous de la même société : on ne mélange pas les listes.
  if exists (select 1 from public.sites
              where id = any (p_ids) and company_id <> v_company) then
    raise exception 'Ces sites n''appartiennent pas tous à la même société.';
  end if;

  for v_i in 1 .. array_length(p_ids, 1) loop
    update public.sites set ordre = v_i where id = p_ids[v_i];
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

revoke all on function public.ranger_annexes(uuid[]) from public;
grant execute on function public.ranger_annexes(uuid[]) to authenticated;

-- D.2 N'IMPORTE QUEL COMPTE PEUT CRÉER UNE ANNEXE
--
-- Un site nouveau se présente le matin, le bureau est fermé, et la
-- personne au poste ne peut rien pointer faute d'annexe. Créer une
-- annexe n'expose rien : elle est vide, elle appartient à la société
-- où l'on travaille déjà, et toutes les autres permissions restent ce
-- qu'elles étaient.
create or replace function public.creer_site(
  p_company uuid,
  p_nom text,
  p_pointage_actif boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_nom text := trim(p_nom);
begin
  if auth.uid() is null then
    raise exception 'Action réservée aux comptes connectés : connectez-vous.';
  end if;
  -- La seule barrière qui compte : la société doit être la sienne.
  if not public.peut_voir_societe(p_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if v_nom = '' then
    raise exception 'Le nom du site est obligatoire';
  end if;
  if exists (select 1 from public.sites
             where company_id = p_company and lower(name) = lower(v_nom)) then
    raise exception 'Ce site existe déjà dans cette entreprise';
  end if;

  insert into public.sites (company_id, name, pointage_actif)
  values (p_company, v_nom, coalesce(p_pointage_actif, true))
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.creer_site(uuid, text, boolean) from public;
grant execute on function public.creer_site(uuid, text, boolean) to authenticated;

-- Vérification : ce que le bloc a posé, et ce qu'il a retiré.
select 'automatisations' as quoi, count(*)::text as combien from public.automatisations
union all
select 'anciens raccourcis sauvegardés', count(*)::text
  from public.raccourcis_avant_bloc_73
union all
select 'journées futures retirées', count(*)::text
  from public.pointages_futurs_retires
union all
select 'titularisés rangés', count(*)::text
  from public.remplacants where titularise_le is not null
union all
select 'journées encore dans l''avenir', count(*)::text
  from public.pointages
 where pointed_on > (now() at time zone 'Africa/Casablanca')::date;

-- Et le détail de ce qui a été retiré, par société et par site :
--   select societe, site, count(*) as journees, min(pointed_on), max(pointed_on)
--     from public.pointages_futurs_retires
--    group by societe, site order by journees desc;

-- D.3 Les annexes sortent dans l'ordre choisi
--
-- « ordre » d'abord, le nom ensuite : une annexe jamais rangée vaut
-- zéro et garde donc sa place alphabétique, parmi les autres non
-- rangées. On peut ranger trois annexes sur quarante sans que les
-- trente-sept autres se mettent en désordre.
--
-- Deux colonnes de plus dans la réponse : la fonction se remplace donc
-- entièrement.
drop function if exists public.sites_du_pointage(uuid);

create or replace function public.sites_du_pointage(p_company uuid)
returns table (
  id uuid,
  name text,
  site_principal_id uuid,
  pointage_actif boolean,
  agents_actifs integer,
  ordre integer,
  saisie_avant_jour boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.name, s.site_principal_id, s.pointage_actif,
         count(e.id) filter (where e.actif and e.archive_le is null)::integer,
         s.ordre, s.saisie_avant_jour
    from public.sites s
    left join public.employees e on e.site_id = s.id
   where s.company_id = p_company
     and public.peut_voir_societe(s.company_id)
   group by s.id, s.name, s.site_principal_id, s.pointage_actif, s.ordre,
            s.saisie_avant_jour
  -- Un site éteint mais qui porte encore quelqu'un en poste reste
  -- montré : sinon ses agents ne peuvent plus être pointés du tout.
  having s.pointage_actif
      or count(e.id) filter (where e.actif and e.archive_le is null) > 0
   order by s.ordre, s.name;
$$;

revoke all on function public.sites_du_pointage(uuid) from public;
grant execute on function public.sites_du_pointage(uuid) to authenticated;

-- D.4 Créer une annexe sous un site principal, sans être administrateur
--
-- Le bouton existait déjà pour le bureau ; il exigeait « validator » ou
-- « admin ». Le même raisonnement qu'au-dessus : une annexe vide
-- n'expose rien, et sans elle personne ne peut pointer. Seule la
-- société doit être la sienne.
create or replace function public.creer_annexe(
  p_principal uuid,
  p_nom text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_id uuid;
  v_nom text := trim(p_nom);
  v_double record;
begin
  if auth.uid() is null then
    raise exception 'Action réservée aux comptes connectés : connectez-vous.';
  end if;

  select company_id into v_company
    from public.sites_principaux where id = p_principal;
  if v_company is null then
    raise exception 'Site principal introuvable';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if v_nom = '' then
    raise exception 'Le nom de l''annexe est obligatoire';
  end if;

  -- Le refus nomme ce qui bloque, et son état : un site éteint est
  -- invisible à l'écran, et c'est lui qui retenait le nom.
  -- Le doublon se cherche SOUS CE SITE PRINCIPAL : deux sites
  -- principaux peuvent avoir chacun leur annexe « PORTE 1 ».
  select s.name, s.pointage_actif into v_double
    from public.sites s
   where s.company_id = v_company
     and s.site_principal_id is not distinct from p_principal
     and lower(s.name) = lower(v_nom)
   limit 1;
  if v_double.name is not null then
    raise exception 'Ce site principal a déjà une annexe « % »%.',
      v_double.name,
      case when v_double.pointage_actif then '' else ' (éteinte, donc invisible)' end;
  end if;

  insert into public.sites (company_id, name, pointage_actif, site_principal_id)
  values (v_company, v_nom, true, p_principal)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.creer_annexe(uuid, text) from public;
grant execute on function public.creer_annexe(uuid, text) to authenticated;
