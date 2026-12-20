-- ============================================================
-- BLOC 106 — L'I.R. SE RÈGLE DANS LES PARAMÈTRES DE PAIE
-- À exécuter APRÈS le BLOC 105. Additif : des colonnes, des fonctions,
-- et le bulletin qui les lit.
--
-- Les règles de la loi de finances 2027 (BO 7568 bis du 11/12/2026),
-- pré-remplies et modifiables par l'administrateur :
--   base imposable = brut − C.N.S.S. − A.M.O. − frais professionnels
--     (45 % du brut, au plus 35 000 DH par an) ;
--   I.R. = barème mensuel (exonéré jusqu'à 5 000 DH par mois) ;
--   puis − 700 DH par an et par personne à charge, au plus 4 200 DH.
-- Le seuil de 6 000 DH de brut, qui n'est pas dans la loi, ne compte plus.
--
-- L'I.R. reste ÉTEINT (BLOC 105) : tant qu'on ne l'allume pas, aucun
-- bulletin ne change. La paie des lignes ne lit pas l'I.R.
-- ============================================================

alter table public.parametres_paie
  add column if not exists ir_frais_pro_taux numeric(5, 2) not null default 45
    check (ir_frais_pro_taux >= 0 and ir_frais_pro_taux <= 100),
  add column if not exists ir_frais_pro_plafond_annuel numeric(12, 2) not null default 35000
    check (ir_frais_pro_plafond_annuel >= 0),
  add column if not exists ir_deduction_personne numeric(10, 2) not null default 700
    check (ir_deduction_personne >= 0),
  add column if not exists ir_deduction_plafond numeric(10, 2) not null default 4200
    check (ir_deduction_plafond >= 0);

alter table public.employees
  add column if not exists personnes_a_charge smallint not null default 0
    check (personnes_a_charge between 0 and 20);

comment on column public.employees.personnes_a_charge is
  'BLOC 106 — personnes à charge pour la réduction d''I.R. (conjoint, enfants).';


-- Le barème mensuel 2027, posé seulement s'il est vide : un barème déjà
-- saisi n'est pas touché. Commun à toutes les sociétés, comme avant.
insert into public.bareme_igr (salaire_min, salaire_max, taux, somme_a_deduire)
select * from (values
  (0::numeric, 5000::numeric, 0::numeric, 0::numeric),
  (5000.01, 6666.67, 10, 500),
  (6666.68, 8333.33, 20, 1166.67),
  (8333.34, 15000, 34, 2333.33),
  (15000.01, null, 37, 2783.33)
) t(a, b, c, d)
where not exists (select 1 from public.bareme_igr);


/* La base imposable du mois : brut − C.N.S.S. − A.M.O. − frais pro. */
create or replace function public.base_ir_mensuelle(
  p_company uuid, p_brut numeric, p_cnss numeric, p_amo numeric
) returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select round(greatest(0, coalesce(p_brut, 0) - coalesce(p_cnss, 0) - coalesce(p_amo, 0)
           - least(coalesce(p_brut, 0) * coalesce(pp.ir_frais_pro_taux, 45) / 100,
                   coalesce(pp.ir_frais_pro_plafond_annuel, 35000) / 12)), 2)
    from (select 1) x
    left join public.parametres_paie pp on pp.company_id = p_company;
$$;

/* L'I.R. du mois : le barème sur la base, moins la réduction pour
   personnes à charge (annuelle, ramenée au mois). Jamais négatif. */
create or replace function public.calculer_ir_mensuel(
  p_company uuid, p_brut numeric, p_cnss numeric, p_amo numeric, p_personnes integer
) returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select round(greatest(0,
           public.calculer_igr(public.base_ir_mensuelle(p_company, p_brut, p_cnss, p_amo))
           - least(greatest(coalesce(p_personnes, 0), 0) * coalesce(pp.ir_deduction_personne, 700),
                   coalesce(pp.ir_deduction_plafond, 4200)) / 12), 2)
    from (select 1) x
    left join public.parametres_paie pp on pp.company_id = p_company;
$$;

revoke all on function public.base_ir_mensuelle(uuid, numeric, numeric, numeric) from public;
grant execute on function public.base_ir_mensuelle(uuid, numeric, numeric, numeric) to authenticated;
revoke all on function public.calculer_ir_mensuel(uuid, numeric, numeric, numeric, integer) from public;
grant execute on function public.calculer_ir_mensuel(uuid, numeric, numeric, numeric, integer) to authenticated;


/* Les règles de l'I.R., pour l'administrateur. */
create or replace function public.regler_regles_ir(
  p_company uuid,
  p_frais_pro_taux numeric,
  p_frais_pro_plafond_annuel numeric,
  p_deduction_personne numeric,
  p_deduction_plafond numeric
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
  if p_frais_pro_taux is null or p_frais_pro_taux < 0 or p_frais_pro_taux > 100 then
    raise exception 'Le taux des frais professionnels se dit entre 0 et 100 %%.';
  end if;
  if coalesce(p_frais_pro_plafond_annuel, -1) < 0 or coalesce(p_deduction_personne, -1) < 0
     or coalesce(p_deduction_plafond, -1) < 0 then
    raise exception 'Un montant ne peut pas être négatif.';
  end if;

  insert into public.parametres_paie (company_id, ir_frais_pro_taux, ir_frais_pro_plafond_annuel,
                                      ir_deduction_personne, ir_deduction_plafond)
  values (p_company, p_frais_pro_taux, p_frais_pro_plafond_annuel,
          p_deduction_personne, p_deduction_plafond)
  on conflict (company_id) do update set
    ir_frais_pro_taux = excluded.ir_frais_pro_taux,
    ir_frais_pro_plafond_annuel = excluded.ir_frais_pro_plafond_annuel,
    ir_deduction_personne = excluded.ir_deduction_personne,
    ir_deduction_plafond = excluded.ir_deduction_plafond;
end;
$$;

revoke all on function public.regler_regles_ir(uuid, numeric, numeric, numeric, numeric) from public;
grant execute on function public.regler_regles_ir(uuid, numeric, numeric, numeric, numeric) to authenticated;


/* Le plafond de la C.N.S.S. (6 000 DH par mois dans la loi). Vide : la
   cotisation porte sur tout le brut, comme aujourd'hui. Il ne change
   que le bulletin ; la paie des lignes ne le lit pas. */
create or replace function public.regler_plafond_cnss(p_company uuid, p_plafond numeric)
returns void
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
  if p_plafond is not null and p_plafond <= 0 then
    raise exception 'Le plafond doit être positif, ou vide.';
  end if;

  insert into public.parametres_paie (company_id, plafond_cnss)
  values (p_company, p_plafond)
  on conflict (company_id) do update set plafond_cnss = excluded.plafond_cnss;
end;
$$;

revoke all on function public.regler_plafond_cnss(uuid, numeric) from public;
grant execute on function public.regler_plafond_cnss(uuid, numeric) to authenticated;


-- ── LE BULLETIN : repris du BLOC 105. L'I.R. allumé suit les règles
--    ci-dessus ; éteint, le bulletin est celui d'avant, au centime.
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
