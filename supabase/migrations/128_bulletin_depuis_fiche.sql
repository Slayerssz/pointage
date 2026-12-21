-- ============================================================
-- BLOC 113 — LE BULLETIN S'ÉTABLIT EN UN CLIC, DEPUIS LA FICHE EMPLOYÉ
-- À exécuter APRÈS le BLOC 112. Rien n'est supprimé ni modifié :
-- une fonction s'ajoute, aucune table, colonne ni fonction existante
-- n'est touchée. Aucun montant de paie, aucun pointage ne bouge.
--
-- Demande d'AYOUB (21 décembre 2026, 01:03) : « si je clique sur
-- bulletin de paie automatiquement sans remplir les infos nous allons
-- prendre les infos de paie dans la fiche de l'employé […] son bulletin
-- de paie doit montrer son salaire complet et pas son salaire d'après
-- le pointage ».
--
-- Avant, le bouton « Bulletin » ouvrait trois cases vides (brut, jours,
-- avance) qu'il fallait remplir à la main. Désormais il prend :
--
--   - le SALAIRE COMPLET de la fiche :
--       au mois, la fiche porte le net à payer (BLOC 110) : le brut est
--       celui qui redonne ce net avec les taux de la société (celui
--       gardé sur la fiche s'il redonne exactement ce net, sinon
--       recalculé) ;
--       à l'heure, la fiche porte le brut : il est pris tel quel ;
--   - le MOIS ENTIER : les jours de base de la ligne de paie (26).
--
-- Le pointage du mois n'entre pas dans ces chiffres. La feuille de paie,
-- elle, continue de payer d'après le pointage : seul le bulletin
-- individuel montre le salaire complet.
--
-- Le bulletin passe ensuite par etablir_bulletin, comme avant : il est
-- archivé, et le refaire demande toujours l'accord de l'administrateur.
-- ============================================================

create or replace function public.etablir_bulletin_depuis_fiche(
  p_periode  uuid,
  p_employee uuid
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_co    uuid;
  v_e     record;
  v_jours numeric;
  v_brut  numeric;
  v_pers  integer;
begin
  perform public.exiger_role('admin', 'paie');

  select company_id into v_co from public.periodes_paie where id = p_periode;
  if v_co is null then
    raise exception 'Période de paie introuvable.';
  end if;

  select coalesce(lp.jours_base, 26) into v_jours
    from public.lignes_paie lp
   where lp.periode_id = p_periode and lp.employee_id = p_employee;
  if not found then
    raise exception 'Aucun bulletin à établir pour cet employé sur ce mois.';
  end if;
  if coalesce(v_jours, 0) <= 0 then
    v_jours := 26;
  end if;

  select e.nom_prenom, e.mode_paiement, e.salaire, e.salaire_brut_mois,
         coalesce(e.personnes_a_charge, 0) as personnes
    into v_e
    from public.employees e
   where e.id = p_employee;
  if v_e is null then
    raise exception 'Agent introuvable.';
  end if;
  if coalesce(v_e.salaire, 0) <= 0 then
    raise exception 'La fiche de % n''a pas de salaire : complétez-la avant d''établir son bulletin.',
      v_e.nom_prenom;
  end if;
  v_pers := v_e.personnes;

  if v_e.mode_paiement = 'heure' then
    -- À l'heure, le salaire de la fiche EST le brut (valider_simulation).
    v_brut := round(v_e.salaire, 2);
  else
    -- Au mois, le salaire de la fiche est le net à payer (BLOC 110).
    if v_e.salaire_brut_mois is not null
       and (select n.net from public.net_depuis_brut(v_co, v_e.salaire_brut_mois, v_pers) n)
           = round(v_e.salaire, 2) then
      v_brut := v_e.salaire_brut_mois;
    else
      select b.brut into v_brut from public.brut_depuis_net(v_co, v_e.salaire, v_pers) b;
    end if;
  end if;

  return public.etablir_bulletin(p_periode, p_employee, v_brut, v_jours, 0, null, 0);
end;
$$;

revoke all on function public.etablir_bulletin_depuis_fiche(uuid, uuid) from public;
grant execute on function public.etablir_bulletin_depuis_fiche(uuid, uuid) to authenticated;
