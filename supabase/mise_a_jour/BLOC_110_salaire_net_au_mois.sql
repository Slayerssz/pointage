-- ============================================================
-- BLOC 110 — AU MOIS, LE SALAIRE DE LA FICHE EST LE NET À PAYER
-- À exécuter APRÈS le BLOC 109. Rien n'est supprimé.
--
-- Demande d'AYOUB (20 décembre 2026, 21:45) : le salaire inscrit sur
-- la fiche d'un agent payé au mois (l'ancien « salaire de base ») est
-- ce qu'il touche. Le bulletin de paie le prenait pour un BRUT et en
-- retirait la C.N.S.S. (4,48 %) et l'A.M.O. (2,26 %) : le net imprimé
-- tombait sous le salaire de l'agent.
--
-- Désormais, au mois :
--   net du mois = salaire × jours payés ÷ base de jours (comme avant :
--                 la feuille de paie et les versements ne bougent pas) ;
--   brut        = le plus petit brut qui, après C.N.S.S., A.M.O. et
--                 I.R. (s'il est en marche), redonne ce net au centime,
--                 selon les règles mêmes du bulletin ;
--   retenues    = celles de ce brut, inscrites sur la ligne.
--
-- Les lignes déjà calculées des mois NON validés (ouverts, pointage
-- validé, validation demandée) sont mises à jour : brut et retenues
-- seulement, le net ne change pas. Un mois dont la paie est validée
-- ne bouge pas. L'agent payé à l'heure ne change pas.
-- ============================================================

/* Du brut au net, comme le bulletin : C.N.S.S. sur l'assiette écrêtée
   au plafond s'il y en a un, A.M.O. sur le brut, I.R. seulement s'il
   est en marche pour la société. */
create or replace function public.net_depuis_brut(
  p_company uuid, p_brut numeric, p_personnes integer default 0
) returns table (cnss numeric, amo numeric, ir numeric, net numeric)
language sql
stable
security definer
set search_path = public
as $$
  with par as (
    select coalesce(pp.taux_cnss, 4.48) as t_cnss,
           coalesce(pp.taux_amo, 2.26) as t_amo,
           pp.plafond_cnss,
           coalesce(pp.ir_actif, false) as ir_actif
      from (select 1) z
      left join public.parametres_paie pp on pp.company_id = p_company
  ),
  r as (
    select par.ir_actif,
           round(least(p_brut, coalesce(par.plafond_cnss, p_brut)) * par.t_cnss / 100, 2) as cnss,
           round(p_brut * par.t_amo / 100, 2) as amo
      from par
  ),
  r2 as (
    select r.cnss, r.amo,
           case when r.ir_actif
                then public.calculer_ir_mensuel(p_company, p_brut, r.cnss, r.amo,
                                                coalesce(p_personnes, 0))
                else 0 end as ir
      from r
  )
  select r2.cnss, r2.amo, r2.ir, round(p_brut - r2.cnss - r2.amo - r2.ir, 2) from r2;
$$;

/* Du net au brut : le plus petit brut dont le net est EXACTEMENT celui
   demandé. Les arrondis au centime font qu'un net n'a pas toujours de
   brut exact : on prend alors le plus petit brut qui donne au moins ce
   net (un centime de plus au plus), et « exact » le dit. */
create or replace function public.brut_depuis_net(
  p_company uuid, p_net numeric, p_personnes integer default 0
) returns table (brut numeric, cnss numeric, amo numeric, ir numeric, exact boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cible numeric := round(coalesce(p_net, 0), 2);
  v_bas numeric;
  v_haut numeric;
  v_mil numeric;
  v_b numeric;
  k integer;
  d record;
begin
  if v_cible <= 0 then
    return query select 0::numeric, 0::numeric, 0::numeric, 0::numeric, true;
    return;
  end if;

  v_bas := v_cible;
  v_haut := greatest(v_cible * 2, 1);
  while (select n.net from public.net_depuis_brut(p_company, v_haut, p_personnes) n) < v_cible
        and v_haut < 1e10 loop
    v_haut := v_haut * 2;
  end loop;

  -- Le plus petit brut, au centime, dont le net atteint la cible.
  while v_bas < v_haut loop
    v_mil := floor((v_bas + v_haut) * 50) / 100;
    if (select n.net from public.net_depuis_brut(p_company, v_mil, p_personnes) n) >= v_cible then
      v_haut := v_mil;
    else
      v_bas := v_mil + 0.01;
    end if;
  end loop;

  -- Quelques centimes autour : les arrondis ne montent pas tout droit.
  for k in -6..6 loop
    v_b := v_bas + k * 0.01;
    continue when v_b < 0;
    select * into d from public.net_depuis_brut(p_company, v_b, p_personnes);
    if d.net = v_cible then
      return query select v_b, d.cnss, d.amo, d.ir, true;
      return;
    end if;
  end loop;

  select * into d from public.net_depuis_brut(p_company, v_bas, p_personnes);
  return query select v_bas, d.cnss, d.amo, d.ir, false;
end;
$$;

revoke all on function public.net_depuis_brut(uuid, numeric, integer) from public;
grant execute on function public.net_depuis_brut(uuid, numeric, integer) to authenticated;
revoke all on function public.brut_depuis_net(uuid, numeric, integer) from public;
grant execute on function public.brut_depuis_net(uuid, numeric, integer) to authenticated;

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
  -- BLOC 109 : le nombre de jours du mois.
  v_nb_jours integer;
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
  v_nb_jours := (v_fin - v_debut) + 1;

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
      -- BLOC 109 : les jours du mois où l'agent est en poste.
      (least(v_fin, coalesce(e.date_sortie, v_fin))
         - greatest(v_debut, coalesce(e.date_embauche, v_debut)) + 1) as jours_en_poste,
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
      (select count(*) from public.pointages p2
        where p2.employee_id = e.id and p2.status = 'validated'
          and p2.pointed_on between v_debut and v_fin
          and (e.date_sortie is null or p2.pointed_on <= e.date_sortie)
          and (e.date_embauche is null or p2.pointed_on >= e.date_embauche)
          and p2.type_garde = 'X15')::numeric as jours_x15,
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
  regle as (
    /* BLOC 109 — LE MOIS DE L'AGENT TOMBE PILE SUR SON PLAFOND.
       Pour un agent payé à l'heure qui a son propre total d'heures
       (130, 170, 191…), quelles que soient ses heures par jour :

         jours prévus  = les jours du mois où il est en poste, moins ses
                         repos (R) et ses repos travaillés (RT) ;
         heures du mois = plafond × jours travaillés ÷ jours prévus.

       Un mois pointé en entier donne donc pile le plafond, qu'il ait 4
       ou 5 dimanches. Une absence le fait baisser. La garde double (XX),
       le repos travaillé (RT) et le férié travaillé (XF) ajoutent, en
       plus, les heures par jour de la fiche : ce sont les heures
       supplémentaires, majorées. Arrivé ou parti en cours de mois, ses
       jours prévus sont ramenés au mois entier : il touche sa part. */
    select calc.*,
      case when calc.jours_en_poste > 0
           then (calc.jours_en_poste - calc.jours_repos - calc.jours_rt)::numeric
                * v_nb_jours / calc.jours_en_poste
      end as ra_prevus,
      (calc.gardes_travaillees - calc.jours_supplementaires - calc.jours_rt
         - 0.5 * calc.jours_x15
         + case when v_p.conge_paye then calc.jours_conge else 0 end
         + case when v_p.maladie_payee then calc.jours_maladie else 0 end) as ra_travailles
    from calc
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
        when v_samedi_agent and coalesce(calc.heures_mensuelles_agent, 0) > 0
             and calc.ra_prevus > 0
        then round(least(calc.heures_mensuelles_agent, v_plafond)
                   * least(greatest(calc.ra_travailles, 0), calc.ra_prevus) / calc.ra_prevus, 2)
             + round((calc.jours_supplementaires + 0.5 * calc.jours_x15)
                     * coalesce(calc.heures_par_jour, v_jour_plein), 2)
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
        as plafond_agent,
      -- BLOC 109 : la règle du plafond de l'agent s'applique-t-elle, et
      -- combien d'heures supplémentaires apporte-t-elle ?
      (v_samedi_agent and calc.heures_saisies is null
        and coalesce(calc.heures_mensuelles_agent, 0) > 0
        and coalesce(calc.ra_prevus, 0) > 0) as ra_actif,
      round((calc.jours_supplementaires + 0.5 * calc.jours_x15)
            * coalesce(calc.heures_par_jour, v_jour_plein), 2) as ra_extra
    from regle calc
  ),
  repartition as (
    select h.*,
      /* BLOC 109 : pour l'agent à son plafond, la garde double, le repos
         travaillé et le férié travaillé sont TOUJOURS des heures
         supplémentaires, même après une absence. */
      case when h.ra_actif and v_sup then h.h_total - h.ra_extra
           else least(greatest(h.h_total, 0), h.plafond_agent) end as h_norm_heure,
      -- Éteintes, les heures supplémentaires ne sont ni comptées ni
      -- payées : on revient à la règle du plafond seul.
      case when v_sup and h.ra_actif then h.ra_extra
           when v_sup then greatest(h.h_total - h.plafond_agent, 0) else 0 end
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
  ),
  /* BLOC 110 — AU MOIS, LE SALAIRE DE LA FICHE EST LE NET À PAYER.
     Le net du mois (salaire × jours payés ÷ base) ne change pas ; le
     brut en est tiré, avec les retenues qui y ramènent au centime
     (les règles du bulletin : C.N.S.S., A.M.O., I.R. s'il est en
     marche). À l'heure, rien ne change. */
  nets as (
    select m.*,
      round(m.salaire_base * m.jours_payes / v_p.jours_base, 2) as net_mois
    from montants m
  ),
  bruts as (
    select n.*, g.brut as brut_mois, g.cnss as cnss_mois, g.amo as amo_mois
    from nets n
    left join lateral public.brut_depuis_net(
      v_p.company_id,
      case when n.mode_paiement = 'heure' then 0 else n.net_mois end,
      (select e3.personnes_a_charge from public.employees e3 where e3.id = n.employee_id)
    ) g on true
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
      else m.brut_mois
    end,
    m.jours_feries_travailles,
    m.mode_paiement,
    case when m.mode_paiement = 'heure' then m.h_sup else 0 end,
    case when m.mode_paiement = 'heure' then m.m_sup else 0 end,
    -- LES RETENUES portent sur le brut TOTAL, supplémentaires comprises.
    case when m.mode_paiement = 'heure'
         then round((round(m.h_normales * v_sh, 2) + m.m_sup) * v_cnss / 100, 2)
         else m.cnss_mois end,
    case when m.mode_paiement = 'heure'
         then round((round(m.h_normales * v_sh, 2) + m.m_sup) * v_amo / 100, 2)
         else m.amo_mois end,
    case m.mode_paiement
      when 'heure' then (round(m.h_normales * v_sh, 2) + m.m_sup)
             - round((round(m.h_normales * v_sh, 2) + m.m_sup) * v_cnss / 100, 2)
             - round((round(m.h_normales * v_sh, 2) + m.m_sup) * v_amo / 100, 2)
      else m.net_mois
    end
  from bruts m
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
    -- Au mois, le net reste le salaire de la fiche au prorata (BLOC 110).
    net_a_payer = round(case when excluded.mode_paiement = 'heure'
                             then excluded.salaire_brut
                                  - excluded.retenue_cnss
                                  - excluded.retenue_amo
                             else round(excluded.salaire_base * excluded.jours_payes
                                        / excluded.jours_base, 2) end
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

CREATE OR REPLACE FUNCTION public.bulletin_paie(p_periode uuid, p_employee uuid DEFAULT NULL::uuid, p_salaire_brut numeric DEFAULT NULL::numeric, p_jours numeric DEFAULT NULL::numeric, p_avance numeric DEFAULT NULL::numeric, p_gain_libelle text DEFAULT NULL::text, p_gain_montant numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_co uuid;
  v_par record;
  v_bareme_vide boolean;
  v_res jsonb;
begin
  perform public.exiger_role('admin', 'paie');

  select company_id into v_co from public.periodes_paie where id = p_periode;
  if v_co is null then
    raise exception 'Période de paie introuvable.';
  end if;

  select coalesce(taux_cnss, 4.48) as taux_cnss,
         plafond_cnss,
         coalesce(taux_amo, 2.26) as taux_amo,
         coalesce(heures_mensuelles, 191) as heures_mensuelles,
         coalesce(seuil_igr, 6000) as seuil_igr,
         coalesce(devise, 'DH') as devise,
         coalesce(ir_actif, false) as ir_actif
    into v_par
    from public.parametres_paie where company_id = v_co;

  if v_par is null then
    select 4.48, null::numeric, 2.26, 191, 6000, 'DH', false
      into v_par.taux_cnss, v_par.plafond_cnss, v_par.taux_amo,
           v_par.heures_mensuelles, v_par.seuil_igr, v_par.devise, v_par.ir_actif;
  end if;

  select not exists (select 1 from public.bareme_igr) into v_bareme_vide;

  if p_employee is null and
     (p_salaire_brut is not null or p_jours is not null or p_avance is not null
      or p_gain_montant is not null) then
    raise exception 'Les montants saisis ne valent que pour un employé à la fois.';
  end if;
  if coalesce(p_salaire_brut, 0) < 0 or coalesce(p_jours, 0) < 0 or coalesce(p_avance, 0) < 0
     or coalesce(p_gain_montant, 0) < 0 then
    raise exception 'Un montant saisi ne peut pas être négatif.';
  end if;
  -- Un montant sans intitulé n'aurait pas de nom sur le bulletin.
  if coalesce(p_gain_montant, 0) > 0 and coalesce(trim(p_gain_libelle), '') = '' then
    raise exception 'Dites à quel titre ce montant s''ajoute.';
  end if;

  with base as (
    select
      lp.* ,
      -- Ce que l'utilisateur a saisi prime sur ce que la paie a calculé.
      coalesce(p_salaire_brut, lp.salaire_brut) as brut_retenu,
      coalesce(p_jours, lp.jours_payes)         as jours_retenus,
      coalesce(p_avance, 0)                     as avance,
      /* LES HEURES SUPPLÉMENTAIRES, À PART. Elles étaient fondues dans
         « SALAIRE BRUT » : l'agent voyait un brut plus gros sans savoir
         pourquoi, et l'inspection du travail n'y lisait rien. Si la paie
         a saisi un brut à la main, c'est LUI le total : la ligne ne peut
         pas le dépasser. */
      least(coalesce(lp.montant_heures_sup, 0),
            coalesce(p_salaire_brut, lp.salaire_brut)) as mt_sup,
      coalesce(lp.heures_sup, 0)                as h_sup,
      -- Le contraire de l'avance : un montant qui s'ajoute au net, sous
      -- le nom que la paie lui donne (prime exceptionnelle, rappel…).
      coalesce(p_gain_montant, 0)               as gain_libre,
      upper(coalesce(trim(p_gain_libelle), ''))  as gain_libelle,
      pp.annee, pp.mois, pp.statut,
      c.name as entreprise_nom,
      e.date_embauche, e.adresse, e.situation_familiale, e.nombre_enfants,
      coalesce(e.personnes_a_charge, 0) as personnes_ir,
      -- Assiette C.N.S.S. : écrêtée si un plafond est paramétré
      least(coalesce(p_salaire_brut, lp.salaire_brut),
            coalesce(v_par.plafond_cnss, coalesce(p_salaire_brut, lp.salaire_brut))) as assiette_cnss,
      -- La base de la ligne SALAIRE BRUT : le salaire mensuel dont le
      -- brut imprimé découle. Sans saisie, c'est celui du contrat. Dès
      -- que la paie impose un brut, le salaire du contrat n'a plus
      -- produit ce chiffre-là : on affiche celui qui, sur les jours
      -- retenus, donne exactement le brut imprimé. La colonne « Base »
      -- redevient vraie — base × jours / base de jours = le brut.
      case
        -- BLOC 110 : au mois, le brut est tiré du net ; la base montre le
        -- brut du mois entier (celui qui, sur les jours, donne le brut
        -- imprimé). Une ligne d'avant (brut = salaire au prorata) garde
        -- sa base d'origine : un mois validé ne bouge pas.
        when p_salaire_brut is null
             and lp.mode_paiement is distinct from 'heure'
             and lp.jours_payes > 0 and lp.jours_base > 0
             and lp.salaire_brut <> round(lp.salaire_base * lp.jours_payes / lp.jours_base, 2)
          then round(lp.salaire_brut * lp.jours_base / lp.jours_payes, 2)
        when p_salaire_brut is null then lp.salaire_base
        when coalesce(p_jours, lp.jours_payes) > 0 and lp.jours_base > 0
          then round(p_salaire_brut * lp.jours_base
                     / coalesce(p_jours, lp.jours_payes), 2)
        else p_salaire_brut
      end as base_brut
    from public.lignes_paie lp
    join public.periodes_paie pp on pp.id = lp.periode_id
    join public.companies c on c.id = pp.company_id
    left join public.employees e on e.id = lp.employee_id
    where lp.periode_id = p_periode
      and (p_employee is null or lp.employee_id = p_employee)
  ),
  calc as (
    select b.*,
      round(b.assiette_cnss * v_par.taux_cnss / 100, 2) as mt_cnss,
      round(b.brut_retenu   * v_par.taux_amo  / 100, 2) as mt_amo
    from base b
  ),
  calc2 as (
    select c.*,
      case when v_par.ir_actif
           then public.calculer_ir_mensuel(v_co, c.brut_retenu, c.mt_cnss, c.mt_amo, c.personnes_ir)
           else 0 end as igr,
      case when v_par.ir_actif
           then public.base_ir_mensuelle(v_co, c.brut_retenu, c.mt_cnss, c.mt_amo)
           else round(c.brut_retenu - c.mt_cnss - c.mt_amo, 2) end as base_ir
    from calc c
  ),
  -- Cumuls de l'année : tous les mois DÉJÀ VALIDÉS jusqu'à celui-ci inclus
  cumuls as (
    select lp.employee_id,
           sum(round(least(lp.salaire_brut,
               coalesce(v_par.plafond_cnss, lp.salaire_brut)) * v_par.taux_cnss / 100, 2)) as cum_cnss,
           sum(case when v_par.ir_actif
                    then public.calculer_ir_mensuel(v_co,
                           lp.salaire_brut,
                           round(least(lp.salaire_brut, coalesce(v_par.plafond_cnss, lp.salaire_brut))
                                 * v_par.taux_cnss / 100, 2),
                           round(lp.salaire_brut * v_par.taux_amo / 100, 2),
                           coalesce(e2.personnes_a_charge, 0))
                    else 0 end) as cum_igr
      from public.lignes_paie lp
      join public.periodes_paie pp on pp.id = lp.periode_id
      left join public.employees e2 on e2.id = lp.employee_id
     where pp.company_id = v_co
       and pp.annee = (select annee from public.periodes_paie where id = p_periode)
       -- Le mois du bulletin compte toujours dans son propre cumul, même
       -- s'il vient d'être rouvert ; les mois antérieurs ne comptent que
       -- s'ils ont été validés.
       and (pp.id = p_periode
            or (pp.mois < (select mois from public.periodes_paie where id = p_periode)
                and pp.statut = 'paie_validee'))
     group by lp.employee_id
  )
  select coalesce(jsonb_agg(x order by x->'employe'->>'nom_prenom'), '[]'::jsonb)
    into v_res
  from (
    select jsonb_build_object(
      'ligne_id', c.id,
      'employe', jsonb_build_object(
        'id', c.employee_id,
        'matricule', c.matricule,
        'nom_prenom', c.nom_prenom,
        'cin', c.cin,
        'cnss', c.cnss,
        'qualification', c.qualification,
        'adresse', c.adresse,
        'date_embauche', c.date_embauche,
        'situation_familiale', c.situation_familiale,
        'nombre_enfants', c.nombre_enfants,
        'mode_reglement', c.mode_reglement,
        'banque', c.banque,
        'rib', c.rib,
        'site_nom', c.site_nom,
        'site_principal_nom', c.site_principal_nom
      ),
      'entreprise', jsonb_build_object('nom', c.entreprise_nom),
      'periode', jsonb_build_object(
        'annee', c.annee, 'mois', c.mois, 'statut', c.statut, 'devise', v_par.devise
      ),
      -- Le corps du bulletin, dans l'ordre d'impression
      'lignes', jsonb_build_array(
        -- Le brut des heures NORMALES ; les supplémentaires viennent
        -- juste en dessous. Leur somme est le brut d'hier, au centime.
        jsonb_build_object('code', '001', 'libelle', 'SALAIRE BRUT',
          'base', c.base_brut, 'taux', c.jours_retenus,
          'gain', c.brut_retenu - c.mt_sup, 'retenue', null),
        jsonb_build_object('code', '002', 'libelle', 'HEURES SUPPLÉMENTAIRES',
          'base', c.h_sup, 'taux', null,
          'gain', c.mt_sup, 'retenue', null),
        jsonb_build_object('code', '068', 'libelle', 'COTISATION C.N.S.S.',
          'base', c.assiette_cnss, 'taux', v_par.taux_cnss,
          'gain', null, 'retenue', c.mt_cnss),
        jsonb_build_object('code', '069', 'libelle', 'ASSURANCE A.M.O.',
          'base', c.brut_retenu, 'taux', v_par.taux_amo,
          'gain', null, 'retenue', c.mt_amo),
        jsonb_build_object('code', '070', 'libelle', 'I.G.R.',
          'base', c.base_ir, 'taux', null,
          'gain', null, 'retenue', c.igr),
        jsonb_build_object('code', '012', 'libelle', 'AVANCE',
          'base', null, 'taux', null,
          'gain', null, 'retenue', c.avance),
        jsonb_build_object('code', '013', 'libelle', c.gain_libelle,
          'base', null, 'taux', null,
          'gain', c.gain_libre, 'retenue', null),
        jsonb_build_object('code', '010', 'libelle', 'FRAIS DE TRANSPORT',
          'base', null, 'taux', null,
          'gain', c.frais_transport, 'retenue', null),
        jsonb_build_object('code', '011', 'libelle', 'FRAIS DE PANIER',
          'base', null, 'taux', null,
          'gain', c.frais_panier, 'retenue', null),
        jsonb_build_object('code', '', 'libelle', 'GAIN NET',
          'base', null, 'taux', null,
          'gain', round(c.brut_retenu - c.mt_cnss - c.mt_amo - c.igr
                        + c.frais_transport + c.frais_panier - c.avance + c.gain_libre, 2), 'retenue', null)
      ),
      'pied', jsonb_build_object(
        'jours_travailles', c.jours_retenus,
        'jours_feries_travailles', c.jours_feries_travailles,
        'cumul_igr', coalesce(cu.cum_igr, 0),
        'cumul_cnss', coalesce(cu.cum_cnss, 0),
        'heures_salariales', v_par.heures_mensuelles,
        'net_a_payer', round(c.brut_retenu - c.mt_cnss - c.mt_amo - c.igr
                             + c.frais_transport + c.frais_panier - c.avance + c.gain_libre, 2)
      ),
      'frais_transport', c.frais_transport,
      'frais_panier', c.frais_panier,
      -- Le net RÉEL versé tient compte des primes et retenues internes ;
      -- il peut différer du GAIN NET fiscal ci-dessus. On expose les deux.
      'net_verse', case when p_salaire_brut is null and p_avance is null
                             and p_gain_montant is null
                        then c.net_a_payer
                        else round(c.brut_retenu - c.mt_cnss - c.mt_amo - c.igr
                                   + c.frais_transport + c.frais_panier - c.avance + c.gain_libre, 2) end,
      'avance', c.avance,
      'gain_libre', c.gain_libre,
      'gain_libelle', nullif(c.gain_libelle, ''),
      'prime', c.prime,
      'retenues_internes', c.retenue_dette + c.autres_retenues,
      'bareme_igr_absent', v_par.ir_actif and v_bareme_vide
    ) as x
    from calc2 c
    left join cumuls cu on cu.employee_id = c.employee_id
  ) q;

  return v_res;
end;
$function$;


revoke all on function public.bulletin_paie(uuid, uuid, numeric, numeric, numeric, text, numeric) from public;
grant execute on function public.bulletin_paie(uuid, uuid, numeric, numeric, numeric, text, numeric) to authenticated;

/* Les lignes déjà calculées des mois non validés, au mois : le brut est
   tiré du net, les retenues suivent, le net ne change pas. Une ligne
   déjà convertie (brut ≠ salaire au prorata) n'est pas reprise : le
   bloc se rejoue sans rien changer. */
with a_convertir as (
  select lp.id, pp.company_id, lp.salaire_brut as net_mois,
         coalesce(e.personnes_a_charge, 0) as personnes
    from public.lignes_paie lp
    join public.periodes_paie pp on pp.id = lp.periode_id
    left join public.employees e on e.id = lp.employee_id
   where pp.statut <> 'paie_validee'
     and lp.mode_paiement is distinct from 'heure'
     and lp.jours_base > 0
     and lp.salaire_brut = round(lp.salaire_base * lp.jours_payes / lp.jours_base, 2)
     and coalesce(lp.retenue_cnss, 0) = 0
     and coalesce(lp.retenue_amo, 0) = 0
     and lp.salaire_brut > 0
),
calcul as (
  select a.id, g.brut, g.cnss, g.amo
    from a_convertir a
    cross join lateral public.brut_depuis_net(a.company_id, a.net_mois, a.personnes) g
),
fait as (
  update public.lignes_paie lp
     set salaire_brut = c.brut,
         retenue_cnss = c.cnss,
         retenue_amo = c.amo
    from calcul c
   where lp.id = c.id
  returning lp.id
)
insert into public.journal (user_id, auteur, action, objet, resume, lien, details)
select null, 'Mise à jour BLOC 110', 'paie', 'lignes_paie',
       'Au mois, le salaire de la fiche est le net à payer : brut tiré du net sur '
         || count(*) || ' lignes des mois non validés (net inchangé)',
       'paie', '[]'::jsonb
  from fait
having count(*) > 0;
