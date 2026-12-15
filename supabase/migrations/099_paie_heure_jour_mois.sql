-- ============================================================
-- BLOC 83 — LA PAIE À L'HEURE, À LA JOURNÉE, OU AU MOIS
-- À exécuter après le BLOC 82. Une instruction à la fois.
--
-- LA RÈGLE QUI COMMANDE TOUT LE BLOC : AUCUN SALAIRE NE BOUGE
-- AUJOURD'HUI. Tous les agents existants passent au mode « Mois »,
-- qui est le calcul d'hier, mot pour mot. Un essai compare la paie
-- avant et après et refuse le moindre centime d'écart.
--
-- LES TROIS MODES
--   Mois  : le salaire de la fiche, au prorata des jours payés.
--           C'est l'ancien système, inchangé. Le brut du mois ne veut
--           rien dire de plus que le net : on affiche « — ».
--   Heure : brut = SMIG horaire × heures travaillées du mois.
--   Jour  : brut = SMIG journalier × jours travaillés du mois.
--           Dans les deux cas, net = brut − C.N.S.S. − A.M.O.
--
-- POURQUOI LES TAUX SONT ENREGISTRÉS AVEC LE MOIS. Un mois validé est
-- signé. Si l'on change le SMIG en mars, la paie de janvier ne doit
-- pas se réécrire toute seule — personne ne s'en apercevrait avant un
-- contrôle. Chaque période garde donc les taux avec lesquels elle a
-- été calculée ; seuls les mois OUVERTS suivent le nouveau taux.
-- ============================================================


-- ═══════════════ 1. LES TAUX, DANS LES PARAMÈTRES DE PAIE ═══════════════

alter table public.parametres_paie
  add column if not exists smig_horaire numeric(10, 4) not null default 17.92
    check (smig_horaire >= 0),
  add column if not exists smig_journalier numeric(10, 4) not null default 143.36
    check (smig_journalier >= 0),
  add column if not exists taux_cnss numeric(6, 4) not null default 4.48
    check (taux_cnss >= 0 and taux_cnss < 100),
  add column if not exists taux_amo numeric(6, 4) not null default 2.26
    check (taux_amo >= 0 and taux_amo < 100);

comment on column public.parametres_paie.smig_horaire is
  'Brut horaire du mode Heure. 17,92 Dh.';
comment on column public.parametres_paie.smig_journalier is
  'Brut journalier du mode Jour. 143,36 Dh.';
comment on column public.parametres_paie.taux_cnss is
  'Part salariale C.N.S.S., en pour cent. 4,48.';
comment on column public.parametres_paie.taux_amo is
  'Part salariale A.M.O., en pour cent. 2,26.';


-- ═══════════════ 2. LES TAUX FIGÉS AVEC LA PÉRIODE ═══════════════
--
-- Renseignés au premier calcul du mois et RELUS ensuite : un mois
-- validé garde les siens pour toujours. Nuls = mois jamais calculé,
-- on prendra ceux de la société.

alter table public.periodes_paie
  add column if not exists smig_horaire numeric(10, 4),
  add column if not exists smig_journalier numeric(10, 4),
  add column if not exists taux_cnss numeric(6, 4),
  add column if not exists taux_amo numeric(6, 4);

comment on column public.periodes_paie.smig_horaire is
  'Le taux employé POUR CE MOIS. Un mois validé ne suit plus les changements.';


-- ═══════════════ 3. LE MODE DE PAIEMENT DE L'AGENT ═══════════════

do $bloc$
begin
  if not exists (select 1 from pg_type where typname = 'mode_paiement') then
    create type public.mode_paiement as enum ('mois', 'heure', 'jour');
  end if;
end $bloc$;

alter table public.employees
  add column if not exists mode_paiement public.mode_paiement not null default 'mois',
  -- Le nombre de jours attendus dans le mois, pour l'affichage et le
  -- simulateur. La paie réelle suit TOUJOURS le pointage.
  add column if not exists jours_par_mois numeric(5, 2);

comment on column public.employees.mode_paiement is
  'mois = l''ancien calcul (inchangé). heure / jour = SMIG × ce que dit le pointage.';
comment on column public.employees.jours_par_mois is
  'Mode Jour : les jours attendus par mois. Pour l''affichage et le simulateur seulement — la paie suit le pointage.';

-- `heures_par_jour` existe déjà sur la fiche : c'est elle que le mode
-- Heure emploie, inutile d'en ajouter une seconde.

alter table public.lignes_paie
  add column if not exists mode_paiement text,
  add column if not exists retenue_cnss numeric(10, 2) not null default 0,
  add column if not exists retenue_amo numeric(10, 2) not null default 0;


-- ═══════════════ 4. LE CALCUL, EN UN SEUL ENDROIT ═══════════════
--
-- Une fonction pure : mêmes entrées, même résultat, et c'est elle que
-- l'écran, le simulateur et la paie appellent. Deux calculs du même
-- salaire à deux endroits finissent toujours par diverger.

create or replace function public.paie_depuis_brut(
  p_brut numeric, p_taux_cnss numeric, p_taux_amo numeric)
returns table (brut numeric, cnss numeric, amo numeric, net numeric)
language sql
immutable
as $$
  -- Chaque retenue arrondie au centime AVANT la soustraction : c'est
  -- ainsi qu'elles se déclarent, et c'est ce qui donne 3 192,03 et non
  -- 3 192,02 sur l'exemple des 191 heures.
  select round(p_brut, 2),
         round(p_brut * p_taux_cnss / 100, 2),
         round(p_brut * p_taux_amo / 100, 2),
         round(p_brut, 2)
           - round(p_brut * p_taux_cnss / 100, 2)
           - round(p_brut * p_taux_amo / 100, 2);
$$;

grant execute on function public.paie_depuis_brut(numeric, numeric, numeric) to authenticated;


/* Le simulateur de la fiche : les mêmes règles, sans rien enregistrer. */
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
  v_sh numeric; v_sj numeric; v_cnss numeric; v_amo numeric;
  v_brut numeric;
begin
  select coalesce(p_smig_horaire, pp.smig_horaire, 17.92),
         coalesce(p_smig_journalier, pp.smig_journalier, 143.36),
         coalesce(pp.taux_cnss, 4.48), coalesce(pp.taux_amo, 2.26)
    into v_sh, v_sj, v_cnss, v_amo
    from (select 1) z
    left join public.parametres_paie pp on pp.company_id = p_company;

  if p_mode = 'heure' then
    v_brut := coalesce(p_heures_par_jour, 0) * coalesce(p_jours, 0) * v_sh;
    return query
      select s.brut, s.cnss, s.amo, s.net,
             format('%s h × %s Dh', trim(to_char(coalesce(p_heures_par_jour,0) * coalesce(p_jours,0), 'FM999990.00')),
                    trim(to_char(v_sh, 'FM999990.00')))
        from public.paie_depuis_brut(v_brut, v_cnss, v_amo) s;
  elsif p_mode = 'jour' then
    v_brut := coalesce(p_jours, 0) * v_sj;
    return query
      select s.brut, s.cnss, s.amo, s.net,
             format('%s j × %s Dh', trim(to_char(coalesce(p_jours,0), 'FM999990.00')),
                    trim(to_char(v_sj, 'FM999990.00')))
        from public.paie_depuis_brut(v_brut, v_cnss, v_amo) s;
  else
    -- Au mois, le salaire de la fiche EST le net : pas de retenue à
    -- appliquer, et pas de brut à afficher.
    return query select null::numeric, 0::numeric, 0::numeric,
                        round(coalesce(p_jours, 0), 2),
                        'Mode Mois : le salaire de la fiche'::text;
  end if;
end;
$$;

grant execute on function public.simuler_paie(text, numeric, numeric, numeric, numeric, uuid) to authenticated;


-- ═══════════════ 5. SEUL L'ADMINISTRATEUR CHANGE LE MODE ═══════════════

create or replace function public.regler_mode_paiement(
  p_employee uuid, p_mode text,
  p_heures_par_jour numeric default null,
  p_jours_par_mois numeric default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');

  if p_mode not in ('mois', 'heure', 'jour') then
    raise exception 'Mode de paiement inconnu : « % ».', p_mode;
  end if;
  if not exists (select 1 from public.employees where id = p_employee) then
    raise exception 'Agent introuvable.';
  end if;
  if p_mode = 'heure' and coalesce(p_heures_par_jour, 0) <= 0 then
    raise exception 'Dites combien d''heures par jour.';
  end if;

  update public.employees
     set mode_paiement = p_mode::public.mode_paiement,
         heures_par_jour = case when p_mode = 'heure'
                                then p_heures_par_jour else heures_par_jour end,
         jours_par_mois = case when p_mode = 'jour'
                               then p_jours_par_mois else jours_par_mois end
   where id = p_employee;
end;
$$;

revoke all on function public.regler_mode_paiement(uuid, text, numeric, numeric) from public;
grant execute on function public.regler_mode_paiement(uuid, text, numeric, numeric) to authenticated;


-- ═══════════════ 6. LA PAIE DU MOIS ═══════════════
--
-- Reprise de la version en vigueur (BLOC 60), à l'identique pour le
-- mode Mois — la même formule, les mêmes bornes, les mêmes arrondis,
-- le même net. Ce qui s'ajoute ne concerne QUE les agents en Heure ou
-- en Jour.
--
-- Les heures du mois ne se réinventent pas non plus : c'est le calcul
-- du BLOC 49, sur la durée légale de 191 heures.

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
  v_sh numeric; v_sj numeric; v_cnss numeric; v_amo numeric;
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

  update public.periodes_paie
     set smig_horaire = v_sh, smig_journalier = v_sj,
         taux_cnss = v_cnss, taux_amo = v_amo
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
      coalesce(e.mode_paiement::text, 'mois') as mode_paiement
    from public.employees e
    join public.sites s on s.id = e.site_id
    left join public.sites_principaux sp on sp.id = s.site_principal_id
    left join public.compte_pointage_mois(v_p.company_id, v_debut, v_fin) t
      on t.employee_id = e.id
    where e.company_id = v_p.company_id
      and public.dans_la_paie(e.id, v_debut, v_fin)
  ),
  calc as (
    select c.*,
      -- Le plafond ne s'applique qu'au mois ordinaire. Le repos
      -- travaillé et le férié travaillé ajoutent leur journée par
      -- dessus.
      least(
        c.gardes_travaillees - c.jours_supplementaires
          + case when v_p.conge_paye then c.jours_conge else 0 end
          + case when v_p.maladie_payee then c.jours_maladie else 0 end,
        v_p.jours_base
      ) + c.jours_supplementaires as jours_payes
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
    -- Les heures suivent les jours payés, sur la durée légale du mois.
    round(calc.jours_payes / v_p.jours_base * v_heures_mois
          * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2),
    -- LE BRUT, SELON LE MODE. « Mois » est la formule d'hier, intacte.
    case calc.mode_paiement
      when 'heure' then round(
        round(calc.jours_payes / v_p.jours_base * v_heures_mois
              * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2) * v_sh, 2)
      when 'jour'  then round(calc.jours_payes * v_sj, 2)
      else round(calc.salaire_base * calc.jours_payes / v_p.jours_base, 2)
    end,
    calc.jours_feries_travailles,
    calc.mode_paiement,
    -- LES RETENUES NE CONCERNENT QUE L'HEURE ET LA JOURNÉE. Au mois, le
    -- salaire de la fiche est déjà le net : y appliquer la C.N.S.S.
    -- amputerait tout le monde de 6,74 % du jour au lendemain.
    case when calc.mode_paiement = 'mois' then 0
         else round(
           case calc.mode_paiement
             when 'heure' then round(calc.jours_payes / v_p.jours_base * v_heures_mois
                   * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2) * v_sh
             else calc.jours_payes * v_sj end * v_cnss / 100, 2) end,
    case when calc.mode_paiement = 'mois' then 0
         else round(
           case calc.mode_paiement
             when 'heure' then round(calc.jours_payes / v_p.jours_base * v_heures_mois
                   * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2) * v_sh
             else calc.jours_payes * v_sj end * v_amo / 100, 2) end,
    case calc.mode_paiement
      when 'heure' then round(round(calc.jours_payes / v_p.jours_base * v_heures_mois
             * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2) * v_sh, 2)
             - round(round(calc.jours_payes / v_p.jours_base * v_heures_mois
             * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2) * v_sh * v_cnss / 100, 2)
             - round(round(calc.jours_payes / v_p.jours_base * v_heures_mois
             * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2) * v_sh * v_amo / 100, 2)
      when 'jour' then round(calc.jours_payes * v_sj, 2)
             - round(calc.jours_payes * v_sj * v_cnss / 100, 2)
             - round(calc.jours_payes * v_sj * v_amo / 100, 2)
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


-- Vérification : les taux, et combien d'agents dans chaque mode.
select 'agents par mode' as quoi,
       coalesce(string_agg(t.mode || ' : ' || t.n, ', ' order by t.mode), 'aucun') as detail
  from (select coalesce(mode_paiement::text, 'mois') as mode, count(*)::text as n
          from public.employees group by 1) t
union all
select 'SMIG horaire', (select distinct smig_horaire::text from public.parametres_paie limit 1)
union all
select 'l''exemple des 191 heures',
       (select 'brut ' || brut || ' / net ' || net
          from public.paie_depuis_brut(191 * 17.92, 4.48, 2.26));
