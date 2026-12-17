-- ============================================================
-- BLOC 96 — RÉGLER LES HEURES SUPPLÉMENTAIRES À LA MAIN
-- À exécuter après le BLOC 95. Une instruction à la fois.
--
-- Le BLOC 94 a posé les trois colonnes — actives, majoration des
-- gardes doubles, majoration des repos travaillés — mais RIEN ne
-- permettait de les changer depuis l'écran. Elles restaient à leur
-- valeur de départ, et il aurait fallu un bloc SQL de plus chaque
-- fois que le propriétaire fixe un taux.
--
-- Désormais c'est un réglage ordinaire, par société, dans
-- « Paramètres de paie ».
--
-- LE TAUX EST À 0 % TANT QUE PERSONNE NE L'A FIXÉ. Inventer un
-- chiffre, ce serait décider d'un salaire à la place du propriétaire.
-- À 0 %, l'heure supplémentaire est payée au taux normal — ce qui se
-- défend — et le jour où le taux légal est arrêté, il se tape ici.
--
-- UN MOIS VALIDÉ NE BOUGE PAS. Les taux sont recopiés sur la période
-- au moment du calcul (BLOC 94) : changer le réglage aujourd'hui ne
-- touche à aucun bulletin déjà sorti.
-- ============================================================

create or replace function public.regler_heures_sup(
  p_company   uuid,
  p_actives   boolean,
  p_majoration_double numeric,
  p_majoration_repos  numeric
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

  -- UNE MAJORATION NÉGATIVE RETIRERAIT DE L'ARGENT à quelqu'un qui a
  -- travaillé une garde de plus. On refuse net.
  if coalesce(p_majoration_double, 0) < 0 or coalesce(p_majoration_repos, 0) < 0 then
    raise exception 'Une majoration ne peut pas être négative.';
  end if;

  /* UN TAUX ÉNORME EST UNE FAUTE DE FRAPPE, PAS UNE DÉCISION. « 2500 »
     au lieu de « 25 » multiplierait la paie par vingt-six, et le
     bulletin sortirait sans que personne ne regarde le réglage. Au
     delà de 300 % on s'arrête et on demande confirmation par une
     correction de la saisie. */
  if coalesce(p_majoration_double, 0) > 300 or coalesce(p_majoration_repos, 0) > 300 then
    raise exception 'Une majoration au-dessus de 300 %% est sûrement une faute de frappe.';
  end if;

  select heures_sup_actives, majoration_double, majoration_repos_travaille
    into v_avant
  from public.parametres_paie where company_id = p_company;

  insert into public.parametres_paie (company_id, heures_sup_actives,
                                      majoration_double, majoration_repos_travaille)
  values (p_company, coalesce(p_actives, true),
          coalesce(p_majoration_double, 0), coalesce(p_majoration_repos, 0))
  on conflict (company_id) do update set
    heures_sup_actives         = coalesce(p_actives, true),
    majoration_double          = coalesce(p_majoration_double, 0),
    majoration_repos_travaille = coalesce(p_majoration_repos, 0);

  /* ON GARDE LA TRACE DE QUI A CHANGÉ UN TAUX DE PAIE. C'est de
     l'argent : il faut pouvoir dire six mois plus tard qui a décidé
     quoi, et quand. */
  insert into public.journal (user_id, auteur, action, objet, objet_id,
                              company_id, resume, lien)
  select auth.uid(), p.full_name, 'reglage', 'parametres_paie', p_company, p_company,
         'Heures supplémentaires : '
           || case when coalesce(p_actives, true) then 'actives' else 'désactivées' end
           || ', garde double ' || coalesce(p_majoration_double, 0) || ' %'
           || ', repos travaillé ' || coalesce(p_majoration_repos, 0) || ' %'
           || coalesce(' (avant : ' || v_avant.majoration_double || ' % / '
                       || v_avant.majoration_repos_travaille || ' %)', ''),
         'parametres'
  from public.profiles p where p.user_id = auth.uid();
end;
$$;

revoke all on function public.regler_heures_sup(uuid, boolean, numeric, numeric) from public;
grant execute on function public.regler_heures_sup(uuid, boolean, numeric, numeric) to authenticated;
