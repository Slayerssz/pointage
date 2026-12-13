-- ============================================================
-- BLOC 77 — Affecter un superviseur, régler ses permissions,
--           et la file de vérification du bureau
-- À exécuter après le BLOC 76. Une instruction à la fois.
--
-- Le BLOC 76 a posé les tables et les règles. Celui-ci donne les gestes
-- qui les emploient : l'administrateur affecte, le bureau vérifie.
--
-- Toutes les écritures passent par ces fonctions, jamais par la table :
-- c'est ce qui rend les règles impossibles à contourner depuis un
-- téléphone, où le logiciel n'est qu'une page web qu'on peut ouvrir.
-- ============================================================

-- ═══════════ 1. AFFECTER, ET RETIRER ═══════════

create or replace function public.affecter_superviseur_societe(
  p_superviseur uuid,
  p_company uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin', 'owner', 'dev');
  if not exists (select 1 from public.profiles
                  where user_id = p_superviseur and role::text = 'superviseur') then
    raise exception 'Ce compte n''est pas un superviseur.';
  end if;

  -- Déjà affecté : on ne crée pas une seconde ligne vivante.
  if exists (select 1 from public.superviseur_societes
              where superviseur = p_superviseur and company_id = p_company
                and jusqu_au is null) then
    return;
  end if;

  insert into public.superviseur_societes (superviseur, company_id, affecte_par)
  values (p_superviseur, p_company, auth.uid());
end;
$$;

grant execute on function public.affecter_superviseur_societe(uuid, uuid) to authenticated;

/* Retirer : on FERME la ligne, on ne l'efface pas. Le mode d'un site se
   lit à une date, et effacer réécrirait le passé. */
create or replace function public.retirer_superviseur_societe(
  p_superviseur uuid,
  p_company uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin', 'owner', 'dev');
  update public.superviseur_societes
     set jusqu_au = (now() at time zone 'Africa/Casablanca')::date
   where superviseur = p_superviseur and company_id = p_company and jusqu_au is null;
  -- Ses sites de cette société se ferment avec elle : sans quoi il
  -- garderait la main sur des lieux d'une société qu'on lui retire.
  update public.superviseur_sites
     set jusqu_au = (now() at time zone 'Africa/Casablanca')::date
   where superviseur = p_superviseur and company_id = p_company and jusqu_au is null;
end;
$$;

grant execute on function public.retirer_superviseur_societe(uuid, uuid) to authenticated;

create or replace function public.affecter_superviseur_site(
  p_superviseur uuid,
  p_site uuid default null,
  p_site_principal uuid default null,
  p_depuis date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_id uuid;
begin
  perform public.exiger_role('admin', 'owner', 'dev');
  if (p_site is null) = (p_site_principal is null) then
    raise exception 'Choisissez un site principal OU une annexe, pas les deux.';
  end if;
  if not exists (select 1 from public.profiles
                  where user_id = p_superviseur and role::text = 'superviseur') then
    raise exception 'Ce compte n''est pas un superviseur.';
  end if;

  select coalesce(
    (select company_id from public.sites where id = p_site),
    (select company_id from public.sites_principaux where id = p_site_principal)
  ) into v_company;
  if v_company is null then
    raise exception 'Lieu introuvable.';
  end if;

  -- La société doit lui être confiée d'abord : on la lui donne au
  -- besoin, plutôt que de refuser pour un oubli d'ordre.
  perform public.affecter_superviseur_societe(p_superviseur, v_company);

  if exists (select 1 from public.superviseur_sites
              where superviseur = p_superviseur and jusqu_au is null
                and site_id is not distinct from p_site
                and site_principal_id is not distinct from p_site_principal) then
    return null;
  end if;

  insert into public.superviseur_sites
    (superviseur, company_id, site_id, site_principal_id, depuis, affecte_par)
  values (p_superviseur, v_company, p_site, p_site_principal,
          coalesce(p_depuis, (now() at time zone 'Africa/Casablanca')::date), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function public.affecter_superviseur_site(uuid, uuid, uuid, date)
  to authenticated;

create or replace function public.retirer_superviseur_site(p_affectation uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin', 'owner', 'dev');
  update public.superviseur_sites
     set jusqu_au = (now() at time zone 'Africa/Casablanca')::date
   where id = p_affectation and jusqu_au is null;
  if not found then
    raise exception 'Affectation introuvable, ou déjà close.';
  end if;
end;
$$;

grant execute on function public.retirer_superviseur_site(uuid) to authenticated;

/* Reprendre les sites de l'un pour les donner à l'autre : le geste du
   jour où un superviseur s'en va. */
create or replace function public.remplacer_superviseur(
  p_ancien uuid,
  p_nouveau uuid,
  p_depuis date default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a record;
  v_n integer := 0;
  v_jour date := coalesce(p_depuis, (now() at time zone 'Africa/Casablanca')::date);
begin
  perform public.exiger_role('admin', 'owner', 'dev');
  for v_a in
    select * from public.superviseur_sites
     where superviseur = p_ancien and jusqu_au is null
  loop
    update public.superviseur_sites set jusqu_au = v_jour where id = v_a.id;
    perform public.affecter_superviseur_site(
      p_nouveau, v_a.site_id, v_a.site_principal_id, v_jour);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

grant execute on function public.remplacer_superviseur(uuid, uuid, date) to authenticated;

-- ═══════════ 2. LES PERMISSIONS, RÉGLÉES PAR L'ADMINISTRATEUR ═══════════

create or replace function public.regler_permission_superviseur(
  p_permission text,
  p_valeur text,                    -- 'oui' | 'non' | 'herite'
  p_superviseur uuid default null   -- nul = le défaut, pour tous
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin', 'owner', 'dev');
  if not exists (select 1 from public.superviseur_permissions_connues()
                  where permission = p_permission) then
    raise exception 'Permission inconnue : %.', p_permission;
  end if;

  -- « Hérite » : on efface la ligne, et la règle du dessus reprend.
  if p_valeur = 'herite' then
    delete from public.superviseur_permissions
     where permission = p_permission
       and superviseur is not distinct from p_superviseur;
    return;
  end if;
  if p_valeur not in ('oui', 'non') then
    raise exception 'Valeur attendue : oui, non ou herite.';
  end if;

  update public.superviseur_permissions
     set valeur = (p_valeur = 'oui'), maj_par = auth.uid(), maj_le = now()
   where permission = p_permission and superviseur is not distinct from p_superviseur;
  if not found then
    insert into public.superviseur_permissions (superviseur, permission, valeur, maj_par)
    values (p_superviseur, p_permission, p_valeur = 'oui', auth.uid());
  end if;
end;
$$;

grant execute on function public.regler_permission_superviseur(text, text, uuid)
  to authenticated;

/* Le tableau que l'écran affiche : chaque permission, le défaut, le
   réglage global, celui du compte, et ce qui s'applique au bout. */
create or replace function public.permissions_superviseur(p_superviseur uuid default null)
returns table (
  permission text,
  libelle text,
  defaut boolean,
  global text,
  propre text,
  effective boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select c.permission, c.libelle, c.defaut,
         case when g.valeur is null then 'herite'
              when g.valeur then 'oui' else 'non' end,
         case when p_superviseur is null then 'herite'
              when s.valeur is null then 'herite'
              when s.valeur then 'oui' else 'non' end,
         coalesce(s.valeur, g.valeur, c.defaut)
    from public.superviseur_permissions_connues() c
    left join public.superviseur_permissions g
           on g.permission = c.permission and g.superviseur is null
    left join public.superviseur_permissions s
           on s.permission = c.permission and s.superviseur = p_superviseur
   order by c.permission;
$$;

grant execute on function public.permissions_superviseur(uuid) to authenticated;

/* Les superviseurs, et ce qu'on leur a confié. */
create or replace function public.liste_superviseurs()
returns table (
  superviseur uuid,
  username text,
  nom text,
  societes integer,
  sites integer,
  noms_societes text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.user_id, p.username, coalesce(p.full_name, p.username),
         (select count(*)::int from public.superviseur_societes sc
           where sc.superviseur = p.user_id and sc.jusqu_au is null),
         (select count(*)::int from public.superviseur_sites ss
           where ss.superviseur = p.user_id and ss.jusqu_au is null),
         (select string_agg(c.name, ' · ' order by c.name)
            from public.superviseur_societes sc
            join public.companies c on c.id = sc.company_id
           where sc.superviseur = p.user_id and sc.jusqu_au is null)
    from public.profiles p
   where p.role::text = 'superviseur'
   order by coalesce(p.full_name, p.username);
$$;

grant execute on function public.liste_superviseurs() to authenticated;

/* Ses affectations de lieux, pour les montrer et les retirer. */
create or replace function public.affectations_superviseur(p_superviseur uuid)
returns table (
  id uuid,
  company_id uuid,
  societe text,
  lieu text,
  porte text,
  depuis date
)
language sql
stable
security definer
set search_path = public
as $$
  select ss.id, ss.company_id, c.name,
         coalesce(sp.name, s.name),
         case when ss.site_principal_id is not null
              then 'site entier (annexes comprises)' else 'annexe' end,
         ss.depuis
    from public.superviseur_sites ss
    join public.companies c on c.id = ss.company_id
    left join public.sites s on s.id = ss.site_id
    left join public.sites_principaux sp on sp.id = ss.site_principal_id
   where ss.superviseur = p_superviseur and ss.jusqu_au is null
   order by c.name, coalesce(sp.name, s.name);
$$;

grant execute on function public.affectations_superviseur(uuid) to authenticated;

-- ═══════════ 3. LA FILE DE VÉRIFICATION DU BUREAU ═══════════
--
-- Ce que le Pointeur ouvre le matin : les fiches qui l'attendent. Et,
-- aussi important, celles qui MANQUENT — un site autonome dont personne
-- n'a rien soumis est un site dont la paie sera fausse si on l'oublie.
create or replace function public.fiches_a_verifier(
  p_company uuid,
  p_jour date default null,
  p_statut text default null
)
returns table (
  fiche_id uuid,
  site_id uuid,
  annexe text,
  site_principal text,
  jour date,
  statut text,
  superviseur_nom text,
  soumise_le timestamptz,
  verifiee_par_nom text,
  agents integer,
  pointes integer,
  absents integer,
  motif_retour text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.peut_voir_societe(p_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  return query
    select f.id, f.site_id, s.name, sp.name, f.jour, f.statut,
           coalesce(pr.full_name, pr.username),
           f.soumise_le,
           coalesce(pv.full_name, pv.username),
           (select count(*)::int from public.fiches_presence_lignes l
             where l.fiche_id = f.id),
           (select count(*)::int from public.fiches_presence_lignes l
             where l.fiche_id = f.id and l.type_garde is not null),
           (select count(*)::int from public.fiches_presence_lignes l
             where l.fiche_id = f.id and l.type_garde = 'A'),
           f.motif_retour
      from public.fiches_presence f
      join public.sites s on s.id = f.site_id
      left join public.sites_principaux sp on sp.id = s.site_principal_id
      left join public.profiles pr on pr.user_id = f.soumise_par
      left join public.profiles pv on pv.user_id = f.verifiee_par
     where f.company_id = p_company
       and (p_jour is null or f.jour = p_jour)
       and (p_statut is null or f.statut = p_statut)
     order by f.jour desc, sp.name nulls first, s.name;
end;
$$;

grant execute on function public.fiches_a_verifier(uuid, date, text) to authenticated;

/* LES FICHES MANQUANTES : les sites autonomes d'un jour qui n'ont rien.
   C'est la question qu'on ne pense pas à poser, et c'est elle qui coûte
   cher — un site oublié ne se voit nulle part ailleurs. */
create or replace function public.fiches_manquantes(p_company uuid, p_jour date)
returns table (
  site_id uuid,
  annexe text,
  site_principal text,
  superviseur_nom text,
  agents integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.peut_voir_societe(p_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  return query
    select s.id, s.name, sp.name,
           coalesce(pr.full_name, pr.username),
           (select count(*)::int from public.employees e
             where e.site_id = s.id and e.actif and e.archive_le is null)
      from public.sites s
      left join public.sites_principaux sp on sp.id = s.site_principal_id
      left join public.profiles pr on pr.user_id = public.site_autonome(s.id, p_jour)
     where s.company_id = p_company
       and public.site_autonome(s.id, p_jour) is not null
       and not exists (select 1 from public.fiches_presence f
                        where f.site_id = s.id and f.jour = p_jour
                          and f.statut in ('soumise', 'verifiee'))
     order by sp.name nulls first, s.name;
end;
$$;

grant execute on function public.fiches_manquantes(uuid, date) to authenticated;

/* Le détail d'une fiche, tel que le bureau le relit : ce que le
   superviseur a écrit, sa remarque, et ce qui a été corrigé. */
create or replace function public.fiche_detail(p_fiche uuid)
returns table (
  ligne_id uuid,
  employee_id uuid,
  nom_prenom text,
  matricule integer,
  type_garde text,
  type_garde_origine text,
  remarque text,
  motif_correction text,
  corrigee_par_nom text,
  remplace_par text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_company uuid;
begin
  select company_id into v_company from public.fiches_presence where id = p_fiche;
  if v_company is null then
    raise exception 'Fiche introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  return query
    select l.id, l.employee_id, e.nom_prenom, e.matricule,
           l.type_garde, l.type_garde_origine, l.remarque, l.motif_correction,
           coalesce(pc.full_name, pc.username),
           coalesce(er.nom_prenom, rr.nom_prenom)
      from public.fiches_presence_lignes l
      left join public.employees e on e.id = l.employee_id
      left join public.profiles pc on pc.user_id = l.corrigee_par
      left join public.employees er on er.id = l.remplace_par_employee
      left join public.remplacants rr on rr.id = l.remplace_par_remplacant
     where l.fiche_id = p_fiche
     order by e.nom_prenom;
end;
$$;

grant execute on function public.fiche_detail(uuid) to authenticated;

-- Vérification : les fonctions posées.
select p.proname
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('affecter_superviseur_societe', 'affecter_superviseur_site',
                     'retirer_superviseur_site', 'remplacer_superviseur',
                     'regler_permission_superviseur', 'permissions_superviseur',
                     'liste_superviseurs', 'affectations_superviseur',
                     'fiches_a_verifier', 'fiches_manquantes', 'fiche_detail')
 order by p.proname;

-- ═══════════ 4. « JUSQU'AU » EST LE PREMIER JOUR SANS LUI ═══════════
--
-- Le BLOC 76 comparait « jusqu_au >= le jour » : retirer un site
-- aujourd'hui l'y laissait responsable aujourd'hui encore, et le bureau
-- ne pouvait pas reprendre la main avant demain.
--
-- La borne est donc EXCLUSIVE : « jusqu_au » est le premier jour où le
-- site redevient traditionnel. Retirer aujourd'hui rend la main
-- aujourd'hui — et ne touche pas à hier, qui reste ce qu'il a été.
-- C'est aussi ce qui permet de reprendre les sites d'un superviseur
-- pour les donner à un autre le jour même, sans trou ni recouvrement.
create or replace function public.site_autonome(p_site uuid, p_jour date default null)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select ss.superviseur
    from public.superviseur_sites ss
    join public.sites s on s.id = p_site
   where (ss.site_id = s.id or ss.site_principal_id = s.site_principal_id)
     and ss.depuis <= coalesce(p_jour, (now() at time zone 'Africa/Casablanca')::date)
     and (ss.jusqu_au is null
          or ss.jusqu_au > coalesce(p_jour, (now() at time zone 'Africa/Casablanca')::date))
   -- L'annexe nommément affectée l'emporte sur le site entier.
   order by (ss.site_id is not null) desc, ss.depuis desc
   limit 1;
$$;

grant execute on function public.site_autonome(uuid, date) to authenticated;
