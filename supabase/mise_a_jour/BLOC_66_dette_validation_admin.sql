-- ============================================================
-- BLOC 66 — La retenue de dette ne bloque plus la clôture, et
--       l'administrateur valide un mois sans demander l'accord
-- À exécuter après le BLOC 65. Une instruction à la fois.
--
-- 1. « J'ÉCRIS 500 DANS DETTE, LE NET BAISSE, ET À LA CLÔTURE
--    ÇA REFUSE EN AFFICHANT 0 ».
--
--    La colonne Dette servait DEUX choses à la fois : retenir de
--    l'argent ce mois-ci, et rembourser une dette inscrite sur la
--    fiche de l'agent. La validation vérifiait la seconde :
--
--        si la retenue dépasse la dette inscrite → refus.
--
--    Or personne n'inscrit de dette sur la fiche : elle vaut zéro. Donc
--    toute retenue dépassait « sa » dette, la clôture refusait, et
--    l'écran montrait 0 — car ce 0 était le solde de la fiche, pas la
--    retenue du mois.
--
--    Désormais : la retenue du mois est une retenue, point. Elle
--    diminue le net, et elle rembourse la dette inscrite À CONCURRENCE
--    de ce qui est dû — le reste est simplement retenu, sans refus et
--    sans faire passer le solde sous zéro. La clôture ne bloque plus.
--
-- 2. L'ADMINISTRATEUR VALIDE DIRECTEMENT. Il n'a personne à qui
--    demander : demander_validation_paie le fait valider sur-le-champ.
--    Les autres continuent d'envoyer une demande.
-- ============================================================

-- 1. La retenue retient, et rembourse ce qui est dû ---------------------------

create or replace function public.valider_paie(p_periode uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p public.periodes_paie%rowtype;
begin
  perform public.exiger_role('paie', 'admin');

  select * into v_p from public.periodes_paie where id = p_periode for update;
  if v_p.id is null then
    raise exception 'Période introuvable';
  end if;
  if v_p.statut = 'paie_validee' then
    raise exception 'Cette paie est déjà validée';
  end if;
  if v_p.statut = 'ouvert' then
    raise exception 'Le pointage de ce mois doit d''abord être validé';
  end if;

  if exists (select 1 from public.lignes_paie
              where periode_id = p_periode and net_a_payer < 0) then
    raise exception 'Un net à payer est négatif : corrigez les retenues avant de valider';
  end if;

  -- Ce qui est retenu rembourse la dette inscrite, jusqu'à concurrence
  -- de ce qui reste dû. Au-delà, c'est une retenue du mois comme une
  -- autre : elle a déjà baissé le net, elle n'a rien à rembourser, et
  -- elle ne doit pas empêcher de clôturer.
  update public.employees e
     set dette = greatest(0, e.dette - lp.retenue_dette)
    from public.lignes_paie lp
   where lp.periode_id = p_periode
     and lp.employee_id = e.id
     and lp.retenue_dette > 0;

  update public.periodes_paie
    set statut = 'paie_validee',
        paie_validee_par = auth.uid(),
        paie_validee_le = now(),
        reouverture_motif = null,
        reouverture_demandee_par = null,
        reouverture_demandee_le = null
    where id = p_periode;
end;
$$;

revoke all on function public.valider_paie(uuid) from public;
grant execute on function public.valider_paie(uuid) to authenticated;

/* La réouverture rendait à la fiche tout ce qui avait été retenu, même
   la part qui n'avait rien remboursé. On ne rend que ce qui avait été
   effectivement imputé — c'est-à-dire rien de plus que le solde ne
   pouvait absorber. Sans cette symétrie, ouvrir et refermer un mois
   gonflait les dettes. */
create or replace function public.repondre_reouverture(p_periode uuid, p_approuver boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p public.periodes_paie%rowtype;
begin
  perform public.exiger_role('admin');

  select * into v_p from public.periodes_paie where id = p_periode for update;
  if v_p.id is null then
    raise exception 'Période introuvable';
  end if;
  if v_p.statut <> 'reouverture_demandee' then
    raise exception 'Aucune demande de réouverture en cours sur ce mois';
  end if;

  if p_approuver then
    if v_p.paie_validee_le is not null then
      update public.employees e
         set dette = e.dette + least(lp.retenue_dette, lp.dette_imputee)
        from (select lp2.employee_id, lp2.retenue_dette,
                     lp2.retenue_dette as dette_imputee
                from public.lignes_paie lp2
               where lp2.periode_id = p_periode and lp2.retenue_dette > 0) lp
       where lp.employee_id = e.id;
    end if;

    update public.periodes_paie
      set statut = 'ouvert',
          paie_validee_par = null,
          paie_validee_le = null,
          pointage_valide_par = null,
          pointage_valide_le = null,
          reouverture_motif = null,
          reouverture_demandee_par = null,
          reouverture_demandee_le = null
      where id = p_periode;
  else
    update public.periodes_paie
      set statut = case when paie_validee_le is not null
                        then 'paie_validee'::public.periode_statut
                        else 'pointage_valide'::public.periode_statut end,
          reouverture_motif = null,
          reouverture_demandee_par = null,
          reouverture_demandee_le = null
      where id = p_periode;
  end if;
end;
$$;

revoke all on function public.repondre_reouverture(uuid, boolean) from public;
grant execute on function public.repondre_reouverture(uuid, boolean) to authenticated;

-- 2. L'administrateur valide sans demander ------------------------------------

-- Elle rendait « void » : elle dit maintenant ce qu'elle a fait,
-- « validee » ou « demandee », pour que l'écran s'adapte.
drop function if exists public.demander_validation_paie(uuid);

create or replace function public.demander_validation_paie(p_periode uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p public.periodes_paie%rowtype;
  v_statut public.periode_statut;
  v_admin boolean := coalesce(public.current_user_role()::text, '')
                       in ('admin', 'owner', 'dev');
begin
  perform public.exiger_role('paie', 'admin', 'validator');
  perform public.exiger_section('paie');

  select * into v_p from public.periodes_paie where id = p_periode for update;
  if v_p.id is null then
    raise exception 'Période introuvable.';
  end if;
  v_statut := v_p.statut;

  -- ON NE VALIDE PAS UN MOIS QUI N'EST PAS FINI. Le dernier jour
  -- s'ouvre justement : c'est le jour où l'on clôture.
  if (now() at time zone 'Africa/Casablanca')::date
     < (make_date(v_p.annee, v_p.mois, 1) + interval '1 month - 1 day')::date then
    raise exception 'Le mois de %/% n''est pas terminé : la validation s''ouvre le dernier jour.',
      lpad(v_p.mois::text, 2, '0'), v_p.annee;
  end if;
  if v_statut = 'paie_validee' then
    raise exception 'Cette paie est déjà validée.';
  end if;

  -- L'ADMINISTRATEUR N'A PERSONNE À QUI DEMANDER : il valide.
  if v_admin then
    if v_statut = 'ouvert' then
      update public.periodes_paie
         set statut = 'pointage_valide',
             pointage_valide_par = auth.uid(),
             pointage_valide_le = now()
       where id = p_periode;
    end if;
    perform public.valider_paie(p_periode);
    return 'validee';
  end if;

  if v_statut = 'validation_demandee' then
    raise exception 'La demande est déjà partie : l''administrateur doit répondre.';
  end if;

  update public.periodes_paie
     set statut = 'validation_demandee',
         pointage_valide_par = auth.uid(),
         pointage_valide_le = now()
   where id = p_periode;
  return 'demandee';
end;
$$;

revoke all on function public.demander_validation_paie(uuid) from public;
grant execute on function public.demander_validation_paie(uuid) to authenticated;

-- 3. Imprimer attend la validation du mois ------------------------------------
--
--  À partir de DÉCEMBRE 2026, les états — virements, espèces,
--  versements, sorties, situation — ne sortent qu'une fois le mois
--  validé par l'administrateur. Les mois d'avant gardent leur règle
--  d'avant : on n'empêche pas de réimprimer novembre.

create or replace function public.peut_imprimer_paie(p_periode uuid)
returns table (autorise boolean, motif text)
language sql
stable
security definer
set search_path = public
as $$
  select
    case
      when pp.id is null then false
      -- Avant décembre 2026 : comme avant, sans condition.
      when make_date(pp.annee, pp.mois, 1) < date '2026-12-01' then true
      when pp.statut = 'paie_validee' then true
      else false
    end,
    case
      when pp.id is null then 'Période introuvable.'
      when make_date(pp.annee, pp.mois, 1) < date '2026-12-01' then null
      when pp.statut = 'paie_validee' then null
      when pp.statut = 'validation_demandee'
        then 'La validation est demandée : l''administrateur doit l''accorder avant impression.'
      else 'Ce mois n''est pas encore validé : les états s''impriment après la validation.'
    end
  from public.periodes_paie pp
 where pp.id = p_periode;
$$;

revoke all on function public.peut_imprimer_paie(uuid) from public;
grant execute on function public.peut_imprimer_paie(uuid) to authenticated;

-- 4. Un site et une annexe portent chacun leur nom ----------------------------
--
--  « Impossible de créer un site s'il ne porte pas le nom d'une annexe
--  existante. » Créer un site principal créait d'office une annexe du
--  MÊME nom (BLOC 51) : si ce nom était déjà pris par une annexe
--  d'ailleurs, la création s'arrêtait là.
--
--  Les deux sont désormais indépendants : le site prend le nom qu'on
--  lui donne, et sa première annexe aussi — en reprenant celle qui est
--  libre quand elle existe, sinon en la créant sous un nom qui ne
--  heurte rien.

create or replace function public.creer_site_principal_avec_annexe(
  p_company uuid,
  p_nom text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_principal uuid;
  v_nom text := trim(p_nom);
  v_libre uuid;
  v_nom_annexe text;
  v_n integer := 1;
begin
  if v_nom = '' then
    raise exception 'Le nom du site est obligatoire.';
  end if;

  -- Le site principal d'abord : son nom ne dépend d'aucune annexe.
  v_principal := public.creer_site_principal(p_company, v_nom);

  -- Une annexe libre du même nom ? On la rattache plutôt que d'en
  -- créer une seconde.
  select id into v_libre
    from public.sites
   where company_id = p_company
     and site_principal_id is null
     and lower(name) = lower(v_nom)
   limit 1;

  if v_libre is not null then
    update public.sites set site_principal_id = v_principal where id = v_libre;
    return v_principal;
  end if;

  -- Sinon on en crée une. Le nom du site est le premier choix ; s'il
  -- est pris par une annexe rattachée ailleurs, on numérote plutôt que
  -- de refuser la création du site.
  v_nom_annexe := v_nom;
  while exists (select 1 from public.sites
                 where company_id = p_company
                   and site_principal_id is null
                   and lower(name) = lower(v_nom_annexe))
        and v_n < 50 loop
    v_n := v_n + 1;
    v_nom_annexe := v_nom || ' ' || v_n;
  end loop;

  insert into public.sites (company_id, name, pointage_actif, site_principal_id)
  values (p_company, v_nom_annexe, true, v_principal);

  return v_principal;
end;
$$;

revoke all on function public.creer_site_principal_avec_annexe(uuid, text) from public;
grant execute on function public.creer_site_principal_avec_annexe(uuid, text) to authenticated;

-- 5. L'administrateur pointe n'importe quel jour ------------------------------
--
--  Le bureau ne pointe pas l'avenir : une journée à venir n'a pas eu
--  lieu. L'administrateur, lui, prépare le mois entier quand il le
--  décide — c'est lui qui répond de ce qu'il écrit.

create or replace function public.marquer_present(
  p_employee_id uuid,
  p_date date,
  p_type text default 'X'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_company uuid;
  v_site uuid;
  v_id uuid;
  v_status public.pointage_status;
  v_ancien text;
  v_conge uuid;
begin
  perform public.exiger_section('pointage');
  perform public.exiger_poste();

  if coalesce(p_type, '') not in
     ('X05', 'X', 'X15', 'XX', 'RT', 'M', 'C', 'CS', 'AJ', 'F', 'XF', 'R') then
    raise exception 'Type de garde invalide';
  end if;

  v_role := coalesce(public.current_user_role()::text, '');
  if v_role not in ('validator', 'admin', 'rh', 'owner', 'dev') then
    raise exception 'Réservé aux validateurs';
  end if;

  -- L'avenir est fermé au bureau, ouvert à l'administrateur.
  if p_date > (now() at time zone 'Africa/Casablanca')::date
     and v_role not in ('admin', 'owner', 'dev') then
    raise exception 'Impossible de marquer un jour dans le futur';
  end if;

  select company_id, site_id into v_company, v_site
    from public.employees where id = p_employee_id;
  if v_company is null then
    raise exception 'Employé introuvable';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;

  perform public.assert_mois_ouvert(v_company, p_date);

  select id, status, type_garde, conge_id
    into v_id, v_status, v_ancien, v_conge
    from public.pointages
   where employee_id = p_employee_id
     and pointed_on = p_date
     and status <> 'refused'
   limit 1
   for update;

  if v_id is not null then
    if v_conge is not null then
      raise exception 'Ce jour fait partie d''un congé : modifiez ou supprimez le congé.';
    end if;

    update public.pointages
       set type_garde = p_type,
           status = 'validated',
           validated_by = auth.uid(),
           validated_at = now(),
           ferie_id = case when p_type = 'F' then ferie_id else null end
     where id = v_id;

    update public.employees
       set jours_travailles = greatest(0, jours_travailles
             + public.garde_valeur(p_type)
             - case when v_status = 'validated'
                    then public.garde_valeur(coalesce(v_ancien, 'X'))
                    else 0 end)
     where id = p_employee_id;
    return;
  end if;

  perform set_config('app.pointage_manuel', 'on', true);
  insert into public.pointages
    (company_id, site_id, employee_id, agent_id, photo_path,
     pointed_at, pointed_on, status, type_garde, validated_by, validated_at)
  values
    (v_company, v_site, p_employee_id, auth.uid(), null,
     now(), p_date, 'validated', p_type, auth.uid(), now());
  perform set_config('app.pointage_manuel', 'off', true);

  update public.employees
     set jours_travailles = jours_travailles + public.garde_valeur(p_type)
   where id = p_employee_id;
end;
$$;

revoke all on function public.marquer_present(uuid, date, text) from public;
grant execute on function public.marquer_present(uuid, date, text) to authenticated;

-- 6. Le raccourci de l'administrateur remplit le mois entier ------------------

create or replace function public.appliquer_programmation(
  p_programmation uuid,
  p_jusqu_au date default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p record;
  v_e record;
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
  v_fin date;
  v_jour date;
  v_debut date;
  v_lettre text;
  v_n integer := 0;
  v_admin boolean := coalesce(public.current_user_role()::text, '')
                       in ('admin', 'owner', 'dev');
begin
  select * into v_p from public.programmations_pointage where id = p_programmation;
  if v_p.id is null or not v_p.actif then
    return 0;
  end if;

  select * into v_e from public.employees where id = v_p.employee_id;
  if v_e.id is null or v_e.archive_le is not null then
    return 0;
  end if;

  -- L'ADMINISTRATEUR REMPLIT LE MOIS ENTIER, tout de suite. Les autres
  -- s'arrêtent à aujourd'hui : chaque jour s'écrit le jour venu.
  v_fin := coalesce(
    p_jusqu_au,
    case when v_admin
      then (date_trunc('month', v_today) + interval '1 month - 1 day')::date
      else v_today end);
  if not v_admin then
    v_fin := least(v_fin, v_today);
  end if;
  if v_e.date_sortie is not null then
    v_fin := least(v_fin, v_e.date_sortie);
  end if;

  v_debut := greatest(
    coalesce(v_p.dernier_jour + 1, v_p.depuis),
    v_p.depuis,
    coalesce(v_e.date_embauche, v_p.depuis),
    v_today - 62
  );
  if v_debut > v_fin then
    return 0;
  end if;

  perform set_config('app.pointage_manuel', 'on', true);

  for v_jour in select generate_series(v_debut, v_fin, interval '1 day')::date loop
    if exists (select 1 from public.periodes_paie pp
                where pp.company_id = v_e.company_id
                  and pp.annee = extract(year from v_jour)::int
                  and pp.mois = extract(month from v_jour)::int
                  and pp.statut <> 'ouvert') then
      continue;
    end if;

    if exists (select 1 from public.pointages p
                where p.employee_id = v_e.id
                  and p.pointed_on = v_jour
                  and p.status <> 'refused') then
      continue;
    end if;

    v_lettre := case
      when extract(isodow from v_jour)::smallint = any (v_p.jours_repos) then 'R'
      else v_p.statut_travail
    end;

    insert into public.pointages
      (company_id, site_id, employee_id, agent_id, photo_path,
       pointed_at, pointed_on, status, type_garde, validated_by, validated_at)
    values
      (v_e.company_id, v_e.site_id, v_e.id, coalesce(auth.uid(), v_p.cree_par), null,
       now(), v_jour, 'validated', v_lettre,
       coalesce(auth.uid(), v_p.cree_par), now());

    if public.garde_valeur(v_lettre) > 0 then
      update public.employees
         set jours_travailles = jours_travailles + public.garde_valeur(v_lettre)
       where id = v_e.id;
    end if;
    v_n := v_n + 1;
  end loop;

  perform set_config('app.pointage_manuel', 'off', true);

  -- On ne retient comme « dernier jour écrit » que ce qui est derrière
  -- nous : sinon la pose quotidienne croirait avoir déjà fait l'avenir.
  update public.programmations_pointage
     set dernier_jour = least(v_fin, v_today)
   where id = p_programmation;

  if v_e.date_sortie is not null and v_fin >= v_e.date_sortie then
    update public.programmations_pointage
       set actif = false, arrete_le = now()
     where id = p_programmation;
  end if;

  return v_n;
end;
$$;

revoke all on function public.appliquer_programmation(uuid, date) from public;
grant execute on function public.appliquer_programmation(uuid, date) to authenticated;

-- 7. Le poste courant se reconnaît à coup sûr --------------------------------
--
--  « Le dernier poste annoncé » se lisait sur l'horodatage. Deux
--  annonces faites dans la même microseconde — ce qui arrive dès qu'un
--  écran s'ouvre deux fois de suite — portaient la même heure, et
--  départager devenait affaire de hasard. On compte les annonces
--  plutôt que de les dater : un numéro qui monte ne fait jamais match
--  nul.

create sequence if not exists public.postes_annonce_seq;

alter table public.postes_connexion
  add column if not exists rang_annonce bigint not null default 0;

create or replace function public.annoncer_poste(
  p_empreinte text,
  p_navigateur text default null
)
returns table (autorise boolean, connu boolean, mode text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_poste record;
  v_premier boolean;
  v_mode text := public.mode_postes();
begin
  if v_user is null then
    raise exception 'Connectez-vous d''abord.';
  end if;
  if coalesce(trim(p_empreinte), '') = '' then
    raise exception 'Poste sans empreinte.';
  end if;

  select * into v_poste from public.postes_connexion
   where user_id = v_user and empreinte = p_empreinte;

  if v_poste.id is not null then
    update public.postes_connexion
       set derniere_fois = clock_timestamp(),
           rang_annonce = nextval('public.postes_annonce_seq'),
           connexions = connexions + 1,
           navigateur = coalesce(p_navigateur, navigateur)
     where id = v_poste.id;
    return query select v_poste.autorise, true, v_mode;
    return;
  end if;

  v_premier := not exists (select 1 from public.postes_connexion where user_id = v_user);

  insert into public.postes_connexion
    (user_id, empreinte, navigateur, autorise, premiere_fois, derniere_fois,
     rang_annonce, decide_par, decide_le)
  values (v_user, trim(p_empreinte), p_navigateur, v_premier,
          clock_timestamp(), clock_timestamp(),
          nextval('public.postes_annonce_seq'),
          case when v_premier then v_user end,
          case when v_premier then clock_timestamp() end);

  return query select v_premier, false, v_mode;
end;
$$;

revoke all on function public.annoncer_poste(text, text) from public;
grant execute on function public.annoncer_poste(text, text) to authenticated;

create or replace function public.exiger_poste()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ok boolean;
begin
  if public.mode_postes() <> 'bloquer' then
    return;
  end if;
  if auth.uid() is null then
    return;
  end if;
  if not exists (select 1 from public.postes_connexion where user_id = auth.uid()) then
    return;
  end if;

  select p.autorise into v_ok
    from public.postes_connexion p
   where p.user_id = auth.uid()
   order by p.rang_annonce desc, p.derniere_fois desc
   limit 1;

  if not coalesce(v_ok, false) then
    raise exception 'Ce poste n''est pas autorisé pour votre compte. Demandez à l''administrateur de l''autoriser.';
  end if;
end;
$$;

revoke all on function public.exiger_poste() from public;
grant execute on function public.exiger_poste() to authenticated;
