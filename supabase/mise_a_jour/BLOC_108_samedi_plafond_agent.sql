-- ============================================================
-- BLOC 108 — LE SAMEDI QUI FAIT TOMBER LE MOIS SUR LE PLAFOND DE
-- L'AGENT, ET UNE SEULE MAJORATION POUR TOUT LE GROUPE
-- À exécuter APRÈS le BLOC 107. Rien n'est supprimé.
--
-- 1. LE SAMEDI DE L'AGENT. Un agent payé à l'heure qui a son propre
--    plafond (130, 170, 191 heures…) travaille ses heures par jour du
--    lundi au vendredi ; son samedi vaut ce qui manque pour que le
--    mois tombe pile sur son plafond :
--
--      samedi = (plafond − heures par jour × jours du lundi au
--               vendredi du mois) ÷ nombre de samedis du mois,
--               jamais sous 0, jamais au-dessus d'une journée.
--
--    Un mois plein donne le plafond. Une absence le fait baisser. Ce
--    qui dépasse (garde double, repos travaillé, dimanche) est de
--    l'heure supplémentaire, payée avec la majoration générale.
--    Un agent sans plafond à lui garde la règle d'avant (le samedi
--    fixe de la société, s'il y en a un). Un agent au mois n'est pas
--    concerné : ses heures ne font pas sa paie.
--    Seuls les mois OUVERTS suivent la règle. Un mois dont le pointage
--    est validé, envoyé ou payé garde la façon dont il a été calculé.
--
-- 2. LA MAJORATION DES HEURES AU-DELÀ DU PLAFOND devient UNE règle
--    générale, la même pour toutes les sociétés et tous les agents.
--    Elle se règle dans Paramètres > Paramètres de paie, et nulle part
--    ailleurs. Chaque société en garde une copie (la paie la lit là),
--    que la base tient toujours égale à la règle générale.
--    Au 20 décembre 2026, les 18 sociétés ont la même (0 %, active,
--    en pour-cent) : rien ne change dans la paie.
-- ============================================================

-- ── 1. Le mois retient s'il suit la règle du samedi de l'agent ──
alter table public.periodes_paie
  add column if not exists samedi_plafond_agent boolean;

-- ── 2. Les heures d'un samedi pour l'agent qui a son plafond ──
create or replace function public.heures_samedi_agent(
  p_plafond_agent numeric, p_plafond_legal numeric, p_heures_par_jour numeric,
  p_jours_semaine integer, p_samedis integer)
returns numeric
language sql
immutable
as $$
  select case
    when coalesce(p_plafond_agent, 0) <= 0 or coalesce(p_samedis, 0) <= 0
         or coalesce(p_heures_par_jour, 0) <= 0 then null
    else least(greatest(
           (least(p_plafond_agent, coalesce(p_plafond_legal, 191))
             - p_heures_par_jour * coalesce(p_jours_semaine, 0)) / p_samedis,
           0), p_heures_par_jour)
  end;
$$;

grant execute on function public.heures_samedi_agent(numeric, numeric, numeric, integer, integer)
  to authenticated;

-- ── 3. La paie : celle du BLOC 103, et le samedi de l'agent ──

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
  v_sup boolean; v_maj_dbl numeric; v_maj_rt numeric;
  -- La majoration des heures AU-DELÀ du plafond de l'agent, et les
  -- heures d'un samedi quand elles ne suivent pas le rythme.
  v_maj_sup numeric; v_samedi boolean; v_samedi_h numeric;
  -- La majoration au-delà se coupe, et se dit en % ou en DH.
  v_maj_actif boolean; v_maj_mode text;
  -- BLOC 108 : le samedi de l'agent qui a son propre plafond se règle
  -- pour que son mois tombe pile sur ce plafond. Le mois compte ses
  -- jours du lundi au vendredi, et ses samedis.
  v_samedi_agent boolean; v_nb_semaine integer; v_nb_samedis integer;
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

  /* BLOC 103 — UN MOIS ENCORE OUVERT SUIT LES PARAMÈTRES DU JOUR.
     Les taux se figeaient au premier calcul : changer ensuite les
     heures du samedi, la majoration ou le SMIG ne changeait plus rien
     au mois en cours. Ouvert, le mois reprend donc les paramètres de
     la société à chaque calcul ; une fois son pointage validé, il
     garde ceux avec lesquels il a été calculé. */
  if v_p.statut = 'ouvert' then
    v_p.smig_horaire := null; v_p.smig_journalier := null;
    v_p.taux_cnss := null; v_p.taux_amo := null; v_p.plafond_heures := null;
    v_p.heures_sup_actives := null; v_p.majoration_double := null;
    v_p.majoration_repos_travaille := null; v_p.majoration_heures_sup := null;
    v_p.samedi_actif := null; v_p.samedi_heures := null;
    v_p.majoration_sup_active := null; v_p.majoration_sup_mode := null;
    v_p.samedi_plafond_agent := null;
  end if;

  /* BLOC 108 — LE SAMEDI QUI FAIT TOMBER LE MOIS SUR LE PLAFOND DE
     L'AGENT. Un mois ouvert suit la règle ; un mois dont le pointage
     est validé, envoyé ou payé garde la façon dont il a été calculé —
     et un mois clos avant ce bloc n'a jamais connu la règle. */
  v_samedi_agent := case when v_p.statut = 'ouvert' then true
                         else coalesce(v_p.samedi_plafond_agent, false) end;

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

  select coalesce(v_p.heures_sup_actives, pp.heures_sup_actives, true),
         coalesce(v_p.majoration_double, pp.majoration_double, 0),
         coalesce(v_p.majoration_repos_travaille, pp.majoration_repos_travaille, 0)
    into v_sup, v_maj_dbl, v_maj_rt
    from (select 1) z
    left join public.parametres_paie pp on pp.company_id = v_p.company_id;

  select coalesce(v_p.majoration_heures_sup, pp.majoration_heures_sup, 0),
         coalesce(v_p.samedi_actif, pp.samedi_actif, false),
         coalesce(v_p.samedi_heures, pp.samedi_heures, 0)
    into v_maj_sup, v_samedi, v_samedi_h
    from (select 1) z
    left join public.parametres_paie pp on pp.company_id = v_p.company_id;

  -- La majoration au-delà a un interrupteur et une unité,
  -- figés avec le reste du mois.
  select coalesce(v_p.majoration_sup_active, pp.majoration_sup_active, true),
         coalesce(v_p.majoration_sup_mode, pp.majoration_sup_mode, 'pourcent')
    into v_maj_actif, v_maj_mode
    from (select 1) z
    left join public.parametres_paie pp on pp.company_id = v_p.company_id;

  update public.periodes_paie
     set smig_horaire = v_sh, smig_journalier = v_sj,
         taux_cnss = v_cnss, taux_amo = v_amo, plafond_heures = v_plafond,
         heures_sup_actives = v_sup, majoration_double = v_maj_dbl,
         majoration_repos_travaille = v_maj_rt,
         majoration_heures_sup = v_maj_sup,
         samedi_actif = v_samedi, samedi_heures = v_samedi_h,
         majoration_sup_active = v_maj_actif, majoration_sup_mode = v_maj_mode,
         samedi_plafond_agent = v_samedi_agent
   where id = p_periode;

  /* LA MAJORATION EFFECTIVE. Coupée, elle vaut zéro : les heures au-delà
     se paient au taux normal. En dirhams, elle s'ajoute au taux horaire,
     ce qui revient à un pour-cent de ce taux — et le calcul ci-dessous
     reste celui des blocs précédents, au caractère près. */
  if not v_maj_actif then
    v_maj_sup := 0;
  elsif v_maj_mode = 'dirhams' then
    v_maj_sup := case when v_sh > 0 then v_maj_sup / v_sh * 100 else 0 end;
  end if;

  v_debut := make_date(v_p.annee, v_p.mois, 1);
  v_fin := (v_debut + interval '1 month - 1 day')::date;

  -- Les jours du lundi au vendredi, et les samedis, de ce mois-là.
  select count(*) filter (where extract(isodow from d) between 1 and 5),
         count(*) filter (where extract(isodow from d) = 6)
    into v_nb_semaine, v_nb_samedis
    from generate_series(v_debut, v_fin, interval '1 day') d;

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
        where lp.periode_id = p_periode and lp.employee_id = e.id) as heures_saisies,
      -- LES SEULES JOURNÉES QUI DONNENT DES HEURES SUPPLÉMENTAIRES.
      (select count(*) from public.pointages p2
        where p2.employee_id = e.id and p2.status = 'validated'
          and p2.pointed_on between v_debut and v_fin
          and p2.type_garde = 'XX')::numeric as jours_double,
      (select count(*) from public.pointages p2
        where p2.employee_id = e.id and p2.status = 'validated'
          and p2.pointed_on between v_debut and v_fin
          and p2.type_garde = 'RT')::numeric as jours_rt,
      -- CE QUI A ÉTÉ TRAVAILLÉ UN SAMEDI, en unités de garde (une
      -- demi-garde vaut 0,5). Le samedi peut avoir ses propres heures :
      -- il faut donc savoir combien il y en a eu.
      (select coalesce(sum(public.garde_valeur(p2.type_garde)), 0)
         from public.pointages p2
        where p2.employee_id = e.id and p2.status = 'validated'
          and p2.pointed_on between v_debut and v_fin
          and extract(isodow from p2.pointed_on) = 6
          and p2.type_garde in ('X05','X','X15','XX','RT','F','XF'))::numeric
        as unites_samedi,
      -- BLOC 108 : un congé ou une maladie payés tombés un samedi valent
      -- le samedi de l'agent, et non une journée pleine.
      (select count(*) from public.pointages p2
        where p2.employee_id = e.id and p2.status = 'validated'
          and p2.pointed_on between v_debut and v_fin
          and extract(isodow from p2.pointed_on) = 6
          and p2.type_garde = 'C')::numeric as conge_samedi,
      (select count(*) from public.pointages p2
        where p2.employee_id = e.id and p2.status = 'validated'
          and p2.pointed_on between v_debut and v_fin
          and extract(isodow from p2.pointed_on) = 6
          and p2.type_garde = 'M')::numeric as maladie_samedi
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
  ),
  heures as (
    /* LES HEURES RÉELLES DU MODE HEURE.

       Jusqu'ici, la paie ÉCHELONNAIT le pointage : 26 journées
       valaient 191 heures, quelles que soient les heures par jour.
       C'était la manière d'avant de dire que le samedi est une
       demi-journée. Mais alors une journée ordinaire ne pouvait
       jamais faire d'heure supplémentaire, et le simulateur — qui
       compte les vraies heures — promettait une paie que le bulletin
       ne versait pas.

       Désormais : les heures RÉELLES. Chaque unité travaillée vaut les
       heures par jour de l'agent ; un samedi vaut les heures du samedi
       quand on les a réglées. Le congé et la maladie payés comptent
       une journée. Le mode Mois ne passe pas par ici. */
    select calc.*,
      coalesce(calc.heures_par_jour, v_jour_plein) as hpj,
      case
        -- 1. La main : un total d'heures saisi dans la Paie prime.
        when calc.heures_saisies is not null then calc.heures_saisies
        /* 2. BLOC 108 : l'agent a son propre plafond. Ses jours du lundi
              au vendredi valent ses heures par jour ; son samedi vaut ce
              qui manque pour tomber pile sur le plafond, réparti sur les
              samedis du mois. Un mois plein donne donc le plafond, une
              absence le fait baisser, une garde en plus le dépasse. */
        when v_samedi_agent
             and public.heures_samedi_agent(calc.heures_mensuelles_agent, v_plafond,
                   coalesce(calc.heures_par_jour, v_jour_plein),
                   v_nb_semaine, v_nb_samedis) is not null
        then round(
          (calc.gardes_travaillees
            + case when v_p.conge_paye then calc.jours_conge else 0 end
            + case when v_p.maladie_payee then calc.jours_maladie else 0 end)
          * coalesce(calc.heures_par_jour, v_jour_plein)
          - (calc.unites_samedi
             + case when v_p.conge_paye then calc.conge_samedi else 0 end
             + case when v_p.maladie_payee then calc.maladie_samedi else 0 end)
            * (coalesce(calc.heures_par_jour, v_jour_plein)
               - public.heures_samedi_agent(calc.heures_mensuelles_agent, v_plafond,
                   coalesce(calc.heures_par_jour, v_jour_plein),
                   v_nb_semaine, v_nb_samedis)), 2)
        else round(
          (calc.gardes_travaillees
            + case when v_p.conge_paye then calc.jours_conge else 0 end
            + case when v_p.maladie_payee then calc.jours_maladie else 0 end)
          * coalesce(calc.heures_par_jour, v_jour_plein)
          -- Le samedi a ses propres heures : on retire la différence.
          - case when v_samedi and v_samedi_h > 0
                 then calc.unites_samedi
                      * (coalesce(calc.heures_par_jour, v_jour_plein) - v_samedi_h)
                 else 0 end, 2)
      end as h_total,
      /* LE PLAFOND DE L'AGENT : son total mensuel, sans jamais dépasser
         le plafond légal. Un temps partiel à 120 heures fait des heures
         supplémentaires dès la 121e ; personne n'en fait avant la 192e. */
      least(coalesce(nullif(calc.heures_mensuelles_agent, 0), v_plafond), v_plafond)
        as plafond_agent
    from calc
  ),
  repartition as (
    select h.*,
      least(greatest(h.h_total, 0), h.plafond_agent) as h_norm_heure,
      -- Éteintes, les heures supplémentaires ne sont ni comptées ni
      -- payées : on revient à la règle du plafond seul.
      case when v_sup then greatest(h.h_total - h.plafond_agent, 0) else 0 end
        as h_sup_heure
    from heures h
  ),
  montants as (
    select r.*,
      -- Au Mois, les heures restent l'indication d'hier, échelonnée sur
      -- la durée légale : elles ne paient rien, et ne bougent pas.
      case when r.mode_paiement = 'heure' then r.h_norm_heure
           else public.heures_payees(
             r.heures_saisies,
             round(r.jours_payes / v_p.jours_base * v_heures_mois
                   * coalesce(r.heures_par_jour, v_jour_plein) / v_jour_plein, 2),
             1, r.jours_par_semaine, r.heures_mensuelles_agent, v_plafond)
      end as h_normales,
      case when r.mode_paiement = 'heure' then r.h_sup_heure else 0 end as h_sup,
      /* LE PRIX DES HEURES SUPPLÉMENTAIRES. La garde double et le repos
         travaillé gardent chacun leur majoration ; ce qui dépasse en
         dehors d'eux prend celle des heures au-delà du plafond. On les
         compte dans cet ordre, sans jamais dépasser le total. */
      case when r.mode_paiement <> 'heure' or r.h_sup_heure = 0 then 0
      else round(v_sh * (
          least(r.jours_double * r.hpj, r.h_sup_heure)
            * (1 + v_maj_dbl / 100)
        + least(r.jours_rt * r.hpj,
                greatest(r.h_sup_heure - r.jours_double * r.hpj, 0))
            * (1 + v_maj_rt / 100)
        + greatest(r.h_sup_heure - r.jours_double * r.hpj - r.jours_rt * r.hpj, 0)
            * (1 + v_maj_sup / 100)
      ), 2) end as m_sup
    from repartition r
  )
  insert into public.lignes_paie (
    periode_id, employee_id, matricule, nom_prenom, cin, cnss, site_id, site_nom,
    site_principal_nom, qualification, mode_reglement, banque, rib, salaire_base,
    jours_base, heures_par_jour, gardes_travaillees, jours_conge, jours_maladie,
    jours_sans_solde, jours_absent, jours_repos, jours_payes, heures_effectuees,
    salaire_brut, jours_feries_travailles, mode_paiement,
    heures_sup, montant_heures_sup,
    retenue_cnss, retenue_amo, net_a_payer
  )
  select
    p_periode, m.employee_id, m.matricule, m.nom_prenom, m.cin, m.cnss,
    m.site_id, m.site_nom, m.site_principal_nom, m.qualification,
    m.mode_reglement, m.banque, m.rib, m.salaire_base, v_p.jours_base,
    m.heures_par_jour,
    m.gardes_travaillees, m.jours_conge, m.jours_maladie, m.jours_sans_solde,
    m.jours_absents,
    m.jours_repos,
    m.jours_payes,
    -- Les heures NORMALES, jamais au-delà du plafond.
    m.h_normales,
    -- LE BRUT : les heures normales, plus ce que valent les
    -- supplémentaires. Au Mois, la formule d'hier, intacte.
    case m.mode_paiement
      when 'heure' then round(m.h_normales * v_sh, 2) + m.m_sup
      else round(m.salaire_base * m.jours_payes / v_p.jours_base, 2)
    end,
    m.jours_feries_travailles,
    m.mode_paiement,
    case when m.mode_paiement = 'heure' then m.h_sup else 0 end,
    case when m.mode_paiement = 'heure' then m.m_sup else 0 end,
    -- LES RETENUES portent sur le brut TOTAL, supplémentaires comprises.
    case when m.mode_paiement = 'mois' then 0
         else round((round(m.h_normales * v_sh, 2) + m.m_sup) * v_cnss / 100, 2) end,
    case when m.mode_paiement = 'mois' then 0
         else round((round(m.h_normales * v_sh, 2) + m.m_sup) * v_amo / 100, 2) end,
    case m.mode_paiement
      when 'heure' then (round(m.h_normales * v_sh, 2) + m.m_sup)
             - round((round(m.h_normales * v_sh, 2) + m.m_sup) * v_cnss / 100, 2)
             - round((round(m.h_normales * v_sh, 2) + m.m_sup) * v_amo / 100, 2)
      else round(m.salaire_base * m.jours_payes / v_p.jours_base, 2)
    end
  from montants m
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
    heures_sup = excluded.heures_sup,
    montant_heures_sup = excluded.montant_heures_sup,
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


-- ── 2. Un paramètre change : les mois ouverts se recalculent ──


grant execute on function public.generer_lignes_paie(uuid) to authenticated;

-- ── 4. La majoration générale ──
create table if not exists public.regles_paie_generales (
  id boolean primary key default true check (id),
  majoration_sup_active boolean not null default true,
  majoration_sup_mode text not null default 'pourcent'
    check (majoration_sup_mode in ('pourcent', 'dirhams')),
  majoration_heures_sup numeric not null default 0
    check (majoration_heures_sup >= 0 and majoration_heures_sup <= 300),
  updated_at timestamptz not null default now()
);

alter table public.regles_paie_generales enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'regles_paie_generales'
                    and policyname = 'regles_paie_generales_select') then
    create policy regles_paie_generales_select on public.regles_paie_generales
      for select to authenticated using (true);
  end if;
end $$;
grant select on public.regles_paie_generales to authenticated;

-- La règle de départ : celle que les sociétés ont déjà (la plus
-- répandue), pour que rien ne bouge.
insert into public.regles_paie_generales
  (id, majoration_sup_active, majoration_sup_mode, majoration_heures_sup)
select true,
       coalesce((select majoration_sup_active from public.parametres_paie
                  group by majoration_sup_active, majoration_sup_mode, majoration_heures_sup
                  order by count(*) desc limit 1), true),
       coalesce((select majoration_sup_mode from public.parametres_paie
                  group by majoration_sup_active, majoration_sup_mode, majoration_heures_sup
                  order by count(*) desc limit 1), 'pourcent'),
       coalesce((select majoration_heures_sup from public.parametres_paie
                  group by majoration_sup_active, majoration_sup_mode, majoration_heures_sup
                  order by count(*) desc limit 1), 0)
on conflict (id) do nothing;

-- Chaque société garde une copie, toujours égale à la règle générale :
-- une écriture qui voudrait une majoration à elle reprend la générale.
create or replace function public.majoration_suit_regle_generale()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.regles_paie_generales%rowtype;
begin
  select * into g from public.regles_paie_generales where id;
  if g.id is not null then
    new.majoration_sup_active := g.majoration_sup_active;
    new.majoration_sup_mode := g.majoration_sup_mode;
    new.majoration_heures_sup := g.majoration_heures_sup;
  end if;
  return new;
end;
$$;

create or replace trigger a_majoration_generale
  before insert or update on public.parametres_paie
  for each row execute function public.majoration_suit_regle_generale();

-- La copie de chaque société est remise sur la règle générale. Les 18
-- sociétés l'ont déjà : aucune ligne ne change, aucun mois ne se
-- recalcule.
update public.parametres_paie pp
   set majoration_sup_active = g.majoration_sup_active,
       majoration_sup_mode = g.majoration_sup_mode,
       majoration_heures_sup = g.majoration_heures_sup
  from public.regles_paie_generales g
 where g.id
   and (pp.majoration_sup_active, pp.majoration_sup_mode, pp.majoration_heures_sup)
       is distinct from (g.majoration_sup_active, g.majoration_sup_mode, g.majoration_heures_sup);

-- Régler la règle générale : l'administrateur, pour tout le groupe.
create or replace function public.regler_majoration_generale(
  p_active boolean, p_mode text, p_valeur numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin', 'dev');
  -- Elle touche toutes les sociétés : il faut les voir toutes.
  if exists (select 1 from public.companies c
              where not public.peut_voir_societe(c.id)) then
    raise exception 'La majoration est une règle générale pour toutes les sociétés : seul un compte qui les voit toutes peut la changer.';
  end if;
  if coalesce(p_mode, '') not in ('pourcent', 'dirhams') then
    raise exception 'La majoration se dit en pour-cent ou en dirhams.';
  end if;
  if coalesce(p_valeur, 0) < 0 then
    raise exception 'Une majoration ne peut pas être négative.';
  end if;
  if coalesce(p_valeur, 0) > 300 then
    raise exception 'Une majoration au-dessus de 300 est sûrement une faute de frappe.';
  end if;

  insert into public.regles_paie_generales
    (id, majoration_sup_active, majoration_sup_mode, majoration_heures_sup, updated_at)
  values (true, coalesce(p_active, true), p_mode, coalesce(p_valeur, 0), now())
  on conflict (id) do update set
    majoration_sup_active = excluded.majoration_sup_active,
    majoration_sup_mode = excluded.majoration_sup_mode,
    majoration_heures_sup = excluded.majoration_heures_sup,
    updated_at = now();

  -- Les copies des sociétés suivent ; celles qui changent recalculent
  -- leurs mois ouverts (le déclencheur du BLOC 103).
  update public.parametres_paie pp
     set majoration_sup_active = coalesce(p_active, true),
         majoration_sup_mode = p_mode,
         majoration_heures_sup = coalesce(p_valeur, 0)
   where (pp.majoration_sup_active, pp.majoration_sup_mode, pp.majoration_heures_sup)
         is distinct from (coalesce(p_active, true), p_mode, coalesce(p_valeur, 0)::numeric);

  insert into public.journal (user_id, auteur, action, objet, objet_id,
                              company_id, resume, lien)
  select auth.uid(), p.full_name, 'reglage', 'parametres_paie', null, null,
         'Majoration générale des heures au-delà du plafond : '
           || case when coalesce(p_active, true)
                   then coalesce(p_valeur, 0)
                        || case when p_mode = 'dirhams' then ' DH par heure' else ' %' end
                   else 'désactivée' end,
         'parametres'
  from public.profiles p where p.user_id = auth.uid();
end;
$$;

grant execute on function public.regler_majoration_generale(boolean, text, numeric) to authenticated;

-- L'ancienne fonction, par société, règle désormais la règle générale :
-- l'écran d'avant continue de marcher, et ne peut plus faire diverger
-- une société des autres.
create or replace function public.regler_majoration_heures_sup(
  p_company uuid, p_active boolean, p_mode text, p_valeur numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.regler_majoration_generale(p_active, p_mode, p_valeur);
end;
$$;

grant execute on function public.regler_majoration_heures_sup(uuid, boolean, text, numeric) to authenticated;
