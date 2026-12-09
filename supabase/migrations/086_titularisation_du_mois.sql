-- ============================================================
-- BLOC 70 — Le mois où le remplaçant devient titulaire
-- À exécuter après le BLOC 69. Une instruction à la fois.
--
-- LE MOIS DE LA TITULARISATION EST UN MOIS À DEUX FACES.
--
-- Quelqu'un remplace du 1er au 14, on lui donne le poste le 15. Ce
-- mois-là il doit toucher DEUX FOIS, et c'est normal :
--
--   • ses journées de joker, du 1er au 14, en espèces, contre reçu ;
--   • son salaire d'employé, du 15 à la fin du mois, avec sa fiche.
--
-- Le bloc 68 le faisait disparaître de la liste des remplaçants dès la
-- titularisation : ses quatorze journées devenaient invisibles le jour
-- même, et personne ne les payait.
--
-- CE QUE CE BLOC POSE
--
--   1. « remplacants.titularise_le » : le jour où il a pris le poste,
--      et « titularise_employee_id », la fiche d'employé qui en est
--      née. La fiche de joker ne s'efface jamais — les mois passés le
--      montrent encore comme joker, et les états déjà sortis restent
--      vrais.
--
--   2. Le mois de la titularisation le garde dans la liste ; le mois
--      SUIVANT ne le montre plus. C'est l'écran qui en décide, avec
--      cette date.
--
--   3. ON REFUSE LA DOUBLE PAIE : si le joker a des journées à partir
--      du jour de la titularisation, la fonction s'arrête et le dit.
--      Sans quoi la même journée serait payée en espèces comme joker et
--      en salaire comme employé.
-- ============================================================

alter table public.remplacants
  add column if not exists titularise_le date,
  add column if not exists titularise_employee_id uuid
    references public.employees(id) on delete set null;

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
  v_chevauche date;
  v_id uuid;
begin
  perform public.exiger_role('validator', 'admin', 'rh');

  select * into v_r from public.remplacants
   where id = p_remplacant and archive_le is null;
  if not found then
    raise exception 'Ce remplaçant n''existe pas (ou a été archivé).';
  end if;
  if v_r.titularise_le is not null then
    raise exception '% a déjà pris un poste le %.',
      v_r.nom_prenom, to_char(v_r.titularise_le, 'DD/MM/YYYY');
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

  -- PAS DEUX FOIS LA MÊME JOURNÉE. S'il a remplacé le 15 et qu'on le
  -- titularise au 15, il toucherait la journée en espèces comme joker
  -- et en salaire comme employé.
  select min(date_jour) into v_chevauche
    from public.remplacant_journees
   where remplacant_id = p_remplacant
     and date_jour >= v_depuis;
  if v_chevauche is not null then
    raise exception
      '% remplace encore le % : titularisez-le à partir du %, ou retirez cette journée.',
      v_r.nom_prenom, to_char(v_chevauche, 'DD/MM/YYYY'),
      to_char(v_chevauche + 1, 'DD/MM/YYYY');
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

  -- Sa fiche de joker se range : il n'est plus proposé en remplacement.
  -- Mais elle GARDE la trace de ce qui s'est passé, et le mois en cours
  -- continue de le payer pour ses journées de joker.
  update public.remplacants
     set actif = false,
         titularise_le = v_depuis,
         titularise_employee_id = v_id
   where id = p_remplacant;

  return v_id;
end;
$$;

grant execute on function public.titulariser_remplacant(uuid, uuid, date) to authenticated;

-- Vérification : les deux colonnes.
select column_name
  from information_schema.columns
 where table_schema = 'public' and table_name = 'remplacants'
   and column_name in ('titularise_le', 'titularise_employee_id')
 order by column_name;
