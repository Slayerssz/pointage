-- ============================================================
-- BLOC 62 — Les notes de chacun, et la fiche de pointage du mois
-- À exécuter après le BLOC 61. Une instruction à la fois.
--
-- 1. LES NOTES. Chacun écrit les siennes, les relit, les corrige et les
--    efface. Personne ne lit celles d'un autre — sauf l'administrateur,
--    qui voit tout, avec l'auteur et la date. La règle est tenue par la
--    base : un compte ordinaire qui demanderait toutes les notes n'en
--    recevrait que les siennes.
--
-- 2. LA FICHE DE POINTAGE. Le papier qu'on affiche au poste en début de
--    mois, et que le superviseur remplit au stylo. Elle se calcule à
--    l'ouverture, jamais d'avance : qui travaille sur ce site CE mois,
--    du jour au jour. Un agent entré le 15 y paraît du 15 au 31 ; un
--    agent sorti le 14 du 1er au 14 ; le remplaçant qui a pris sa
--    place, à partir du jour où il l'a remplacé. Les jours hors période
--    sont barrés sur le papier — on ne signe pas un jour où l'on n'y
--    était pas.
-- ============================================================

-- 1. Les notes ----------------------------------------------------------------

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  auteur uuid not null references public.profiles(user_id) on delete cascade,
  -- Une note peut viser une société, ou n'en viser aucune.
  company_id uuid references public.companies(id) on delete set null,
  titre text,
  texte text not null check (length(trim(texte)) > 0),
  cree_le timestamptz not null default now(),
  modifie_le timestamptz
);

comment on table public.notes is
  'Les notes de travail. Chacun les siennes ; l''administrateur les voit toutes.';

create index if not exists notes_auteur_idx on public.notes (auteur, cree_le desc);
create index if not exists notes_societe_idx on public.notes (company_id, cree_le desc);

alter table public.notes enable row level security;

-- Lire : les siennes, ou toutes pour l'administrateur.
drop policy if exists notes_select on public.notes;
create policy notes_select on public.notes
  for select to authenticated
  using (auteur = auth.uid()
      or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'));

-- Écrire : seulement les siennes, et seulement sous son propre nom.
drop policy if exists notes_insert on public.notes;
create policy notes_insert on public.notes
  for insert to authenticated with check (auteur = auth.uid());

drop policy if exists notes_update on public.notes;
create policy notes_update on public.notes
  for update to authenticated
  using (auteur = auth.uid()) with check (auteur = auth.uid());

-- Effacer : la sienne. L'administrateur peut effacer celle d'un autre —
-- il la voit, et c'est lui qui répond du contenu du logiciel.
drop policy if exists notes_delete on public.notes;
create policy notes_delete on public.notes
  for delete to authenticated
  using (auteur = auth.uid()
      or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'));

/* La liste, avec le nom de l'auteur : les profils ne se lisent pas
   librement, c'est donc la fonction qui les rapproche. Un compte
   ordinaire n'obtient que ses notes, quoi qu'il demande. */
create or replace function public.lire_notes(
  p_auteur uuid default null,
  p_recherche text default null
)
returns table (
  id uuid,
  auteur uuid,
  auteur_nom text,
  company_id uuid,
  societe text,
  titre text,
  texte text,
  cree_le timestamptz,
  modifie_le timestamptz,
  est_la_mienne boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select n.id,
         n.auteur,
         coalesce(p.full_name, p.username),
         n.company_id,
         c.name,
         n.titre,
         n.texte,
         n.cree_le,
         n.modifie_le,
         n.auteur = auth.uid()
    from public.notes n
    left join public.profiles p on p.user_id = n.auteur
    left join public.companies c on c.id = n.company_id
   where (
           n.auteur = auth.uid()
           or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
         )
     and (p_auteur is null or n.auteur = p_auteur)
     and (coalesce(trim(p_recherche), '') = ''
       or n.texte ilike '%' || trim(p_recherche) || '%'
       or coalesce(n.titre, '') ilike '%' || trim(p_recherche) || '%')
   order by n.cree_le desc
   limit 500;
$$;

revoke all on function public.lire_notes(uuid, text) from public;
grant execute on function public.lire_notes(uuid, text) to authenticated;

/* Qui a écrit des notes : de quoi remplir le filtre de
   l'administrateur. Pour les autres, il n'y a qu'eux-mêmes. */
create or replace function public.auteurs_de_notes()
returns table (auteur uuid, nom text, combien bigint)
language sql
stable
security definer
set search_path = public
as $$
  select n.auteur,
         coalesce(p.full_name, p.username),
         count(*)
    from public.notes n
    left join public.profiles p on p.user_id = n.auteur
   where n.auteur = auth.uid()
      or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
   group by n.auteur, coalesce(p.full_name, p.username)
   order by 2;
$$;

revoke all on function public.auteurs_de_notes() from public;
grant execute on function public.auteurs_de_notes() to authenticated;

create or replace function public.enregistrer_note(
  p_id uuid,
  p_titre text,
  p_texte text,
  p_company uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Connectez-vous pour écrire une note.';
  end if;
  if coalesce(trim(p_texte), '') = '' then
    raise exception 'Une note vide ne s''enregistre pas.';
  end if;

  if p_id is null then
    insert into public.notes (auteur, company_id, titre, texte)
    values (auth.uid(), p_company, nullif(trim(coalesce(p_titre, '')), ''), trim(p_texte))
    returning id into v_id;
  else
    -- On ne corrige que les siennes, administrateur compris : une note
    -- porte un nom, et ce nom doit rester celui de qui l'a écrite.
    update public.notes
       set titre = nullif(trim(coalesce(p_titre, '')), ''),
           texte = trim(p_texte),
           company_id = p_company,
           modifie_le = now()
     where id = p_id and auteur = auth.uid()
     returning id into v_id;
    if v_id is null then
      raise exception 'Cette note n''est pas la vôtre.';
    end if;
  end if;

  return v_id;
end;
$$;

revoke all on function public.enregistrer_note(uuid, text, text, uuid) from public;
grant execute on function public.enregistrer_note(uuid, text, text, uuid) to authenticated;

create or replace function public.supprimer_note(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auteur uuid;
begin
  select auteur into v_auteur from public.notes where id = p_id;
  if v_auteur is null then
    raise exception 'Note introuvable.';
  end if;
  if v_auteur <> auth.uid()
     and coalesce(public.current_user_role()::text, '') not in ('admin', 'owner', 'dev') then
    raise exception 'Cette note n''est pas la vôtre.';
  end if;
  delete from public.notes where id = p_id;
end;
$$;

revoke all on function public.supprimer_note(uuid) from public;
grant execute on function public.supprimer_note(uuid) to authenticated;

-- 2. La fiche de pointage du mois ---------------------------------------------
--  Une ligne par personne à faire figurer sur le papier, avec les jours
--  où elle est censée y être. Tout est calculé à l'appel : la fiche
--  n'est jamais une copie figée.

create or replace function public.fiche_pointage_mois(
  p_site uuid,
  p_annee integer,
  p_mois integer
)
returns table (
  ligne_type text,          -- 'agent' ou 'remplacant'
  personne_id uuid,
  nom_prenom text,
  matricule integer,
  qualification text,
  annexe text,
  debut date,               -- premier jour où il figure
  fin date,                 -- dernier jour où il figure
  remplace text             -- pour un remplaçant : qui il couvre
)
language sql
stable
security definer
set search_path = public
as $$
  with bornes as (
    select make_date(p_annee, p_mois, 1) as premier,
           (make_date(p_annee, p_mois, 1) + interval '1 month - 1 day')::date as dernier
  ),
  -- Les agents du site : ceux qui y sont, et ceux qui y étaient encore
  -- une partie du mois.
  agents as (
    select 'agent'::text as ligne_type,
           e.id, e.nom_prenom, e.matricule, e.qualification, s.name as annexe,
           greatest(b.premier, coalesce(e.date_embauche, b.premier),
                    coalesce(e.date_reprise, b.premier)) as debut,
           least(b.dernier, coalesce(e.date_sortie, b.dernier)) as fin,
           null::text as remplace
      from public.employees e
      join public.sites s on s.id = e.site_id
      cross join bornes b
     where e.site_id = p_site
       and e.archive_le is null
       -- Entré avant la fin du mois, parti après son début : il a été
       -- là au moins un jour.
       and coalesce(e.date_embauche, b.premier) <= b.dernier
       and coalesce(e.date_sortie, b.dernier) >= b.premier
  ),
  -- Les remplaçants qui ont tenu un poste de ce site ce mois-là : du
  -- premier au dernier jour qu'ils ont couvert.
  jokers as (
    select 'remplacant'::text as ligne_type,
           r.id, r.nom_prenom, r.matricule, r.qualification, s.name as annexe,
           min(j.date_jour) as debut,
           max(j.date_jour) as fin,
           max(e.nom_prenom) as remplace
      from public.remplacant_journees j
      join public.remplacants r on r.id = j.remplacant_id
      left join public.sites s on s.id = j.site_id
      left join public.employees e on e.id = j.employee_id
      cross join bornes b
     where j.site_id = p_site
       and j.date_jour between b.premier and b.dernier
     group by r.id, r.nom_prenom, r.matricule, r.qualification, s.name
  )
  select * from agents
  union all
  select * from jokers
  order by 1 desc, 3;
$$;

revoke all on function public.fiche_pointage_mois(uuid, integer, integer) from public;
grant execute on function public.fiche_pointage_mois(uuid, integer, integer) to authenticated;

/* CE QUI A BOUGÉ DEPUIS UNE DATE, et qui oblige à réimprimer : une
   entrée, une sortie, un changement de site, un remplacement posé. La
   barre de notifications de la section « Fiche de pointage » lit
   exactement cela. */
create or replace function public.changements_fiches(
  p_company uuid,
  p_depuis timestamptz default null
)
returns table (
  quand timestamptz,
  quoi text,
  qui text,
  site text,
  detail text
)
language sql
stable
security definer
set search_path = public
as $$
  with depuis as (select coalesce(p_depuis, now() - interval '30 days') as d)
  -- Les arrivées
  select e.created_at, 'arrivee', e.nom_prenom, s.name,
         'Entré le ' || to_char(coalesce(e.date_embauche, e.created_at::date), 'DD/MM/YYYY')
    from public.employees e
    join public.sites s on s.id = e.site_id
    cross join depuis
   where e.company_id = p_company and e.created_at >= depuis.d
  union all
  -- Les départs
  select coalesce(so.created_at, now()), 'sortie', e.nom_prenom, s.name,
         'Dernier jour le ' || to_char(so.date_sortie, 'DD/MM/YYYY')
    from public.sorties so
    join public.employees e on e.id = so.employee_id
    left join public.sites s on s.id = e.site_id
    cross join depuis
   where so.company_id = p_company and coalesce(so.created_at, now()) >= depuis.d
  union all
  -- Les remplacements posés
  select j.cree_le, 'remplacement', r.nom_prenom, s.name,
         'Remplace ' || coalesce(e.nom_prenom, 'un poste') || ' le '
           || to_char(j.date_jour, 'DD/MM/YYYY')
    from public.remplacant_journees j
    join public.remplacants r on r.id = j.remplacant_id
    left join public.sites s on s.id = j.site_id
    left join public.employees e on e.id = j.employee_id
    cross join depuis
   where j.company_id = p_company and j.cree_le >= depuis.d
  order by 1 desc
  limit 200;
$$;

revoke all on function public.changements_fiches(uuid, timestamptz) from public;
grant execute on function public.changements_fiches(uuid, timestamptz) to authenticated;
