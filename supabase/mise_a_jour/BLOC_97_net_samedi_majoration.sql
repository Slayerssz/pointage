-- ============================================================
-- BLOC 97 — LE NET À PAYER, LE SAMEDI, ET LA MAJORATION AU-DELÀ
-- À exécuter après le BLOC 96. Une instruction à la fois.
--
-- TROIS CHOSES :
--
-- 1. LE NET À PAYER EST ÉCRIT SUR LA FICHE. Jusqu'ici la fiche ne
--    portait que le brut. Or ce qu'on dit à quelqu'un qu'on embauche,
--    c'est ce qu'il touchera — pas ce qui sera déclaré. Le net était
--    donc recalculé de tête à chaque fois, et faux une fois sur deux.
--
-- 2. LE SAMEDI PEUT AVOIR SES PROPRES HEURES. Beaucoup de sites
--    ferment tôt le samedi : six heures un quart, pas huit. La
--    formule du rythme ne savait pas le dire, et l'on trichait sur
--    les jours par semaine pour retomber sur le bon total.
--
-- 3. LA MAJORATION DES HEURES AU-DELÀ DU PLAFOND. Elle se distingue
--    de celle des gardes doubles (BLOC 94) : celle-ci porte sur les
--    HEURES qui dépassent le total mensuel de l'agent, quelle que
--    soit la lettre du jour.
--
-- ELLE RESTE À 0 % TANT QUE PERSONNE NE L'A FIXÉE, comme les autres :
-- à 0 %, l'heure au-delà du plafond est payée au taux normal.
-- ============================================================

-- ── 1. LE NET SUR LA FICHE ──────────────────────────────────────────
alter table public.employees
  add column if not exists salaire_net numeric(12, 2);

comment on column public.employees.salaire_net is
  'Le net à payer, posé par le simulateur. Ce qu''on annonce à l''embauche.';


-- ── 2. LE SAMEDI, ET LA MAJORATION AU-DELÀ DU PLAFOND ───────────────
alter table public.parametres_paie
  add column if not exists samedi_actif boolean not null default false,
  add column if not exists samedi_heures numeric(5, 2) not null default 0
    check (samedi_heures >= 0 and samedi_heures <= 24),
  add column if not exists majoration_heures_sup numeric(6, 2) not null default 0
    check (majoration_heures_sup >= 0);

comment on column public.parametres_paie.samedi_heures is
  'Les heures d''un samedi, quand elles ne suivent pas le rythme ordinaire. Mode Heure seulement.';
comment on column public.parametres_paie.majoration_heures_sup is
  'La majoration des heures AU-DELÀ du total mensuel de l''agent, en pour-cent. 0 = taux normal.';

-- Les périodes gardent aussi la trace : un mois clôturé doit pouvoir
-- se relire avec les taux qui étaient les siens.
alter table public.periodes_paie
  add column if not exists majoration_heures_sup numeric(6, 2),
  add column if not exists samedi_actif boolean,
  add column if not exists samedi_heures numeric(5, 2);


-- ── LE TOTAL D'HEURES D'UN RYTHME ───────────────────────────────────
/*
 * UNE SEULE FORMULE, ET ELLE VIT EN BASE.
 *
 * L'écran la refaisait de son côté ; deux calculs du même total
 * finissent toujours par diverger, et c'est l'agent qui s'en aperçoit
 * le premier. Le simulateur appelle donc celle-ci.
 *
 * LE SAMEDI COMPTE POUR UN JOUR dans « jours par semaine ». Mettre
 * 6 et un samedi à 6,25 donne cinq jours pleins plus le samedi.
 * C'est dit sur l'écran, car rien dans le nombre ne le laisse voir.
 */
create or replace function public.heures_du_rythme(
  p_heures_par_jour  numeric,
  p_jours_par_semaine numeric,
  p_samedi_actif     boolean default false,
  p_samedi_heures    numeric default 0
) returns numeric
language sql
immutable
as $$
  select round(
    case
      when coalesce(p_samedi_actif, false) and coalesce(p_samedi_heures, 0) > 0
       and coalesce(p_jours_par_semaine, 0) >= 1
      then (greatest(coalesce(p_jours_par_semaine, 0) - 1, 0)
              * coalesce(p_heures_par_jour, 0)
            + coalesce(p_samedi_heures, 0))
      else coalesce(p_jours_par_semaine, 0) * coalesce(p_heures_par_jour, 0)
    end * 52 / 12, 2);
$$;

grant execute on function public.heures_du_rythme(numeric, numeric, boolean, numeric) to authenticated;


-- ── LE CALCUL COMPLET, D'UN SEUL TENANT ─────────────────────────────
/*
 * DU TOTAL D'HEURES AU NET À PAYER.
 *
 * Les heures jusqu'au plafond sont au taux normal ; celles qui le
 * dépassent sont majorées. Les retenues portent sur le brut entier —
 * heures supplémentaires comprises, car elles sont du salaire.
 *
 * CHAQUE RETENUE EST ARRONDIE AVANT LA SOUSTRACTION : c'est ainsi
 * qu'elles se déclarent, et c'est ce qui donne les centimes justes.
 */
create or replace function public.paie_depuis_heures(
  p_total_heures numeric,
  p_plafond      numeric,
  p_smig_horaire numeric,
  p_taux_cnss    numeric,
  p_taux_amo     numeric,
  p_majoration   numeric default 0
) returns table (
  heures_normales numeric, heures_sup numeric,
  brut numeric, cnss numeric, amo numeric, net numeric
)
language sql
immutable
as $$
  with h as (
    select least(coalesce(p_total_heures, 0), coalesce(p_plafond, 191)) as hn,
           greatest(coalesce(p_total_heures, 0) - coalesce(p_plafond, 191), 0) as hs
  ), b as (
    select hn, hs,
           round(hn * coalesce(p_smig_horaire, 0)
               + hs * coalesce(p_smig_horaire, 0)
                    * (1 + coalesce(p_majoration, 0) / 100), 2) as brut
    from h
  )
  select hn, hs, brut,
         round(brut * coalesce(p_taux_cnss, 0) / 100, 2),
         round(brut * coalesce(p_taux_amo, 0) / 100, 2),
         round(brut
             - round(brut * coalesce(p_taux_cnss, 0) / 100, 2)
             - round(brut * coalesce(p_taux_amo, 0) / 100, 2), 2)
  from b;
$$;

grant execute on function public.paie_depuis_heures(numeric, numeric, numeric, numeric, numeric, numeric) to authenticated;


-- ── 3. LE SIMULATEUR POSE AUSSI LE NET ──────────────────────────────
/* ON RETIRE D'ABORD L'ANCIENNE SIGNATURE. La nouvelle a un argument
   de plus, avec une valeur par défaut : les deux coexisteraient, et
   un appel à cinq arguments deviendrait AMBIGU — Postgres refuse de
   choisir, et l'écran reçoit une erreur incompréhensible. */
drop function if exists public.valider_simulation(uuid, numeric, numeric, numeric, numeric);

-- ATTENTION : « valider_simulation » figure parmi les fonctions que le
-- BLOC 65 garde. On la réécrit en remettant ses gardes explicitement.
create or replace function public.valider_simulation(
  p_employee uuid,
  p_heures_par_jour numeric,
  p_jours_par_semaine numeric,
  p_heures_mensuelles numeric,
  p_salaire_brut numeric,
  p_salaire_net numeric default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_avant record;
begin
  perform public.exiger_role('admin');

  select e.nom_prenom, e.company_id, e.heures_par_jour, e.jours_par_semaine,
         e.heures_mensuelles_agent, e.salaire, e.salaire_net
    into v_avant
    from public.employees e where e.id = p_employee;
  if v_avant is null then
    raise exception 'Agent introuvable.';
  end if;
  if coalesce(p_heures_par_jour, 0) <= 0 then
    raise exception 'Le simulateur n''a pas d''heures par jour à poser.';
  end if;
  if coalesce(p_salaire_net, 0) < 0 or coalesce(p_salaire_brut, 0) < 0 then
    raise exception 'Un salaire ne peut pas être négatif.';
  end if;
  /* LE NET NE PEUT PAS DÉPASSER LE BRUT. Si cela arrive, c'est que
     les retenues ont été calculées à l'envers quelque part, et le
     bulletin sortirait faux sans que personne ne le voie. */
  if p_salaire_net is not null and p_salaire_brut is not null
     and p_salaire_net > p_salaire_brut + 0.01 then
    raise exception 'Le net ne peut pas dépasser le brut.';
  end if;

  perform set_config('app.simulation', 'on', true);

  update public.employees
     set heures_par_jour = p_heures_par_jour,
         jours_par_semaine = p_jours_par_semaine,
         heures_mensuelles_agent = p_heures_mensuelles,
         salaire = p_salaire_brut,
         salaire_net = coalesce(p_salaire_net, salaire_net),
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
      || trim(to_char(p_salaire_brut, 'FM999990.00')) || ' DH brut'
      || coalesce(', ' || trim(to_char(p_salaire_net, 'FM999990.00')) || ' DH net', ''),
    'employes');
end;
$$;

revoke all on function public.valider_simulation(uuid, numeric, numeric, numeric, numeric, numeric) from public;
grant execute on function public.valider_simulation(uuid, numeric, numeric, numeric, numeric, numeric) to authenticated;


-- ── LE NET SE POSE AUSSI PAR LE SIMULATEUR, PAS À LA MAIN ───────────
create or replace function public.refuser_champs_calcules()
returns trigger
language plpgsql
as $$
begin
  if coalesce(new.mode_paiement::text, 'mois') <> 'heure' then
    return new;
  end if;
  if coalesce(current_setting('app.simulation', true), 'off') = 'on' then
    return new;
  end if;

  if new.heures_par_jour is distinct from old.heures_par_jour
     or new.jours_par_semaine is distinct from old.jours_par_semaine
     or new.heures_mensuelles_agent is distinct from old.heures_mensuelles_agent
     or new.salaire is distinct from old.salaire
     or new.salaire_net is distinct from old.salaire_net then
    raise exception
      'Ces champs sortent du simulateur : relancez-le et validez pour les changer.';
  end if;
  return new;
end;
$$;


-- ── RÉGLER LE SAMEDI ET LA MAJORATION ───────────────────────────────
-- Même raison : l'ancienne à quatre arguments rendrait l'appel ambigu.
drop function if exists public.regler_heures_sup(uuid, boolean, numeric, numeric);

create or replace function public.regler_heures_sup(
  p_company   uuid,
  p_actives   boolean,
  p_majoration_double numeric,
  p_majoration_repos  numeric,
  p_majoration_sup    numeric default null,
  p_samedi_actif      boolean default null,
  p_samedi_heures     numeric default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_avant record;
begin
  perform public.exiger_role('admin', 'dev');

  if p_company is null then
    raise exception 'Dites pour quelle société.';
  end if;
  if not public.peut_voir_societe(p_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  if coalesce(p_majoration_double, 0) < 0 or coalesce(p_majoration_repos, 0) < 0
     or coalesce(p_majoration_sup, 0) < 0 then
    raise exception 'Une majoration ne peut pas être négative.';
  end if;
  if coalesce(p_majoration_double, 0) > 300 or coalesce(p_majoration_repos, 0) > 300
     or coalesce(p_majoration_sup, 0) > 300 then
    raise exception 'Une majoration au-dessus de 300 %% est sûrement une faute de frappe.';
  end if;
  /* VINGT-QUATRE HEURES DANS UNE JOURNÉE, pas une de plus. Un samedi
     à 62,5 au lieu de 6,25 gonflerait le mois de deux cents heures. */
  if p_samedi_heures is not null and (p_samedi_heures < 0 or p_samedi_heures > 24) then
    raise exception 'Un samedi ne peut pas faire % heures.', p_samedi_heures;
  end if;

  select heures_sup_actives, majoration_double, majoration_repos_travaille,
         majoration_heures_sup, samedi_actif, samedi_heures
    into v_avant
  from public.parametres_paie where company_id = p_company;

  insert into public.parametres_paie
    (company_id, heures_sup_actives, majoration_double, majoration_repos_travaille,
     majoration_heures_sup, samedi_actif, samedi_heures)
  values (p_company, coalesce(p_actives, true),
          coalesce(p_majoration_double, 0), coalesce(p_majoration_repos, 0),
          coalesce(p_majoration_sup, 0), coalesce(p_samedi_actif, false),
          coalesce(p_samedi_heures, 0))
  on conflict (company_id) do update set
    heures_sup_actives         = coalesce(p_actives, true),
    majoration_double          = coalesce(p_majoration_double, 0),
    majoration_repos_travaille = coalesce(p_majoration_repos, 0),
    majoration_heures_sup      = coalesce(p_majoration_sup,
                                          public.parametres_paie.majoration_heures_sup, 0),
    samedi_actif               = coalesce(p_samedi_actif,
                                          public.parametres_paie.samedi_actif, false),
    samedi_heures              = coalesce(p_samedi_heures,
                                          public.parametres_paie.samedi_heures, 0);

  insert into public.journal (user_id, auteur, action, objet, objet_id,
                              company_id, resume, lien)
  select auth.uid(), p.full_name, 'reglage', 'parametres_paie', p_company, p_company,
         'Heures supplémentaires : '
           || case when coalesce(p_actives, true) then 'actives' else 'désactivées' end
           || ', au-delà du plafond ' || coalesce(p_majoration_sup, 0) || ' %'
           || ', garde double ' || coalesce(p_majoration_double, 0) || ' %'
           || ', repos travaillé ' || coalesce(p_majoration_repos, 0) || ' %'
           || case when coalesce(p_samedi_actif, false)
                   then ', samedi ' || coalesce(p_samedi_heures, 0) || ' h'
                   else ', samedi au rythme ordinaire' end
           || coalesce(' (avant : ' || v_avant.majoration_heures_sup || ' %)', ''),
         'parametres'
  from public.profiles p where p.user_id = auth.uid();
end;
$$;

revoke all on function public.regler_heures_sup(uuid, boolean, numeric, numeric, numeric, boolean, numeric) from public;
grant execute on function public.regler_heures_sup(uuid, boolean, numeric, numeric, numeric, boolean, numeric) to authenticated;
