-- ============================================================
-- BLOC 99 — UNE SEULE RÈGLE DES HEURES, À LA PAIE COMME AU SIMULATEUR
-- À exécuter après le BLOC 98. Une instruction à la fois.
--
-- LE DÉFAUT CORRIGÉ ICI. La paie et le simulateur ne comptaient pas
-- les heures de la même façon :
--
--   • la PAIE échelonnait le pointage — 26 journées valaient 191
--     heures, quelles que soient les heures par jour. Une journée
--     ordinaire ne pouvait donc jamais faire d'heure supplémentaire ;
--     seules la garde double et le repos travaillé en faisaient, et
--     même dans un mois à moitié vide ;
--
--   • le SIMULATEUR comptait les vraies heures, comme le demande le
--     prompt du 17 décembre au soir — toute heure au-delà du total
--     mensuel de l'agent est une heure supplémentaire.
--
-- Le simulateur promettait donc une paie que le bulletin ne versait
-- pas. Désormais les deux suivent la même règle :
--
--   heures réelles  = unités travaillées × heures par jour
--                     (un samedi vaut les heures du samedi s'il en a)
--   plafond         = le total mensuel de l'agent, jamais plus de 191
--   heures normales = le moins des deux
--   heures sup.     = le reste ; la garde double et le repos travaillé
--                     gardent leur majoration, le reste prend celle
--                     des heures au-delà du plafond
--
-- CE QUI NE BOUGE PAS : le mode Mois, intégralement ; les mois
-- validés, qui ont gardé leurs taux. L'exemple de référence tient
-- toujours — 191 heures et une garde double de 8 heures donnent
-- 199 heures, 3 566,08 de brut et 3 325,73 de net.
--
-- QUI EST CONCERNÉ AUJOURD'HUI : personne de réel. Au 18 décembre
-- 2026, deux agents seulement sont payés à l'heure, et ce sont des
-- comptes d'essai.
--
-- ATTENTION : « generer_lignes_paie » est gardée par le BLOC 65. Ses
-- deux gardes sont remises ici en clair, comme aux blocs 80 et 94.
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
  v_sh numeric; v_sj numeric; v_cnss numeric; v_amo numeric; v_plafond numeric;
  v_sup boolean; v_maj_dbl numeric; v_maj_rt numeric;
  -- La majoration des heures AU-DELÀ du plafond de l'agent, et les
  -- heures d'un samedi quand elles ne suivent pas le rythme.
  v_maj_sup numeric; v_samedi boolean; v_samedi_h numeric;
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

  update public.periodes_paie
     set smig_horaire = v_sh, smig_journalier = v_sj,
         taux_cnss = v_cnss, taux_amo = v_amo, plafond_heures = v_plafond,
         heures_sup_actives = v_sup, majoration_double = v_maj_dbl,
         majoration_repos_travaille = v_maj_rt,
         majoration_heures_sup = v_maj_sup,
         samedi_actif = v_samedi, samedi_heures = v_samedi_h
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
        as unites_samedi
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

-- ── LE TOTAL SAISI À LA MAIN COMPTE SES HEURES SUPPLÉMENTAIRES ──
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
  -- Les heures supplémentaires sont-elles comptées ce mois-ci ?
  v_sup boolean;
  -- Ce qu'on garde vraiment : le total tel quel si les heures sup.
  -- comptent, ramené au plafond sinon.
  v_garde numeric;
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
  /* AUCUN MOIS NE TIENT PLUS DE 744 HEURES — trente et un jours de
     vingt-quatre. Au-delà, c'est une faute de frappe : « 1910 » pour
     « 191 », et le bulletin sortirait multiplié par dix. */
  if p_heures is not null and p_heures > 744 then
    raise exception 'Un mois ne peut pas compter % heures.', p_heures;
  end if;

  select coalesce(v_p.heures_sup_actives, pp.heures_sup_actives, true) into v_sup
    from (select 1) z
    left join public.parametres_paie pp on pp.company_id = v_p.company_id;

  /* LE TOTAL SAISI N'EST PLUS RAMENÉ AU PLAFOND quand les heures
     supplémentaires comptent : 199 heures, c'est 191 normales et 8
     supplémentaires, et la paie les sépare elle-même. Le ramener à
     191, c'était effacer huit heures travaillées. Éteintes, on garde
     la règle d'avant. */
  v_garde := case when p_heures is null then null
                  when v_sup then p_heures
                  else least(p_heures, v_plafond) end;

  select heures_saisies, nom_prenom into v_avant, v_nom
    from public.lignes_paie where periode_id = p_periode and employee_id = p_employee;

  update public.lignes_paie
     set heures_saisies = v_garde
   where periode_id = p_periode and employee_id = p_employee;

  if auth.uid() is not null then
    insert into public.journal
      (user_id, auteur, action, objet, objet_id, company_id, resume, lien)
    values (auth.uid(),
      (select coalesce(full_name, username) from public.profiles where user_id = auth.uid()),
      'modification', 'lignes_paie', p_employee, v_p.company_id,
      'a fixé les heures de ' || coalesce(v_nom, '?') || ' à '
        || coalesce(trim(to_char(v_garde, 'FM999990.00')), 'au calcul')
        || ' pour ' || lpad(v_p.mois::text, 2, '0') || '/' || v_p.annee,
      'paie');
  end if;
end;
$$;

grant execute on function public.saisir_heures_du_mois(uuid, uuid, numeric) to authenticated;

-- ── LE BULLETIN MONTRE LES HEURES SUPPLÉMENTAIRES À PART ──
-- Repris du BLOC 48, la dernière définition — et non du 38 : le 48 a
-- donné à la ligne SALAIRE BRUT sa propre base, et repartir d'avant
-- l'aurait effacée sans rien dire.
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
         coalesce(devise, 'DH') as devise
    into v_par
    from public.parametres_paie where company_id = v_co;

  if v_par is null then
    select 4.48, null::numeric, 2.26, 191, 6000, 'DH'
      into v_par.taux_cnss, v_par.plafond_cnss, v_par.taux_amo,
           v_par.heures_mensuelles, v_par.seuil_igr, v_par.devise;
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
      case when c.brut_retenu >= v_par.seuil_igr
           then public.calculer_igr(c.brut_retenu - c.mt_cnss - c.mt_amo)
           else 0 end as igr
    from calc c
  ),
  -- Cumuls de l'année : tous les mois DÉJÀ VALIDÉS jusqu'à celui-ci inclus
  cumuls as (
    select lp.employee_id,
           sum(round(least(lp.salaire_brut,
               coalesce(v_par.plafond_cnss, lp.salaire_brut)) * v_par.taux_cnss / 100, 2)) as cum_cnss,
           sum(case when lp.salaire_brut >= v_par.seuil_igr
                    then public.calculer_igr(
                           lp.salaire_brut
                           - round(least(lp.salaire_brut, coalesce(v_par.plafond_cnss, lp.salaire_brut))
                                   * v_par.taux_cnss / 100, 2)
                           - round(lp.salaire_brut * v_par.taux_amo / 100, 2))
                    else 0 end) as cum_igr
      from public.lignes_paie lp
      join public.periodes_paie pp on pp.id = lp.periode_id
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
          'base', round(c.brut_retenu - c.mt_cnss - c.mt_amo, 2), 'taux', null,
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
      'bareme_igr_absent', v_bareme_vide and c.brut_retenu >= v_par.seuil_igr
    ) as x
    from calc2 c
    left join cumuls cu on cu.employee_id = c.employee_id
  ) q;

  return v_res;
end;
$function$;


revoke all on function public.bulletin_paie(uuid, uuid, numeric, numeric, numeric, text, numeric) from public;
grant execute on function public.bulletin_paie(uuid, uuid, numeric, numeric, numeric, text, numeric) to authenticated;
