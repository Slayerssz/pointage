-- ============================================================
-- BLOC 72 — La validation de paiement, et les agents sortis
-- À exécuter après le BLOC 71. Une instruction à la fois.
--
-- ─────────────────────────────────────────────────────────────
-- 1. LA DERNIÈRE ÉTAPE DU MOIS : QUI A VRAIMENT ÉTÉ PAYÉ
--
-- L'ordre du mois est désormais : on valide le mois, on imprime les
-- ordres de virement, les reçus et les versements, puis — une fois
-- l'argent sorti — QUELQU'UN COCHE. C'est une vérification humaine :
-- la banque a passé l'ordre, la caisse a remis les espèces, et il faut
-- savoir noir sur blanc qui reste à payer.
--
-- LA LISTE NE SE FABRIQUE PAS, ELLE SE LIT. Elle est la paie du mois
-- (« lignes_paie ») avec les coches posées par-dessus. Aucune copie,
-- donc : rien à régénérer en fin de mois, rien qui traîne du mois
-- précédent, aucun doublon possible — la clé unique (période, agent) y
-- veille. Un agent ajouté au mois après coup paraît dans la liste à la
-- lecture suivante, non coché.
--
-- ON VALIDE MÊME SI TOUT N'EST PAS COCHÉ. Les non cochés ne bloquent
-- rien : ils restent affichés comme non payés, et c'est précisément ce
-- qu'on veut voir. Rouvrir suit la règle des mois : un motif, puis
-- l'accord de l'administrateur.
--
-- ─────────────────────────────────────────────────────────────
-- 2. LES AGENTS SORTIS : TROIS CASES, UNE SEULE VÉRITÉ
--
-- Pour chacun : a-t-il rapporté ses habits, a-t-il légalisé son solde
-- de compte, a-t-il légalisé sa démission. Purement informatif : rien
-- de tout cela ne bloque la validation de paiement.
--
-- Ces trois cases vivent dans « sorties_controles », et C'EST LE SEUL
-- ENDROIT. Les notes typées du BLOC 71 portaient déjà deux cases de ce
-- nom ; elles écrivent désormais ICI, et se relisent d'ici. Deux
-- endroits auraient fini par se contredire, et personne n'aurait su
-- lequel croire.
-- ============================================================

-- ── 1.1 L'état de la vérification, un par mois
create table if not exists public.validations_paiement (
  periode_id uuid primary key references public.periodes_paie(id) on delete cascade,
  statut text not null default 'en_cours'
    check (statut in ('en_cours', 'validee', 'reouverture_demandee')),
  validee_par uuid references public.profiles(user_id) on delete set null,
  validee_le timestamptz,
  motif_reouverture text,
  reouverture_par uuid references public.profiles(user_id) on delete set null,
  reouverture_le timestamptz
);

-- ── 1.2 Une coche par agent et par mois. La clé unique interdit le doublon.
create table if not exists public.paiements_agents (
  periode_id uuid not null references public.periodes_paie(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  paye boolean not null default false,
  coche_par uuid references public.profiles(user_id) on delete set null,
  coche_le timestamptz not null default now(),
  primary key (periode_id, employee_id)
);

create index if not exists paiements_agents_periode_idx
  on public.paiements_agents (periode_id) where paye;

alter table public.validations_paiement enable row level security;
alter table public.paiements_agents enable row level security;

-- Lire : qui voit la société voit sa vérification. Écrire passe par les
-- fonctions, jamais en direct.
drop policy if exists validations_paiement_select on public.validations_paiement;
create policy validations_paiement_select on public.validations_paiement
  for select to authenticated
  using (exists (select 1 from public.periodes_paie pp
                  where pp.id = periode_id and public.peut_voir_societe(pp.company_id)));

drop policy if exists paiements_agents_select on public.paiements_agents;
create policy paiements_agents_select on public.paiements_agents
  for select to authenticated
  using (exists (select 1 from public.periodes_paie pp
                  where pp.id = periode_id and public.peut_voir_societe(pp.company_id)));

-- ── 2.1 Les trois cases d'un agent sorti
create table if not exists public.sorties_controles (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  habits_rendus boolean not null default false,
  solde_legalise boolean not null default false,
  demission_legalisee boolean not null default false,
  maj_par uuid references public.profiles(user_id) on delete set null,
  maj_le timestamptz not null default now()
);

alter table public.sorties_controles enable row level security;

drop policy if exists sorties_controles_select on public.sorties_controles;
create policy sorties_controles_select on public.sorties_controles
  for select to authenticated
  using (exists (select 1 from public.employees e
                  where e.id = employee_id and public.peut_voir_societe(e.company_id)));

-- ── 1.3 La liste à cocher : la paie du mois, avec les coches dessus
create or replace function public.checklist_paiement(p_periode uuid)
returns table (
  employee_id uuid,
  matricule integer,
  nom_prenom text,
  site_nom text,
  site_principal_nom text,
  mode_reglement text,
  rib text,
  net_a_payer numeric,
  jours_travailles numeric,
  date_sortie date,
  paye boolean,
  coche_par_nom text,
  coche_le timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company uuid;
begin
  select pp.company_id into v_company
    from public.periodes_paie pp where pp.id = p_periode;
  if v_company is null then
    raise exception 'Période introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  return query
    select lp.employee_id, lp.matricule, lp.nom_prenom,
           lp.site_nom, lp.site_principal_nom,
           lp.mode_reglement, lp.rib, lp.net_a_payer,
           -- « Jours travaillés » au sens de la paie : les gardes
           -- comptées, demi-journées et jours fériés doublés compris.
           lp.gardes_travaillees,
           e.date_sortie,
           coalesce(pa.paye, false),
           coalesce(p.full_name, p.username),
           pa.coche_le
      from public.lignes_paie lp
      left join public.employees e on e.id = lp.employee_id
      left join public.paiements_agents pa
             on pa.periode_id = lp.periode_id and pa.employee_id = lp.employee_id
      left join public.profiles p on p.user_id = pa.coche_par
     where lp.periode_id = p_periode
     order by coalesce(pa.paye, false), lp.site_nom, lp.nom_prenom;
end;
$$;

revoke all on function public.checklist_paiement(uuid) from public;
grant execute on function public.checklist_paiement(uuid) to authenticated;

-- ── 1.4 Cocher, décocher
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
  v_company uuid;
  v_statut text;
begin
  perform public.exiger_role('validator', 'rh', 'paie', 'admin', 'owner', 'dev');

  select pp.company_id into v_company
    from public.periodes_paie pp where pp.id = p_periode;
  if v_company is null then
    raise exception 'Période introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  select statut into v_statut from public.validations_paiement where periode_id = p_periode;
  if v_statut = 'validee' then
    raise exception 'Cette vérification est validée : demandez sa réouverture pour la corriger.';
  end if;

  -- L'agent doit être dans la paie du mois : on ne coche pas quelqu'un
  -- qui n'y figure pas.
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

revoke all on function public.cocher_paiement(uuid, uuid, boolean) from public;
grant execute on function public.cocher_paiement(uuid, uuid, boolean) to authenticated;

-- ── 1.5 L'état de la vérification, et ses comptes
create or replace function public.etat_validation_paiement(p_periode uuid)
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
  mois_valide boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_statut_mois text;
begin
  select pp.company_id, pp.statut into v_company, v_statut_mois
    from public.periodes_paie pp where pp.id = p_periode;
  if v_company is null then
    raise exception 'Période introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  return query
    select coalesce(v.statut, 'en_cours'),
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
           v_statut_mois = 'paie_validee'
      from (select 1) x
      left join public.validations_paiement v on v.periode_id = p_periode
      left join public.profiles p on p.user_id = v.validee_par;
end;
$$;

revoke all on function public.etat_validation_paiement(uuid) from public;
grant execute on function public.etat_validation_paiement(uuid) to authenticated;

-- ── 1.6 Valider — même si tout n'est pas coché
create or replace function public.valider_paiements(p_periode uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_statut_mois text;
  v_statut text;
begin
  perform public.exiger_role('validator', 'rh', 'paie', 'admin', 'owner', 'dev');

  select pp.company_id, pp.statut into v_company, v_statut_mois
    from public.periodes_paie pp where pp.id = p_periode;
  if v_company is null then
    raise exception 'Période introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  -- L'ORDRE DU MOIS. On ne vérifie pas des paiements avant que la paie
  -- ne soit arrêtée : les montants bougeraient sous les coches.
  if v_statut_mois <> 'paie_validee' then
    raise exception
      'La paie de ce mois n''est pas encore validée : la vérification des paiements vient après.';
  end if;

  select statut into v_statut from public.validations_paiement where periode_id = p_periode;
  if v_statut = 'validee' then
    raise exception 'Cette vérification est déjà validée.';
  end if;

  -- LES NON COCHÉS NE BLOQUENT RIEN. C'est tout l'intérêt : on arrête
  -- l'état du mois en disant « ceux-là restent à payer », au lieu
  -- d'attendre que la liste soit pleine pour la figer.
  insert into public.validations_paiement (periode_id, statut, validee_par, validee_le)
  values (p_periode, 'validee', auth.uid(), now())
  on conflict (periode_id) do update
    set statut = 'validee', validee_par = auth.uid(), validee_le = now(),
        motif_reouverture = null;

  return 'validee';
end;
$$;

revoke all on function public.valider_paiements(uuid) from public;
grant execute on function public.valider_paiements(uuid) to authenticated;

-- ── 1.7 Rouvrir : un motif, puis l'accord de l'administrateur
--
-- La même règle que les mois, parce que c'est le même genre de geste :
-- on revient sur quelque chose qui a été arrêté, et quelqu'un doit en
-- répondre. L'administrateur, lui, rouvre d'un trait.
create or replace function public.demander_reouverture_paiements(
  p_periode uuid,
  p_motif text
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

  select pp.company_id into v_company
    from public.periodes_paie pp where pp.id = p_periode;
  if v_company is null then
    raise exception 'Période introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  select statut into v_statut from public.validations_paiement where periode_id = p_periode;
  if coalesce(v_statut, 'en_cours') <> 'validee' then
    raise exception 'Cette vérification n''est pas validée : elle est déjà modifiable.';
  end if;
  if not v_admin and coalesce(trim(p_motif), '') = '' then
    raise exception 'Dites pourquoi vous voulez la rouvrir.';
  end if;

  if v_admin then
    update public.validations_paiement
       set statut = 'en_cours', motif_reouverture = nullif(trim(coalesce(p_motif, '')), ''),
           reouverture_par = auth.uid(), reouverture_le = now()
     where periode_id = p_periode;
    return 'rouverte';
  end if;

  update public.validations_paiement
     set statut = 'reouverture_demandee', motif_reouverture = trim(p_motif),
         reouverture_par = auth.uid(), reouverture_le = now()
   where periode_id = p_periode;
  return 'demandee';
end;
$$;

revoke all on function public.demander_reouverture_paiements(uuid, text) from public;
grant execute on function public.demander_reouverture_paiements(uuid, text) to authenticated;

create or replace function public.repondre_reouverture_paiements(
  p_periode uuid,
  p_approuver boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_statut text;
begin
  perform public.exiger_role('admin', 'owner', 'dev');

  select statut into v_statut from public.validations_paiement where periode_id = p_periode;
  if v_statut is null then
    raise exception 'Aucune vérification pour ce mois.';
  end if;
  if v_statut <> 'reouverture_demandee' then
    raise exception 'Aucune réouverture n''est demandée pour ce mois.';
  end if;

  update public.validations_paiement
     set statut = case when p_approuver then 'en_cours' else 'validee' end,
         reouverture_le = now()
   where periode_id = p_periode;
end;
$$;

revoke all on function public.repondre_reouverture_paiements(uuid, boolean) from public;
grant execute on function public.repondre_reouverture_paiements(uuid, boolean) to authenticated;

-- ── 2.2 Les agents sortis, et leurs trois cases
create or replace function public.agents_sortis(p_company uuid)
returns table (
  employee_id uuid,
  matricule integer,
  nom_prenom text,
  site_nom text,
  site_principal_nom text,
  date_sortie date,
  motif text,
  habits_rendus boolean,
  solde_legalise boolean,
  demission_legalisee boolean,
  maj_par_nom text,
  maj_le timestamptz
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
    select e.id, e.matricule, e.nom_prenom, s.name, sp.name,
           e.date_sortie,
           -- Le motif de la sortie, quand une sortie l'a enregistré.
           (select so.motif from public.sorties so
             where so.employee_id = e.id order by so.date_sortie desc limit 1),
           coalesce(c.habits_rendus, false),
           coalesce(c.solde_legalise, false),
           coalesce(c.demission_legalisee, false),
           coalesce(p.full_name, p.username),
           c.maj_le
      from public.employees e
      left join public.sites s on s.id = e.site_id
      left join public.sites_principaux sp on sp.id = s.site_principal_id
      left join public.sorties_controles c on c.employee_id = e.id
      left join public.profiles p on p.user_id = c.maj_par
     where e.company_id = p_company
       and e.date_sortie is not null
       and e.archive_le is null
     order by e.date_sortie desc, e.nom_prenom;
end;
$$;

revoke all on function public.agents_sortis(uuid) from public;
grant execute on function public.agents_sortis(uuid) to authenticated;

-- ── 2.3 Cocher les trois cases. C'EST LE SEUL ENDROIT où elles vivent.
create or replace function public.cocher_sortie(
  p_employee uuid,
  p_habits boolean default null,
  p_solde boolean default null,
  p_demission boolean default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
begin
  perform public.exiger_role('validator', 'rh', 'paie', 'admin', 'owner', 'dev');

  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employé introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  -- Les paramètres nuls ne touchent à rien : on coche une case à la
  -- fois sans effacer les deux autres.
  insert into public.sorties_controles (
    employee_id, habits_rendus, solde_legalise, demission_legalisee, maj_par, maj_le
  ) values (
    p_employee, coalesce(p_habits, false), coalesce(p_solde, false),
    coalesce(p_demission, false), auth.uid(), now()
  )
  on conflict (employee_id) do update set
    habits_rendus = coalesce(p_habits, sorties_controles.habits_rendus),
    solde_legalise = coalesce(p_solde, sorties_controles.solde_legalise),
    demission_legalisee = coalesce(p_demission, sorties_controles.demission_legalisee),
    maj_par = auth.uid(),
    maj_le = now();
end;
$$;

revoke all on function public.cocher_sortie(uuid, boolean, boolean, boolean) from public;
grant execute on function public.cocher_sortie(uuid, boolean, boolean, boolean) to authenticated;

-- ── 2.4 UNE SEULE VÉRITÉ, PARTAGÉE AVEC LES NOTES
--
-- Les notes typées (BLOC 71) portent déjà deux cases du même nom :
-- « solde de compte légalisé » et « démission légalisée ». Deux
-- endroits pour la même information finissent toujours par se
-- contredire, et personne ne sait lequel croire.
--
-- Désormais : la note ÉCRIT dans « sorties_controles » dès qu'elle
-- nomme un agent, et elle RELIT de là. Ses colonnes restent — elles
-- gardent la trace de ce qui a été saisi, et servent aux notes qui ne
-- nomment personne — mais ce n'est plus elles qu'on affiche.
create or replace function public.notes_vers_controles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.employee_id is not null
     and new.type in ('demission', 'solde_legalise')
     and (new.solde_legalise or new.demission_legalisee) then
    insert into public.sorties_controles (
      employee_id, solde_legalise, demission_legalisee, maj_par, maj_le
    ) values (
      new.employee_id, new.solde_legalise, new.demission_legalisee, new.auteur, now()
    )
    on conflict (employee_id) do update set
      -- On ne décoche jamais par ce chemin : une note qui ne dit rien
      -- d'une légalisation ne doit pas effacer celle que la section
      -- « Agents sortis » a enregistrée.
      solde_legalise = sorties_controles.solde_legalise or excluded.solde_legalise,
      demission_legalisee = sorties_controles.demission_legalisee
                            or excluded.demission_legalisee,
      maj_par = excluded.maj_par,
      maj_le = now();
  end if;
  return new;
end;
$$;

drop trigger if exists notes_vers_controles_trg on public.notes;
create trigger notes_vers_controles_trg
  after insert or update of solde_legalise, demission_legalisee, employee_id, type
  on public.notes
  for each row execute function public.notes_vers_controles();

-- Ce qui a déjà été coché dans une note rejoint la table de vérité.
insert into public.sorties_controles (
  employee_id, solde_legalise, demission_legalisee, maj_par, maj_le
)
select n.employee_id,
       bool_or(n.solde_legalise),
       bool_or(n.demission_legalisee),
       -- Qui l'a coché le premier. « min » ne sait pas comparer des
       -- identifiants : on prend celui de la note la plus ancienne.
       (array_agg(n.auteur order by n.cree_le))[1],
       now()
  from public.notes n
 where n.employee_id is not null
   and n.type in ('demission', 'solde_legalise')
   and (n.solde_legalise or n.demission_legalisee)
 group by n.employee_id
on conflict (employee_id) do update set
  solde_legalise = sorties_controles.solde_legalise or excluded.solde_legalise,
  demission_legalisee = sorties_controles.demission_legalisee
                        or excluded.demission_legalisee;

-- Et « lire_notes » relit les deux cases depuis la table de vérité.
create or replace function public.lire_notes(
  p_auteur uuid default null,
  p_recherche text default null,
  p_type text default null,
  p_company uuid default null
)
returns table (
  id uuid,
  auteur uuid,
  auteur_nom text,
  company_id uuid,
  societe text,
  titre text,
  texte text,
  cree_le timestamptz,
  modifie_le timestamptz,
  est_la_mienne boolean,
  type text,
  date_effet date,
  solde_legalise boolean,
  demission_legalisee boolean,
  employee_id uuid,
  agent_nom text,
  agent_site text,
  remplacant_nom text,
  remplacant_site text
)
language sql
stable
security definer
set search_path = public
as $$
  select n.id,
         n.auteur,
         coalesce(p.full_name, p.username),
         n.company_id,
         c.name,
         n.titre,
         n.texte,
         n.cree_le,
         n.modifie_le,
         n.auteur = auth.uid(),
         n.type,
         n.date_effet,
         -- La table de vérité d'abord ; la note elle-même quand elle ne
         -- nomme personne.
         coalesce(sc.solde_legalise, n.solde_legalise),
         coalesce(sc.demission_legalisee, n.demission_legalisee),
         n.employee_id,
         ea.nom_prenom,
         sa.name,
         coalesce(er.nom_prenom, rr.nom_prenom),
         sr.name
    from public.notes n
    left join public.profiles p on p.user_id = n.auteur
    left join public.companies c on c.id = n.company_id
    left join public.employees ea on ea.id = n.employee_id
    left join public.sites sa on sa.id = ea.site_id
    left join public.sorties_controles sc on sc.employee_id = n.employee_id
    left join public.employees er on er.id = n.remplacant_employee_id
    left join public.sites sr on sr.id = er.site_id
    left join public.remplacants rr on rr.id = n.remplacant_id
   where (
           n.auteur = auth.uid()
           or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
         )
     and (p_auteur is null or n.auteur = p_auteur)
     and (p_type is null or n.type = p_type)
     and (p_company is null or n.company_id = p_company)
     and (coalesce(trim(p_recherche), '') = ''
       or n.texte ilike '%' || trim(p_recherche) || '%'
       or coalesce(n.titre, '') ilike '%' || trim(p_recherche) || '%'
       or coalesce(ea.nom_prenom, '') ilike '%' || trim(p_recherche) || '%'
       or coalesce(er.nom_prenom, rr.nom_prenom, '') ilike '%' || trim(p_recherche) || '%')
   order by n.cree_le desc
   limit 500;
$$;

revoke all on function public.lire_notes(uuid, text, text, uuid) from public;
grant execute on function public.lire_notes(uuid, text, text, uuid) to authenticated;

-- ── Les deux sections, pour les permissions par compte
insert into public.sections_logiciel (code, libelle, ordre) values
  ('paiements', 'Validation de paiement', 11),
  ('sortis', 'Agents sortis', 12)
on conflict (code) do update set libelle = excluded.libelle, ordre = excluded.ordre;

-- Vérification : les trois tables, les fonctions, les sections.
select 'tables' as quoi, count(*)::text as combien
  from information_schema.tables
 where table_schema = 'public'
   and table_name in ('validations_paiement', 'paiements_agents', 'sorties_controles')
union all
select 'fonctions', count(*)::text
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('checklist_paiement', 'cocher_paiement', 'etat_validation_paiement',
                     'valider_paiements', 'demander_reouverture_paiements',
                     'repondre_reouverture_paiements', 'agents_sortis', 'cocher_sortie')
union all
select 'sections', count(*)::text
  from public.sections_logiciel where code in ('paiements', 'sortis');
