-- ═══════════════════════════════════════════════════════════════════
-- 140 — SITES ET ANNEXES : SUPPRESSION ET ANNEXE « TOUS » (23 déc. 2026, BLOC 125)
--
-- Demande d'AYOUB (liste 2, point 8), derrière l'option opt_annexe_tous.
-- Option éteinte : rien ne change, les anciennes fonctions restent telles
-- quelles et l'écran ne les appelle plus autrement.
--
-- « Tous » n'est pas une table neuve : c'est l'annexe qui porte le nom
-- de son site principal — celle que « Nouveau site principal » crée déjà
-- avec lui. Elle range les agents qui ne sont dans aucune autre annexe.
-- S'il n'y en a pas encore, elle naît au moment où une annexe supprimée
-- doit y verser ses agents.
--
-- 1. supprimer_annexe_vers_tous(annexe) : l'annexe part seule, ses
--    fiches (en poste, sorties, archivées) passent dans « Tous » du même
--    site, par la fonction existante supprimer_site. « Tous » elle-même
--    ne se supprime qu'avec son site.
-- 2. supprimer_site_principal_et_annexes(site, cible) : le site principal
--    part AVEC ses annexes, dans un seul lot de la corbeille (30 jours,
--    restaurables ensemble). S'il porte encore des fiches, on dit où les
--    déplacer, comme pour une annexe aujourd'hui.
--
-- Le pointage : aucune case n'est effacée ni changée dans ce qu'elle dit
-- (agent, jour, lettre, statut). Seul son site suit l'agent, exactement
-- comme supprimer_site le fait depuis toujours ; la paie ne lit pas ce
-- site pour calculer, elle reste identique au centime.
--
-- Annuler :
--   drop function public.supprimer_site_principal_et_annexes(uuid, uuid);
--   drop function public.supprimer_annexe_vers_tous(uuid);
--   drop function public.annexe_tous(uuid);
-- ═══════════════════════════════════════════════════════════════════


/* L'annexe « Tous » d'un site principal : celle qui porte son nom.
   Créée si elle manque. Usage interne. */
create or replace function public.annexe_tous(p_principal uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sp public.sites_principaux%rowtype;
  v_id uuid;
begin
  select * into v_sp from public.sites_principaux where id = p_principal;
  if v_sp.id is null then
    raise exception 'Site principal introuvable.';
  end if;

  select s.id into v_id from public.sites s
   where s.site_principal_id = p_principal
     and lower(trim(s.name)) = lower(trim(v_sp.name))
   limit 1;

  if v_id is null then
    insert into public.sites (company_id, name, pointage_actif, site_principal_id)
    values (v_sp.company_id, trim(v_sp.name), true, p_principal)
    returning id into v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.annexe_tous(uuid) from public, anon, authenticated;


/* Supprimer une annexe seule : ses agents passent dans « Tous ». */
create or replace function public.supprimer_annexe_vers_tous(p_site uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site public.sites%rowtype;
  v_nom_principal text;
  v_n integer;
begin
  perform public.exiger_section('sites');
  perform public.exiger_poste();
  perform public.exiger_role('admin');
  if not public.option_active('opt_annexe_tous') then
    raise exception 'L''option « Annexe Tous » est éteinte.';
  end if;

  select * into v_site from public.sites where id = p_site;
  if v_site.id is null then
    raise exception 'Annexe introuvable';
  end if;
  if v_site.site_principal_id is null then
    raise exception 'Cette annexe n''a pas de site principal : elle n''a pas de « Tous ».';
  end if;
  select name into v_nom_principal from public.sites_principaux where id = v_site.site_principal_id;
  if lower(trim(v_site.name)) = lower(trim(v_nom_principal)) then
    raise exception 'L''annexe « Tous » reste attachée au site : elle ne part qu''avec lui.';
  end if;

  select count(*) into v_n from public.employees where site_id = p_site;

  -- La fonction de toujours fait le reste : fiches, pointages et
  -- journées de remplacement suivent ; la corbeille garde l'annexe.
  perform public.supprimer_site(
    p_site,
    case when v_n > 0 then public.annexe_tous(v_site.site_principal_id) end);
  return v_n;
end;
$$;
revoke all on function public.supprimer_annexe_vers_tous(uuid) from public, anon;
grant execute on function public.supprimer_annexe_vers_tous(uuid) to authenticated;


/* Supprimer un site principal avec ses annexes, en un seul lot de la
   corbeille. Le site principal y entre le premier : à la restauration,
   il revient avant ses annexes, qui s'y rattachent. */
create or replace function public.supprimer_site_principal_et_annexes(
  p_id uuid,
  p_site_cible uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sp public.sites_principaux%rowtype;
  v_lot bigint := txid_current();
  v_fiches integer;
  v_annexe record;
  v_n integer := 0;
begin
  perform public.exiger_section('sites');
  perform public.exiger_poste();
  perform public.exiger_role('admin');
  if not public.option_active('opt_annexe_tous') then
    raise exception 'L''option « Annexe Tous » est éteinte.';
  end if;

  select * into v_sp from public.sites_principaux where id = p_id;
  if v_sp.id is null then
    raise exception 'Site principal introuvable';
  end if;
  if not public.peut_voir_societe(v_sp.company_id) then
    raise exception 'Cette société ne vous est pas ouverte.';
  end if;

  select count(*) into v_fiches
    from public.employees e join public.sites s on s.id = e.site_id
   where s.site_principal_id = p_id;
  if v_fiches > 0 then
    if p_site_cible is null then
      raise exception
        'Ce site porte encore % fiche(s) dans ses annexes. Choisissez où les déplacer — leurs pointages suivent.',
        v_fiches;
    end if;
    if exists (select 1 from public.sites where id = p_site_cible and site_principal_id = p_id) then
      raise exception 'La destination doit être une annexe d''un autre site.';
    end if;
  end if;

  insert into public.corbeille (lot, genre, libelle, company_id, table_nom, liaison,
                                objet_id, donnees, supprime_par)
  values (v_lot, 'site', v_sp.name, v_sp.company_id, 'public.sites_principaux', 'objet',
          v_sp.id, to_jsonb(v_sp), auth.uid());

  for v_annexe in
    select s.id, (select count(*) from public.employees e where e.site_id = s.id) as n
      from public.sites s where s.site_principal_id = p_id
  loop
    perform public.supprimer_site(v_annexe.id,
                                  case when v_annexe.n > 0 then p_site_cible end);
    v_n := v_n + 1;
  end loop;

  perform public.corbeille_photo('public.sites_principaux', 'site', v_sp.id, v_sp.company_id,
                                 v_sp.id, 0::smallint, v_lot, v_sp.name);
  delete from public.sites_principaux where id = p_id;
  return v_n;
end;
$$;
revoke all on function public.supprimer_site_principal_et_annexes(uuid, uuid) from public, anon;
grant execute on function public.supprimer_site_principal_et_annexes(uuid, uuid) to authenticated;
