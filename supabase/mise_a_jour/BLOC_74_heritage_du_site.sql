-- ============================================================
-- BLOC 74 — L'arrivant hérite de l'automatisation de son site
-- À exécuter après le BLOC 73. Une instruction à la fois.
--
-- CE QUI MANQUAIT. « automatiser_site » parcourt les agents du site AU
-- MOMENT OÙ ON CLIQUE, et leur pose l'automatisation. Un agent embauché
-- le lendemain sur la même annexe n'avait rien : il ne figurait pas
-- dans « automatisations_agents », et la pose quotidienne ne regarde
-- que cette table. Le site était automatisé, lui ne l'était pas, et
-- personne ne s'en apercevait avant la paie.
--
-- CE QUE CE BLOC POSE. Avant chaque pose, on enrôle les manquants : les
-- agents en poste sur un site automatisé qui n'ont encore aucune
-- automatisation reçoivent celle du site, marquée « héritée ».
--
-- CELUI QUI A LA SIENNE GARDE LA SIENNE : on ne touche qu'à ceux qui
-- n'ont RIEN. Et l'héritage part du premier du mois en cours, pas de la
-- date où le site a été automatisé — sans quoi un agent embauché en
-- novembre se verrait rattraper depuis septembre.
-- ============================================================

create or replace function public.enroler_sous_automatisation_du_site(
  p_company uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer := 0;
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
begin
  insert into public.automatisations_agents
    (employee_id, automatisation_id, depuis, herite, pose_par)
  select e.id, s_auto.automatisation_id,
         -- Le premier du mois, ou son embauche si elle est plus tard :
         -- on ne rattrape pas un mois qu'il n'a pas travaillé.
         greatest(date_trunc('month', v_today)::date,
                  coalesce(e.date_embauche, date_trunc('month', v_today)::date)),
         true, s_auto.pose_par
    from public.employees e
    join public.sites s on s.id = e.site_id
    -- L'automatisation du site : la sienne, ou celle de son site
    -- principal — automatiser un lieu emporte ses annexes.
    join lateral (
      select a.automatisation_id, a.pose_par
        from public.automatisations_sites a
       where a.actif
         and (a.site_id = s.id or a.site_id = s.site_principal_id)
       order by case when a.site_id = s.id then 0 else 1 end
       limit 1
    ) s_auto on true
   where e.archive_le is null
     and e.date_sortie is null
     and e.actif
     and (p_company is null or e.company_id = p_company)
     -- CELUI QUI A DÉJÀ QUELQUE CHOSE N'EST PAS TOUCHÉ.
     and not exists (select 1 from public.automatisations_agents aa
                      where aa.employee_id = e.id);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.enroler_sous_automatisation_du_site(uuid) from public;
grant execute on function public.enroler_sous_automatisation_du_site(uuid) to authenticated;

-- Et la pose quotidienne commence par là.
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
  -- D'ABORD LES ARRIVANTS. Sans cette ligne, un agent embauché hier sur
  -- un site automatisé resterait vide tout le mois.
  perform public.enroler_sous_automatisation_du_site(p_company);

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

-- Les sites déjà automatisés rattrapent leurs arrivants tout de suite.
select public.enroler_sous_automatisation_du_site() as agents_enroles;
