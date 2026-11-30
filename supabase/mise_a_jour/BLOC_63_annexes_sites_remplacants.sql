-- ============================================================
-- BLOC 63 — Les annexes, les sites cachés, et les remplaçants
-- À exécuter après le BLOC 62. Une instruction à la fois.
--
-- CINQ CHOSES, TOUTES DES CAUSES.
--
-- 1. LE POINTAGE QUI NE S'AFFICHE PAS APRÈS UN CHANGEMENT D'ANNEXE.
--    Une journée de pointage porte le site où elle a été posée. Déplacer
--    quelqu'un d'une annexe à une autre ne réécrivait que le mois en
--    cours : tout ce qu'il avait pointé avant restait accroché à
--    l'ancienne annexe. La grille, qui cherchait les journées par site,
--    ne les voyait plus. L'écran les cherche désormais par AGENT (une
--    journée appartient à une personne et à une date), et le
--    déplacement emporte toutes les journées des mois encore ouverts,
--    pas seulement celles du mois courant.
--
-- 2. LES SITES QUI DISPARAISSENT DU POINTAGE. Le transfert des
--    remplaçants a éteint (pointage_actif = false) tous les sites dont
--    le nom contenait REMPLACEMENT ou JOKER. Ceux qui portaient encore
--    des agents en poste sont devenus impointables — on ne pouvait plus
--    saisir leurs journées, et leur annexe n'apparaissait nulle part.
--    Un site qui porte au moins un agent en poste reparaît désormais
--    dans le pointage, éteint ou non, et l'administrateur peut le
--    rallumer franchement.
--
-- 3. « CE SITE EXISTE DÉJÀ » SUR UN NOM QU'ON NE VOIT NULLE PART. Le nom
--    d'une annexe devait être unique dans toute la société. Deux sites
--    principaux ne pouvaient donc pas avoir chacun leur « ENTRÉE », et
--    un site éteint — invisible — retenait son nom. L'unicité se fait
--    maintenant à l'intérieur d'un site principal, et le refus nomme le
--    site qui bloque et son état.
--
-- 4. SUPPRIMER UNE ANNEXE VIDE. Une annexe sans aucune fiche peut porter
--    des journées de gens partis ailleurs. Ces journées suivent
--    maintenant leur agent, et l'annexe s'efface sans qu'on ait à la
--    rattacher d'abord.
--
-- 5. LES REMPLAÇANTS. Le tarif journalier devient un geste
--    d'administrateur — c'est de l'argent. Supprimer aussi : un
--    remplaçant qui a déjà couvert des journées n'est plus effacé mais
--    archivé, sans quoi les paies déjà sorties perdraient son nom.
-- ============================================================

-- 1. Déplacer quelqu'un emporte ses journées ----------------------------------

-- Elle rendait « void » : on la remplace pour qu'elle dise combien de
-- journées ont suivi.
drop function if exists public.affecter_employe_annexe(uuid, uuid);

create or replace function public.affecter_employe_annexe(
  p_employee uuid,
  p_site uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_company_site uuid;
  v_n integer := 0;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employé introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;

  select company_id into v_company_site from public.sites where id = p_site;
  if v_company_site is null then
    raise exception 'Annexe introuvable.';
  end if;
  if v_company_site <> v_company then
    raise exception 'Cette annexe n''est pas celle de sa société.';
  end if;

  update public.employees set site_id = p_site where id = p_employee;

  -- TOUTES ses journées des mois encore ouverts suivent — et non le
  -- seul mois courant. Celles des mois clos restent où elles ont été
  -- payées : un état de paie sorti ne se réécrit pas.
  update public.pointages p
     set site_id = p_site
   where p.employee_id = p_employee
     and p.site_id <> p_site
     and not exists (
       select 1 from public.periodes_paie pp
        where pp.company_id = v_company
          and pp.annee = extract(year from p.pointed_on)::int
          and pp.mois = extract(month from p.pointed_on)::int
          and pp.statut <> 'ouvert');
  get diagnostics v_n = row_count;

  -- Les journées de remplacement posées sur son poste suivent aussi.
  update public.remplacant_journees j
     set site_id = p_site
   where j.employee_id = p_employee
     and j.site_id is distinct from p_site
     and not exists (
       select 1 from public.periodes_paie pp
        where pp.company_id = v_company
          and pp.annee = extract(year from j.date_jour)::int
          and pp.mois = extract(month from j.date_jour)::int
          and pp.statut <> 'ouvert');

  return v_n;
end;
$$;

revoke all on function public.affecter_employe_annexe(uuid, uuid) from public;
grant execute on function public.affecter_employe_annexe(uuid, uuid) to authenticated;

-- 2. Les sites que le pointage doit montrer -----------------------------------

create or replace function public.sites_du_pointage(p_company uuid)
returns table (
  id uuid,
  name text,
  site_principal_id uuid,
  pointage_actif boolean,
  agents_actifs integer
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.name, s.site_principal_id, s.pointage_actif,
         count(e.id) filter (where e.actif and e.archive_le is null)::integer
    from public.sites s
    left join public.employees e on e.site_id = s.id
   where s.company_id = p_company
     and public.peut_voir_societe(s.company_id)
   group by s.id, s.name, s.site_principal_id, s.pointage_actif
  -- Un site éteint mais qui porte encore quelqu'un en poste reste
  -- montré : sinon ses agents ne peuvent plus être pointés du tout.
  having s.pointage_actif
      or count(e.id) filter (where e.actif and e.archive_le is null) > 0
   order by s.name;
$$;

revoke all on function public.sites_du_pointage(uuid) from public;
grant execute on function public.sites_du_pointage(uuid) to authenticated;

create or replace function public.allumer_site(p_site uuid, p_actif boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');
  update public.sites set pointage_actif = coalesce(p_actif, true) where id = p_site;
  if not found then
    raise exception 'Site introuvable.';
  end if;
end;
$$;

revoke all on function public.allumer_site(uuid, boolean) from public;
grant execute on function public.allumer_site(uuid, boolean) to authenticated;

-- 3. Le nom d'une annexe est unique SOUS SON SITE ------------------------------

alter table public.sites drop constraint if exists sites_company_id_name_key;

-- Deux index partiels : sous un site principal, et pour les annexes qui
-- n'en ont pas. (Un index ordinaire laisserait passer les doublons de
-- la seconde catégorie, les NULL étant tous distincts.)
drop index if exists sites_nom_sous_principal;
create unique index sites_nom_sous_principal
  on public.sites (company_id, site_principal_id, lower(name))
  where site_principal_id is not null;

drop index if exists sites_nom_sans_principal;
create unique index sites_nom_sans_principal
  on public.sites (company_id, lower(name))
  where site_principal_id is null;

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
  perform public.exiger_role('validator', 'admin');
  if v_nom = '' then
    raise exception 'Le nom du site est obligatoire';
  end if;
  -- Une annexe sans rattachement : son nom ne doit pas se confondre
  -- avec une autre annexe libre de la même société.
  if exists (select 1 from public.sites
              where company_id = p_company
                and site_principal_id is null
                and lower(name) = lower(v_nom)) then
    raise exception 'Une annexe « % » existe déjà dans cette société, sans site principal.',
      v_nom;
  end if;

  insert into public.sites (company_id, name, pointage_actif)
  values (p_company, v_nom, coalesce(p_pointage_actif, true))
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.creer_site(uuid, text, boolean) from public;
grant execute on function public.creer_site(uuid, text, boolean) to authenticated;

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
  perform public.exiger_role('validator', 'admin');

  select company_id into v_company
    from public.sites_principaux where id = p_principal;
  if v_company is null then
    raise exception 'Site principal introuvable';
  end if;
  if v_nom = '' then
    raise exception 'Le nom de l''annexe est obligatoire';
  end if;

  -- Le refus nomme ce qui bloque, et son état : un site éteint est
  -- invisible à l'écran, et c'est lui qui retenait le nom.
  select s.name, s.pointage_actif, sp.name as principal into v_double
    from public.sites s
    left join public.sites_principaux sp on sp.id = s.site_principal_id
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

-- L'ancienne portait un troisième paramètre (pointage_actif) : laisser
-- les deux en place rendrait l'appel ambigu.
drop function if exists public.maj_site(uuid, text, boolean);

create or replace function public.maj_site(p_site uuid, p_nom text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_principal uuid;
  v_nom text := trim(p_nom);
begin
  perform public.exiger_role('admin');
  if v_nom = '' then
    raise exception 'Le nom du site est obligatoire';
  end if;

  select company_id, site_principal_id into v_company, v_principal
    from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Site introuvable';
  end if;
  if exists (select 1 from public.sites
              where company_id = v_company
                and site_principal_id is not distinct from v_principal
                and lower(name) = lower(v_nom)
                and id <> p_site) then
    raise exception 'Une autre annexe de ce site porte déjà ce nom';
  end if;

  update public.sites set name = v_nom where id = p_site;
end;
$$;

revoke all on function public.maj_site(uuid, text) from public;
grant execute on function public.maj_site(uuid, text) to authenticated;

-- 4. Supprimer une annexe vide, même si elle porte de vieilles journées -------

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
    -- AUCUNE FICHE, mais peut-être de vieilles journées : celles de
    -- gens partis sur une autre annexe. Elles suivent leur agent, et
    -- l'annexe s'efface sans qu'on ait à la rattacher à quoi que ce soit.
    update public.pointages p
       set site_id = e.site_id
      from public.employees e
     where e.id = p.employee_id
       and p.site_id = p_site
       and e.site_id <> p_site;
    update public.remplacant_journees j
       set site_id = coalesce(e.site_id, p_site_cible)
      from public.employees e
     where e.id = j.employee_id
       and j.site_id = p_site
       and e.site_id <> p_site;
    -- Ce qui ne se rattache à personne part avec le site choisi, ou
    -- perd son site : il n'appartenait plus à rien.
    update public.pointages set site_id = p_site_cible
     where site_id = p_site and p_site_cible is not null;
    update public.remplacant_journees set site_id = null where site_id = p_site;
  end if;

  delete from public.sites where id = p_site;
end;
$$;

revoke all on function public.supprimer_site(uuid, uuid) from public;
grant execute on function public.supprimer_site(uuid, uuid) to authenticated;

-- 5. Le tarif et la suppression d'un remplaçant -------------------------------

create or replace function public.enregistrer_remplacant(
  p_id uuid,
  p_fiche jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_nom text := trim(coalesce(p_fiche ->> 'nom_prenom', ''));
  v_tarif numeric := (nullif(p_fiche ->> 'tarif_journalier', ''))::numeric;
  v_ancien numeric;
  v_admin boolean;
begin
  perform public.exiger_role('validator', 'admin', 'rh');
  if v_nom = '' then
    raise exception 'Le nom est obligatoire.';
  end if;

  v_admin := coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev');

  if p_id is null then
    -- À la création, seul un administrateur pose un tarif à part. Pour
    -- les autres, c'est le tarif commun — cent dirhams.
    if v_tarif is not null and not v_admin then
      raise exception 'Seul un administrateur fixe le tarif d''un remplaçant.';
    end if;
    insert into public.remplacants (
      nom_prenom, cin, cnss, date_naissance, telephone, adresse, ville,
      qualification, departement, mode_reglement, banque, rib,
      tarif_journalier, cree_par)
    values (
      v_nom,
      nullif(p_fiche ->> 'cin', ''),
      nullif(p_fiche ->> 'cnss', ''),
      (nullif(p_fiche ->> 'date_naissance', ''))::date,
      nullif(p_fiche ->> 'telephone', ''),
      nullif(p_fiche ->> 'adresse', ''),
      nullif(p_fiche ->> 'ville', ''),
      nullif(p_fiche ->> 'qualification', ''),
      nullif(p_fiche ->> 'departement', ''),
      nullif(p_fiche ->> 'mode_reglement', ''),
      nullif(p_fiche ->> 'banque', ''),
      nullif(p_fiche ->> 'rib', ''),
      v_tarif,
      auth.uid())
    returning id into v_id;
  else
    select tarif_journalier into v_ancien from public.remplacants where id = p_id;
    if v_tarif is distinct from v_ancien and not v_admin then
      raise exception 'Seul un administrateur change le tarif d''un remplaçant.';
    end if;
    update public.remplacants set
      nom_prenom = v_nom,
      cin = nullif(p_fiche ->> 'cin', ''),
      cnss = nullif(p_fiche ->> 'cnss', ''),
      date_naissance = (nullif(p_fiche ->> 'date_naissance', ''))::date,
      telephone = nullif(p_fiche ->> 'telephone', ''),
      adresse = nullif(p_fiche ->> 'adresse', ''),
      ville = nullif(p_fiche ->> 'ville', ''),
      qualification = nullif(p_fiche ->> 'qualification', ''),
      departement = nullif(p_fiche ->> 'departement', ''),
      mode_reglement = nullif(p_fiche ->> 'mode_reglement', ''),
      banque = nullif(p_fiche ->> 'banque', ''),
      rib = nullif(p_fiche ->> 'rib', ''),
      tarif_journalier = v_tarif,
      actif = coalesce((p_fiche ->> 'actif')::boolean, actif)
     where id = p_id
     returning id into v_id;
    if v_id is null then
      raise exception 'Remplaçant introuvable.';
    end if;
  end if;

  return v_id;
end;
$$;

revoke all on function public.enregistrer_remplacant(uuid, jsonb) from public;
grant execute on function public.enregistrer_remplacant(uuid, jsonb) to authenticated;

/* Supprimer un remplaçant : l'administrateur seulement. Celui qui a
   déjà couvert des journées n'est pas effacé mais ARCHIVÉ — les paies
   sorties portent son nom, et une paie sans nom ne se relit pas. */
create or replace function public.supprimer_remplacant(p_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_journees integer;
begin
  perform public.exiger_role('admin');

  if not exists (select 1 from public.remplacants where id = p_id) then
    raise exception 'Remplaçant introuvable.';
  end if;

  select count(*) into v_journees
    from public.remplacant_journees where remplacant_id = p_id;

  if v_journees > 0 then
    update public.remplacants
       set archive_le = now(), actif = false
     where id = p_id;
    return format('archivé : %s journée(s) de paie portent son nom', v_journees);
  end if;

  delete from public.remplacants where id = p_id;
  return 'supprimé';
end;
$$;

revoke all on function public.supprimer_remplacant(uuid) from public;
grant execute on function public.supprimer_remplacant(uuid) to authenticated;
