-- ============================================================
-- BLOC 84 — « CETTE SOCIÉTÉ NE VOUS A PAS ÉTÉ CONFIÉE »
-- À exécuter après le BLOC 83. Une instruction à la fois.
--
-- LA CAUSE, trouvée en lisant les deux fonctions côte à côte : il y a
-- DEUX tables, et elles ne se parlaient pas.
--
--   `superviseur_societes` — ce que « confier un site » remplit.
--   `acces_societes`       — ce que `peut_voir_societe()` INTERROGE.
--
-- Confier un site à un superviseur écrivait donc dans une table que le
-- contrôle de visibilité ne regarde jamais. Tant que le compte n'avait
-- AUCUNE ligne dans `acces_societes`, la règle « aucune société
-- confiée = il voit tout » le sauvait et l'on ne voyait rien venir.
-- Mais l'écran de création de compte coche les sociétés : dès qu'un
-- superviseur en a une seule de cochée, il ne voit plus QUE celles-là
-- — et un site confié dans une autre société lui est refusé.
--
-- C'est pourquoi cela marchait ici et pas là, sans logique apparente :
-- tout dépendait des cases cochées le jour de la création du compte.
-- Eden Vert Service n'y est pour rien, et le changement de nom non
-- plus : rien dans ce chemin ne compare des noms de société.
-- ============================================================


-- ═══════════════ 1. CONFIER UN SITE DONNE ACCÈS À SA SOCIÉTÉ ═══════════════

create or replace function public.affecter_superviseur_societe(
  p_superviseur uuid, p_company uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  perform public.exiger_role('admin');

  select role::text into v_role from public.profiles where user_id = p_superviseur;
  if v_role is null then
    raise exception 'Compte introuvable.';
  end if;
  if v_role <> 'superviseur' then
    raise exception 'Ce compte n''est pas un superviseur.';
  end if;
  if not exists (select 1 from public.companies where id = p_company) then
    raise exception 'Société introuvable.';
  end if;

  insert into public.superviseur_societes (superviseur, company_id, affecte_par)
  values (p_superviseur, p_company, auth.uid())
  on conflict do nothing;

  -- ET L'ACCÈS QUI VA AVEC. C'est cette table-là que la visibilité
  -- interroge ; l'oublier, c'est confier un site qu'on ne pourra pas
  -- ouvrir. Les sociétés déjà cochées sont conservées : on AJOUTE,
  -- on ne redéfinit pas.
  insert into public.acces_societes (user_id, company_id, accorde_par)
  values (p_superviseur, p_company, auth.uid())
  on conflict (user_id, company_id) do nothing;
end;
$$;

revoke all on function public.affecter_superviseur_societe(uuid, uuid) from public;
grant execute on function public.affecter_superviseur_societe(uuid, uuid) to authenticated;


-- ═══════════════ 2. RÉPARER LES AFFECTATIONS DÉJÀ FAITES ═══════════════
--
-- Tout superviseur à qui l'on a confié un site dans une société dont
-- l'accès lui manque le reçoit maintenant. Sans cela, il faudrait
-- défaire et refaire chaque affectation à la main.

insert into public.acces_societes (user_id, company_id)
select distinct ss.superviseur, ss.company_id
  from public.superviseur_sites ss
  join public.profiles p on p.user_id = ss.superviseur
 where p.role::text = 'superviseur'
   and not exists (select 1 from public.acces_societes a
                    where a.user_id = ss.superviseur and a.company_id = ss.company_id)
on conflict (user_id, company_id) do nothing;

insert into public.acces_societes (user_id, company_id)
select distinct sc.superviseur, sc.company_id
  from public.superviseur_societes sc
  join public.profiles p on p.user_id = sc.superviseur
 where p.role::text = 'superviseur'
   and not exists (select 1 from public.acces_societes a
                    where a.user_id = sc.superviseur and a.company_id = sc.company_id)
on conflict (user_id, company_id) do nothing;


-- ═══════════════ 3. LE CONTRÔLE QUI DIT SI ÇA TIENT ═══════════════
--
-- À relire après coup : chaque ligne doit être à « oui ».

create or replace function public.controle_acces_superviseurs()
returns table (superviseur text, societe text, site_confie boolean, acces_societe boolean,
               verdict text)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(p.full_name, p.username),
         c.name,
         true,
         exists (select 1 from public.acces_societes a
                  where a.user_id = ss.superviseur and a.company_id = ss.company_id),
         case when exists (select 1 from public.acces_societes a
                            where a.user_id = ss.superviseur and a.company_id = ss.company_id)
              then 'oui' else '⚠ SITE CONFIÉ SANS ACCÈS À LA SOCIÉTÉ' end
    from (select distinct superviseur, company_id from public.superviseur_sites) ss
    join public.profiles p on p.user_id = ss.superviseur
    join public.companies c on c.id = ss.company_id
   order by 5 desc, 1, 2;
$$;

grant execute on function public.controle_acces_superviseurs() to authenticated;


select * from public.controle_acces_superviseurs();
