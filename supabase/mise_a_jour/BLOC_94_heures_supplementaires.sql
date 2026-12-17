-- ============================================================
-- BLOC 94 — LES HEURES SUPPLÉMENTAIRES
-- À exécuter après le BLOC 93. Une instruction à la fois.
--
-- LA RÈGLE. Le plafond de 191 heures tient toujours pour les heures
-- NORMALES. Deux journées, et deux seulement, peuvent le dépasser :
--
--   « XX » — travaillé deux gardes
--   « RT » — repos travaillé
--
-- Ces deux lettres existent depuis longtemps et comptent DÉJÀ double
-- en journées (`garde_valeur` vaut 2). Il n'y a donc rien à inventer :
-- il reste à SÉPARER ce qui était confondu. Une journée marquée ainsi,
-- c'est une garde normale PLUS une garde supplémentaire — et la
-- supplémentaire vaut `heures_par_jour`.
--
-- LE COMPTE DES JOURNÉES NE BOUGE PAS. Le ramener à une seule garde
-- changerait la paie des agents au Mois, et c'est interdit.
--
-- TOUT AUTRE DÉPASSEMENT RESTE IGNORÉ : travailler 210 heures de
-- gardes ordinaires n'en paie toujours que 191.
--
-- LA MAJORATION EST À 0 % par défaut : personne n'a fixé le taux
-- légal, et l'inventer serait décider d'un salaire à la place du
-- propriétaire. L'heure supplémentaire est donc payée au taux normal
-- tant qu'il n'a pas tranché. C'est un réglage, et il se voit.
-- ============================================================


-- ═══════════════ 1. LES RÉGLAGES ═══════════════

alter table public.parametres_paie
  add column if not exists heures_sup_actives boolean not null default true,
  add column if not exists majoration_double numeric(6, 2) not null default 0
    check (majoration_double >= 0),
  add column if not exists majoration_repos_travaille numeric(6, 2) not null default 0
    check (majoration_repos_travaille >= 0);

comment on column public.parametres_paie.majoration_double is
  'En pour cent, au-dessus du taux normal. 0 = payée au taux normal. À fixer par le propriétaire.';

-- Figés avec le mois, comme les taux : un mois validé garde les siens.
alter table public.periodes_paie
  add column if not exists heures_sup_actives boolean,
  add column if not exists majoration_double numeric(6, 2),
  add column if not exists majoration_repos_travaille numeric(6, 2);

alter table public.lignes_paie
  add column if not exists heures_sup numeric(7, 2) not null default 0,
  add column if not exists montant_heures_sup numeric(10, 2) not null default 0;

comment on column public.lignes_paie.heures_sup is
  'Les heures au-delà du service normal, venues des seules journées XX et RT.';


-- ═══════════════ 2. CE QUE LES JOURNÉES SUPPLÉMENTAIRES DONNENT ═══════════════
--
-- Une fonction à part, pour qu'on puisse la lire seule et la vérifier.

create or replace function public.heures_sup_du_mois(
  p_jours_double numeric,
  p_jours_repos_travaille numeric,
  p_heures_par_jour numeric,
  p_actives boolean default true
)
returns numeric
language sql
immutable
as $$
  select case when coalesce(p_actives, true) then
    round(
      (coalesce(p_jours_double, 0) + coalesce(p_jours_repos_travaille, 0))
      * coalesce(p_heures_par_jour, 0), 2)
  else 0 end;
$$;

grant execute on function public.heures_sup_du_mois(numeric, numeric, numeric, boolean) to authenticated;


/* Ce qu'elles coûtent, chaque source à sa majoration. */
create or replace function public.montant_heures_sup(
  p_jours_double numeric,
  p_jours_repos_travaille numeric,
  p_heures_par_jour numeric,
  p_taux numeric,
  p_majoration_double numeric default 0,
  p_majoration_repos numeric default 0,
  p_actives boolean default true
)
returns numeric
language sql
immutable
as $$
  select case when coalesce(p_actives, true) then
    round(
      coalesce(p_jours_double, 0) * coalesce(p_heures_par_jour, 0)
        * coalesce(p_taux, 0) * (1 + coalesce(p_majoration_double, 0) / 100)
      + coalesce(p_jours_repos_travaille, 0) * coalesce(p_heures_par_jour, 0)
        * coalesce(p_taux, 0) * (1 + coalesce(p_majoration_repos, 0) / 100)
    , 2)
  else 0 end;
$$;

grant execute on function public.montant_heures_sup(numeric, numeric, numeric, numeric, numeric, numeric, boolean) to authenticated;


-- ═══════════════ 3. LA PAIE, AVEC LES SUPPLÉMENTAIRES ═══════════════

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

  update public.periodes_paie
     set smig_horaire = v_sh, smig_journalier = v_sj,
         taux_cnss = v_cnss, taux_amo = v_amo, plafond_heures = v_plafond,
         heures_sup_actives = v_sup, majoration_double = v_maj_dbl,
         majoration_repos_travaille = v_maj_rt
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
          and p2.type_garde = 'RT')::numeric as jours_rt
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
  montants as (
    /* LES HEURES, CALCULÉES UNE FOIS. Les répéter dans chaque colonne
       — brut, retenues, net — c'était quatre occasions de diverger. */
    select calc.*,
      public.heures_payees(
        calc.heures_saisies,
        round(calc.jours_payes / v_p.jours_base * v_heures_mois
              * coalesce(calc.heures_par_jour, v_jour_plein) / v_jour_plein, 2),
        1, calc.jours_par_semaine, calc.heures_mensuelles_agent, v_plafond
      ) as h_normales,
      public.heures_sup_du_mois(calc.jours_double, calc.jours_rt,
        coalesce(calc.heures_par_jour, v_jour_plein), v_sup) as h_sup,
      public.montant_heures_sup(calc.jours_double, calc.jours_rt,
        coalesce(calc.heures_par_jour, v_jour_plein), v_sh,
        v_maj_dbl, v_maj_rt, v_sup) as m_sup
    from calc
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


select 'heures supplémentaires actives' as quoi,
       (select distinct heures_sup_actives::text from public.parametres_paie limit 1) as detail
union all
select 'majoration (double / repos travaillé)',
       (select distinct majoration_double::text || ' % / '
               || majoration_repos_travaille::text || ' %'
          from public.parametres_paie limit 1)
union all
select 'l''exemple : 191 h + 8 h de garde double',
       (select 'brut ' || brut || ' / net ' || net
          from public.paie_depuis_brut(199 * 17.92, 4.48, 2.26));


-- ═══════════════ 4. CE QUE LE SIMULATEUR ÉCRIT ═══════════════
--
-- Les quatre champs d'un agent à l'heure — salaire brut, heures par
-- jour, heures mensuelles, jours par semaine — ne se tapent plus : ils
-- sortent du simulateur, et c'est lui seul qui les pose.
--
-- POURQUOI LES FERMER À LA MAIN. Quatre nombres qui doivent s'accorder
-- entre eux : taper le brut sans retoucher les heures, c'est obtenir
-- un bulletin où le brut ne correspond à rien. Le simulateur, lui, les
-- calcule ensemble.
--
-- La base refuse donc la modification directe. Ce n'est pas l'écran
-- qui l'empêche : c'est le déclencheur ci-dessous.

create or replace function public.valider_simulation(
  p_employee uuid,
  p_heures_par_jour numeric,
  p_jours_par_semaine numeric,
  p_heures_mensuelles numeric,
  p_salaire_brut numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_avant record;
  v_nom text;
  v_company uuid;
begin
  perform public.exiger_role('admin');

  select e.nom_prenom, e.company_id, e.heures_par_jour, e.jours_par_semaine,
         e.heures_mensuelles_agent, e.salaire
    into v_avant
    from public.employees e where e.id = p_employee;
  if v_avant is null then
    raise exception 'Agent introuvable.';
  end if;
  if coalesce(p_heures_par_jour, 0) <= 0 then
    raise exception 'Le simulateur n''a pas d''heures par jour à poser.';
  end if;

  -- Le marqueur dit au déclencheur que l'écriture vient bien d'ici.
  perform set_config('app.simulation', 'on', true);

  update public.employees
     set heures_par_jour = p_heures_par_jour,
         jours_par_semaine = p_jours_par_semaine,
         heures_mensuelles_agent = p_heures_mensuelles,
         salaire = p_salaire_brut,
         mode_paiement = 'heure'::public.mode_paiement
   where id = p_employee;

  perform set_config('app.simulation', 'off', true);

  insert into public.journal
    (user_id, auteur, action, objet, objet_id, company_id, resume, lien)
  values (auth.uid(),
    (select coalesce(full_name, username) from public.profiles where user_id = auth.uid()),
    'modification', 'employees', p_employee, v_avant.company_id,
    'a validé la simulation de ' || v_avant.nom_prenom || ' : '
      || coalesce(trim(to_char(v_avant.heures_par_jour, 'FM999990.00')), '—') || ' h/j → '
      || trim(to_char(p_heures_par_jour, 'FM999990.00')) || ' h/j, '
      || coalesce(trim(to_char(v_avant.salaire, 'FM999990.00')), '—') || ' → '
      || trim(to_char(p_salaire_brut, 'FM999990.00')) || ' DH',
    'employes');
end;
$$;

revoke all on function public.valider_simulation(uuid, numeric, numeric, numeric, numeric) from public;
grant execute on function public.valider_simulation(uuid, numeric, numeric, numeric, numeric) to authenticated;


create or replace function public.refuser_champs_calcules()
returns trigger
language plpgsql
as $$
begin
  -- Les agents au MOIS ne sont pas concernés : leur salaire se saisit,
  -- c'est tout le principe de leur mode.
  if coalesce(new.mode_paiement::text, 'mois') <> 'heure' then
    return new;
  end if;
  if coalesce(current_setting('app.simulation', true), 'off') = 'on' then
    return new;   -- c'est le simulateur qui écrit : il a le droit
  end if;

  if new.heures_par_jour is distinct from old.heures_par_jour
     or new.jours_par_semaine is distinct from old.jours_par_semaine
     or new.heures_mensuelles_agent is distinct from old.heures_mensuelles_agent
     or new.salaire is distinct from old.salaire then
    raise exception
      'Ces champs sortent du simulateur : relancez-le et validez pour les changer.';
  end if;
  return new;
end;
$$;

drop trigger if exists employees_champs_calcules on public.employees;
create trigger employees_champs_calcules
  before update on public.employees
  for each row execute function public.refuser_champs_calcules();


-- « regler_mode_paiement » pose elle aussi ces champs, et c'est un
-- chemin légitime : l'administrateur qui bascule un agent à l'heure
-- doit pouvoir dire ses heures par jour dans le même geste.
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
  if p_mode = 'heure'
     and coalesce(p_heures_par_jour, 0) <= 0
     and coalesce(p_forfait_mensuel, 0) <= 0 then
    raise exception 'Dites combien d''heures par jour, ou un total mensuel.';
  end if;

  perform set_config('app.simulation', 'on', true);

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

  perform set_config('app.simulation', 'off', true);
end;
$$;

revoke all on function public.regler_mode_paiement(uuid, text, numeric, numeric, numeric) from public;
grant execute on function public.regler_mode_paiement(uuid, text, numeric, numeric, numeric) to authenticated;
