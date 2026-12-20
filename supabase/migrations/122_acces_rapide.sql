-- ============================================================
-- BLOC 107 — LA MÊME RÈGLE D'ACCÈS, EN CENT FOIS PLUS RAPIDE
-- À exécuter APRÈS le BLOC 106. Personne ne voit ni plus ni moins
-- qu'avant : seule la manière de vérifier change.
--
-- 1. LES RÈGLES DE LECTURE PAR SOCIÉTÉ (BLOC 59) appelaient
--    « peut_voir_societe » pour CHAQUE ligne lue : 5 000 journées d'un
--    mois, 5 000 appels, et l'index sur la date ne servait plus. On
--    calcule une fois la liste des sociétés que le compte peut voir, et
--    chaque ligne est comparée à cette liste. Même résultat, vérifié
--    compte par compte sur la base réelle.
-- 2. « jours_du_mois » cherchait le mois par année et numéro de mois,
--    ce qui empêchait l'index de servir : elle prend maintenant le
--    premier et le dernier jour. Même résultat.
-- ============================================================

/* Les sociétés que le compte connecté peut voir — exactement celles
   pour lesquelles « peut_voir_societe » répond oui. */
create or replace function public.societes_visibles()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select case
    when coalesce(public.current_user_role()::text, '') = 'admin'
      or not exists (select 1 from public.acces_societes where user_id = auth.uid())
      then (select coalesce(array_agg(id), '{}'::uuid[]) from public.companies)
    else (select coalesce(array_agg(company_id), '{}'::uuid[])
            from public.acces_societes where user_id = auth.uid())
  end;
$$;

revoke all on function public.societes_visibles() from public;
grant execute on function public.societes_visibles() to authenticated;

drop policy if exists companies_select on public.companies;
create policy companies_select on public.companies
  for select to authenticated
  using (id = any ((select public.societes_visibles())::uuid[]));

do $regles$
declare
  v_table text;
begin
  foreach v_table in array array[
    'sites', 'sites_principaux', 'employees', 'pointages', 'contrats', 'conges',
    'periodes_paie', 'parametres_paie', 'bulletins_emis', 'jours_feries']
  loop
    -- Une table absente de cette base est laissée de côté.
    if to_regclass('public.' || v_table) is null then
      continue;
    end if;
    execute format('drop policy if exists %I on public.%I', v_table || '_select', v_table);
    execute format(
      'create policy %I on public.%I for select to authenticated '
      || 'using (company_id = any ((select public.societes_visibles())::uuid[]))',
      v_table || '_select', v_table);
  end loop;
end $regles$;

drop policy if exists lignes_paie_select on public.lignes_paie;
create policy lignes_paie_select on public.lignes_paie
  for select to authenticated using (
    exists (select 1 from public.periodes_paie p
             where p.id = lignes_paie.periode_id
               and p.company_id = any ((select public.societes_visibles())::uuid[])));


create or replace function public.jours_du_mois(
  p_company uuid,
  p_annee int,
  p_mois int
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_res jsonb;
  v_debut date := make_date(p_annee, p_mois, 1);
  v_fin date := (make_date(p_annee, p_mois, 1) + interval '1 month - 1 day')::date;
begin
  perform public.exiger_role('admin', 'validator', 'rh', 'paie');

  select coalesce(jsonb_object_agg(x.employee_id, x.compte), '{}'::jsonb)
    into v_res
    from (
      select p.employee_id,
             jsonb_build_object(
               'travailles', count(*) filter (
                 where coalesce(p.type_garde, 'X') not in ('C', 'M', 'X05')),
               'conge', count(*) filter (where p.type_garde = 'C'),
               'maladie', count(*) filter (where p.type_garde = 'M'),
               'repos', count(*) filter (where p.type_garde = 'X05')
             ) as compte
        from public.pointages p
       where p.company_id = p_company
         and p.status = 'validated'
         and p.pointed_on between v_debut and v_fin
       group by p.employee_id
    ) x;

  return v_res;
end;
$$;
