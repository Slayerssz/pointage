-- ============================================================
-- BLOC 101 — Congés comptés, demandes de congé et d'avance,
--            tenues et matériel, majoration en % ou en DH
-- À exécuter APRÈS le BLOC 99 (une seule règle des heures) et le
-- BLOC 100. D'un seul tenant : tout est additif.
--
-- CE QUE CE BLOC NE TOUCHE PAS : aucune colonne existante n'est
-- modifiée ni supprimée, aucune ligne existante n'est réécrite. Il
-- AJOUTE des tables, des colonnes avec une valeur par défaut, des
-- fonctions, et un contrôle sur les congés payés qui ne s'applique
-- qu'à partir du 1er janvier 2027.
--
-- 1. La majoration des heures au-delà : un interrupteur, et une
--    unité (pour-cent ou dirhams par heure). Réglée dans les
--    Paramètres de paie seulement.
-- 2. La ligne de paie modifiée à la main garde ses cotisations.
-- 3. Six nouvelles permissions pour le superviseur.
-- 4. Le compteur de congés : 18 jours par an (1,5 par mois), à
--    partir du 1er janvier 2027, avec blocage au-delà.
-- 5. Les demandes de congé et d'avance. L'administrateur seul décide.
-- 6. Les tenues et le matériel : stock qu'on ne réécrit jamais,
--    dotations, inventaires des sites, demandes.
-- ============================================================


-- ═══════════════ 1. LA MAJORATION AU-DELÀ : MARCHE/ARRÊT, % OU DH ═══════════════

alter table public.parametres_paie
  add column if not exists majoration_sup_active boolean not null default true,
  add column if not exists majoration_sup_mode text not null default 'pourcent';

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'parametres_paie_majoration_sup_mode_check') then
    alter table public.parametres_paie
      add constraint parametres_paie_majoration_sup_mode_check
      check (majoration_sup_mode in ('pourcent', 'dirhams'));
  end if;
end $$;

comment on column public.parametres_paie.majoration_sup_mode is
  'Unité de majoration_heures_sup : « pourcent » du taux horaire, ou « dirhams » ajoutés à chaque heure au-delà.';

-- Figées avec le mois, comme les autres taux : nulles tant que le mois
-- n'a pas été recalculé depuis ce bloc.
alter table public.periodes_paie
  add column if not exists majoration_sup_active boolean,
  add column if not exists majoration_sup_mode text;

create or replace function public.regler_majoration_heures_sup(
  p_company uuid,
  p_active  boolean,
  p_mode    text,
  p_valeur  numeric
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin', 'dev');

  if p_company is null then
    raise exception 'Dites pour quelle société.';
  end if;
  if not public.peut_voir_societe(p_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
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

  insert into public.parametres_paie
    (company_id, majoration_sup_active, majoration_sup_mode, majoration_heures_sup)
  values (p_company, coalesce(p_active, true), p_mode, coalesce(p_valeur, 0))
  on conflict (company_id) do update set
    majoration_sup_active = coalesce(p_active, true),
    majoration_sup_mode   = p_mode,
    majoration_heures_sup = coalesce(p_valeur, 0);

  insert into public.journal (user_id, auteur, action, objet, objet_id,
                              company_id, resume, lien)
  select auth.uid(), p.full_name, 'reglage', 'parametres_paie', p_company, p_company,
         'Majoration des heures au-delà : '
           || case when coalesce(p_active, true)
                   then coalesce(p_valeur, 0)
                        || case when p_mode = 'dirhams' then ' DH par heure' else ' %' end
                   else 'désactivée' end,
         'parametres'
  from public.profiles p where p.user_id = auth.uid();
end;
$$;

revoke all on function public.regler_majoration_heures_sup(uuid, boolean, text, numeric) from public;
grant execute on function public.regler_majoration_heures_sup(uuid, boolean, text, numeric) to authenticated;


-- ── generer_lignes_paie : celle du BLOC 99, et la majoration ci-dessus ──
-- Recopiée telle quelle depuis le BLOC 99 ; seules changent les lignes
-- marquées « BLOC 101 ». Ses deux gardes du BLOC 65 y sont toujours.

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
  -- BLOC 101 : la majoration au-delà se coupe, et se dit en % ou en DH.
  v_maj_actif boolean; v_maj_mode text;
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

  -- BLOC 101 : la majoration au-delà a un interrupteur et une unité,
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
         majoration_sup_active = v_maj_actif, majoration_sup_mode = v_maj_mode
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



-- ═══════════════ 2. LA LIGNE MODIFIÉE À LA MAIN GARDE SES COTISATIONS ═══════════════
--
-- « maj_ligne_paie » date d'avant la C.N.S.S. et l'A.M.O. : quand le
-- bureau tapait une prime ou une retenue, le net était recalculé SANS
-- elles, et l'agent cotisant gagnait d'un coup ses cotisations.
-- Personne n'est touché au 19 décembre 2026 (une seule ligne cotise),
-- mais la retenue d'avance ci-dessous passe par ce calcul.

create or replace function public.maj_ligne_paie(
  p_ligne uuid,
  p_prime numeric default null,
  p_retenue_dette numeric default null,
  p_autres_retenues numeric default null,
  p_observations text default null,
  p_frais_transport numeric default null,
  p_frais_panier numeric default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_statut public.periode_statut;
  v_prime numeric;
  v_dette numeric;
  v_autres numeric;
  v_transport numeric;
  v_panier numeric;
  v_brut numeric;
  v_cotisations numeric;
  v_net numeric;
begin
  perform public.exiger_role('paie', 'admin');

  select pp.statut, lp.salaire_brut, lp.prime, lp.retenue_dette, lp.autres_retenues,
         lp.frais_transport, lp.frais_panier,
         coalesce(lp.retenue_cnss, 0) + coalesce(lp.retenue_amo, 0)
    into v_statut, v_brut, v_prime, v_dette, v_autres, v_transport, v_panier,
         v_cotisations
    from public.lignes_paie lp
    join public.periodes_paie pp on pp.id = lp.periode_id
    where lp.id = p_ligne
    for update of lp;

  if v_brut is null then
    raise exception 'Ligne de paie introuvable.';
  end if;
  if v_statut = 'paie_validee' then
    raise exception 'Cette paie est validée : demandez la réouverture à l''administrateur.';
  end if;

  v_prime     := coalesce(p_prime, v_prime);
  v_dette     := coalesce(p_retenue_dette, v_dette);
  v_autres    := coalesce(p_autres_retenues, v_autres);
  v_transport := coalesce(p_frais_transport, v_transport);
  v_panier    := coalesce(p_frais_panier, v_panier);

  if v_prime < 0 or v_dette < 0 or v_autres < 0 then
    raise exception 'Les montants ne peuvent pas être négatifs.';
  end if;
  if v_transport < 0 or v_panier < 0 then
    raise exception 'Les frais de transport et de panier ne peuvent pas être négatifs.';
  end if;

  -- La même formule que « generer_lignes_paie », cotisations comprises.
  v_net := round(v_brut - v_cotisations + v_prime + v_transport + v_panier
                 - v_dette - v_autres, 2);
  if v_net < 0 then
    raise exception
      'Les retenues (% DH) dépassent le salaire, les primes et les indemnités (% DH) : '
      'le net serait de % DH. Étalez la retenue sur plusieurs mois.',
      to_char(v_dette + v_autres, 'FM999999990.00'),
      to_char(v_brut - v_cotisations + v_prime + v_transport + v_panier, 'FM999999990.00'),
      to_char(v_net, 'FM999999990.00');
  end if;

  update public.lignes_paie
    set prime = v_prime,
        retenue_dette = v_dette,
        autres_retenues = v_autres,
        frais_transport = v_transport,
        frais_panier = v_panier,
        observations = coalesce(nullif(trim(p_observations), ''), observations),
        net_a_payer = v_net
    where id = p_ligne;
end;
$$;

revoke all on function public.maj_ligne_paie(uuid, numeric, numeric, numeric, text, numeric, numeric) from public;
grant execute on function public.maj_ligne_paie(uuid, numeric, numeric, numeric, text, numeric, numeric) to authenticated;


-- ═══════════════ 3. LES PERMISSIONS DU SUPERVISEUR ═══════════════
--
-- Les treize d'avant, à l'identique, et six de plus. Toutes les six
-- sont FERMÉES par défaut : on les ouvre depuis l'écran des réglages
-- superviseurs, pour tous ou pour un seul compte.

create or replace function public.superviseur_permissions_connues()
returns table (permission text, libelle text, defaut boolean)
language sql
immutable
as $$
  select * from (values
    ('saisir_presence',     'Saisir la présence',                         true),
    ('remarque',            'Ajouter une remarque après la saisie',       true),
    ('planifier',           'Planifier les jours de travail',             true),
    -- Fermée depuis le BLOC 85, et réouvrable à tout moment.
    ('proposer_salaire',    'Proposer un salaire',                        false),
    ('ajouter_remplacant',  'Ajouter un remplaçant',                      true),
    ('supprimer_remplacant','Supprimer un remplaçant',                    false),
    ('remplacer_repos',     'Remplacer un agent permanent en jour de repos', true),
    ('demander_sortie',     'Demander la sortie d''un agent',             true),
    ('tout_present',        '« Tout marquer présent »',                   false),
    ('soumettre',           'Soumettre la fiche',                         true),
    ('notes',               'Accéder à ses notes',                        true),
    ('historique',          'Consulter l''historique (30 jours)',         true),
    ('voir_agents',         'Voir les informations des agents de ses sites', true),
    -- BLOC 101
    ('demander_conge',      'Créer des demandes de congé',                false),
    ('demander_avance',     'Créer des demandes d''avance',               false),
    ('voir_soldes_conges',  'Voir les soldes de congé',                   false),
    ('remettre_tenues',     'Remettre et récupérer des tenues',           false),
    ('inventaire_site',     'Faire l''inventaire du site',                false),
    ('demander_materiel',   'Demander du matériel',                       false)
  ) as t(permission, libelle, defaut);
$$;

grant execute on function public.superviseur_permissions_connues() to authenticated;

/* L'agent est-il sur un site que CE superviseur tient aujourd'hui ?
   Rend vrai pour le bureau : la garde ne regarde que le terrain. */
create or replace function public.agent_du_superviseur(p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when coalesce(public.current_user_role()::text, '') <> 'superviseur' then true
    else exists (select 1 from public.employees e
                  where e.id = p_employee
                    and e.site_id is not null
                    and public.superviseur_voit_site(e.site_id))
  end;
$$;

grant execute on function public.agent_du_superviseur(uuid) to authenticated;



-- ═══════════════ 4. LE COMPTEUR DE CONGÉS ═══════════════
--
-- 18 jours par an, acquis à raison de 1,5 par mois. LE COMPTEUR NE
-- DÉMARRE QU'AU 1ER JANVIER 2027 : rien avant cette date n'est compté,
-- rien n'est bloqué, et l'historique reste tel qu'il est.
--
-- Un jour de congé, c'est une case « C » au pointage. Un congé saisi
-- mais pas encore en vigueur (son engagement signé n'est pas déposé)
-- compte aussi, comme PRÉVU : sinon on en poserait deux de dix jours
-- sans que rien ne bronche.

create or replace function public.conges_debut_compteur()
returns date
language sql
immutable
as $$ select date '2027-01-01' $$;

grant execute on function public.conges_debut_compteur() to authenticated;

/* Les jours qu'une période consommerait, pour une année donnée : tous
   les jours du calendrier, moins le jour de repos de l'agent — la même
   règle que « appliquer_conge ». */
create or replace function public.jours_conge_periode(
  p_employee uuid, p_debut date, p_fin date, p_annee integer)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int
    from generate_series(
           greatest(p_debut, make_date(p_annee, 1, 1), public.conges_debut_compteur()),
           least(p_fin, make_date(p_annee, 12, 31)),
           interval '1 day') as g(j)
    left join public.employees e on e.id = p_employee
   where e.jour_de_repos is null
      or extract(isodow from g.j)::int <> e.jour_de_repos;
$$;

grant execute on function public.jours_conge_periode(uuid, date, date, integer) to authenticated;

/* Pris + prévus, pour une année. */
create or replace function public.conges_utilises(p_employee uuid, p_annee integer)
returns table (pris integer, prevus integer)
language sql
stable
security definer
set search_path = public
as $$
  select
    (select count(*)::int from public.pointages p
      where p.employee_id = p_employee
        and p.type_garde = 'C'
        and p.status <> 'refused'
        and p.pointed_on >= greatest(make_date(p_annee, 1, 1), public.conges_debut_compteur())
        and p.pointed_on <= make_date(p_annee, 12, 31)),
    (select coalesce(sum(public.jours_conge_periode(g.employee_id, g.date_debut,
                                                    g.date_fin, p_annee)), 0)::int
       from public.conges g
      where g.employee_id = p_employee
        and g.type = 'C'
        and g.date_fin >= greatest(make_date(p_annee, 1, 1), public.conges_debut_compteur())
        and g.date_debut <= make_date(p_annee, 12, 31)
        -- Pas encore inscrit au pointage : sinon il serait compté deux fois.
        and not exists (select 1 from public.pointages p where p.conge_id = g.id));
$$;

grant execute on function public.conges_utilises(uuid, integer) to authenticated;

/* LE PLAFOND, vérifié pour chaque année que touche une période. */
create or replace function public.verifier_plafond_conge(
  p_employee uuid, p_debut date, p_fin date)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_annee integer;
  v_u record;
  v_nouveaux integer;
begin
  if p_fin < public.conges_debut_compteur() then
    return;
  end if;
  for v_annee in
    select generate_series(
      extract(year from greatest(p_debut, public.conges_debut_compteur()))::int,
      extract(year from p_fin)::int)
  loop
    v_nouveaux := public.jours_conge_periode(p_employee, p_debut, p_fin, v_annee);
    select * into v_u from public.conges_utilises(p_employee, v_annee);
    if v_u.pris + v_u.prevus + v_nouveaux > 18 then
      raise exception 'Plafond de 18 jours de congé dépassé pour % : % jours déjà pris ou prévus, % de plus.',
        v_annee, v_u.pris + v_u.prevus, v_nouveaux;
    end if;
  end loop;
end;
$$;

grant execute on function public.verifier_plafond_conge(uuid, date, date) to authenticated;

/* LA CASE « C » POSÉE À LA MAIN dans la grille compte aussi. Les cases
   écrites par un congé enregistré (conge_id renseigné) ont déjà été
   comptées à son enregistrement : on ne les recompte pas. */
create or replace function public.pointage_plafond_conge()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_u record;
  v_annee integer;
begin
  if new.type_garde is distinct from 'C'
     or new.conge_id is not null
     or new.status = 'refused'
     or new.pointed_on < public.conges_debut_compteur() then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.type_garde = 'C' and old.pointed_on = new.pointed_on
     and old.status <> 'refused' then
    return new;
  end if;
  v_annee := extract(year from new.pointed_on)::int;
  select * into v_u from public.conges_utilises(new.employee_id, v_annee);
  if v_u.pris + v_u.prevus >= 18 then
    raise exception 'Plafond de 18 jours de congé dépassé pour % : % jours déjà pris ou prévus, % de plus.',
      v_annee, v_u.pris + v_u.prevus, 1;
  end if;
  return new;
end;
$$;

drop trigger if exists pointages_plafond_conge on public.pointages;
create trigger pointages_plafond_conge
  before insert or update of type_garde, pointed_on, status on public.pointages
  for each row execute function public.pointage_plafond_conge();

/* « creer_conge », tel qu'au BLOC 24, avec le plafond en plus. */
create or replace function public.creer_conge(
  p_employee_id uuid,
  p_date_debut date,
  p_date_fin date,
  p_type text default 'C',
  p_motif text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_conge uuid;
begin
  perform public.exiger_role('validator', 'admin');

  if coalesce(p_type, '') not in ('C', 'M') then
    raise exception 'Type de congé invalide.';
  end if;
  if p_date_fin < p_date_debut then
    raise exception 'La date de fin doit être après la date de début.';
  end if;
  if p_date_fin - p_date_debut > 365 then
    raise exception 'Période trop longue (365 jours maximum).';
  end if;

  select company_id into v_company from public.employees where id = p_employee_id;
  if v_company is null then
    raise exception 'Employé introuvable.';
  end if;

  perform public.assert_mois_ouvert(v_company, p_date_debut);
  perform public.assert_mois_ouvert(v_company, p_date_fin);

  -- Deux congés ne peuvent pas se chevaucher, signés ou non.
  if exists (select 1 from public.conges g
              where g.employee_id = p_employee_id
                and g.date_debut <= p_date_fin
                and g.date_fin  >= p_date_debut) then
    raise exception 'Cette période chevauche un congé déjà enregistré.';
  end if;

  -- BLOC 101 : 18 jours par an, à partir de 2027.
  if p_type = 'C' then
    perform public.verifier_plafond_conge(p_employee_id, p_date_debut, p_date_fin);
  end if;

  insert into public.conges
    (company_id, employee_id, type, date_debut, date_fin, motif, jours, created_by)
  values (v_company, p_employee_id, p_type, p_date_debut, p_date_fin,
          nullif(trim(coalesce(p_motif, '')), ''), 0, auth.uid())
  returning id into v_conge;

  -- Le congé est enregistré, pas encore en vigueur : les jours ne
  -- s'inscriront au pointage qu'au dépôt de l'engagement signé.
  return v_conge;
end;
$$;

/* LE SUIVI : une ligne par agent présent dans la société.
   Acquis = 1,5 par mois écoulé depuis le début du compteur (ou
   l'embauche si elle est plus tardive), sans dépasser 18. */
create or replace function public.soldes_conges(
  p_company uuid,
  p_annee integer,
  p_site uuid default null
)
returns table (
  employee_id uuid,
  matricule integer,
  nom_prenom text,
  site_id uuid,
  site_nom text,
  date_embauche date,
  acquis numeric,
  pris integer,
  prevus integer,
  reste numeric,
  demandes_en_attente integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_aujourdhui date := (now() at time zone 'Africa/Casablanca')::date;
  v_role text := coalesce(public.current_user_role()::text, '');
begin
  if v_role = 'superviseur' then
    perform public.exiger_superviseur_peut('voir_soldes_conges');
  else
    perform public.exiger_role('validator', 'admin', 'rh', 'paie');
  end if;
  if not public.peut_voir_societe(p_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  return query
  select e.id, e.matricule, e.nom_prenom, e.site_id, s.name,
         e.date_embauche,
         least(18::numeric, 1.5 * greatest(0,
           case
             when v_aujourdhui < greatest(make_date(p_annee, 1, 1),
                                          public.conges_debut_compteur(),
                                          coalesce(e.date_embauche, make_date(p_annee, 1, 1)))
               then 0
             else (extract(year from least(v_aujourdhui, make_date(p_annee, 12, 31)))::int * 12
                   + extract(month from least(v_aujourdhui, make_date(p_annee, 12, 31)))::int)
                - (extract(year from greatest(make_date(p_annee, 1, 1),
                                              public.conges_debut_compteur(),
                                              coalesce(e.date_embauche, make_date(p_annee, 1, 1))))::int * 12
                   + extract(month from greatest(make_date(p_annee, 1, 1),
                                                 public.conges_debut_compteur(),
                                                 coalesce(e.date_embauche, make_date(p_annee, 1, 1))))::int)
                + 1
           end))::numeric,
         u.pris, u.prevus,
         (18 - u.pris - u.prevus)::numeric,
         (select count(*)::int from public.demandes_conge d
           where d.employee_id = e.id and d.statut = 'en_attente')
    from public.employees e
    left join public.sites s on s.id = e.site_id
    cross join lateral public.conges_utilises(e.id, p_annee) u
   where e.company_id = p_company
     and e.archive_le is null
     and (e.date_sortie is null or e.date_sortie >= make_date(p_annee, 1, 1))
     and (p_site is null or e.site_id = p_site)
     and (v_role <> 'superviseur'
          or (e.site_id is not null and public.superviseur_voit_site(e.site_id)))
   order by e.nom_prenom;
end;
$$;


revoke all on function public.jours_conge_periode(uuid, date, date, integer) from public, authenticated;
revoke all on function public.conges_utilises(uuid, integer) from public, authenticated;
revoke all on function public.verifier_plafond_conge(uuid, date, date) from public, authenticated;
revoke all on function public.soldes_conges(uuid, integer, uuid) from public;
grant execute on function public.soldes_conges(uuid, integer, uuid) to authenticated;


-- ═══════════════ 5. LES DEMANDES DE CONGÉ ET D'AVANCE ═══════════════
--
-- Le superviseur (ou le bureau) DEMANDE ; l'administrateur SEUL
-- décide. Une demande refusée l'est toujours avec un motif, que le
-- superviseur lit sur son téléphone.

create table if not exists public.demandes_conge (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  date_debut date not null,
  date_fin date not null,
  motif text,
  statut text not null default 'en_attente'
    check (statut in ('en_attente', 'approuvee', 'refusee')),
  demande_par uuid references public.profiles(user_id) on delete set null,
  demande_le timestamptz not null default now(),
  decide_par uuid references public.profiles(user_id) on delete set null,
  decide_le timestamptz,
  motif_decision text,
  conge_id uuid references public.conges(id) on delete set null,
  check (date_fin >= date_debut)
);

create index if not exists demandes_conge_societe
  on public.demandes_conge (company_id, statut, demande_le desc);
create index if not exists demandes_conge_agent
  on public.demandes_conge (employee_id);

create table if not exists public.demandes_avance (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  montant numeric(10, 2) not null check (montant > 0),
  date_avance date not null default ((now() at time zone 'Africa/Casablanca')::date),
  motif text,
  statut text not null default 'en_attente'
    check (statut in ('en_attente', 'approuvee', 'refusee')),
  demande_par uuid references public.profiles(user_id) on delete set null,
  demande_le timestamptz not null default now(),
  decide_par uuid references public.profiles(user_id) on delete set null,
  decide_le timestamptz,
  motif_decision text,
  -- La retenue dans la colonne Dette : faite, ou à faire (mois sans
  -- ligne de paie, ou net qui passerait sous zéro).
  deduction text check (deduction in ('deduite', 'a_deduire')),
  deduite_ligne uuid references public.lignes_paie(id) on delete set null,
  deduite_le timestamptz
);

create index if not exists demandes_avance_societe
  on public.demandes_avance (company_id, statut, demande_le desc);
create index if not exists demandes_avance_agent
  on public.demandes_avance (employee_id);

alter table public.demandes_conge enable row level security;
alter table public.demandes_avance enable row level security;

drop policy if exists demandes_conge_select on public.demandes_conge;
create policy demandes_conge_select on public.demandes_conge
  for select to authenticated
  using (public.peut_voir_societe(company_id)
         and (coalesce(public.current_user_role()::text, '') <> 'superviseur'
              or demande_par = auth.uid()));

drop policy if exists demandes_avance_select on public.demandes_avance;
create policy demandes_avance_select on public.demandes_avance
  for select to authenticated
  using (public.peut_voir_societe(company_id)
         and (coalesce(public.current_user_role()::text, '') <> 'superviseur'
              or demande_par = auth.uid()));

-- Écritures : uniquement par les fonctions ci-dessous.

create or replace function public.demander_conge(
  p_employee uuid,
  p_debut date,
  p_fin date,
  p_motif text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_nom text;
  v_id uuid;
begin
  perform public.exiger_role('superviseur', 'validator', 'rh', 'admin');
  perform public.exiger_superviseur_peut('demander_conge');

  select e.company_id, e.nom_prenom into v_company, v_nom
    from public.employees e where e.id = p_employee;
  if v_company is null then
    raise exception 'Agent introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if not public.agent_du_superviseur(p_employee) then
    raise exception 'Cet agent n''est pas sur un site qui vous est confié.';
  end if;
  if p_debut is null or p_fin is null then
    raise exception 'Les dates du congé sont obligatoires.';
  end if;
  if p_fin < p_debut then
    raise exception 'La date de fin doit être après la date de début.';
  end if;
  if p_fin - p_debut > 60 then
    raise exception 'Un congé de plus de soixante jours se demande au bureau.';
  end if;
  if exists (select 1 from public.demandes_conge d
              where d.employee_id = p_employee and d.statut = 'en_attente') then
    raise exception 'Une demande est déjà en attente pour %.', v_nom;
  end if;

  -- Le plafond se dit dès la demande : inutile de faire attendre un
  -- refus que la base donnerait de toute façon à l'approbation.
  perform public.verifier_plafond_conge(p_employee, p_debut, p_fin);

  insert into public.demandes_conge
    (company_id, employee_id, date_debut, date_fin, motif, demande_par)
  values (v_company, p_employee, p_debut, p_fin, nullif(trim(p_motif), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.demander_conge(uuid, date, date, text) from public;
grant execute on function public.demander_conge(uuid, date, date, text) to authenticated;

create or replace function public.demander_avance(
  p_employee uuid,
  p_montant numeric,
  p_motif text default null,
  p_date date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_nom text;
  v_id uuid;
begin
  perform public.exiger_role('superviseur', 'validator', 'rh', 'admin');
  perform public.exiger_superviseur_peut('demander_avance');

  select e.company_id, e.nom_prenom into v_company, v_nom
    from public.employees e where e.id = p_employee;
  if v_company is null then
    raise exception 'Agent introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if not public.agent_du_superviseur(p_employee) then
    raise exception 'Cet agent n''est pas sur un site qui vous est confié.';
  end if;
  if p_montant is null or p_montant <= 0 then
    raise exception 'Le montant de l''avance doit être positif.';
  end if;
  if p_montant > 100000 then
    raise exception 'Le montant de l''avance est trop élevé.';
  end if;
  if exists (select 1 from public.demandes_avance d
              where d.employee_id = p_employee and d.statut = 'en_attente') then
    raise exception 'Une demande est déjà en attente pour %.', v_nom;
  end if;

  insert into public.demandes_avance
    (company_id, employee_id, montant, date_avance, motif, demande_par)
  values (v_company, p_employee, round(p_montant, 2),
          coalesce(p_date, (now() at time zone 'Africa/Casablanca')::date),
          nullif(trim(p_motif), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.demander_avance(uuid, numeric, text, date) from public;
grant execute on function public.demander_avance(uuid, numeric, text, date) to authenticated;

/* Retirer sa propre demande tant que personne n'a tranché. */
create or replace function public.annuler_ma_demande(p_genre text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_genre = 'conge' then
    delete from public.demandes_conge
     where id = p_id and statut = 'en_attente'
       and (demande_par = auth.uid()
            or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'));
  elsif p_genre = 'avance' then
    delete from public.demandes_avance
     where id = p_id and statut = 'en_attente'
       and (demande_par = auth.uid()
            or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'));
  elsif p_genre = 'materiel' then
    delete from public.demandes_materiel
     where id = p_id and statut = 'en_attente'
       and (demande_par = auth.uid()
            or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'));
  else
    raise exception 'Genre de demande inconnu.';
  end if;
  if not found then
    raise exception 'Cette demande n''est plus en attente.';
  end if;
end;
$$;

revoke all on function public.annuler_ma_demande(text, uuid) from public;
grant execute on function public.annuler_ma_demande(text, uuid) to authenticated;

/* L'ADMINISTRATEUR TRANCHE UN CONGÉ. Approuver crée le congé, avec
   toutes les règles de « creer_conge » : mois ouvert, pas de
   chevauchement, plafond. Le congé entre ensuite en vigueur comme
   les autres, au dépôt de l'engagement signé. */
create or replace function public.decider_demande_conge(
  p_id uuid,
  p_approuver boolean,
  p_motif text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_d public.demandes_conge%rowtype;
  v_conge uuid;
begin
  perform public.exiger_role('admin');

  select * into v_d from public.demandes_conge where id = p_id for update;
  if v_d.id is null then
    raise exception 'Demande introuvable.';
  end if;
  if v_d.statut <> 'en_attente' then
    raise exception 'Cette demande a déjà été tranchée.';
  end if;
  if not public.peut_voir_societe(v_d.company_id) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if not p_approuver and nullif(trim(p_motif), '') is null then
    raise exception 'Un refus se motive : le superviseur le lira.';
  end if;

  if p_approuver then
    v_conge := public.creer_conge(v_d.employee_id, v_d.date_debut, v_d.date_fin, 'C',
                                  coalesce(v_d.motif, 'Demande de congé'));
  end if;

  update public.demandes_conge
     set statut = case when p_approuver then 'approuvee' else 'refusee' end,
         decide_par = auth.uid(), decide_le = now(),
         motif_decision = nullif(trim(p_motif), ''),
         conge_id = v_conge
   where id = p_id;
  return v_conge;
end;
$$;

revoke all on function public.decider_demande_conge(uuid, boolean, text) from public;
grant execute on function public.decider_demande_conge(uuid, boolean, text) to authenticated;

/* LA RETENUE D'UNE AVANCE DANS LA COLONNE DETTE.
   Seulement dans un mois encore ouvert (ni validé, ni envoyé à la
   validation). Si la ligne n'existe pas encore, ou si le net passait
   sous zéro, l'avance reste « à déduire » : on la retente plus tard. */
create or replace function public.deduire_avance(p_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_d public.demandes_avance%rowtype;
  v_ligne record;
begin
  perform public.exiger_role('admin');

  select * into v_d from public.demandes_avance where id = p_id for update;
  if v_d.id is null then
    raise exception 'Demande introuvable.';
  end if;
  if v_d.statut <> 'approuvee' then
    raise exception 'Seule une avance approuvée se déduit.';
  end if;
  if v_d.deduction = 'deduite' then
    return 'deduite';
  end if;

  select lp.id, lp.net_a_payer into v_ligne
    from public.lignes_paie lp
    join public.periodes_paie pp on pp.id = lp.periode_id
   where lp.employee_id = v_d.employee_id
     and pp.company_id = v_d.company_id
     and pp.annee = extract(year from v_d.date_avance)::int
     and pp.mois = extract(month from v_d.date_avance)::int
     and pp.statut in ('ouvert', 'pointage_valide')
   order by pp.statut = 'ouvert' desc
   limit 1
   for update of lp;

  if v_ligne.id is null or v_ligne.net_a_payer - v_d.montant < 0 then
    update public.demandes_avance set deduction = 'a_deduire' where id = p_id;
    return 'a_deduire';
  end if;

  update public.lignes_paie
     set retenue_dette = retenue_dette + v_d.montant,
         net_a_payer = round(net_a_payer - v_d.montant, 2)
   where id = v_ligne.id;

  update public.demandes_avance
     set deduction = 'deduite', deduite_ligne = v_ligne.id, deduite_le = now()
   where id = p_id;
  return 'deduite';
end;
$$;

revoke all on function public.deduire_avance(uuid) from public;
grant execute on function public.deduire_avance(uuid) to authenticated;

create or replace function public.decider_demande_avance(
  p_id uuid,
  p_approuver boolean,
  p_motif text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_d public.demandes_avance%rowtype;
begin
  perform public.exiger_role('admin');

  select * into v_d from public.demandes_avance where id = p_id for update;
  if v_d.id is null then
    raise exception 'Demande introuvable.';
  end if;
  if v_d.statut <> 'en_attente' then
    raise exception 'Cette demande a déjà été tranchée.';
  end if;
  if not public.peut_voir_societe(v_d.company_id) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if not p_approuver then
    if nullif(trim(p_motif), '') is null then
      raise exception 'Un refus se motive : le superviseur le lira.';
    end if;
    update public.demandes_avance
       set statut = 'refusee', decide_par = auth.uid(), decide_le = now(),
           motif_decision = trim(p_motif)
     where id = p_id;
    return 'refusee';
  end if;

  update public.demandes_avance
     set statut = 'approuvee', decide_par = auth.uid(), decide_le = now(),
         motif_decision = nullif(trim(p_motif), '')
   where id = p_id;

  -- L'avance est une dette de l'agent : elle s'inscrit sur sa fiche,
  -- et la validation de la paie la rembourse au fil des retenues.
  update public.employees set dette = dette + v_d.montant where id = v_d.employee_id;

  return public.deduire_avance(p_id);
end;
$$;

revoke all on function public.decider_demande_avance(uuid, boolean, text) from public;
grant execute on function public.decider_demande_avance(uuid, boolean, text) to authenticated;

/* Les listes, pour le bureau et pour le superviseur. */
create or replace function public.demandes_conge_liste(p_company uuid)
returns table (
  id uuid, employee_id uuid, matricule integer, agent text, site_id uuid, site text,
  date_debut date, date_fin date, jours integer, motif text, statut text,
  demande_par text, demande_le timestamptz, decide_par text, decide_le timestamptz,
  motif_decision text, conge_id uuid
)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.employee_id, e.matricule, e.nom_prenom, e.site_id, coalesce(s.name, '—'),
         d.date_debut, d.date_fin,
         (d.date_fin - d.date_debut + 1)::int,
         d.motif, d.statut,
         coalesce(p.full_name, p.username, '—'), d.demande_le,
         coalesce(q.full_name, q.username), d.decide_le, d.motif_decision, d.conge_id
    from public.demandes_conge d
    join public.employees e on e.id = d.employee_id
    left join public.sites s on s.id = e.site_id
    left join public.profiles p on p.user_id = d.demande_par
    left join public.profiles q on q.user_id = d.decide_par
   where d.company_id = p_company
     and public.peut_voir_societe(d.company_id)
     and (coalesce(public.current_user_role()::text, '') <> 'superviseur'
          or d.demande_par = auth.uid())
   order by (d.statut = 'en_attente') desc, d.demande_le desc
   limit 500;
$$;

grant execute on function public.demandes_conge_liste(uuid) to authenticated;

create or replace function public.demandes_avance_liste(p_company uuid)
returns table (
  id uuid, employee_id uuid, matricule integer, agent text, site_id uuid, site text,
  montant numeric, date_avance date, motif text, statut text,
  demande_par text, demande_le timestamptz, decide_par text, decide_le timestamptz,
  motif_decision text, deduction text, dette_actuelle numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.employee_id, e.matricule, e.nom_prenom, e.site_id, coalesce(s.name, '—'),
         d.montant, d.date_avance, d.motif, d.statut,
         coalesce(p.full_name, p.username, '—'), d.demande_le,
         coalesce(q.full_name, q.username), d.decide_le, d.motif_decision,
         d.deduction, e.dette
    from public.demandes_avance d
    join public.employees e on e.id = d.employee_id
    left join public.sites s on s.id = e.site_id
    left join public.profiles p on p.user_id = d.demande_par
    left join public.profiles q on q.user_id = d.decide_par
   where d.company_id = p_company
     and public.peut_voir_societe(d.company_id)
     and (coalesce(public.current_user_role()::text, '') <> 'superviseur'
          or d.demande_par = auth.uid())
   order by (d.statut = 'en_attente') desc, d.demande_le desc
   limit 500;
$$;

grant execute on function public.demandes_avance_liste(uuid) to authenticated;

/* Ce que le superviseur a demandé, toutes sociétés confondues. */
create or replace function public.mes_demandes_conge_avance()
returns table (
  id uuid, genre text, agent text, site text, du date, au date, montant numeric,
  statut text, motif text, motif_decision text, demande_le timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select * from (
    select d.id, 'conge'::text, e.nom_prenom, coalesce(s.name, '—'),
           d.date_debut, d.date_fin, null::numeric, d.statut, d.motif,
           d.motif_decision, d.demande_le
      from public.demandes_conge d
      join public.employees e on e.id = d.employee_id
      left join public.sites s on s.id = e.site_id
     where d.demande_par = auth.uid()
    union all
    select d.id, 'avance', e.nom_prenom, coalesce(s.name, '—'),
           d.date_avance, null, d.montant, d.statut, d.motif,
           d.motif_decision, d.demande_le
      from public.demandes_avance d
      join public.employees e on e.id = d.employee_id
      left join public.sites s on s.id = e.site_id
     where d.demande_par = auth.uid()
  ) x
  order by 11 desc
  limit 60;
$$;

grant execute on function public.mes_demandes_conge_avance() to authenticated;



-- ═══════════════ 6. LES TENUES ET LE MATÉRIEL ═══════════════
--
-- LE STOCK NE SE RÉÉCRIT JAMAIS. Chaque entrée, chaque remise à un
-- agent, chaque retour est une ligne de plus ; le stock est leur somme.
-- Une erreur se corrige par un ajustement, qui reste visible — on sait
-- toujours qui a sorti quoi, et quand.

create table if not exists public.articles_materiel (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  nom text not null check (length(trim(nom)) > 0),
  categorie text not null default 'tenue' check (categorie in ('tenue', 'materiel')),
  taille text,
  seuil_alerte integer not null default 0 check (seuil_alerte >= 0),
  actif boolean not null default true,
  cree_par uuid references public.profiles(user_id) on delete set null,
  cree_le timestamptz not null default now()
);

create unique index if not exists articles_materiel_unique
  on public.articles_materiel (company_id, lower(trim(nom)), lower(coalesce(trim(taille), '')));

create table if not exists public.mouvements_materiel (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  article_id uuid not null references public.articles_materiel(id) on delete restrict,
  -- Positif : entre au stock. Négatif : en sort.
  quantite integer not null check (quantite <> 0),
  nature text not null
    check (nature in ('entree', 'dotation', 'retour', 'livraison', 'ajustement')),
  employee_id uuid references public.employees(id) on delete set null,
  site_id uuid references public.sites(id) on delete set null,
  motif text,
  -- Une photo réduite (image encodée), facultative : l'état d'une tenue
  -- rendue, le bon de livraison.
  photo text check (photo is null or length(photo) <= 700000),
  par uuid references public.profiles(user_id) on delete set null,
  le timestamptz not null default now()
);

create index if not exists mouvements_materiel_article
  on public.mouvements_materiel (article_id, le desc);
create index if not exists mouvements_materiel_agent
  on public.mouvements_materiel (employee_id) where employee_id is not null;
create index if not exists mouvements_materiel_societe
  on public.mouvements_materiel (company_id, le desc);

/* Ni modification, ni suppression : c'est un registre. */
create or replace function public.registre_sans_retouche()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Le registre du stock ne se modifie pas : passez un ajustement.';
end;
$$;

drop trigger if exists mouvements_materiel_sans_retouche on public.mouvements_materiel;
create trigger mouvements_materiel_sans_retouche
  before update or delete on public.mouvements_materiel
  for each row execute function public.registre_sans_retouche();

create table if not exists public.inventaires_site (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  site_id uuid not null references public.sites(id) on delete cascade,
  fait_le date not null default ((now() at time zone 'Africa/Casablanca')::date),
  remarque text,
  photo text check (photo is null or length(photo) <= 700000),
  par uuid references public.profiles(user_id) on delete set null,
  cree_le timestamptz not null default now()
);

create index if not exists inventaires_site_societe
  on public.inventaires_site (company_id, fait_le desc);

create table if not exists public.inventaires_site_lignes (
  id uuid primary key default gen_random_uuid(),
  inventaire_id uuid not null references public.inventaires_site(id) on delete cascade,
  article_id uuid references public.articles_materiel(id) on delete set null,
  libelle text not null,
  quantite integer not null check (quantite >= 0),
  etat text not null default 'bon' check (etat in ('bon', 'use', 'hors_service'))
);

create table if not exists public.demandes_materiel (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  site_id uuid not null references public.sites(id) on delete cascade,
  article_id uuid references public.articles_materiel(id) on delete set null,
  libelle text not null,
  quantite integer not null default 1 check (quantite > 0),
  motif text,
  photo text check (photo is null or length(photo) <= 700000),
  statut text not null default 'en_attente'
    check (statut in ('en_attente', 'acceptee', 'refusee', 'livree')),
  demande_par uuid references public.profiles(user_id) on delete set null,
  demande_le timestamptz not null default now(),
  decide_par uuid references public.profiles(user_id) on delete set null,
  decide_le timestamptz,
  motif_decision text
);

create index if not exists demandes_materiel_societe
  on public.demandes_materiel (company_id, statut, demande_le desc);

alter table public.articles_materiel enable row level security;
alter table public.mouvements_materiel enable row level security;
alter table public.inventaires_site enable row level security;
alter table public.inventaires_site_lignes enable row level security;
alter table public.demandes_materiel enable row level security;

drop policy if exists articles_materiel_select on public.articles_materiel;
create policy articles_materiel_select on public.articles_materiel
  for select to authenticated using (public.peut_voir_societe(company_id));

drop policy if exists mouvements_materiel_select on public.mouvements_materiel;
create policy mouvements_materiel_select on public.mouvements_materiel
  for select to authenticated using (public.peut_voir_societe(company_id));

drop policy if exists inventaires_site_select on public.inventaires_site;
create policy inventaires_site_select on public.inventaires_site
  for select to authenticated using (public.peut_voir_societe(company_id));

drop policy if exists inventaires_site_lignes_select on public.inventaires_site_lignes;
create policy inventaires_site_lignes_select on public.inventaires_site_lignes
  for select to authenticated
  using (exists (select 1 from public.inventaires_site i
                  where i.id = inventaire_id and public.peut_voir_societe(i.company_id)));

drop policy if exists demandes_materiel_select on public.demandes_materiel;
create policy demandes_materiel_select on public.demandes_materiel
  for select to authenticated
  using (public.peut_voir_societe(company_id)
         and (coalesce(public.current_user_role()::text, '') <> 'superviseur'
              or demande_par = auth.uid()));

-- ── Le catalogue ──

create or replace function public.enregistrer_article_materiel(
  p_company uuid,
  p_id uuid,
  p_nom text,
  p_categorie text,
  p_taille text,
  p_seuil integer,
  p_actif boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform public.exiger_role('validator', 'admin');
  if not public.peut_voir_societe(p_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if nullif(trim(p_nom), '') is null then
    raise exception 'Donnez un nom à l''article.';
  end if;
  if coalesce(p_categorie, '') not in ('tenue', 'materiel') then
    raise exception 'Choisissez « tenue » ou « matériel ».';
  end if;

  if p_id is null then
    insert into public.articles_materiel
      (company_id, nom, categorie, taille, seuil_alerte, actif, cree_par)
    values (p_company, trim(p_nom), p_categorie, nullif(trim(p_taille), ''),
            greatest(coalesce(p_seuil, 0), 0), coalesce(p_actif, true), auth.uid())
    returning id into v_id;
  else
    update public.articles_materiel
       set nom = trim(p_nom), categorie = p_categorie,
           taille = nullif(trim(p_taille), ''),
           seuil_alerte = greatest(coalesce(p_seuil, 0), 0),
           actif = coalesce(p_actif, true)
     where id = p_id and company_id = p_company
    returning id into v_id;
    if v_id is null then
      raise exception 'Article introuvable.';
    end if;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'Cet article existe déjà dans cette taille.';
end;
$$;

revoke all on function public.enregistrer_article_materiel(uuid, uuid, text, text, text, integer, boolean) from public;
grant execute on function public.enregistrer_article_materiel(uuid, uuid, text, text, text, integer, boolean) to authenticated;

-- ── Le stock ──

create or replace function public.stock_article(p_article uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(quantite), 0)::int
    from public.mouvements_materiel where article_id = p_article;
$$;

grant execute on function public.stock_article(uuid) to authenticated;

/* Ce qu'un agent détient d'un article : remis moins rendu. */
create or replace function public.detenu_par_agent(p_article uuid, p_employee uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(-sum(quantite), 0)::int
    from public.mouvements_materiel
   where article_id = p_article and employee_id = p_employee
     and nature in ('dotation', 'retour');
$$;

grant execute on function public.detenu_par_agent(uuid, uuid) to authenticated;

create or replace function public.stock_materiel(p_company uuid)
returns table (
  article_id uuid, nom text, categorie text, taille text, seuil_alerte integer,
  actif boolean, stock integer, chez_les_agents integer, alerte boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.nom, a.categorie, a.taille, a.seuil_alerte, a.actif,
         coalesce(sum(m.quantite), 0)::int,
         coalesce(-sum(m.quantite) filter (where m.nature in ('dotation', 'retour')), 0)::int,
         a.actif and coalesce(sum(m.quantite), 0) <= a.seuil_alerte
    from public.articles_materiel a
    left join public.mouvements_materiel m on m.article_id = a.id
   where a.company_id = p_company
     and public.peut_voir_societe(p_company)
   group by a.id
   order by a.categorie, a.nom, a.taille;
$$;

grant execute on function public.stock_materiel(uuid) to authenticated;

/* Une entrée au stock, ou un ajustement (signé) par l'administrateur. */
create or replace function public.mouvement_stock(
  p_article uuid,
  p_quantite integer,
  p_nature text,
  p_motif text default null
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
  if p_nature = 'entree' then
    perform public.exiger_role('validator', 'admin');
    if coalesce(p_quantite, 0) <= 0 then
      raise exception 'Une entrée au stock se compte en positif.';
    end if;
  elsif p_nature = 'ajustement' then
    perform public.exiger_role('admin');
    if coalesce(p_quantite, 0) = 0 then
      raise exception 'Un ajustement de zéro ne change rien.';
    end if;
    if nullif(trim(p_motif), '') is null then
      raise exception 'Un ajustement se justifie : dites pourquoi.';
    end if;
  else
    raise exception 'Mouvement inconnu.';
  end if;

  select company_id into v_company from public.articles_materiel where id = p_article;
  if v_company is null then
    raise exception 'Article introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if p_nature = 'ajustement' and public.stock_article(p_article) + p_quantite < 0 then
    raise exception 'Le stock ne peut pas passer sous zéro.';
  end if;

  insert into public.mouvements_materiel
    (company_id, article_id, quantite, nature, motif, par)
  values (v_company, p_article, p_quantite, p_nature, nullif(trim(p_motif), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.mouvement_stock(uuid, integer, text, text) from public;
grant execute on function public.mouvement_stock(uuid, integer, text, text) to authenticated;

-- ── Les dotations : remettre, récupérer ──

create or replace function public.remettre_tenue(
  p_article uuid,
  p_employee uuid,
  p_quantite integer,
  p_motif text default null,
  p_photo text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_e_company uuid;
  v_site uuid;
  v_id uuid;
begin
  perform public.exiger_role('superviseur', 'validator', 'admin');
  perform public.exiger_superviseur_peut('remettre_tenues');

  select company_id into v_company from public.articles_materiel
   where id = p_article and actif;
  if v_company is null then
    raise exception 'Article introuvable.';
  end if;
  select company_id, site_id into v_e_company, v_site
    from public.employees where id = p_employee;
  if v_e_company is null then
    raise exception 'Agent introuvable.';
  end if;
  if v_e_company <> v_company or not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if not public.agent_du_superviseur(p_employee) then
    raise exception 'Cet agent n''est pas sur un site qui vous est confié.';
  end if;
  if coalesce(p_quantite, 0) <= 0 then
    raise exception 'La quantité doit être positive.';
  end if;
  -- Personne ne prend en même temps le dernier pantalon.
  perform 1 from public.articles_materiel where id = p_article for update;
  if public.stock_article(p_article) < p_quantite then
    raise exception 'Stock insuffisant : il en reste %.', public.stock_article(p_article);
  end if;

  insert into public.mouvements_materiel
    (company_id, article_id, quantite, nature, employee_id, site_id, motif, photo, par)
  values (v_company, p_article, -p_quantite, 'dotation', p_employee, v_site,
          nullif(trim(p_motif), ''), p_photo, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.remettre_tenue(uuid, uuid, integer, text, text) from public;
grant execute on function public.remettre_tenue(uuid, uuid, integer, text, text) to authenticated;

create or replace function public.recuperer_tenue(
  p_article uuid,
  p_employee uuid,
  p_quantite integer,
  p_motif text default null,
  p_photo text default null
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
  v_detenu integer;
begin
  perform public.exiger_role('superviseur', 'validator', 'admin');
  perform public.exiger_superviseur_peut('remettre_tenues');

  select company_id into v_company from public.articles_materiel where id = p_article;
  if v_company is null then
    raise exception 'Article introuvable.';
  end if;
  select site_id into v_site from public.employees where id = p_employee;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if not public.agent_du_superviseur(p_employee) then
    raise exception 'Cet agent n''est pas sur un site qui vous est confié.';
  end if;
  if coalesce(p_quantite, 0) <= 0 then
    raise exception 'La quantité doit être positive.';
  end if;
  v_detenu := public.detenu_par_agent(p_article, p_employee);
  if p_quantite > v_detenu then
    raise exception 'Cet agent n''en détient que %.', v_detenu;
  end if;

  insert into public.mouvements_materiel
    (company_id, article_id, quantite, nature, employee_id, site_id, motif, photo, par)
  values (v_company, p_article, p_quantite, 'retour', p_employee, v_site,
          nullif(trim(p_motif), ''), p_photo, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.recuperer_tenue(uuid, uuid, integer, text, text) from public;
grant execute on function public.recuperer_tenue(uuid, uuid, integer, text, text) to authenticated;

/* Ce qu'un agent détient encore. Sert à la sortie et au téléphone. */
create or replace function public.tenues_detenues(p_company uuid, p_site uuid default null,
                                                  p_employee uuid default null)
returns table (
  employee_id uuid, nom_prenom text, matricule integer, site_id uuid, site text,
  article_id uuid, article text, taille text, categorie text,
  quantite integer, derniere_remise timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select e.id, e.nom_prenom, e.matricule, e.site_id, coalesce(s.name, '—'),
         a.id, a.nom, a.taille, a.categorie,
         (-sum(m.quantite))::int,
         max(m.le) filter (where m.nature = 'dotation')
    from public.mouvements_materiel m
    join public.articles_materiel a on a.id = m.article_id
    join public.employees e on e.id = m.employee_id
    left join public.sites s on s.id = e.site_id
   where m.company_id = p_company
     and m.nature in ('dotation', 'retour')
     and public.peut_voir_societe(p_company)
     and (p_site is null or e.site_id = p_site)
     and (p_employee is null or e.id = p_employee)
     and (coalesce(public.current_user_role()::text, '') <> 'superviseur'
          or (e.site_id is not null and public.superviseur_voit_site(e.site_id)))
   group by e.id, s.name, a.id
  having -sum(m.quantite) > 0
   order by e.nom_prenom, a.nom;
$$;

grant execute on function public.tenues_detenues(uuid, uuid, uuid) to authenticated;

/* LA SORTIE : tout ce que l'agent détient revient au stock, et la
   case « habits rapportés » se coche. Le bureau seulement. */
create or replace function public.recuperer_tenues_agent(p_employee uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_site uuid;
  v_n integer := 0;
  r record;
begin
  perform public.exiger_role('validator', 'admin', 'rh');

  select company_id, site_id into v_company, v_site
    from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Agent introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  for r in
    select m.article_id, -sum(m.quantite) as q
      from public.mouvements_materiel m
     where m.employee_id = p_employee and m.nature in ('dotation', 'retour')
     group by m.article_id
    having -sum(m.quantite) > 0
  loop
    insert into public.mouvements_materiel
      (company_id, article_id, quantite, nature, employee_id, site_id, motif, par)
    values (v_company, r.article_id, r.q, 'retour', p_employee, v_site,
            'Rendu à la sortie', auth.uid());
    v_n := v_n + r.q;
  end loop;

  insert into public.sorties_controles (employee_id, habits_rendus, maj_par, maj_le)
  values (p_employee, true, auth.uid(), now())
  on conflict (employee_id) do update
    set habits_rendus = true, maj_par = auth.uid(), maj_le = now();

  return v_n;
end;
$$;

revoke all on function public.recuperer_tenues_agent(uuid) from public;
grant execute on function public.recuperer_tenues_agent(uuid) to authenticated;

-- ── L'inventaire d'un site ──

create or replace function public.enregistrer_inventaire_site(
  p_site uuid,
  p_lignes jsonb,
  p_remarque text default null,
  p_photo text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_id uuid;
  l jsonb;
begin
  perform public.exiger_role('superviseur', 'validator', 'admin');
  perform public.exiger_superviseur_peut('inventaire_site');

  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Site introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if coalesce(public.current_user_role()::text, '') = 'superviseur'
     and not public.superviseur_voit_site(p_site) then
    raise exception 'Ce site ne vous est pas confié.';
  end if;
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array'
     or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Un inventaire vide ne s''enregistre pas.';
  end if;

  insert into public.inventaires_site (company_id, site_id, remarque, photo, par)
  values (v_company, p_site, nullif(trim(p_remarque), ''), p_photo, auth.uid())
  returning id into v_id;

  for l in select * from jsonb_array_elements(p_lignes) loop
    if nullif(trim(l->>'libelle'), '') is null or coalesce((l->>'quantite')::int, -1) < 0 then
      raise exception 'Chaque ligne d''inventaire a un nom et une quantité.';
    end if;
    insert into public.inventaires_site_lignes (inventaire_id, article_id, libelle, quantite, etat)
    values (v_id,
            nullif(l->>'article_id', '')::uuid,
            trim(l->>'libelle'),
            (l->>'quantite')::int,
            coalesce(nullif(l->>'etat', ''), 'bon'));
  end loop;
  return v_id;
end;
$$;

revoke all on function public.enregistrer_inventaire_site(uuid, jsonb, text, text) from public;
grant execute on function public.enregistrer_inventaire_site(uuid, jsonb, text, text) to authenticated;

create or replace function public.inventaires_liste(p_company uuid, p_site uuid default null)
returns table (
  id uuid, site_id uuid, site text, fait_le date, remarque text, a_photo boolean,
  par text, lignes jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select i.id, i.site_id, coalesce(s.name, '—'), i.fait_le, i.remarque, i.photo is not null,
         coalesce(p.full_name, p.username, '—'),
         coalesce((select jsonb_agg(jsonb_build_object(
                     'libelle', l.libelle, 'quantite', l.quantite, 'etat', l.etat)
                     order by l.libelle)
                     from public.inventaires_site_lignes l where l.inventaire_id = i.id),
                  '[]'::jsonb)
    from public.inventaires_site i
    left join public.sites s on s.id = i.site_id
    left join public.profiles p on p.user_id = i.par
   where i.company_id = p_company
     and public.peut_voir_societe(p_company)
     and (p_site is null or i.site_id = p_site)
     and (coalesce(public.current_user_role()::text, '') <> 'superviseur'
          or public.superviseur_voit_site(i.site_id))
   order by i.fait_le desc, i.cree_le desc
   limit 200;
$$;

grant execute on function public.inventaires_liste(uuid, uuid) to authenticated;

-- ── Les demandes de matériel ──

create or replace function public.demander_materiel(
  p_site uuid,
  p_article uuid,
  p_libelle text,
  p_quantite integer,
  p_motif text default null,
  p_photo text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_libelle text := nullif(trim(p_libelle), '');
  v_id uuid;
begin
  perform public.exiger_role('superviseur', 'validator', 'admin');
  perform public.exiger_superviseur_peut('demander_materiel');

  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Site introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if coalesce(public.current_user_role()::text, '') = 'superviseur'
     and not public.superviseur_voit_site(p_site) then
    raise exception 'Ce site ne vous est pas confié.';
  end if;
  if p_article is not null then
    select coalesce(v_libelle, a.nom || coalesce(' (' || a.taille || ')', ''))
      into v_libelle
      from public.articles_materiel a
     where a.id = p_article and a.company_id = v_company;
  end if;
  if v_libelle is null then
    raise exception 'Dites ce dont vous avez besoin.';
  end if;
  if coalesce(p_quantite, 0) <= 0 then
    raise exception 'La quantité doit être positive.';
  end if;

  insert into public.demandes_materiel
    (company_id, site_id, article_id, libelle, quantite, motif, photo, demande_par)
  values (v_company, p_site, p_article, v_libelle, p_quantite,
          nullif(trim(p_motif), ''), p_photo, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.demander_materiel(uuid, uuid, text, integer, text, text) from public;
grant execute on function public.demander_materiel(uuid, uuid, text, integer, text, text) to authenticated;

/* Le bureau répond. « livree » sort la quantité du stock quand la
   demande porte sur un article du catalogue. */
create or replace function public.decider_demande_materiel(
  p_id uuid,
  p_statut text,
  p_motif text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_d public.demandes_materiel%rowtype;
begin
  perform public.exiger_role('validator', 'admin');

  select * into v_d from public.demandes_materiel where id = p_id for update;
  if v_d.id is null then
    raise exception 'Demande introuvable.';
  end if;
  if not public.peut_voir_societe(v_d.company_id) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if coalesce(p_statut, '') not in ('acceptee', 'refusee', 'livree') then
    raise exception 'Réponse inconnue.';
  end if;
  if v_d.statut in ('refusee', 'livree') then
    raise exception 'Cette demande a déjà été tranchée.';
  end if;
  if p_statut = 'refusee' and nullif(trim(p_motif), '') is null then
    raise exception 'Un refus se motive : le superviseur le lira.';
  end if;

  if p_statut = 'livree' and v_d.article_id is not null then
    perform 1 from public.articles_materiel where id = v_d.article_id for update;
    if public.stock_article(v_d.article_id) < v_d.quantite then
      raise exception 'Stock insuffisant : il en reste %.', public.stock_article(v_d.article_id);
    end if;
    insert into public.mouvements_materiel
      (company_id, article_id, quantite, nature, site_id, motif, par)
    values (v_d.company_id, v_d.article_id, -v_d.quantite, 'livraison', v_d.site_id,
            'Demande du site', auth.uid());
  end if;

  update public.demandes_materiel
     set statut = p_statut, decide_par = auth.uid(), decide_le = now(),
         motif_decision = coalesce(nullif(trim(p_motif), ''), motif_decision)
   where id = p_id;
end;
$$;

revoke all on function public.decider_demande_materiel(uuid, text, text) from public;
grant execute on function public.decider_demande_materiel(uuid, text, text) to authenticated;

create or replace function public.demandes_materiel_liste(p_company uuid)
returns table (
  id uuid, site_id uuid, site text, article_id uuid, libelle text, quantite integer,
  motif text, a_photo boolean, statut text, demande_par text, demande_le timestamptz,
  decide_par text, decide_le timestamptz, motif_decision text
)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.site_id, coalesce(s.name, '—'), d.article_id, d.libelle, d.quantite,
         d.motif, d.photo is not null, d.statut,
         coalesce(p.full_name, p.username, '—'), d.demande_le,
         coalesce(q.full_name, q.username), d.decide_le, d.motif_decision
    from public.demandes_materiel d
    left join public.sites s on s.id = d.site_id
    left join public.profiles p on p.user_id = d.demande_par
    left join public.profiles q on q.user_id = d.decide_par
   where d.company_id = p_company
     and public.peut_voir_societe(p_company)
     and (coalesce(public.current_user_role()::text, '') <> 'superviseur'
          or d.demande_par = auth.uid())
   order by (d.statut = 'en_attente') desc, d.demande_le desc
   limit 300;
$$;

grant execute on function public.demandes_materiel_liste(uuid) to authenticated;

create or replace function public.mes_demandes_materiel()
returns table (
  id uuid, site text, libelle text, quantite integer, statut text,
  motif text, motif_decision text, demande_le timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, coalesce(s.name, '—'), d.libelle, d.quantite, d.statut,
         d.motif, d.motif_decision, d.demande_le
    from public.demandes_materiel d
    left join public.sites s on s.id = d.site_id
   where d.demande_par = auth.uid()
   order by d.demande_le desc
   limit 50;
$$;

grant execute on function public.mes_demandes_materiel() to authenticated;

/* Une photo, à la demande : on ne la charge pas dans les listes. */
create or replace function public.photo_materiel(p_genre text, p_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case p_genre
    when 'demande' then (select d.photo from public.demandes_materiel d
                          where d.id = p_id and public.peut_voir_societe(d.company_id))
    when 'inventaire' then (select i.photo from public.inventaires_site i
                             where i.id = p_id and public.peut_voir_societe(i.company_id))
    when 'mouvement' then (select m.photo from public.mouvements_materiel m
                            where m.id = p_id and public.peut_voir_societe(m.company_id))
  end;
$$;

grant execute on function public.photo_materiel(text, uuid) to authenticated;
