-- ============================================================
-- BLOC 78 — Ce que le superviseur DEMANDE, et que le bureau décide
--           Sorties, propositions de salaire, planning
-- À exécuter après le BLOC 77. Une instruction à la fois.
--
-- Le BLOC 76 a posé les tables ; celui-ci pose les gestes.
--
-- LE PRINCIPE, le même partout : le superviseur DEMANDE, il ne décide
-- pas. Rien de ce qu'il écrit ici ne touche au registre, à la paie ni
-- au contrat tant qu'une personne du bureau n'a pas tranché. Un refus
-- demande toujours un motif : on dit pourquoi, et le superviseur le
-- lit sur son téléphone.
-- ============================================================


-- ═══════════════ 1. DEMANDER LA SORTIE D'UN AGENT ═══════════════
--
-- Le remplaçant est obligatoire — la contrainte de la table le dit
-- déjà. C'est la question que le bureau pose toujours en premier, et
-- la poser au superviseur, qui est sur place, évite l'aller-retour.

create or replace function public.demander_sortie(
  p_employee uuid,
  p_date_sortie date,
  p_motif text default null,
  p_remplacant_employee uuid default null,
  p_remplacant_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_site uuid;
  v_id uuid;
  v_nom text;
begin
  perform public.exiger_superviseur_peut('demander_sortie');

  select e.company_id, e.site_id, e.nom_prenom
    into v_company, v_site, v_nom
    from public.employees e where e.id = p_employee;
  if v_company is null then
    raise exception 'Agent introuvable.';
  end if;

  -- On ne demande la sortie que d'un agent d'un site que l'on tient.
  if public.current_user_role() = 'superviseur'
     and public.site_autonome(v_site, p_date_sortie) is distinct from auth.uid() then
    raise exception 'Cet agent n''est pas sur un site qui vous est confié.';
  end if;

  if p_date_sortie is null then
    raise exception 'La date de sortie est obligatoire.';
  end if;
  if p_remplacant_employee is null and p_remplacant_id is null then
    raise exception 'Dites qui le remplace : un poste vide est un poste perdu.';
  end if;

  -- Deux demandes en attente pour le même agent ne veulent rien dire.
  if exists (select 1 from public.demandes_sortie d
              where d.employee_id = p_employee and d.statut = 'en_attente') then
    raise exception 'Une demande est déjà en attente pour %.', v_nom;
  end if;

  insert into public.demandes_sortie
    (company_id, employee_id, date_sortie, motif,
     remplacant_employee, remplacant_id, demande_par)
  values (v_company, p_employee, p_date_sortie, nullif(trim(p_motif), ''),
          p_remplacant_employee, p_remplacant_id, auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.demander_sortie(uuid, date, text, uuid, uuid) from public;
grant execute on function public.demander_sortie(uuid, date, text, uuid, uuid) to authenticated;


-- La file du bureau : ce qu'on lui demande, avec de quoi décider.
create or replace function public.demandes_sortie_en_attente(p_company uuid default null)
returns table (
  id uuid, company_id uuid, employee_id uuid, agent text, site text,
  date_sortie date, motif text, remplacant text, remplacant_genre text,
  statut text, demande_par text, demande_le timestamptz,
  motif_decision text, decide_le timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.company_id, d.employee_id,
         e.nom_prenom,
         coalesce(s.name, '(sans site)'),
         d.date_sortie, d.motif,
         coalesce(re.nom_prenom, r.nom_prenom, '—'),
         case when d.remplacant_employee is not null then 'agent'
              when d.remplacant_id is not null then 'remplaçant'
              else '—' end,
         d.statut,
         coalesce(p.full_name, p.username, '—'),
         d.demande_le, d.motif_decision, d.decide_le
    from public.demandes_sortie d
    join public.employees e on e.id = d.employee_id
    left join public.sites s on s.id = e.site_id
    left join public.employees re on re.id = d.remplacant_employee
    left join public.remplacants r on r.id = d.remplacant_id
    left join public.profiles p on p.user_id = d.demande_par
   where (p_company is null or d.company_id = p_company)
     and public.peut_voir_societe(d.company_id)
   order by (d.statut = 'en_attente') desc, d.date_sortie desc, d.demande_le desc;
$$;

grant execute on function public.demandes_sortie_en_attente(uuid) to authenticated;


-- Ce que le superviseur voit de ses propres demandes, sur son téléphone.
create or replace function public.mes_demandes_sortie()
returns table (
  id uuid, agent text, site text, date_sortie date, statut text,
  motif text, motif_decision text, demande_le timestamptz, decide_le timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, e.nom_prenom, coalesce(s.name, '(sans site)'),
         d.date_sortie, d.statut, d.motif, d.motif_decision,
         d.demande_le, d.decide_le
    from public.demandes_sortie d
    join public.employees e on e.id = d.employee_id
    left join public.sites s on s.id = e.site_id
   where d.demande_par = auth.uid()
   order by d.demande_le desc
   limit 50;
$$;

grant execute on function public.mes_demandes_sortie() to authenticated;


-- LE BUREAU CONFIRME. C'est ici que la demande devient une vraie
-- sortie : on appelle `enregistrer_sortie`, celle que le bureau emploie
-- déjà depuis l'écran Sortie, avec le solde de tout compte qu'il saisit.
-- Le superviseur ne touche jamais à l'argent.
create or replace function public.confirmer_demande_sortie(
  p_demande uuid,
  p_montant numeric,
  p_mode text,
  p_motif text default null,
  p_champs jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.demandes_sortie%rowtype;
  v_sortie uuid;
begin
  perform public.exiger_role('admin', 'validator');

  select * into d from public.demandes_sortie where id = p_demande;
  if d.id is null then
    raise exception 'Demande introuvable.';
  end if;
  if d.statut <> 'en_attente' then
    raise exception 'Cette demande a déjà été tranchée.';
  end if;
  if not public.peut_voir_societe(d.company_id) then
    raise exception 'Cette demande ne relève pas de vos sociétés.';
  end if;

  v_sortie := public.enregistrer_sortie(
    d.employee_id, d.date_sortie, p_montant, p_mode,
    coalesce(nullif(trim(p_motif), ''), d.motif), p_champs);

  -- Le remplaçant que le superviseur avait nommé prend le poste.
  if d.remplacant_id is not null then
    begin
      perform public.poser_remplacement(
        d.remplacant_id, d.employee_id, d.date_sortie,
        'Remplace ' || (select nom_prenom from public.employees where id = d.employee_id));
    exception when others then
      -- Le remplacement n'est pas la sortie : s'il échoue, la sortie
      -- reste faite, et le bureau le posera à la main. Mieux vaut cela
      -- qu'une sortie annulée pour un détail de remplacement.
      null;
    end;
  end if;

  update public.demandes_sortie
     set statut = 'confirmee', decide_par = auth.uid(), decide_le = now(),
         motif_decision = nullif(trim(p_motif), '')
   where id = p_demande;

  return v_sortie;
end;
$$;

revoke all on function public.confirmer_demande_sortie(uuid, numeric, text, text, jsonb) from public;
grant execute on function public.confirmer_demande_sortie(uuid, numeric, text, text, jsonb) to authenticated;


create or replace function public.refuser_demande_sortie(p_demande uuid, p_motif text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_statut text;
begin
  perform public.exiger_role('admin', 'validator');

  if coalesce(trim(p_motif), '') = '' then
    raise exception 'Dites pourquoi : le superviseur le lira.';
  end if;

  select company_id, statut into v_company, v_statut
    from public.demandes_sortie where id = p_demande;
  if v_company is null then
    raise exception 'Demande introuvable.';
  end if;
  if v_statut <> 'en_attente' then
    raise exception 'Cette demande a déjà été tranchée.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette demande ne relève pas de vos sociétés.';
  end if;

  update public.demandes_sortie
     set statut = 'refusee', decide_par = auth.uid(), decide_le = now(),
         motif_decision = trim(p_motif)
   where id = p_demande;
end;
$$;

revoke all on function public.refuser_demande_sortie(uuid, text) from public;
grant execute on function public.refuser_demande_sortie(uuid, text) to authenticated;


-- ═══════════════ 2. PROPOSER UN SALAIRE ═══════════════
--
-- Le superviseur voit l'homme travailler ; le bureau tient les
-- chiffres. Il propose, le bureau applique — et ce que le bureau
-- approuve s'inscrit sur la fiche de l'agent, exactement là où il
-- l'aurait écrit à la main. La paie du mois se recalcule depuis cette
-- fiche, comme toujours : rien de neuf dans son mécanisme.

create or replace function public.proposer_salaire(
  p_montant numeric,
  p_employee uuid default null,
  p_remplacant uuid default null,
  p_motif text default null,
  p_du date default null,
  p_site uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_site uuid;
  v_id uuid;
begin
  perform public.exiger_superviseur_peut('proposer_salaire');

  if (p_employee is null) = (p_remplacant is null) then
    raise exception 'Proposez pour un agent OU pour un remplaçant, pas les deux.';
  end if;
  if coalesce(p_montant, -1) < 0 then
    raise exception 'Le montant ne peut pas être négatif.';
  end if;

  if p_employee is not null then
    select e.company_id, e.site_id into v_company, v_site
      from public.employees e where e.id = p_employee;
    if v_company is null then
      raise exception 'Agent introuvable.';
    end if;
    if public.current_user_role() = 'superviseur'
       and public.site_autonome(v_site, coalesce(p_du, current_date)) is distinct from auth.uid() then
      raise exception 'Cet agent n''est pas sur un site qui vous est confié.';
    end if;
  else
    -- UN REMPLAÇANT N'APPARTIENT À AUCUNE SOCIÉTÉ : le vivier est
    -- commun aux dix-huit. La proposition doit donc dire à quel site
    -- elle se rapporte, sans quoi on ne saurait pas qui la tranche.
    if not exists (select 1 from public.remplacants where id = p_remplacant) then
      raise exception 'Remplaçant introuvable.';
    end if;
    if p_site is null then
      raise exception 'Dites pour quel site : un remplaçant sert toutes les sociétés.';
    end if;
    select s.company_id into v_company from public.sites s where s.id = p_site;
    if v_company is null then
      raise exception 'Site introuvable.';
    end if;
    v_site := p_site;
    if public.current_user_role() = 'superviseur'
       and public.site_autonome(p_site, coalesce(p_du, current_date)) is distinct from auth.uid() then
      raise exception 'Ce site ne vous est pas confié.';
    end if;
  end if;

  insert into public.propositions_salaire
    (company_id, employee_id, remplacant_id, site_id, du, montant, motif, propose_par)
  values (v_company, p_employee, p_remplacant, v_site, p_du,
          p_montant, nullif(trim(p_motif), ''), auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.proposer_salaire(numeric, uuid, uuid, text, date, uuid) from public;
grant execute on function public.proposer_salaire(numeric, uuid, uuid, text, date, uuid) to authenticated;


create or replace function public.propositions_salaire_liste(p_company uuid default null)
returns table (
  id uuid, company_id uuid, qui text, genre text, site text,
  montant numeric, salaire_actuel numeric, du date, motif text, statut text,
  propose_par text, propose_le timestamptz,
  motif_decision text, decide_le timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select ps.id, ps.company_id,
         coalesce(e.nom_prenom, r.nom_prenom, '—'),
         case when ps.employee_id is not null then 'agent' else 'remplaçant' end,
         coalesce(s.name, '(sans site)'),
         ps.montant,
         coalesce(e.salaire, r.tarif_journalier),
         ps.du, ps.motif, ps.statut,
         coalesce(p.full_name, p.username, '—'),
         ps.propose_le, ps.motif_decision, ps.decide_le
    from public.propositions_salaire ps
    left join public.employees e on e.id = ps.employee_id
    left join public.remplacants r on r.id = ps.remplacant_id
    left join public.sites s on s.id = ps.site_id
    left join public.profiles p on p.user_id = ps.propose_par
   where (p_company is null or ps.company_id = p_company)
     and public.peut_voir_societe(ps.company_id)
   order by (ps.statut = 'en_attente') desc, ps.propose_le desc;
$$;

grant execute on function public.propositions_salaire_liste(uuid) to authenticated;


create or replace function public.mes_propositions_salaire()
returns table (
  id uuid, qui text, montant numeric, du date, statut text,
  motif text, motif_decision text, propose_le timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select ps.id, coalesce(e.nom_prenom, r.nom_prenom, '—'),
         ps.montant, ps.du, ps.statut, ps.motif, ps.motif_decision, ps.propose_le
    from public.propositions_salaire ps
    left join public.employees e on e.id = ps.employee_id
    left join public.remplacants r on r.id = ps.remplacant_id
   where ps.propose_par = auth.uid()
   order by ps.propose_le desc
   limit 50;
$$;

grant execute on function public.mes_propositions_salaire() to authenticated;


create or replace function public.decider_proposition_salaire(
  p_proposition uuid,
  p_decision text,
  p_motif text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ps public.propositions_salaire%rowtype;
begin
  perform public.exiger_role('admin', 'rh', 'paie');

  if p_decision not in ('approuvee', 'refusee') then
    raise exception 'Décision inconnue : « % ».', p_decision;
  end if;
  if p_decision = 'refusee' and coalesce(trim(p_motif), '') = '' then
    raise exception 'Dites pourquoi : le superviseur le lira.';
  end if;

  select * into ps from public.propositions_salaire where id = p_proposition;
  if ps.id is null then
    raise exception 'Proposition introuvable.';
  end if;
  if ps.statut <> 'en_attente' then
    raise exception 'Cette proposition a déjà été tranchée.';
  end if;
  if not public.peut_voir_societe(ps.company_id) then
    raise exception 'Cette proposition ne relève pas de vos sociétés.';
  end if;

  -- APPROUVER, C'EST ÉCRIRE SUR LA FICHE. Le même champ que le bureau
  -- remplit à la main depuis l'écran des employés ; la paie du mois
  -- s'en sert comme elle s'en est toujours servie.
  if p_decision = 'approuvee' then
    if ps.employee_id is not null then
      update public.employees set salaire = ps.montant where id = ps.employee_id;
    else
      -- Le vivier étant commun, ce tarif vaut pour toutes les sociétés :
      -- c'est le seul qu'un remplaçant ait.
      update public.remplacants set tarif_journalier = ps.montant where id = ps.remplacant_id;
    end if;
  end if;

  update public.propositions_salaire
     set statut = p_decision, decide_par = auth.uid(), decide_le = now(),
         motif_decision = nullif(trim(p_motif), '')
   where id = p_proposition;
end;
$$;

revoke all on function public.decider_proposition_salaire(uuid, text, text) from public;
grant execute on function public.decider_proposition_salaire(uuid, text, text) to authenticated;


-- ═══════════════ 3. LE PLANNING ═══════════════
--
-- Qui travaille quel jour, qui se repose. C'est une INTENTION, pas un
-- pointage : planifier n'écrit rien dans la paie, et un jour planifié
-- travail que personne ne pointe reste un jour non pointé. Le planning
-- sert à préparer la fiche, pas à la remplacer.

create or replace function public.planifier_jour(
  p_site uuid,
  p_jour date,
  p_genre text default 'travail',
  p_employee uuid default null,
  p_remplacant uuid default null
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
  perform public.exiger_superviseur_peut('planifier');

  if p_genre not in ('travail', 'repos', 'remplacement') then
    raise exception 'Genre de journée inconnu : « % ».', p_genre;
  end if;
  if (p_employee is null) = (p_remplacant is null) then
    raise exception 'Planifiez un agent OU un remplaçant, pas les deux.';
  end if;

  select s.company_id into v_company from public.sites s where s.id = p_site;
  if v_company is null then
    raise exception 'Site introuvable.';
  end if;
  if public.current_user_role() = 'superviseur'
     and public.site_autonome(p_site, p_jour) is distinct from auth.uid() then
    raise exception 'Ce site ne vous est pas confié ce jour-là.';
  end if;

  -- Replanifier le même jour remplace l'intention : on ne garde pas
  -- deux avis contraires sur une même journée.
  delete from public.jours_planifies
   where site_id = p_site and jour = p_jour
     and employee_id is not distinct from p_employee
     and remplacant_id is not distinct from p_remplacant;

  insert into public.jours_planifies
    (company_id, employee_id, remplacant_id, site_id, jour, genre, planifie_par)
  values (v_company, p_employee, p_remplacant, p_site, p_jour, p_genre, auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.planifier_jour(uuid, date, text, uuid, uuid) from public;
grant execute on function public.planifier_jour(uuid, date, text, uuid, uuid) to authenticated;


create or replace function public.retirer_jour_planifie(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site uuid;
  v_jour date;
begin
  perform public.exiger_superviseur_peut('planifier');

  select site_id, jour into v_site, v_jour
    from public.jours_planifies where id = p_id;
  if v_site is null then
    return;   -- déjà retiré : ce n'est pas une erreur
  end if;
  if public.current_user_role() = 'superviseur'
     and public.site_autonome(v_site, v_jour) is distinct from auth.uid() then
    raise exception 'Ce site ne vous est pas confié ce jour-là.';
  end if;

  delete from public.jours_planifies where id = p_id;
end;
$$;

revoke all on function public.retirer_jour_planifie(uuid) from public;
grant execute on function public.retirer_jour_planifie(uuid) to authenticated;


create or replace function public.planning_du_site(
  p_site uuid, p_du date, p_au date
)
returns table (
  id uuid, jour date, genre text, qui text, genre_personne text,
  employee_id uuid, remplacant_id uuid
)
language sql
stable
security definer
set search_path = public
as $$
  select jp.id, jp.jour, jp.genre,
         coalesce(e.nom_prenom, r.nom_prenom, '—'),
         case when jp.employee_id is not null then 'agent' else 'remplaçant' end,
         jp.employee_id, jp.remplacant_id
    from public.jours_planifies jp
    left join public.employees e on e.id = jp.employee_id
    left join public.remplacants r on r.id = jp.remplacant_id
   where jp.site_id = p_site
     and jp.jour between p_du and p_au
     and (public.peut_voir_societe(jp.company_id)
          or public.superviseur_voit_site(p_site))
   order by jp.jour, coalesce(e.nom_prenom, r.nom_prenom);
$$;

grant execute on function public.planning_du_site(uuid, date, date) to authenticated;


-- ═══════════════ 4. « TOUT MARQUER PRÉSENT » ═══════════════
--
-- Fermé par défaut, et pour une raison : c'est le geste qui permet de
-- remplir une fiche sans regarder le site. Ouvert à un superviseur de
-- confiance, il lui épargne vingt touchers sur un site où tout le
-- monde est là ; ouvert à tous, il vide la fiche de son sens.

create or replace function public.fiche_tout_present(p_fiche uuid, p_type text default 'X')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  f public.fiches_presence%rowtype;
  v_n integer := 0;
  v_emp record;
begin
  perform public.exiger_superviseur_peut('tout_present');

  select * into f from public.fiches_presence where id = p_fiche;
  if f.id is null then
    raise exception 'Fiche introuvable.';
  end if;
  if f.statut not in ('brouillon', 'retournee') then
    raise exception 'Cette fiche n''est plus un brouillon.';
  end if;
  if public.current_user_role() = 'superviseur'
     and public.site_autonome(f.site_id, f.jour) is distinct from auth.uid() then
    raise exception 'Ce site ne vous est pas confié ce jour-là.';
  end if;

  -- Seulement ceux qui ne sont pas encore pointés : un geste de
  -- raccourci ne doit jamais écraser un choix déjà fait.
  for v_emp in
    select e.id from public.employees e
     where e.site_id = f.site_id
       and e.actif
       and not exists (select 1 from public.fiches_presence_lignes l
                        where l.fiche_id = f.id and l.employee_id = e.id)
  loop
    perform public.fiche_saisir(p_fiche, v_emp.id, null, p_type, null);
    v_n := v_n + 1;
  end loop;

  return v_n;
end;
$$;

revoke all on function public.fiche_tout_present(uuid, text) from public;
grant execute on function public.fiche_tout_present(uuid, text) to authenticated;


-- ═══════════════ 5. LA TRACE DANS LE JOURNAL ═══════════════
--
-- Le journal existe depuis le BLOC 41 et sait déjà dire qui a fait
-- quoi. Plutôt qu'un second journal pour l'espace superviseur — deux
-- endroits où chercher, dont aucun ne dit tout — les gestes du
-- superviseur vont dans CELUI-LÀ. L'écran Journal les affiche sans
-- qu'on y touche : il tire ses filtres de ce qu'il trouve.

create or replace function public.journaliser_superviseur()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auteur text;
  v_action text;
  v_resume text;
  v_lien text;
  v_nom text;
  v_company uuid;
  v_objet_id uuid;
begin
  -- Comme pour le journal d'origine : les remplissages faits depuis
  -- l'éditeur SQL n'ont pas d'auteur et n'apprendraient rien.
  if auth.uid() is null then
    return coalesce(new, old);
  end if;

  select coalesce(full_name, username) into v_auteur
    from public.profiles where user_id = auth.uid();

  if tg_table_name = 'demandes_sortie' then
    v_company := coalesce(new.company_id, old.company_id);
    v_objet_id := coalesce(new.employee_id, old.employee_id);
    v_lien := 'sortie';
    select nom_prenom into v_nom from public.employees where id = v_objet_id;
    if tg_op = 'INSERT' then
      v_action := 'demande';
      v_resume := 'a demandé la sortie de ' || coalesce(v_nom, '?')
                  || ' le ' || to_char(new.date_sortie, 'DD/MM/YYYY');
    elsif tg_op = 'UPDATE' and old.statut <> new.statut then
      v_action := case new.statut when 'confirmee' then 'accord' else 'refus' end;
      v_resume := case new.statut
                    when 'confirmee' then 'a confirmé la sortie de '
                    else 'a refusé la sortie de ' end
                  || coalesce(v_nom, '?')
                  || coalesce(' — ' || new.motif_decision, '');
    else
      return coalesce(new, old);
    end if;

  elsif tg_table_name = 'propositions_salaire' then
    v_company := coalesce(new.company_id, old.company_id);
    v_objet_id := coalesce(new.employee_id, old.employee_id);
    v_lien := 'employes';
    select nom_prenom into v_nom from public.employees where id = v_objet_id;
    if tg_op = 'INSERT' then
      v_action := 'demande';
      v_resume := 'a proposé ' || trim(to_char(new.montant, 'FM999999990.00'))
                  || ' DH pour ' || coalesce(v_nom, 'un remplaçant');
    elsif tg_op = 'UPDATE' and old.statut <> new.statut then
      v_action := case new.statut when 'approuvee' then 'accord' else 'refus' end;
      v_resume := case new.statut
                    when 'approuvee' then 'a approuvé '
                    else 'a refusé ' end
                  || trim(to_char(new.montant, 'FM999999990.00')) || ' DH pour '
                  || coalesce(v_nom, 'un remplaçant')
                  || coalesce(' — ' || new.motif_decision, '');
    else
      return coalesce(new, old);
    end if;

  elsif tg_table_name = 'fiches_presence' then
    v_company := coalesce(new.company_id, old.company_id);
    v_objet_id := coalesce(new.site_id, old.site_id);
    v_lien := 'fiches-superviseurs';
    select name into v_nom from public.sites where id = v_objet_id;
    if tg_op = 'UPDATE' and old.statut is distinct from new.statut
       and new.statut in ('soumise', 'verifiee', 'retournee') then
      v_action := case new.statut
                    when 'soumise' then 'fiche'
                    when 'verifiee' then 'accord'
                    else 'refus' end;
      v_resume := case new.statut
                    when 'soumise' then 'a soumis la fiche de '
                    when 'verifiee' then 'a validé la fiche de '
                    else 'a retourné la fiche de ' end
                  || coalesce(v_nom, '?')
                  || ' du ' || to_char(new.jour, 'DD/MM/YYYY');
    else
      return coalesce(new, old);
    end if;

  elsif tg_table_name = 'superviseur_sites' then
    v_company := coalesce(new.company_id, old.company_id);
    v_objet_id := coalesce(new.superviseur, old.superviseur);
    v_lien := 'superviseurs';
    select coalesce(full_name, username) into v_nom
      from public.profiles where user_id = v_objet_id;
    if tg_op = 'INSERT' then
      v_action := 'ajout';
      v_resume := 'a confié un lieu à ' || coalesce(v_nom, '?');
    elsif tg_op = 'UPDATE' and old.jusqu_au is null and new.jusqu_au is not null then
      v_action := 'suppression';
      v_resume := 'a retiré un lieu à ' || coalesce(v_nom, '?')
                  || ', à compter du ' || to_char(new.jusqu_au, 'DD/MM/YYYY');
    else
      return coalesce(new, old);
    end if;

  else
    return coalesce(new, old);
  end if;

  insert into public.journal
    (user_id, auteur, action, objet, objet_id, company_id, resume, lien)
  values (auth.uid(), v_auteur, v_action, tg_table_name, v_objet_id,
          v_company, v_resume, v_lien);

  return coalesce(new, old);
end;
$$;


do $bloc$
declare
  t text;
begin
  foreach t in array array['demandes_sortie', 'propositions_salaire',
                           'fiches_presence', 'superviseur_sites']
  loop
    execute format('drop trigger if exists %I on public.%I', 'journal_' || t, t);
    execute format(
      'create trigger %I after insert or update on public.%I
         for each row execute function public.journaliser_superviseur()',
      'journal_' || t, t);
  end loop;
end $bloc$;


-- ═══════════════ 6. CE QUE LE SUPERVISEUR VOIT DE SES DEMANDES ═══════════════
--
-- Les lignes en attente, pour la pastille de son téléphone.
create or replace function public.mes_demandes_en_attente()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select (select count(*) from public.demandes_sortie
           where demande_par = auth.uid() and statut = 'en_attente')::integer
       + (select count(*) from public.propositions_salaire
           where propose_par = auth.uid() and statut = 'en_attente')::integer;
$$;

grant execute on function public.mes_demandes_en_attente() to authenticated;


alter table public.demandes_sortie enable row level security;
alter table public.propositions_salaire enable row level security;
alter table public.jours_planifies enable row level security;

drop policy if exists demandes_sortie_lecture on public.demandes_sortie;
create policy demandes_sortie_lecture on public.demandes_sortie for select
  to authenticated
  using (public.peut_voir_societe(company_id) or demande_par = auth.uid());

drop policy if exists propositions_salaire_lecture on public.propositions_salaire;
create policy propositions_salaire_lecture on public.propositions_salaire for select
  to authenticated
  using (public.peut_voir_societe(company_id) or propose_par = auth.uid());

drop policy if exists jours_planifies_lecture on public.jours_planifies;
create policy jours_planifies_lecture on public.jours_planifies for select
  to authenticated
  using (public.peut_voir_societe(company_id)
         or public.superviseur_voit_site(site_id));
