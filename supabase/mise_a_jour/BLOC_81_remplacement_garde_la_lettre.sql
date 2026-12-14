-- ============================================================
-- BLOC 81 — DIRE QUI REMPLACE NE CHANGE PAS LA LETTRE DE L'ABSENT
-- À exécuter après le BLOC 80. Une instruction à la fois.
--
-- Le BLOC 80 a donné au superviseur le geste qui manquait : dire qui
-- tient le poste. Mais « fiche_remplacer » imposait la lettre « X » à
-- la ligne de l'agent.
--
-- Or c'est précisément l'ABSENT qu'on remplace. Marquer « X » sur sa
-- ligne revenait à le dire PRÉSENT — et comme la vérification pose en
-- plus la journée du remplaçant, le mois payait les deux : l'homme qui
-- n'est pas venu, et celui qui est venu à sa place. Trouvé en recette,
-- sur un agent passé « Absent » puis remplacé : sa lettre AJ est
-- devenue X sous les yeux.
--
-- Désormais la lettre ne bouge que si on en donne une. Sans lettre, on
-- garde celle qui est déjà là ; si la ligne n'existe pas encore, on
-- l'ouvre en « AJ » — car on ne nomme un remplaçant que pour quelqu'un
-- qui n'est pas là.
-- ============================================================

create or replace function public.fiche_remplacer(
  p_fiche uuid,
  p_employee uuid,
  p_remplacant uuid,
  p_type text default null,
  p_remarque text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_f record;
  v_role text := coalesce(public.current_user_role()::text, '');
  v_remarque text := nullif(trim(coalesce(p_remarque, '')), '');
begin
  select * into v_f from public.fiches_presence where id = p_fiche;
  if v_f.id is null then
    raise exception 'Fiche introuvable.';
  end if;
  if v_f.verrouillee then
    raise exception 'Cette fiche est verrouillée par l''administrateur.';
  end if;
  if p_employee is null then
    raise exception 'Dites QUI est remplacé.';
  end if;

  if v_role = 'superviseur' then
    perform public.exiger_superviseur_peut('saisir_presence');
    if public.site_autonome(v_f.site_id, v_f.jour) is distinct from auth.uid() then
      raise exception 'Ce site ne vous a pas été confié ce jour-là.';
    end if;
    if v_f.statut not in ('brouillon', 'retournee') then
      raise exception 'Fiche déjà soumise : demandez au bureau de vous la retourner.';
    end if;
    if v_remarque is not null then
      perform public.exiger_superviseur_peut('remarque');
    end if;

    -- REMPLACER UN PERMANENT EN JOUR DE REPOS. Faire tenir le poste un
    -- jour où il devait chômer, c'est une dépense que personne n'avait
    -- prévue : voilà pourquoi cela se règle compte par compte.
    if p_remplacant is not null
       and exists (select 1 from public.jours_planifies jp
                    where jp.site_id = v_f.site_id and jp.jour = v_f.jour
                      and jp.employee_id = p_employee and jp.genre = 'repos')
    then
      perform public.exiger_superviseur_peut('remplacer_repos');
    end if;
  elsif v_role not in ('validator', 'rh', 'paie', 'admin', 'owner', 'dev') then
    raise exception 'Action réservée au bureau et aux superviseurs.';
  end if;

  if p_type is not null and p_type <> all (public.types_de_garde()) then
    raise exception 'La lettre « % » n''est pas un type de garde connu.', p_type;
  end if;
  if p_remplacant is not null
     and not exists (select 1 from public.remplacants where id = p_remplacant) then
    raise exception 'Remplaçant introuvable.';
  end if;

  -- LA LETTRE NE BOUGE QUE SI L'ON EN DONNE UNE.
  update public.fiches_presence_lignes
     set type_garde = coalesce(p_type, type_garde),
         remplace_par_remplacant = p_remplacant,
         remarque = coalesce(v_remarque, remarque),
         saisie_par = auth.uid(),
         saisie_le = now()
   where fiche_id = p_fiche and employee_id = p_employee;

  if not found then
    -- On ne nomme un remplaçant que pour quelqu'un qui n'est pas là.
    insert into public.fiches_presence_lignes
      (fiche_id, employee_id, type_garde, remplace_par_remplacant, remarque, saisie_par)
    values (p_fiche, p_employee, coalesce(p_type, 'AJ'), p_remplacant,
            v_remarque, auth.uid());
  end if;

  update public.fiches_presence
     set statut = case when statut = 'retournee' then 'retournee' else 'brouillon' end,
         version = version + 1
   where id = p_fiche;
end;
$$;

revoke all on function public.fiche_remplacer(uuid, uuid, uuid, text, text) from public;
grant execute on function public.fiche_remplacer(uuid, uuid, uuid, text, text) to authenticated;


-- Vérification : la lettre de l'absent est-elle restée la sienne ?
select l.type_garde as lettre_de_l_agent,
       r.nom_prenom as remplace_par
  from public.fiches_presence_lignes l
  left join public.remplacants r on r.id = l.remplace_par_remplacant
 where l.remplace_par_remplacant is not null
 order by l.saisie_le desc
 limit 10;
