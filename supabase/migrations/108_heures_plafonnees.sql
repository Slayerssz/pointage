-- ============================================================
-- BLOC 92 — LES HEURES PLAFONNÉES À 191, ET LE MODE JOUR RETIRÉ
-- À exécuter après le BLOC 91. Une instruction à la fois.
--
-- CE QUI CHANGE, ET POURQUOI
--
-- 1. LE MODE « JOUR » S'EN VA. Deux modes suffisent : au Mois (le
--    salaire saisi EST le net, inchangé) et à l'Heure.
--
-- 2. LES HEURES NE DÉPASSENT PLUS 191. L'article 184 du Code du
--    travail fixe la durée normale à 2 288 heures par an — 44 heures
--    par semaine, samedi en demi-journée. 2 288 ÷ 12 = 190,67, donc
--    191 heures par mois. Ce qui dépasse est de l'heure supplémentaire :
--    elle ne se paie pas ici, et elle ne S'AFFICHE PAS non plus, pour
--    qu'on ne la croie jamais prise en compte.
--
--    (Le chiffre de 208 heures — 26 × 8 — est faux pour ce métier :
--    il compte le samedi comme une journée pleine.)
--
-- 3. LE PLAFOND EST UN PARAMÈTRE, pas une constante. « 191 » est une
--    loi, et les lois changent ; le jour où elle change, personne ne
--    doit avoir à redéployer le logiciel.
-- ============================================================


-- ═══════════════ 1. CE QU'IL FAUT SUR LA FICHE ═══════════════

alter table public.employees
  -- Les jours par semaine peuvent être fractionnaires : 5,5 pour un
  -- samedi en demi-journée, qui est le cas de presque tout le monde.
  add column if not exists jours_par_semaine numeric(4, 2)
    check (jours_par_semaine is null or (jours_par_semaine > 0 and jours_par_semaine <= 7)),
  -- Un total mensuel fixe, quand l'agent est payé sur un forfait
  -- d'heures convenu plutôt que sur son rythme.
  add column if not exists heures_mensuelles_agent numeric(6, 2)
    check (heures_mensuelles_agent is null or heures_mensuelles_agent >= 0);

comment on column public.employees.jours_par_semaine is
  'Fractionnaire : 5,5 pour un samedi en demi-journée.';
comment on column public.employees.heures_mensuelles_agent is
  'Forfait mensuel convenu. Prime sur le calcul par le rythme, pas sur le pointage.';

alter table public.lignes_paie
  -- Les heures corrigées à la main POUR CE MOIS-LÀ. Nulles = on suit
  -- le calcul ; renseignées, elles l'emportent.
  add column if not exists heures_saisies numeric(6, 2)
    check (heures_saisies is null or heures_saisies >= 0);

comment on column public.lignes_paie.heures_saisies is
  'Heures corrigées à la main pour ce mois. Une main qui corrige passe avant tout calcul.';

-- Le plafond, avec les autres taux.
alter table public.parametres_paie
  add column if not exists plafond_heures numeric(6, 2) not null default 191
    check (plafond_heures > 0);

comment on column public.parametres_paie.plafond_heures is
  'Au-delà, c''est de l''heure supplémentaire : ni payée ni affichée ici.';

-- Et figé avec le mois, comme les taux : un mois validé garde le sien.
alter table public.periodes_paie
  add column if not exists plafond_heures numeric(6, 2);


-- ═══════════════ 2. LES AGENTS EN MODE JOUR ═══════════════
--
-- On les sauvegarde avant d'y toucher, puis on les ramène au Mois en
-- gardant leur salaire : aucune paie ne doit disparaître, et
-- l'administrateur les reverra à tête reposée.

create table if not exists public.agents_mode_jour_avant_92 (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  nom_prenom text,
  salaire numeric(10, 2),
  heures_par_jour numeric(5, 2),
  jours_par_mois numeric(5, 2),
  migre_le timestamptz not null default now()
);

alter table public.agents_mode_jour_avant_92 enable row level security;
drop policy if exists agents_mode_jour_avant_92_select on public.agents_mode_jour_avant_92;
create policy agents_mode_jour_avant_92_select on public.agents_mode_jour_avant_92
  for select to authenticated
  using (coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'));

insert into public.agents_mode_jour_avant_92
  (employee_id, nom_prenom, salaire, heures_par_jour, jours_par_mois)
select e.id, e.nom_prenom, e.salaire, e.heures_par_jour, e.jours_par_mois
  from public.employees e
 where e.mode_paiement::text = 'jour'
on conflict (employee_id) do nothing;

update public.employees
   set mode_paiement = 'mois'::public.mode_paiement
 where mode_paiement::text = 'jour';

-- La valeur « jour » reste dans l'énumération : PostgreSQL ne sait pas
-- l'en retirer sans recréer le type, donc sans réécrire une colonne
-- dont dépend toute la base. Plus aucun code ne l'accepte.


-- ═══════════════ 3. LES HEURES D'UN AGENT, EN UN SEUL ENDROIT ═══════════════
--
-- TROIS FAÇONS DE LES CONNAÎTRE, et un ordre entre elles :
--
--   1. ce qu'une main a SAISI pour ce mois — elle corrige, donc elle
--      passe avant tout calcul ;
--   2. sinon le POINTAGE : jours payés × heures par jour ;
--   3. sinon la FICHE : heures/jour × jours/semaine × 52 ÷ 12,
--      ou le forfait mensuel s'il est convenu.
--
-- Et toujours le plafond en dernier. L'arrondi à l'heure entière vient
-- AVANT lui : 190,67 doit donner 191, et non 190.

create or replace function public.heures_payees(
  p_heures_saisies numeric,
  p_jours_payes numeric,
  p_heures_par_jour numeric,
  p_jours_par_semaine numeric,
  p_forfait_mensuel numeric,
  p_plafond numeric default 191
)
returns numeric
language sql
immutable
as $$
  select least(
    coalesce(p_plafond, 191),
    coalesce(
      -- 1. La main.
      p_heures_saisies,
      -- 2. Le pointage. PAS d'arrondi à l'heure entière ici : ces
      --    heures-là sont mesurées, pas déduites d'un rythme, et les
      --    arrondir changerait une paie déjà juste.
      case when p_jours_payes is not null and p_heures_par_jour is not null
           then round(p_jours_payes * p_heures_par_jour, 2) end,
      -- 3. La fiche : le forfait, puis le rythme.
      p_forfait_mensuel,
      -- L'arrondi à l'heure ENTIÈRE est ici, et nulle part ailleurs :
      -- 8 × 5,5 × 52 ÷ 12 = 190,67 doit donner 191, et non 190.
      case when p_heures_par_jour is not null and p_jours_par_semaine is not null
           then round(p_heures_par_jour * p_jours_par_semaine * 52 / 12) end,
      0
    )
  );
$$;

grant execute on function public.heures_payees(numeric, numeric, numeric, numeric, numeric, numeric) to authenticated;


/* Le simulateur : plus que l'heure, et les mêmes règles qu'à la paie. */
create or replace function public.simuler_paie(
  p_mode text,
  p_heures_par_jour numeric default null,
  p_jours numeric default null,
  p_smig_horaire numeric default null,
  p_smig_journalier numeric default null,
  p_company uuid default null
)
returns table (brut numeric, cnss numeric, amo numeric, net numeric, detail text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sh numeric; v_cnss numeric; v_amo numeric; v_plafond numeric;
  v_h numeric;
begin
  select coalesce(p_smig_horaire, pp.smig_horaire, 17.92),
         coalesce(pp.taux_cnss, 4.48), coalesce(pp.taux_amo, 2.26),
         coalesce(pp.plafond_heures, 191)
    into v_sh, v_cnss, v_amo, v_plafond
    from (select 1) z
    left join public.parametres_paie pp on pp.company_id = p_company;

  if p_mode <> 'heure' then
    -- Au mois, le salaire de la fiche EST le net : rien à simuler.
    return query select null::numeric, 0::numeric, 0::numeric,
                        round(coalesce(p_jours, 0), 2),
                        'Mode Mois : le salaire de la fiche'::text;
    return;
  end if;

  -- « p_jours » porte ici le nombre de jours — travaillés ou par
  -- semaine selon ce que l'écran envoie ; le plafond tranche.
  v_h := public.heures_payees(
    null, p_jours, p_heures_par_jour, null, null, v_plafond);

  return query
    select s.brut, s.cnss, s.amo, s.net,
           format('%s h × %s DH', trim(to_char(v_h, 'FM999990.00')),
                  trim(to_char(v_sh, 'FM999990.00')))
      from public.paie_depuis_brut(round(v_h * v_sh, 2), v_cnss, v_amo) s;
end;
$$;

grant execute on function public.simuler_paie(text, numeric, numeric, numeric, numeric, uuid) to authenticated;


create or replace function public.regler_mode_paiement(
  p_employee uuid, p_mode text,
  p_heures_par_jour numeric default null,
  p_jours_par_semaine numeric default null,
  p_forfait_mensuel numeric default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');

  if p_mode not in ('mois', 'heure') then
    raise exception 'Mode de paiement inconnu : « % ». Il n''y a que « mois » et « heure ».', p_mode;
  end if;
  if not exists (select 1 from public.employees where id = p_employee) then
    raise exception 'Agent introuvable.';
  end if;
  -- À l'heure, il faut de quoi compter : sans rien, le brut serait nul.
  if p_mode = 'heure'
     and coalesce(p_heures_par_jour, 0) <= 0
     and coalesce(p_forfait_mensuel, 0) <= 0 then
    raise exception 'Dites combien d''heures par jour, ou un total mensuel.';
  end if;

  update public.employees
     set mode_paiement = p_mode::public.mode_paiement,
         heures_par_jour = case when p_mode = 'heure'
                                then coalesce(p_heures_par_jour, heures_par_jour)
                                else heures_par_jour end,
         jours_par_semaine = case when p_mode = 'heure'
                                  then p_jours_par_semaine else jours_par_semaine end,
         heures_mensuelles_agent = case when p_mode = 'heure'
                                        then p_forfait_mensuel else heures_mensuelles_agent end
   where id = p_employee;
end;
$$;

revoke all on function public.regler_mode_paiement(uuid, text, numeric, numeric, numeric) from public;
grant execute on function public.regler_mode_paiement(uuid, text, numeric, numeric, numeric) to authenticated;
-- L'ancienne signature à quatre arguments ne doit plus répondre.
drop function if exists public.regler_mode_paiement(uuid, text, numeric, numeric);


/* CORRIGER LES HEURES D'UN MOIS. Une main qui corrige passe avant
   tout calcul — mais elle laisse une trace, et seulement sur un mois
   encore ouvert. */
create or replace function public.saisir_heures_du_mois(
  p_periode uuid, p_employee uuid, p_heures numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p public.periodes_paie%rowtype;
  v_avant numeric;
  v_nom text;
  v_plafond numeric;
begin
  perform public.exiger_role('validator', 'admin', 'paie');

  select * into v_p from public.periodes_paie where id = p_periode;
  if v_p.id is null then
    raise exception 'Période introuvable.';
  end if;
  if v_p.statut = 'paie_validee' then
    raise exception 'Cette paie est validée : ses heures ne se corrigent plus.';
  end if;
  if not public.peut_voir_societe(v_p.company_id) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  select coalesce(v_p.plafond_heures, pp.plafond_heures, 191) into v_plafond
    from (select 1) z
    left join public.parametres_paie pp on pp.company_id = v_p.company_id;

  if p_heures is not null and p_heures < 0 then
    raise exception 'Un nombre d''heures ne peut pas être négatif.';
  end if;

  select heures_saisies, nom_prenom into v_avant, v_nom
    from public.lignes_paie where periode_id = p_periode and employee_id = p_employee;

  update public.lignes_paie
     set heures_saisies = case when p_heures is null then null
                               else least(p_heures, v_plafond) end
   where periode_id = p_periode and employee_id = p_employee;

  if auth.uid() is not null then
    insert into public.journal
      (user_id, auteur, action, objet, objet_id, company_id, resume, lien)
    values (auth.uid(),
      (select coalesce(full_name, username) from public.profiles where user_id = auth.uid()),
      'modification', 'lignes_paie', p_employee, v_p.company_id,
      'a fixé les heures de ' || coalesce(v_nom, '?') || ' à '
        || coalesce(trim(to_char(least(p_heures, v_plafond), 'FM999990.00')), 'au calcul')
        || ' pour ' || lpad(v_p.mois::text, 2, '0') || '/' || v_p.annee,
      'paie');
  end if;
end;
$$;

revoke all on function public.saisir_heures_du_mois(uuid, uuid, numeric) from public;
grant execute on function public.saisir_heures_du_mois(uuid, uuid, numeric) to authenticated;


-- ═══════════════ 4. LA PAIE DU MOIS, PLAFONNÉE ═══════════════
--
-- Le mode Mois est intact, au centime. Ce qui change ne touche QUE les
-- agents à l'heure : leurs heures passent par `heures_payees`, donc
-- par le plafond, et la branche « jour » disparaît du calcul.

CREATE OR REPLACE FUNCTION public.generer_lignes_paie(p_periode uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_p public.periodes_paie%rowtype;
  v_debut date;
  v_fin date;
  v_n integer := 0;
  -- La durée légale du mois, et la journée pleine qui lui correspond.
  v_heures_mois numeric;
  v_jour_plein numeric;
  v_sh numeric; v_sj numeric; v_cnss numeric; v_amo numeric; v_plafond numeric;
begin
  -- Les deux lignes que le BLOC 65 pose en RÉÉCRIVANT la fonction :
  -- tout « create or replace » les efface sans rien dire. Remises en
  -- clair, comme au BLOC 80.
  perform public.exiger_section('paie');
  perform public.exiger_poste();

  perform public.exiger_role('validator', 'admin', 'paie');

  select * into v_p from public.periodes_paie where id = p_periode;
  if v_p.id is null then
    raise exception 'Période introuvable';
  end if;
  if v_p.statut = 'paie_validee' then
    raise exception 'Cette paie est validée : elle ne peut plus être recalculée';
  end if;

  -- LES TAUX DU MOIS. Déjà posés, on les relit ; jamais posés, on prend
  -- ceux de la société et on les FIGE ici. C'est ce qui empêche un
  -- changement de SMIG de réécrire un mois d'il y a six mois.
  select coalesce(v_p.smig_horaire, pp.smig_horaire, 17.92),
         coalesce(v_p.smig_journalier, pp.smig_journalier, 143.36),
         coalesce(v_p.taux_cnss, pp.taux_cnss, 4.48),
         coalesce(v_p.taux_amo, pp.taux_amo, 2.26)
    into v_sh, v_sj, v_cnss, v_amo
    from (select 1) z
    left join public.parametres_paie pp on pp.company_id = v_p.company_id;

  select coalesce(v_p.plafond_heures, pp.plafond_heures, 191) into v_plafond
    from (select 1) z
    left join public.parametres_paie pp on pp.company_id = v_p.company_id;

  update public.periodes_paie
     set smig_horaire = v_sh, smig_journalier = v_sj,
         taux_cnss = v_cnss, taux_amo = v_amo, plafond_heures = v_plafond
   where id = p_periode;

  v_debut := make_date(v_p.annee, v_p.mois, 1);
  v_fin := (v_debut + interval '1 month - 1 day')::date;

  -- Au Maroc la semaine légale fait 44 heures : cinq journées pleines
  -- et le samedi en demi-journée. Le mois vaut donc 191 heures, et non
  -- 26 × 8 = 208.
  select coalesce(heures_mensuelles, 191),
         coalesce(nullif(heures_par_jour_defaut, 0), 8)
    into v_heures_mois, v_jour_plein
    from public.parametres_paie
   where company_id = v_p.company_id;
  v_heures_mois := coalesce(v_heures_mois, 191);
  v_jour_plein  := coalesce(v_jour_plein, 8);

  with compte as (
    select
      e.id as employee_id,
      e.matricule, e.nom_prenom, e.cin, e.cnss, e.site_id,
      s.name as site_nom, sp.name as site_principal_nom,
      e.qualification, e.mode_reglement, e.banque, e.rib,
      coalesce(e.salaire, 0) as salaire_base,
      e.heures_par_jour,
      -- LE COMPTE DU POINTAGE VIENT D'UN SEUL ENDROIT : la fonction
      -- compte_pointage_mois. Le relevé de contrôle lit la même, si
      -- bien qu'un écart entre le pointage et la paie ne peut plus
      -- venir de deux calculs différents — seulement d'une paie
      -- générée avant que le pointage ne change.
      coalesce(t.gardes_travaillees, 0) as gardes_travaillees,
      coalesce(t.jours_conge, 0) as jours_conge,
      coalesce(t.jours_maladie, 0) as jours_maladie,
      coalesce(t.jours_sans_solde, 0) as jours_sans_solde,
      coalesce(t.jours_absents, 0) as jours_absents,
      coalesce(t.jours_feries_travailles, 0) as jours_feries_travailles,
      coalesce(t.jours_supplementaires, 0) as jours_supplementaires,
      coalesce(t.jours_repos, 0) as jours_repos,
      coalesce(e.mode_paiement::text, 'mois') as mode_paiement,
      e.jours_par_semaine, e.heures_mensuelles_agent,
      (select lp.heures_saisies from public.lignes_paie lp
        where lp.periode_id = p_periode and lp.employee_id = e.id) as heures_saisies
    from public.employees e
    join public.sites s on s.id = e.site_id
    left join public.sites_principaux sp on sp.id = s.site_principal_id
    left join public.compte_pointage_mois(v_p.company_id, v_debut, v_fin) t
      on t.employee_id = e.id
    where e.company_id = v_p.company_id
      and public.dans_la_paie(e.id, v_debut, v_fin)
  ),
  repos_remplaces as (
    -- LE REPOS TENU PAR UN JOKER. L'agent est au repos, un remplaçant
    -- tient le poste, et la société paie les deux : le joker à son
    -- tarif, et l'agent parce que son mois couvre déjà ce jour-là.
    -- On retire donc UNE JOURNÉE à l'agent, par la même règle que
    -- partout ailleurs : salaire ÷ jours de base.
    select p.employee_id, count(*)::numeric as n
      from public.pointages p
      join public.remplacant_journees rj
        on rj.employee_id = p.employee_id and rj.date_jour = p.pointed_on
     where p.company_id = v_p.company_id
       and p.pointed_on between v_debut and v_fin
       and p.type_garde = 'R'
     group by p.employee_id
  ),
  calc as (
    select c.*,
      coalesce((select rr.n from repos_remplaces rr
                 where rr.employee_id = c.employee_id), 0) as repos_remplaces,
      -- Le plafond ne s'applique qu'au mois ordinaire. Le repos
      -- travaillé et le férié travaillé ajoutent leur journée par
      -- dessus.
      least(
        c.gardes_travaillees - c.jours_supplementaires
          + case when v_p.conge_paye then c.jours_conge else 0 end
          + case when v_p.maladie_payee then c.jours_maladie else 0 end,
        v_p.jours_base
      ) + c.jours_supplementaires
        -- En Heure et en Jour, le repos n'est pas une journée comptée :
        -- il n'y a rien de plus à retirer. Au Mois, le forfait le
        -- couvrait — on le retire.
        --
        -- JAMAIS SOUS ZÉRO. Un agent qui aurait été remplacé plus de
        -- jours qu'il n'en a travaillés ne DOIT pas d'argent à la
        -- société : la retenue s'arrête à zéro.
        - least(
            case when coalesce(c.mode_paiement, 'mois') = 'mois'
                 then coalesce((select rr.n from repos_remplaces rr
                                 where rr.employee_id = c.employee_id), 0)
                 else 0 end,
            greatest(0, c.gardes_travaillees
              + case when v_p.conge_paye then c.jours_conge else 0 end
              + case when v_p.maladie_payee then c.jours_maladie else 0 end)
          ) as jours_payes
    from compte c
  )
  insert into public.lignes_paie (
    periode_id, employee_id, matricule, nom_prenom, cin, cnss, site_id, site_nom,
    site_principal_nom, qualification, mode_reglement, banque, rib, salaire_base,
    jours_base, heures_par_jour, gardes_travaillees, jours_conge, jours_maladie,
    jours_sans_solde, jours_absent, jours_repos, jours_payes, heures_effectuees,
    salaire_brut, jours_feries_travailles, mode_paiement,
    retenue_cnss, retenue_amo, net_a_payer
  )
  select
    p_periode, calc.employee_id, calc.matricule, calc.nom_prenom, calc.cin, calc.cnss,
    calc.site_id, calc.site_nom, calc.site_principal_nom, calc.qualification,
    calc.mode_reglement, calc.banque, calc.rib, calc.salaire_base, v_p.jours_base,
    calc.heures_par_jour,
    calc.gardes_travaillees, calc.jours_conge, calc.jours_maladie,
    calc.jours_sans_solde,
    calc.jours_absents,
    calc.jours_repos,
    calc.jours_payes,
    -- LES HEURES PAYÉES, jamais au-delà du plafond. Ce qui dépasse est
    -- de l'heure supplémentaire : elle ne se paie pas ici, et elle ne
    -- s'affiche pas non plus — pour qu'on ne la croie jamais comptée.
    public.heures_payees(
      calc.heures_saisies,
      round(calc.jours_payes / v_p.jours_base * v_heures_mois
            * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2),
      1,
      calc.jours_par_semaine,
      calc.heures_mensuelles_agent,
      v_plafond),
    -- LE BRUT, SELON LE MODE. « Mois » est la formule d'hier, intacte.
    case calc.mode_paiement
      when 'heure' then round(public.heures_payees(
        calc.heures_saisies,
        round(calc.jours_payes / v_p.jours_base * v_heures_mois
              * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2),
        1, calc.jours_par_semaine, calc.heures_mensuelles_agent, v_plafond) * v_sh, 2)
      -- Au Mois : la formule d'hier, intacte.
      else round(calc.salaire_base * calc.jours_payes / v_p.jours_base, 2)
    end,
    calc.jours_feries_travailles,
    calc.mode_paiement,
    -- LES RETENUES NE CONCERNENT QUE L'HEURE ET LA JOURNÉE. Au mois, le
    -- salaire de la fiche est déjà le net : y appliquer la C.N.S.S.
    -- amputerait tout le monde de 6,74 % du jour au lendemain.
    case when calc.mode_paiement = 'mois' then 0
         else round(round(public.heures_payees(calc.heures_saisies,
             round(calc.jours_payes / v_p.jours_base * v_heures_mois
               * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2),
             1, calc.jours_par_semaine, calc.heures_mensuelles_agent, v_plafond) * v_sh, 2) * v_cnss / 100, 2) end,
    case when calc.mode_paiement = 'mois' then 0
         else round(round(public.heures_payees(calc.heures_saisies,
             round(calc.jours_payes / v_p.jours_base * v_heures_mois
               * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2),
             1, calc.jours_par_semaine, calc.heures_mensuelles_agent, v_plafond) * v_sh, 2) * v_amo / 100, 2) end,
    case calc.mode_paiement
      when 'heure' then round(public.heures_payees(calc.heures_saisies,
             round(calc.jours_payes / v_p.jours_base * v_heures_mois
               * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2),
             1, calc.jours_par_semaine, calc.heures_mensuelles_agent, v_plafond) * v_sh, 2)
             - round(round(public.heures_payees(calc.heures_saisies,
             round(calc.jours_payes / v_p.jours_base * v_heures_mois
               * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2),
             1, calc.jours_par_semaine, calc.heures_mensuelles_agent, v_plafond) * v_sh, 2) * v_cnss / 100, 2)
             - round(round(public.heures_payees(calc.heures_saisies,
             round(calc.jours_payes / v_p.jours_base * v_heures_mois
               * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2),
             1, calc.jours_par_semaine, calc.heures_mensuelles_agent, v_plafond) * v_sh, 2) * v_amo / 100, 2)
      else round(calc.salaire_base * calc.jours_payes / v_p.jours_base, 2)
    end
  from calc
  on conflict (periode_id, employee_id) do update set
    matricule = excluded.matricule,
    nom_prenom = excluded.nom_prenom,
    cin = excluded.cin,
    cnss = excluded.cnss,
    site_id = excluded.site_id,
    site_nom = excluded.site_nom,
    site_principal_nom = excluded.site_principal_nom,
    qualification = excluded.qualification,
    mode_reglement = excluded.mode_reglement,
    banque = excluded.banque,
    rib = excluded.rib,
    salaire_base = excluded.salaire_base,
    jours_base = excluded.jours_base,
    heures_par_jour = excluded.heures_par_jour,
    gardes_travaillees = excluded.gardes_travaillees,
    jours_conge = excluded.jours_conge,
    jours_maladie = excluded.jours_maladie,
    jours_sans_solde = excluded.jours_sans_solde,
    jours_absent = excluded.jours_absent,
    jours_repos = excluded.jours_repos,
    jours_payes = excluded.jours_payes,
    heures_effectuees = excluded.heures_effectuees,
    heures_saisies = lignes_paie.heures_saisies,
    salaire_brut = excluded.salaire_brut,
    jours_feries_travailles = excluded.jours_feries_travailles,
    mode_paiement = excluded.mode_paiement,
    retenue_cnss = excluded.retenue_cnss,
    retenue_amo = excluded.retenue_amo,
    net_a_payer = round(excluded.salaire_brut
      - excluded.retenue_cnss
      - excluded.retenue_amo
      + lignes_paie.frais_transport
      + lignes_paie.frais_panier
      + lignes_paie.prime
      - lignes_paie.retenue_dette
      - lignes_paie.autres_retenues, 2);

  get diagnostics v_n = row_count;

  delete from public.lignes_paie lp
   where lp.periode_id = p_periode
     and not public.dans_la_paie(lp.employee_id, v_debut, v_fin);

  return v_n;
end;
$function$;

grant execute on function public.generer_lignes_paie(uuid) to authenticated;


-- Ce que le bloc a fait.
select 'agents ramenés du mode Jour au Mois' as quoi,
       coalesce(string_agg(nom_prenom, ', '), 'aucun') as detail
  from public.agents_mode_jour_avant_92
union all
select 'plafond d''heures', (select distinct plafond_heures::text
                               from public.parametres_paie limit 1)
union all
select 'l''exemple des 191 heures',
       (select 'brut ' || brut || ' / net ' || net
          from public.paie_depuis_brut(191 * 17.92, 4.48, 2.26));
