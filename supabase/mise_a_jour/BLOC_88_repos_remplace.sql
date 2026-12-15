-- ============================================================
-- BLOC 88 — LE REPOS TENU PAR UN JOKER
-- À exécuter après le BLOC 87. Une instruction à la fois.
--
-- LA RÈGLE. Quand un agent est à son jour de repos et qu'un
-- remplaçant tient le poste à sa place, la société payait DEUX fois
-- la même journée : le joker à son tarif, et l'agent parce que son
-- forfait mensuel couvre déjà ce jour-là.
--
-- On retire donc UNE JOURNÉE à l'agent — par la règle que le logiciel
-- emploie partout ailleurs pour une journée : salaire ÷ jours de base.
--
-- ET SEULEMENT AU MODE MOIS. En Heure et en Jour, le repos n'est pas
-- une journée comptée : il n'y a rien de plus à retirer, et le faire
-- amputerait l'agent d'une journée qu'il n'avait jamais touchée.
--
-- Le joker, lui, reste payé en espèces à son tarif : ce bloc ne touche
-- pas à `poser_remplacement`.
-- ============================================================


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


-- Combien de journées de repos sont tenues par un joker ce mois-ci ?
select 'repos tenus par un joker (30 derniers jours)' as quoi, count(*)::text as combien
  from public.pointages p
  join public.remplacant_journees rj
    on rj.employee_id = p.employee_id and rj.date_jour = p.pointed_on
 where p.type_garde = 'R' and p.pointed_on >= current_date - 30;
