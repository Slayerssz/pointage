-- ============================================================
-- BLOC 68 — Un remplaçant prend un poste pour de bon
-- À exécuter après le BLOC 67. Une instruction à la fois.
--
-- LE CAS : on fait tourner quelqu'un comme joker pendant trois mois, il
-- tient, et on finit par lui donner le poste. Jusqu'ici il fallait le
-- ressaisir entièrement comme employé — nom, C.I.N., C.N.S.S.,
-- téléphone, adresse — et penser à désactiver sa fiche de remplaçant,
-- sans quoi il figurait aux deux endroits et se faisait payer deux fois.
--
-- CE QUE FAIT « titulariser_remplacant » :
--
--   • crée la fiche d'employé à partir de la fiche de remplaçant, sur
--     l'annexe choisie, avec une date d'embauche ;
--   • range la fiche de remplaçant (actif = false) — SANS l'effacer :
--     ses journées passées, ses affectations et ses paies restent
--     lisibles mois par mois, et les états déjà imprimés restent vrais ;
--   • ne touche à RIEN avant la date d'embauche. Le passé reste du
--     passé : ce qu'il a tenu comme joker, il l'a tenu comme joker.
--
-- LA DATE : par défaut le premier du mois en cours. On titularise pour
-- la suite, pas rétroactivement — un mois de paie déjà sorti ne doit
-- pas changer de forme parce qu'on a décidé quelque chose en novembre.
--
-- LE DOUBLON : si la société a déjà un employé actif du même nom ou du
-- même C.I.N., la fonction refuse et le dit. C'est presque toujours la
-- même personne saisie deux fois.
-- ============================================================

create or replace function public.titulariser_remplacant(
  p_remplacant uuid,
  p_site uuid,
  p_depuis date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r record;
  v_company uuid;
  v_depuis date;
  v_deja uuid;
  v_id uuid;
begin
  perform public.exiger_role('validator', 'admin', 'rh');

  select * into v_r from public.remplacants
   where id = p_remplacant and archive_le is null;
  if not found then
    raise exception 'Ce remplaçant n''existe pas (ou a été archivé).';
  end if;

  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Choisissez l''annexe où il prend son poste.';
  end if;

  v_depuis := coalesce(
    p_depuis,
    date_trunc('month', (now() at time zone 'Africa/Casablanca')::date)::date
  );

  -- Déjà employé chez cette société ? Même nom, ou même C.I.N.
  select e.id into v_deja
    from public.employees e
   where e.company_id = v_company
     and e.actif
     and e.archive_le is null
     and (upper(trim(e.nom_prenom)) = upper(trim(v_r.nom_prenom))
       or (e.cin is not null and v_r.cin is not null
           and upper(trim(e.cin)) = upper(trim(v_r.cin))))
   limit 1;
  if v_deja is not null then
    raise exception '% est déjà employé de cette société.', v_r.nom_prenom;
  end if;

  insert into public.employees (
    company_id, site_id, nom_prenom, cin, cnss, date_naissance,
    telephone, adresse, ville, qualification, departement,
    date_embauche, mode_reglement
  ) values (
    v_company, p_site, v_r.nom_prenom, v_r.cin, v_r.cnss, v_r.date_naissance,
    v_r.telephone, v_r.adresse, v_r.ville,
    coalesce(v_r.qualification, 'AGENT DE SECURITE'), v_r.departement,
    v_depuis, 'Espece'
  )
  returning id into v_id;

  -- Sa fiche de joker se range : il ne doit plus être proposé comme
  -- remplaçant, mais tout ce qu'il a tenu reste écrit.
  update public.remplacants set actif = false where id = p_remplacant;

  return v_id;
end;
$$;

grant execute on function public.titulariser_remplacant(uuid, uuid, date) to authenticated;

-- Vérification : la fonction existe et n'est ouverte qu'au bureau.
select p.proname,
       pg_get_function_identity_arguments(p.oid) as arguments
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'titulariser_remplacant';
