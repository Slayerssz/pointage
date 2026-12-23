-- ═══════════════════════════════════════════════════════════════════
-- 143 — LES COMPTES CACHÉS (23 déc. 2026, BLOC 128)
--
-- Demande d'AYOUB (liste 2, point 5, et 17h30) : le propriétaire
-- (Omar) et les comptes développeurs n'apparaissent nulle part pour les
-- autres utilisateurs, administrateurs compris, même quand ils sont
-- connectés : liste des utilisateurs, connexions, postes, journal.
-- Seuls ces comptes eux-mêmes (propriétaire et développeurs) les voient.
--
-- On cache seulement l'affichage : rien n'est supprimé, les connexions
-- et le journal continuent d'être enregistrés.
-- Ni la paie ni le pointage ne changent.
--
-- Annuler :
--   drop policy journal_comptes_caches on public.journal;
--   drop policy postes_comptes_caches on public.postes_connexion;
--   et rejouer les fonctions d'avant (sauvegardées dans
--   sauvegardes.fonctions_20261223_comptes_caches sur la base réelle).
-- ═══════════════════════════════════════════════════════════════════

-- Tous les comptes cachés d'un coup, pour les listes longues (journal) :
-- écrit « not in (select public.comptes_caches()) », il n'est lu qu'une fois.
create or replace function public.comptes_caches()
returns setof uuid language sql stable security definer set search_path = public as $$
  select user_id from public.profiles where role::text in ('owner', 'dev');
$$;
revoke all on function public.comptes_caches() from public, anon;
grant execute on function public.comptes_caches() to authenticated;

-- Qui voit les comptes cachés : eux seuls.
create or replace function public.voit_comptes_caches()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.role_reel()::text, '') in ('owner', 'dev');
$$;

-- La fiche d'un profil (lecture directe de la table par un administrateur).
create or replace function public.profil_visible(p_role user_role)
returns boolean language sql stable security definer set search_path = public as $$
  select p_role::text not in ('owner', 'dev') or public.voit_comptes_caches();
$$;

-- La liste des utilisateurs (Utilisateurs, Permissions).
create or replace function public.admin_liste_utilisateurs()
returns table(user_id uuid, username text, full_name text, role text, actif boolean,
              supprimable boolean, nb_pointages bigint, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  perform public.exiger_role('admin');
  return query
    select p.user_id, p.username, p.full_name, p.role::text, p.actif,
           not exists (select 1 from public.pointages pt where pt.agent_id = p.user_id)
             and p.user_id <> auth.uid() as supprimable,
           (select count(*) from public.pointages pt where pt.agent_id = p.user_id) as nb_pointages,
           p.created_at
    from public.profiles p
    -- Le propriétaire et les développeurs ne figurent pas dans la liste
    -- des autres : seuls eux-mêmes savent que ces comptes existent.
    where p.role::text not in ('owner', 'dev')
       or public.voit_comptes_caches()
    order by p.actif desc, p.created_at desc;
end;
$$;

-- Les connexions.
create or replace function public.liste_connexions(p_jours integer default 30)
returns table(id bigint, user_id uuid, username text, nom_complet text, empreinte text,
              poste_nom text, ip text, navigateur text, ouverte_le timestamptz,
              derniere_activite timestamptz, plusieurs_postes boolean)
language sql stable security definer set search_path = public as $$
  with fenetre as (select now() - make_interval(days => greatest(coalesce(p_jours, 30), 1)) as depuis),
  comptage as (
    select c.user_id, count(distinct c.empreinte) as n
      from public.connexions c
     where c.ouverte_le >= (select depuis from fenetre) and c.empreinte is not null
     group by c.user_id
  )
  select c.id, c.user_id, c.username,
         coalesce(p.full_name, p.username),
         c.empreinte, po.nom, c.ip, c.navigateur,
         c.ouverte_le, c.derniere_activite,
         coalesce(cp.n, 0) > 1
    from public.connexions c
    left join public.profiles p on p.user_id = c.user_id
    left join public.postes_connexion po
           on po.empreinte = c.empreinte and po.user_id = c.user_id
    left join comptage cp on cp.user_id = c.user_id
   where c.ouverte_le >= (select depuis from fenetre)
     and coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
     -- LA RÈGLE DE VISIBILITÉ, appliquée au plus près de la donnée.
     and not public.connexion_masquee(c.user_id, c.empreinte)
     and ((select public.voit_comptes_caches()) or c.user_id not in (select public.comptes_caches()))
   order by c.ouverte_le desc
   limit 500;
$$;

-- Les postes des comptes.
create or replace function public.admin_postes(p_user uuid default null)
returns table(id uuid, user_id uuid, compte text, nom text, navigateur text, autorise boolean,
              premiere_fois timestamptz, derniere_fois timestamptz, connexions integer)
language sql stable security definer set search_path = public as $$
  select p.id, p.user_id, coalesce(pr.full_name, pr.username),
         p.nom, p.navigateur, p.autorise, p.premiere_fois, p.derniere_fois, p.connexions
    from public.postes_connexion p
    left join public.profiles pr on pr.user_id = p.user_id
   where coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
     and (p_user is null or p.user_id = p_user)
     and ((select public.voit_comptes_caches()) or p.user_id not in (select public.comptes_caches()))
   order by p.derniere_fois desc;
$$;

create or replace function public.comptes_plusieurs_postes(p_jours integer default 30)
returns table(user_id uuid, nom_complet text, postes integer, detail text)
language sql stable security definer set search_path = public as $$
  select pc.user_id,
         coalesce(p.full_name, p.username),
         count(*)::integer,
         string_agg(coalesce(pc.nom, left(pc.empreinte, 8)), ' · ' order by pc.derniere_fois desc)
    from public.postes_connexion pc
    left join public.profiles p on p.user_id = pc.user_id
   where pc.derniere_fois >= now() - make_interval(days => greatest(coalesce(p_jours, 30), 1))
     and coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
     and not public.connexion_masquee(pc.user_id, pc.empreinte)
     and ((select public.voit_comptes_caches()) or pc.user_id not in (select public.comptes_caches()))
   group by pc.user_id, p.full_name, p.username
  having count(*) > 1
   order by 3 desc;
$$;

-- Le journal : recherche des administrateurs.
create or replace function public.journal_rechercher(p_company uuid default null, p_agent text default null,
  p_site uuid default null, p_du date default null, p_au date default null, p_limite integer default 200)
returns table(id bigint, fait_le timestamptz, auteur text, action text, objet text, company_id uuid,
              resume text, lien text, details jsonb, agent text, site text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_agent text := nullif(trim(coalesce(p_agent, '')), '');
begin
  if not public.voit_le_journal() then
    raise exception 'Le journal n''est pas ouvert à votre compte.';
  end if;

  return query
    select j.id, j.fait_le, j.auteur, j.action, j.objet, j.company_id, j.resume, j.lien,
           j.details, e.nom_prenom::text, coalesce(se.name, sj.name)::text
      from public.journal j
      left join public.employees e
        on j.objet in ('employees', 'pointages', 'conges', 'contrats', 'lignes_paie',
                       'demandes_conge', 'demandes_avance')
       and e.id = j.objet_id
      left join public.sites se on se.id = e.site_id
      left join public.sites sj on j.objet = 'sites' and sj.id = j.objet_id
     where (p_company is null or j.company_id = p_company or j.company_id is null)
       and (p_du is null or j.fait_le >= (p_du::timestamp at time zone 'Africa/Casablanca'))
       and (p_au is null or j.fait_le < ((p_au + 1)::timestamp at time zone 'Africa/Casablanca'))
       and (p_site is null or e.site_id = p_site or sj.id = p_site)
       and (v_agent is null
            or e.nom_prenom ilike '%' || v_agent || '%'
            or coalesce(e.cin, '') ilike '%' || v_agent || '%'
            or j.resume ilike '%' || v_agent || '%')
       and ((select public.voit_comptes_caches()) or j.user_id is null or j.user_id not in (select public.comptes_caches()))
     order by j.fait_le desc
     limit least(greatest(coalesce(p_limite, 200), 1), 2000);
end;
$$;

-- Le journal et les postes lus directement : une règle de plus, qui
-- s'ajoute aux règles existantes (restrictive).
drop policy if exists journal_comptes_caches on public.journal;
create policy journal_comptes_caches on public.journal as restrictive for select to authenticated
  using ((select public.voit_comptes_caches()) or user_id is null or user_id not in (select public.comptes_caches()));

drop policy if exists postes_comptes_caches on public.postes_connexion;
create policy postes_comptes_caches on public.postes_connexion as restrictive for select to authenticated
  using (user_id = auth.uid() or (select public.voit_comptes_caches()) or user_id not in (select public.comptes_caches()));
