-- ============================================================
-- BLOC 61 — Une annexe vide se supprime, et le remplaçant vaut 100 DH
-- À exécuter après le BLOC 60. Une instruction à la fois.
--
-- 1. L'ANNEXE QUI AFFICHE 0 ET REFUSE DE PARTIR.
--    L'écran comptait les employés EN POSTE ; la base comptait toutes
--    les fiches encore attachées au site — y compris celles des gens
--    sortis et celles qu'on avait archivées. D'où « 0 employé » à
--    l'écran et « cette annexe compte 3 employé(s) » au moment de
--    supprimer. Les deux comptent désormais la même chose, par la
--    même fonction, et le message dit ce qu'il reste vraiment :
--    combien en poste, combien sortis, combien archivés.
--
--    Une annexe sans AUCUNE fiche se supprime sans rien demander. S'il
--    reste des fiches — même celles de gens partis il y a deux ans —
--    il faut dire où elles vont : leurs pointages et leurs lignes de
--    paie désignent ce site, et un historique ne se jette pas.
--
-- 2. LE TARIF DU REMPLAÇANT : 100 DH LA JOURNÉE, pour tout le monde.
--    Jusqu'ici, un remplaçant sans tarif propre était payé au tarif de
--    la personne qu'il remplaçait — un joker couvrant un chef d'équipe
--    coûtait plus cher que le même joker couvrant un agent. La règle
--    est désormais unique et tient en un seul endroit :
--    tarif_remplacant_defaut(). Pour la changer un jour, cette
--    fonction-là, et rien d'autre.
--
--    Les journées DÉJÀ posées gardent leur montant : il a été figé au
--    moment de la pose, et certaines ont été payées. Le relevé
--    RELEVE_tarif_remplacants.sql montre les écarts avant de décider.
-- ============================================================

-- 1. Le compte des fiches d'une annexe, pour l'écran comme pour la base

create or replace function public.effectif_annexe(p_site uuid)
returns table (
  en_poste integer,
  sortis integer,
  archives integer,
  pointages bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(count(*) filter (where e.archive_le is null and e.actif), 0)::integer,
    coalesce(count(*) filter (where e.archive_le is null and not e.actif), 0)::integer,
    coalesce(count(*) filter (where e.archive_le is not null), 0)::integer,
    coalesce((select count(*) from public.pointages p where p.site_id = p_site), 0)
  from public.employees e
  where e.site_id = p_site;
$$;

revoke all on function public.effectif_annexe(uuid) from public;
grant execute on function public.effectif_annexe(uuid) to authenticated;

/* Le même compte pour toutes les annexes d'une société, d'un coup :
   c'est ce que lit la liste des sites. */
create or replace function public.effectifs_annexes(p_company uuid)
returns table (
  site_id uuid,
  en_poste integer,
  sortis integer,
  archives integer
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id,
         coalesce(count(e.id) filter (where e.archive_le is null and e.actif), 0)::integer,
         coalesce(count(e.id) filter (where e.archive_le is null and not e.actif), 0)::integer,
         coalesce(count(e.id) filter (where e.archive_le is not null), 0)::integer
    from public.sites s
    left join public.employees e on e.site_id = s.id
   where s.company_id = p_company
   group by s.id;
$$;

revoke all on function public.effectifs_annexes(uuid) from public;
grant execute on function public.effectifs_annexes(uuid) to authenticated;

-- 2. Supprimer une annexe : le message dit ce qui reste vraiment

create or replace function public.supprimer_site(
  p_site uuid,
  p_site_cible uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_company_cible uuid;
  v_compte record;
  v_total integer;
begin
  -- Supprimer déplace les fiches ET leurs pointages : l'historique de
  -- plusieurs mois change de site. Administrateur seulement.
  perform public.exiger_role('admin');

  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Annexe introuvable';
  end if;

  select * into v_compte from public.effectif_annexe(p_site);
  v_total := v_compte.en_poste + v_compte.sortis + v_compte.archives;

  if v_total > 0 then
    if p_site_cible is null then
      raise exception
        'Cette annexe porte encore % fiche(s) : % en poste, % sortie(s), % archivée(s). Choisissez où les déplacer — leurs pointages suivent.',
        v_total, v_compte.en_poste, v_compte.sortis, v_compte.archives;
    end if;
    if p_site_cible = p_site then
      raise exception 'L''annexe de destination doit être différente';
    end if;

    select company_id into v_company_cible from public.sites where id = p_site_cible;
    if v_company_cible is null then
      raise exception 'Annexe de destination introuvable';
    end if;
    if v_company_cible <> v_company then
      raise exception 'L''annexe de destination doit appartenir à la même entreprise';
    end if;

    update public.employees set site_id = p_site_cible where site_id = p_site;
    update public.pointages set site_id = p_site_cible where site_id = p_site;
    update public.remplacant_journees set site_id = p_site_cible where site_id = p_site;
  else
    -- Aucune fiche, mais des pointages orphelins peuvent subsister :
    -- ils partent avec le site qu'ils désignent, faute de quoi la
    -- suppression serait refusée par la base sans rien expliquer.
    if v_compte.pointages > 0 and p_site_cible is not null then
      update public.pointages set site_id = p_site_cible where site_id = p_site;
    end if;
  end if;

  delete from public.sites where id = p_site;
end;
$$;

revoke all on function public.supprimer_site(uuid, uuid) from public;
grant execute on function public.supprimer_site(uuid, uuid) to authenticated;

-- 3. Rattacher une annexe à un autre site principal ---------------------------
--  lier_annexes() le fait déjà pour plusieurs annexes à la fois ; on
--  ajoute le geste complet : créer le site principal s'il n'existe pas
--  encore, et y rattacher l'annexe dans la foulée.

create or replace function public.rattacher_annexe(
  p_site uuid,
  p_principal uuid default null,
  p_nouveau_principal text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_principal uuid := p_principal;
begin
  perform public.exiger_role('validator', 'admin');

  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Annexe introuvable.';
  end if;

  if coalesce(trim(p_nouveau_principal), '') <> '' then
    v_principal := public.creer_site_principal(v_company, trim(p_nouveau_principal));
  end if;

  if v_principal is not null then
    if not exists (select 1 from public.sites_principaux
                    where id = v_principal and company_id = v_company) then
      raise exception 'Ce site principal appartient à une autre société.';
    end if;
  end if;

  -- Les agents suivent l'annexe sans bouger : c'est l'annexe qui change
  -- de rattachement, pas eux. Pointages et paie restent cohérents.
  update public.sites set site_principal_id = v_principal where id = p_site;

  return v_principal;
end;
$$;

revoke all on function public.rattacher_annexe(uuid, uuid, text) from public;
grant execute on function public.rattacher_annexe(uuid, uuid, text) to authenticated;

-- 4. Le tarif du remplaçant : un seul endroit --------------------------------

create or replace function public.tarif_remplacant_defaut()
returns numeric
language sql
immutable
as $$
  -- CENT DIRHAMS LA JOURNÉE, pour tous les remplaçants. Pour changer :
  -- ici, et nulle part ailleurs.
  select 100::numeric;
$$;

grant execute on function public.tarif_remplacant_defaut() to authenticated;

create or replace function public.poser_remplacement(
  p_remplacant uuid,
  p_employee uuid,
  p_date date,
  p_motif text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_site uuid;
  v_tarif numeric;
  v_pointage uuid;
  v_id uuid;
begin
  select company_id, site_id into v_company, v_site
    from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employé introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;
  if not exists (select 1 from public.remplacants
                  where id = p_remplacant and archive_le is null) then
    raise exception 'Remplaçant introuvable.';
  end if;

  perform public.assert_mois_ouvert(v_company, p_date);

  -- Le tarif du jour : celui du remplaçant s'il en a un qui lui est
  -- propre, sinon le tarif commun. Il n'est plus question du salaire de
  -- la personne remplacée.
  select coalesce(tarif_journalier, public.tarif_remplacant_defaut())
    into v_tarif
    from public.remplacants where id = p_remplacant;

  select id into v_pointage
    from public.pointages
   where employee_id = p_employee and pointed_on = p_date and status <> 'refused'
   limit 1;

  if exists (select 1 from public.remplacant_journees
              where remplacant_id = p_remplacant
                and date_jour = p_date
                and employee_id is distinct from p_employee) then
    raise exception 'Ce remplaçant couvre déjà % le %.',
      coalesce((select e.nom_prenom from public.remplacant_journees j
                  join public.employees e on e.id = j.employee_id
                 where j.remplacant_id = p_remplacant and j.date_jour = p_date),
               'quelqu''un'),
      to_char(p_date, 'DD/MM/YYYY');
  end if;

  insert into public.remplacant_journees (
    remplacant_id, company_id, site_id, employee_id, pointage_id,
    date_jour, montant, motif, cree_par)
  values (
    p_remplacant, v_company, v_site, p_employee, v_pointage,
    p_date, v_tarif, nullif(trim(coalesce(p_motif, '')), ''), auth.uid())
  on conflict (remplacant_id, date_jour) do update set
    company_id = excluded.company_id,
    site_id = excluded.site_id,
    employee_id = excluded.employee_id,
    pointage_id = excluded.pointage_id,
    montant = excluded.montant,
    motif = excluded.motif
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.poser_remplacement(uuid, uuid, date, text) from public;
grant execute on function public.poser_remplacement(uuid, uuid, date, text) to authenticated;

-- 5. Le détail des affectations d'un remplaçant -------------------------------
--  Sous son nom : chez qui, quel jour, à la place de qui, sur quel site
--  et quelle annexe.

create or replace function public.affectations_remplacant(
  p_remplacant uuid,
  p_annee integer default null,
  p_mois integer default null
)
returns table (
  date_jour date,
  societe text,
  site_principal text,
  annexe text,
  remplace text,
  montant numeric,
  motif text
)
language sql
stable
security definer
set search_path = public
as $$
  select j.date_jour,
         c.name,
         sp.name,
         s.name,
         e.nom_prenom,
         j.montant,
         j.motif
    from public.remplacant_journees j
    join public.companies c on c.id = j.company_id
    left join public.sites s on s.id = j.site_id
    left join public.sites_principaux sp on sp.id = s.site_principal_id
    left join public.employees e on e.id = j.employee_id
   where j.remplacant_id = p_remplacant
     and (p_annee is null or extract(year from j.date_jour)::int = p_annee)
     and (p_mois  is null or extract(month from j.date_jour)::int = p_mois)
   order by j.date_jour;
$$;

revoke all on function public.affectations_remplacant(uuid, integer, integer) from public;
grant execute on function public.affectations_remplacant(uuid, integer, integer) to authenticated;
