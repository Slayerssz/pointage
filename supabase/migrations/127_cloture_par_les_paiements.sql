-- ============================================================
-- BLOC 112 — UN MOIS NE SE CLÔTURE QU'APRÈS LA VALIDATION DES PAIEMENTS
-- À exécuter APRÈS le BLOC 111. Rien n'est supprimé : aucune table,
-- colonne, contrainte, fonction ni déclencheur n'est retiré.
--
-- Demande d'AYOUB (20 décembre 2026, 23:59) : à partir de DÉCEMBRE
-- 2026, la validation de paiement devient l'étape obligatoire qui
-- clôture le mois.
--
--   1. Les utilisateurs cochent qui a été payé, puis DEMANDENT la
--      validation des paiements. Ils ne la valident plus eux-mêmes.
--   2. Un administrateur vérifie et VALIDE — même s'il reste des
--      agents non cochés, ou aucun de coché : c'est lui qui juge.
--      Il peut aussi refuser : les coches se rouvrent.
--   3. Le mois n'est CLÔTURÉ que lorsque sa paie est validée ET ses
--      paiements validés. Tant que ce n'est pas le cas, le mois
--      suivant ne peut pas se clôturer.
--
-- Les mois d'AVANT décembre gardent leur règle d'avant : rien ne
-- change pour septembre, octobre ou novembre, ni pour un mois déjà
-- validé. Aucun montant, aucun pointage n'est touché.
--
-- Chaque geste (coche, demande, validation, refus) va au journal.
-- ============================================================

-- ── 1. Ce qui commence en décembre 2026 ─────────────────────────────
create or replace function public.cloture_par_paiements(p_annee int, p_mois int)
returns boolean
language sql
immutable
as $$
  select make_date(p_annee, p_mois, 1) >= date '2026-12-01';
$$;

-- ── 2. La demande : qui l'a faite, quand, et le motif d'un refus ─────
-- Une demande en cours, c'est « en_cours » avec une date de demande.
-- Les états existants ne changent pas.
alter table public.validations_paiement
  add column if not exists demandee_par uuid references public.profiles(user_id) on delete set null,
  add column if not exists demandee_le timestamptz,
  add column if not exists motif_refus text;

-- L'état tel qu'on le montre : « demandee » quand une demande attend.
create or replace function public.statut_paiements(p_statut text, p_demandee_le timestamptz)
returns text
language sql
immutable
as $$
  select case when coalesce(p_statut, 'en_cours') = 'en_cours' and p_demandee_le is not null
              then 'demandee' else coalesce(p_statut, 'en_cours') end;
$$;

-- ── 3. Le mois est-il clôturé ? ──────────────────────────────────────
-- Avant décembre : la paie validée suffit (règle d'avant).
-- À partir de décembre : paie validée ET paiements validés.
create or replace function public.mois_cloture(p_periode uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select pp.statut = 'paie_validee'
           and (not public.cloture_par_paiements(pp.annee, pp.mois)
                or coalesce(v.statut, '') = 'validee')
      from public.periodes_paie pp
      left join public.validations_paiement v on v.periode_id = pp.id
     where pp.id = p_periode), false);
$$;

revoke all on function public.mois_cloture(uuid) from public;
grant execute on function public.mois_cloture(uuid) to authenticated;

-- Le mois d'avant doit être clôturé pour clôturer celui-ci. Seulement
-- quand le mois d'avant suit lui-même la nouvelle règle (donc à partir
-- de janvier 2027) : novembre ne bloque jamais décembre. Une société
-- qui n'a pas de paie le mois d'avant n'est pas bloquée.
create or replace function public.exiger_mois_precedent_cloture(
  p_company uuid, p_annee int, p_mois int
)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_prec date := (make_date(p_annee, p_mois, 1) - interval '1 month')::date;
  v_id uuid;
begin
  if not public.cloture_par_paiements(extract(year from v_prec)::int,
                                      extract(month from v_prec)::int) then
    return;
  end if;
  select id into v_id from public.periodes_paie
   where company_id = p_company
     and annee = extract(year from v_prec)::int
     and mois = extract(month from v_prec)::int;
  if v_id is null then
    return;
  end if;
  if not public.mois_cloture(v_id) then
    raise exception
      'Le mois de %/% n''est pas encore clôturé : validez d''abord ses paiements.',
      lpad(extract(month from v_prec)::text, 2, '0'), extract(year from v_prec)::int;
  end if;
end;
$$;

revoke all on function public.exiger_mois_precedent_cloture(uuid, int, int) from public;

-- ── 4. Quand la liste des paiements s'ouvre-t-elle ? ─────────────────
-- (Deux validations : à partir de décembre comme avant, la liste
-- s'ouvre une fois la paie validée par l'administrateur (les états
-- s'impriment alors). Sa seconde validation, celle des paiements,
-- clôture le mois.)
create or replace function public.paie_prete_pour_paiements(p_periode uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case
             when not public.cloture_par_paiements(pp.annee, pp.mois)
               then pp.statut = 'paie_validee'
             else pp.statut in ('paie_validee')
           end
      from public.periodes_paie pp where pp.id = p_periode), false);
$$;

revoke all on function public.paie_prete_pour_paiements(uuid) from public;
grant execute on function public.paie_prete_pour_paiements(uuid) to authenticated;

-- ── 5. Cocher : plus rien ne bouge pendant que l'administrateur examine
create or replace function public.cocher_paiement(
  p_periode uuid,
  p_employee uuid,
  p_paye boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pp public.periodes_paie%rowtype;
  v_statut text;
begin
  perform public.exiger_role('validator', 'rh', 'paie', 'admin', 'owner', 'dev');

  select * into v_pp from public.periodes_paie where id = p_periode;
  if v_pp.id is null then
    raise exception 'Période introuvable.';
  end if;
  if not public.peut_voir_societe(v_pp.company_id) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  select public.statut_paiements(statut, demandee_le) into v_statut
    from public.validations_paiement where periode_id = p_periode;
  if v_statut = 'validee' then
    raise exception 'Cette vérification est validée : demandez sa réouverture pour la corriger.';
  end if;
  if v_statut = 'demandee' then
    raise exception 'La validation des paiements est demandée : l''administrateur l''examine. Retirez la demande pour corriger une coche.';
  end if;

  if public.cloture_par_paiements(v_pp.annee, v_pp.mois)
     and not public.paie_prete_pour_paiements(p_periode) then
    raise exception 'La clôture de ce mois n''est pas encore demandée : les paiements se cochent après.';
  end if;

  if not exists (select 1 from public.lignes_paie
                  where periode_id = p_periode and employee_id = p_employee) then
    raise exception 'Cet agent ne figure pas dans la paie de ce mois.';
  end if;

  insert into public.paiements_agents (periode_id, employee_id, paye, coche_par, coche_le)
  values (p_periode, p_employee, coalesce(p_paye, false), auth.uid(), now())
  on conflict (periode_id, employee_id) do update
    set paye = excluded.paye, coche_par = excluded.coche_par, coche_le = excluded.coche_le;
end;
$$;

-- ── 6. Valider : l'utilisateur DEMANDE, l'administrateur VALIDE ──────
-- Même nom qu'avant : l'écran appelle la même fonction, qui tranche
-- selon le rôle (comme « demander_validation_paie »).
create or replace function public.valider_paiements(p_periode uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pp public.periodes_paie%rowtype;
  v_statut text;
  v_admin boolean := coalesce(public.current_user_role()::text, '')
                       in ('admin', 'owner', 'dev');
begin
  perform public.exiger_role('validator', 'rh', 'paie', 'admin', 'owner', 'dev');

  select * into v_pp from public.periodes_paie where id = p_periode for update;
  if v_pp.id is null then
    raise exception 'Période introuvable.';
  end if;
  if not public.peut_voir_societe(v_pp.company_id) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  select public.statut_paiements(statut, demandee_le) into v_statut
    from public.validations_paiement where periode_id = p_periode for update;
  if v_statut = 'validee' then
    raise exception 'Cette vérification est déjà validée.';
  end if;
  if v_statut = 'reouverture_demandee' then
    raise exception 'Une réouverture est demandée : l''administrateur doit d''abord y répondre.';
  end if;

  -- AVANT DÉCEMBRE 2026 : la règle d'avant, à l'identique.
  if not public.cloture_par_paiements(v_pp.annee, v_pp.mois) then
    if v_pp.statut <> 'paie_validee' then
      raise exception
        'La paie de ce mois n''est pas encore validée : la vérification des paiements vient après.';
    end if;
    insert into public.validations_paiement (periode_id, statut, validee_par, validee_le)
    values (p_periode, 'validee', auth.uid(), now())
    on conflict (periode_id) do update
      set statut = 'validee', validee_par = auth.uid(), validee_le = now(),
          motif_reouverture = null;
    return 'validee';
  end if;

  if not public.paie_prete_pour_paiements(p_periode) then
    raise exception 'La paie de ce mois n''est pas encore validée par l''administrateur : la validation des paiements vient après.';
  end if;

  -- L'UTILISATEUR DEMANDE. Les coches se figent le temps de l'examen.
  if not v_admin then
    if v_statut = 'demandee' then
      raise exception 'La demande est déjà partie : l''administrateur doit répondre.';
    end if;
    insert into public.validations_paiement (periode_id, statut, demandee_par, demandee_le)
    values (p_periode, 'en_cours', auth.uid(), now())
    on conflict (periode_id) do update
      set statut = 'en_cours', demandee_par = auth.uid(), demandee_le = now(),
          motif_refus = null;
    return 'demandee';
  end if;

  -- L'ADMINISTRATEUR VALIDE, demandé ou non, coché ou non : c'est lui
  -- qui juge que l'étape est satisfaisante. Le mois est alors clôturé.

  insert into public.validations_paiement (periode_id, statut, validee_par, validee_le)
  values (p_periode, 'validee', auth.uid(), now())
  on conflict (periode_id) do update
    set statut = 'validee', validee_par = auth.uid(), validee_le = now(),
        motif_reouverture = null, motif_refus = null,
        demandee_par = null, demandee_le = null;
  return 'validee';
end;
$$;

-- ── 7. Retirer la demande (l'utilisateur) ou la refuser (l'admin) ────
create or replace function public.renvoyer_validation_paiements(
  p_periode uuid,
  p_motif text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_statut text;
  v_admin boolean := coalesce(public.current_user_role()::text, '')
                       in ('admin', 'owner', 'dev');
begin
  perform public.exiger_role('validator', 'rh', 'paie', 'admin', 'owner', 'dev');

  select company_id into v_company from public.periodes_paie where id = p_periode;
  if v_company is null then
    raise exception 'Période introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  select public.statut_paiements(statut, demandee_le) into v_statut
    from public.validations_paiement where periode_id = p_periode for update;
  if coalesce(v_statut, '') <> 'demandee' then
    raise exception 'Aucune demande de validation des paiements n''attend sur ce mois.';
  end if;

  update public.validations_paiement
     set statut = 'en_cours', demandee_par = null, demandee_le = null,
         motif_refus = case when v_admin then nullif(trim(coalesce(p_motif, '')), '') end
   where periode_id = p_periode;
  return case when v_admin then 'refusee' else 'retiree' end;
end;
$$;

revoke all on function public.renvoyer_validation_paiements(uuid, text) from public;
grant execute on function public.renvoyer_validation_paiements(uuid, text) to authenticated;

-- ── 8. L'état de l'étape, pour l'écran ───────────────────────────────
-- Une fonction nouvelle : « etat_validation_paiement » reste telle
-- quelle, celle-ci rend les mêmes colonnes et celles de la clôture.
create or replace function public.etat_cloture_paiements(p_periode uuid)
returns table (
  statut text,
  validee_par_nom text,
  validee_le timestamptz,
  motif_reouverture text,
  agents integer,
  payes integer,
  non_payes integer,
  total_paye numeric,
  total_non_paye numeric,
  mois_valide boolean,
  nouvelle_regle boolean,
  liste_ouverte boolean,
  statut_mois text,
  demandee_par_nom text,
  demandee_le timestamptz,
  motif_refus text,
  mois_cloture boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_pp public.periodes_paie%rowtype;
begin
  select * into v_pp from public.periodes_paie where id = p_periode;
  if v_pp.id is null then
    raise exception 'Période introuvable.';
  end if;
  if not public.peut_voir_societe(v_pp.company_id) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  return query
    select public.statut_paiements(v.statut, v.demandee_le),
           coalesce(p.full_name, p.username),
           v.validee_le,
           v.motif_reouverture,
           (select count(*)::int from public.lignes_paie where periode_id = p_periode),
           (select count(*)::int from public.paiements_agents
             where periode_id = p_periode and paye),
           (select count(*)::int from public.lignes_paie lp
             where lp.periode_id = p_periode
               and not exists (select 1 from public.paiements_agents pa
                                where pa.periode_id = lp.periode_id
                                  and pa.employee_id = lp.employee_id and pa.paye)),
           coalesce((select sum(lp.net_a_payer) from public.lignes_paie lp
                      join public.paiements_agents pa
                        on pa.periode_id = lp.periode_id and pa.employee_id = lp.employee_id
                     where lp.periode_id = p_periode and pa.paye), 0),
           coalesce((select sum(lp.net_a_payer) from public.lignes_paie lp
                     where lp.periode_id = p_periode
                       and not exists (select 1 from public.paiements_agents pa
                                        where pa.periode_id = lp.periode_id
                                          and pa.employee_id = lp.employee_id
                                          and pa.paye)), 0),
           v_pp.statut = 'paie_validee',
           public.cloture_par_paiements(v_pp.annee, v_pp.mois),
           public.paie_prete_pour_paiements(p_periode),
           v_pp.statut::text,
           coalesce(pd.full_name, pd.username),
           v.demandee_le,
           v.motif_refus,
           public.mois_cloture(p_periode)
      from (select 1) x
      left join public.validations_paiement v on v.periode_id = p_periode
      left join public.profiles p on p.user_id = v.validee_par
      left join public.profiles pd on pd.user_id = v.demandee_par;
end;
$$;

revoke all on function public.etat_cloture_paiements(uuid) from public;
grant execute on function public.etat_cloture_paiements(uuid) to authenticated;

-- ── 9. Un mois rouvert n'est plus clôturé ─────────────────────────────
-- Si la paie d'un mois (à partir de décembre) revient « ouvert », ses
-- montants peuvent changer : une validation des paiements, ou une
-- demande en cours, n'a plus de sens. Les coches, elles, restent.
create or replace function public.paiements_suivent_le_mois()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.statut = 'ouvert' and old.statut <> 'ouvert'
     and public.cloture_par_paiements(new.annee, new.mois) then
    update public.validations_paiement
       set statut = 'en_cours', demandee_par = null, demandee_le = null
     where periode_id = new.id and (statut = 'validee' or demandee_le is not null);
  end if;
  return new;
end;
$$;

create or replace trigger paiements_suivent_le_mois_trg
  after update of statut on public.periodes_paie
  for each row execute function public.paiements_suivent_le_mois();

-- ── 10. Le journal : chaque coche, chaque demande, chaque décision ───
create or replace function public.journaliser_paiements()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auteur text;
  v_pp public.periodes_paie%rowtype;
  v_nom text;
  v_resume text;
  v_action text;
  v_mois text;
  v_avant text;
  v_apres text;
begin
  if auth.uid() is null then
    return new;
  end if;
  select coalesce(full_name, username) into v_auteur
    from public.profiles where user_id = auth.uid();
  select * into v_pp from public.periodes_paie where id = new.periode_id;
  v_mois := to_char(make_date(v_pp.annee, v_pp.mois, 1), 'MM/YYYY');

  if tg_table_name = 'paiements_agents' then
    if tg_op = 'UPDATE' and old.paye = new.paye then
      return new;
    end if;
    select nom_prenom into v_nom from public.employees where id = new.employee_id;
    v_action := 'paiement';
    v_resume := case when new.paye then 'a coché ' else 'a décoché ' end
                || coalesce(v_nom, '?') || ' comme payé (' || v_mois || ')';
    insert into public.journal
      (user_id, auteur, action, objet, objet_id, company_id, resume, lien, details)
    values
      (auth.uid(), coalesce(v_auteur, 'inconnu'), v_action, 'paiements_agents',
       new.employee_id, v_pp.company_id, v_resume, 'paie?vue=paiements',
       jsonb_build_array(jsonb_build_object(
         'champ', 'paye',
         'avant', case when tg_op = 'UPDATE' then to_jsonb(old.paye) else 'null'::jsonb end,
         'apres', to_jsonb(new.paye))));
    return new;
  end if;

  -- validations_paiement
  v_avant := case when tg_op = 'UPDATE'
                  then public.statut_paiements(old.statut, old.demandee_le) end;
  v_apres := public.statut_paiements(new.statut, new.demandee_le);
  if v_avant is not distinct from v_apres then
    return new;
  end if;
  v_action := 'paiements';
  v_resume := case v_apres
    when 'demandee' then 'a demandé la validation des paiements de ' || v_mois
    when 'validee' then 'a validé les paiements de ' || v_mois
      || case when public.cloture_par_paiements(v_pp.annee, v_pp.mois)
              then ' : mois clôturé' else '' end
    when 'reouverture_demandee' then 'a demandé la réouverture des paiements de ' || v_mois
    else case v_avant
           when 'demandee' then
             case when coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
                  then 'a refusé la validation des paiements de ' || v_mois
                  else 'a retiré la demande de validation des paiements de ' || v_mois end
           when 'validee' then 'a rouvert les paiements de ' || v_mois
           else 'a remis en cours les paiements de ' || v_mois end
  end;
  insert into public.journal
    (user_id, auteur, action, objet, objet_id, company_id, resume, lien, details)
  values
    (auth.uid(), coalesce(v_auteur, 'inconnu'), v_action, 'validations_paiement',
     new.periode_id, v_pp.company_id, v_resume, 'paie?vue=paiements',
     jsonb_build_array(jsonb_build_object('champ', 'statut',
                                          'avant', to_jsonb(v_avant),
                                          'apres', to_jsonb(v_apres))));
  return new;
end;
$$;

create or replace trigger journal_paiements_agents
  after insert or update of paye on public.paiements_agents
  for each row execute function public.journaliser_paiements();

create or replace trigger journal_validations_paiement
  after insert or update of statut, demandee_le on public.validations_paiement
  for each row execute function public.journaliser_paiements();

-- ── 11. On ne clôture pas un mois tant que le précédent ne l'est pas ─
-- Le texte des deux fonctions est celui d'avant, avec une ligne de plus.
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

  -- BLOC 112 : le mois d'avant doit être clôturé (paiements validés).
  perform public.exiger_mois_precedent_cloture(v_p.company_id, v_p.annee, v_p.mois);

  -- L'ADMINISTRATEUR N'A PERSONNE À QUI DEMANDER : il valide la paie.
  -- À partir de décembre, le mois ne sera clôturé qu'avec ses paiements.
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

create or replace function public.valider_pointage_mois(p_company uuid, p_annee integer, p_mois integer)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_debut date := make_date(p_annee, p_mois, 1);
  v_fin date := (make_date(p_annee, p_mois, 1) + interval '1 month - 1 day')::date;
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
  v_periode uuid;
  v_statut public.periode_statut;
  v_par public.parametres_paie%rowtype;
begin
  perform public.exiger_section('pointage');
  perform public.exiger_poste();
  v_role := coalesce(public.current_user_role()::text, '');
  if v_role not in ('validator', 'admin') then
    raise exception 'Réservé aux validateurs et à l''administrateur';
  end if;
  if v_debut > v_today then
    raise exception 'Ce mois n''a pas encore commencé';
  end if;

  -- BLOC 112 : le mois d'avant doit être clôturé (paiements validés).
  perform public.exiger_mois_precedent_cloture(p_company, p_annee, p_mois);

  select * into v_par from public.parametres_paie where company_id = p_company;
  if v_par.company_id is null then
    insert into public.parametres_paie (company_id) values (p_company)
      on conflict (company_id) do nothing;
    select * into v_par from public.parametres_paie where company_id = p_company;
  end if;

  select id, statut into v_periode, v_statut
    from public.periodes_paie
    where company_id = p_company and annee = p_annee and mois = p_mois
    for update;

  if v_periode is not null and v_statut <> 'ouvert' then
    raise exception 'Ce mois est déjà clôturé (%)', v_statut;
  end if;

  -- Il ne doit plus rester de photos en attente
  if exists (
    select 1 from public.pointages
    where company_id = p_company and status = 'pending'
      and pointed_on between v_debut and v_fin
  ) then
    raise exception 'Il reste des pointages en attente de validation sur ce mois';
  end if;

  if v_periode is null then
    insert into public.periodes_paie
      (company_id, annee, mois, statut, jours_base, maladie_payee, conge_paye,
       pointage_valide_par, pointage_valide_le)
    values
      (p_company, p_annee, p_mois, 'pointage_valide', v_par.jours_base,
       v_par.maladie_payee, v_par.conge_paye, auth.uid(), now())
    returning id into v_periode;
  else
    update public.periodes_paie
      set statut = 'pointage_valide',
          jours_base = v_par.jours_base,
          maladie_payee = v_par.maladie_payee,
          conge_paye = v_par.conge_paye,
          pointage_valide_par = auth.uid(),
          pointage_valide_le = now()
      where id = v_periode;
  end if;

  perform public.generer_lignes_paie(v_periode);
  return v_periode;
end;
$$;
