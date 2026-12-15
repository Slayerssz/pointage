-- ============================================================
-- BLOC 90 — OÙ SE TROUVENT LES SITES
-- À exécuter après le BLOC 89. Une instruction à la fois.
--
-- La vue carte a besoin d'un point par site. Personne ne va saisir
-- deux cents adresses en une fois : le champ reste donc VIDE par
-- défaut, et la carte liste à part les sites « non localisés » avec de
-- quoi les poser un par un, quand on passe par là.
--
-- Un site sans point n'est pas un site cassé : il n'est simplement
-- pas encore sur la carte.
-- ============================================================

alter table public.sites
  add column if not exists adresse text,
  add column if not exists latitude numeric(9, 6)
    check (latitude is null or (latitude between -90 and 90)),
  add column if not exists longitude numeric(9, 6)
    check (longitude is null or (longitude between -180 and 180));

comment on column public.sites.latitude is
  'Vide tant que personne ne l''a posé : le site est alors « non localisé ».';


create or replace function public.situer_site(
  p_site uuid,
  p_adresse text default null,
  p_latitude numeric default null,
  p_longitude numeric default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
begin
  perform public.exiger_role('validator', 'admin', 'rh');

  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Site introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  -- UN POINT SE DONNE EN ENTIER OU PAS DU TOUT : une latitude sans
  -- longitude placerait le site au milieu de l'Atlantique.
  if (p_latitude is null) <> (p_longitude is null) then
    raise exception 'Donnez la latitude ET la longitude, ou ni l''une ni l''autre.';
  end if;

  update public.sites
     set adresse = coalesce(nullif(trim(p_adresse), ''), adresse),
         latitude = coalesce(p_latitude, latitude),
         longitude = coalesce(p_longitude, longitude)
   where id = p_site;
end;
$$;

revoke all on function public.situer_site(uuid, text, numeric, numeric) from public;
grant execute on function public.situer_site(uuid, text, numeric, numeric) to authenticated;


create or replace function public.effacer_situation_site(p_site uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('validator', 'admin', 'rh');
  update public.sites set latitude = null, longitude = null where id = p_site;
end;
$$;

revoke all on function public.effacer_situation_site(uuid) from public;
grant execute on function public.effacer_situation_site(uuid) to authenticated;


/* CE QUE LES VUES DU POINTAGE AFFICHENT. Une seule lecture pour les
   six : liste, tableau, cartes, kanban, arbre et carte. Les faire
   chacune aller chercher ses propres chiffres aurait donné six
   comptes différents du même site. */
create or replace function public.sites_tableau(p_company uuid, p_jour date default null)
returns table (
  site_id uuid, nom text, site_principal_id uuid, site_principal_nom text,
  adresse text, latitude numeric, longitude numeric, ville text,
  agents integer, superviseur_nom text, autonome boolean,
  pointes integer, statut_fiche text
)
language sql
stable
security definer
set search_path = public
as $$
  with j as (select coalesce(p_jour, public.jour_de_casablanca()) as d)
  select s.id, s.name, s.site_principal_id, sp.name,
         s.adresse, s.latitude, s.longitude,
         -- La ville du site n'existe pas : celle de ses agents la dit
         -- mieux que rien, et c'est elle qu'on groupe en kanban.
         (select e.ville from public.employees e
           where e.site_id = s.id and e.ville is not null
           group by e.ville order by count(*) desc limit 1),
         (select count(*)::integer from public.employees e
           where e.site_id = s.id and e.archive_le is null and e.actif),
         coalesce(pr.full_name, pr.username),
         public.site_autonome(s.id, (select d from j)) is not null,
         (select count(*)::integer from public.pointages p
           where p.site_id = s.id and p.pointed_on = (select d from j)
             and p.type_garde is not null),
         coalesce(f.statut, 'non_commencee')
    from j, public.sites s
    left join public.sites_principaux sp on sp.id = s.site_principal_id
    left join public.profiles pr on pr.user_id = public.site_autonome(s.id, (select d from j))
    left join public.fiches_presence f on f.site_id = s.id and f.jour = (select d from j)
   where s.company_id = p_company
     and public.peut_voir_societe(s.company_id)
   order by coalesce(sp.name, ''), s.name;
$$;

grant execute on function public.sites_tableau(uuid, date) to authenticated;


select count(*) filter (where latitude is not null)::text || ' site(s) situé(s) sur '
       || count(*)::text as quoi
  from public.sites;
