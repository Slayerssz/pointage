-- ============================================================
-- BLOC 64 — La garde double se paie en plus, et la sortie commence
--       le jour qu'on clique
-- À exécuter après le BLOC 63. Une instruction à la fois.
--
-- 1. LA GARDE DOUBLE (XX) comptait bien deux journées, mais SOUS le
--    plafond du mois. Sur un mois déjà complet, la seconde garde ne
--    valait donc rien : l'agent avait tenu deux postes dans la même
--    journée et ne touchait pas un dirham de plus. Elle passe
--    au-dessus du plafond, comme le repos travaillé et le férié
--    travaillé — c'est une journée EN PLUS, pas une journée de plus
--    dans le mois.
--
--    Le reste du calcul ne bouge pas : le mois ordinaire reste plafonné
--    à la base de jours de la société (26), et ce sont seulement les
--    journées doublantes qui s'ajoutent par-dessus.
--
-- 2. LA DATE DE SORTIE. La case qu'on clique est le PREMIER JOUR
--    D'ABSENCE : on marque quelqu'un sorti le 18, et c'est le 18 qui
--    porte le signe ⊘. Son dernier jour travaillé — celui qu'on paie,
--    celui que la section Sorties affiche — est la veille.
--
--    La colonne date_sortie garde exactement le sens qu'elle a dans
--    toute la paie : le dernier jour payé. Aucun calcul de salaire ne
--    change ; seule change la date qu'on y écrit quand on clique une
--    case.
-- ============================================================

-- 1. La garde double passe au-dessus du plafond -------------------------------

create or replace function public.compte_pointage_mois(
  p_company uuid,
  p_debut date,
  p_fin date
)
returns table (
  employee_id uuid,
  gardes_travaillees numeric,
  jours_conge integer,
  jours_maladie integer,
  jours_sans_solde integer,
  jours_absents integer,
  jours_feries_travailles integer,
  jours_supplementaires integer,
  jours_repos integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    e.id,
    coalesce(sum(case when p.type_garde in ('X05','X','X15','XX','RT','F','XF')
                      then public.garde_valeur(p.type_garde) end), 0)::numeric,
    coalesce(count(*) filter (where p.type_garde = 'C'), 0)::integer,
    coalesce(count(*) filter (where p.type_garde = 'M'), 0)::integer,
    coalesce(count(*) filter (where p.type_garde in ('CS','AJ')), 0)::integer,
    -- L'ABSENCE EST UNE LETTRE, PAS UN VIDE : seules les journées
    -- marquées « A » comptent comme absences.
    coalesce(count(*) filter (where p.type_garde = 'AJ'), 0)::integer,
    coalesce(count(*) filter (where p.type_garde = 'XF'), 0)::integer,
    -- La journée EN PLUS que valent la garde double, le repos travaillé
    -- et le férié travaillé : la part qui échappe au plafond du mois.
    -- Une garde doublante se paie en plus, comme le repos travaillé —
    -- sans quoi, sur un mois déjà plein, elle ne valait rien.
    coalesce(count(*) filter (where p.type_garde in ('XX','RT','XF')), 0)::integer,
    -- Le repos ne se déduit pas d'un jour fixe de la fiche : on compte
    -- les R réellement posés sur le mois.
    coalesce(count(*) filter (where p.type_garde = 'R'), 0)::integer
  from public.employees e
  left join public.pointages p
    on p.employee_id = e.id
   and p.status = 'validated'
   and p.pointed_on between p_debut and p_fin
   and (e.date_sortie is null or p.pointed_on <= e.date_sortie)
   and (e.date_embauche is null or p.pointed_on >= e.date_embauche)
  where e.company_id = p_company
  group by e.id;
$$;

revoke all on function public.compte_pointage_mois(uuid, date, date) from public;
grant execute on function public.compte_pointage_mois(uuid, date, date) to authenticated;
-- 2. Sortir quelqu'un : la case cliquée est son premier jour d'absence --------

create or replace function public.sortir_employe_depuis(
  p_employee uuid,
  p_date date
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_embauche date;
  v_veille date;
  v_id uuid;
begin
  select company_id, date_embauche into v_company, v_embauche
    from public.employees where id = p_employee for update;
  if v_company is null then
    raise exception 'Employé introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;
  if p_date is null then
    raise exception 'Indiquez son premier jour d''absence.';
  end if;

  -- La case cliquée est le premier jour où il n'est plus là : son
  -- dernier jour travaillé est donc la veille, et c'est cette date-là
  -- que porte la fiche, la paie et la section Sorties.
  v_veille := p_date - 1;
  if v_embauche is not null and v_veille < v_embauche then
    raise exception 'Il n''a pas encore commencé le %.', to_char(v_veille, 'DD/MM/YYYY');
  end if;

  if exists (select 1 from public.sorties
              where employee_id = p_employee and valide) then
    raise exception 'La sortie de cet employé est déjà validée.';
  end if;

  update public.employees
     set date_sortie = v_veille,
         actif = false
   where id = p_employee;

  -- Les journées à partir de la case cliquée sont retirées — et
  -- gardées en archive : l'annulation les rend.
  perform public.nettoyer_pointages_apres_sortie(p_employee);

  insert into public.sorties
    (company_id, employee_id, date_sortie, montant, created_by)
  values (v_company, p_employee, v_veille, 0, auth.uid())
  on conflict (employee_id) where not valide do update
    set date_sortie = excluded.date_sortie
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.sortir_employe_depuis(uuid, date) from public;
grant execute on function public.sortir_employe_depuis(uuid, date) to authenticated;

-- 3. Les jours de travail, par agent ou par site ------------------------------
--  Le champ existe, se saisit et se lit. LA PAIE NE S'EN SERT PAS
--  ENCORE : elle continue de diviser par la base de jours de la
--  société, comme aujourd'hui. On ne change pas une règle de salaire
--  sans que la formule ait été vue et approuvée.

alter table public.employees add column if not exists jours_travail integer
  check (jours_travail is null or (jours_travail between 1 and 31));
alter table public.sites add column if not exists jours_travail integer
  check (jours_travail is null or (jours_travail between 1 and 31));

comment on column public.employees.jours_travail is
  'Le nombre de jours que cet agent doit faire dans le mois. Vide : celui de son site, sinon la base de la société. La paie ne s''en sert pas encore.';
comment on column public.sites.jours_travail is
  'Le nombre de jours du mois pour tous les agents de ce site, sauf ceux qui ont le leur.';

/* Les jours de travail qui s'appliquent vraiment à quelqu'un : les
   siens, sinon ceux de son site, sinon la base de la société. C'est
   cette fonction que la paie lira, le jour où l'on décidera qu'elle
   doit s'en servir. */
create or replace function public.jours_travail_de(p_employee uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
           e.jours_travail,
           s.jours_travail,
           (select par.jours_base from public.parametres_paie par
             where par.company_id = e.company_id),
           26)
    from public.employees e
    left join public.sites s on s.id = e.site_id
   where e.id = p_employee;
$$;

revoke all on function public.jours_travail_de(uuid) from public;
grant execute on function public.jours_travail_de(uuid) to authenticated;

create or replace function public.definir_jours_travail(
  p_employee uuid default null,
  p_site uuid default null,
  p_jours integer default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_n integer := 0;
begin
  if p_jours is not null and (p_jours < 1 or p_jours > 31) then
    raise exception 'Les jours de travail vont de 1 à 31.';
  end if;

  if p_employee is not null then
    select company_id into v_company from public.employees where id = p_employee;
    if v_company is null then
      raise exception 'Employé introuvable.';
    end if;
    if not public.peut_pointer(v_company) then
      raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
    end if;
    update public.employees set jours_travail = p_jours where id = p_employee;
    return 1;
  end if;

  if p_site is not null then
    select company_id into v_company from public.sites where id = p_site;
    if v_company is null then
      raise exception 'Site introuvable.';
    end if;
    if not public.peut_pointer(v_company) then
      raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
    end if;
    -- Le site porte la règle ; les agents qui ont la leur la gardent.
    update public.sites set jours_travail = p_jours where id = p_site;
    select count(*) into v_n from public.employees
     where site_id = p_site and jours_travail is null;
    return v_n;
  end if;

  raise exception 'Indiquez un agent ou un site.';
end;
$$;

revoke all on function public.definir_jours_travail(uuid, uuid, integer) from public;
grant execute on function public.definir_jours_travail(uuid, uuid, integer) to authenticated;
