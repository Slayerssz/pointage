-- ============================================================
-- BLOC 102 — Les taux de paie s'enregistrent enfin
-- À exécuter APRÈS le BLOC 101. Additif : une fonction de plus.
--
-- La page Paramètres > Paramètres de paie écrivait le taux horaire
-- SMIG, la C.N.S.S., l'A.M.O. et le plafond d'heures directement dans
-- la table. La table n'accepte que la lecture : rien ne s'enregistrait,
-- sans le moindre message. Cette fonction fait l'écriture, pour
-- l'administrateur seul, avec des bornes contre les fautes de frappe.
--
-- LES MOIS. Un mois VALIDÉ, ou envoyé à la validation, garde ses taux.
-- Un mois encore OUVERT reprend le nouveau taux au prochain calcul de
-- sa paie : c'est ce que la page annonçait déjà.
-- ============================================================

create or replace function public.regler_taux_paie(
  p_company uuid,
  p_smig_horaire numeric default null,
  p_taux_cnss numeric default null,
  p_taux_amo numeric default null,
  p_plafond_heures numeric default null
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
  if p_smig_horaire is not null and (p_smig_horaire <= 0 or p_smig_horaire > 1000) then
    raise exception 'Le taux horaire doit être entre 0 et 1000 DH.';
  end if;
  if (p_taux_cnss is not null and (p_taux_cnss < 0 or p_taux_cnss > 100))
     or (p_taux_amo is not null and (p_taux_amo < 0 or p_taux_amo > 100)) then
    raise exception 'Un taux de cotisation se dit entre 0 et 100 %%.';
  end if;
  if p_plafond_heures is not null and (p_plafond_heures <= 0 or p_plafond_heures > 400) then
    raise exception 'Le plafond d''heures doit être entre 0 et 400 heures.';
  end if;

  insert into public.parametres_paie
    (company_id, smig_horaire, taux_cnss, taux_amo, plafond_heures)
  values (p_company, coalesce(p_smig_horaire, 17.92), coalesce(p_taux_cnss, 4.48),
          coalesce(p_taux_amo, 2.26), coalesce(p_plafond_heures, 191))
  on conflict (company_id) do update set
    smig_horaire   = coalesce(p_smig_horaire, public.parametres_paie.smig_horaire),
    taux_cnss      = coalesce(p_taux_cnss, public.parametres_paie.taux_cnss),
    taux_amo       = coalesce(p_taux_amo, public.parametres_paie.taux_amo),
    plafond_heures = coalesce(p_plafond_heures, public.parametres_paie.plafond_heures);

  -- Les mois encore ouverts oublient le taux changé : leur prochain
  -- calcul prend le nouveau. Les autres gardent les leurs.
  update public.periodes_paie
     set smig_horaire   = case when p_smig_horaire is null then smig_horaire end,
         taux_cnss      = case when p_taux_cnss is null then taux_cnss end,
         taux_amo       = case when p_taux_amo is null then taux_amo end,
         plafond_heures = case when p_plafond_heures is null then plafond_heures end
   where company_id = p_company
     and statut = 'ouvert';

  insert into public.journal (user_id, auteur, action, objet, objet_id,
                              company_id, resume, lien)
  select auth.uid(), p.full_name, 'reglage', 'parametres_paie', p_company, p_company,
         'Taux de paie : '
           || concat_ws(', ',
                'SMIG ' || p_smig_horaire || ' DH',
                'C.N.S.S. ' || p_taux_cnss || ' %',
                'A.M.O. ' || p_taux_amo || ' %',
                'plafond ' || p_plafond_heures || ' h'),
         'parametres'
  from public.profiles p where p.user_id = auth.uid();
end;
$$;

revoke all on function public.regler_taux_paie(uuid, numeric, numeric, numeric, numeric) from public;
grant execute on function public.regler_taux_paie(uuid, numeric, numeric, numeric, numeric) to authenticated;
