-- ============================================================================
--  APPLIQUER LE TARIF COMMUN AUX JOURNÉES DÉJÀ POSÉES
--  ============================================================
--  ⚠ CE FICHIER MODIFIE DES MONTANTS. Lisez d'abord
--     RELEVE_tarif_remplacants.sql : il montre exactement ce qui va
--     changer, et de combien.
--
--  CE QU'IL FAIT
--   1. Une SAUVEGARDE complète des journées, avant tout — table
--      sauvegarde_remplacant_journees, horodatée. Rien n'est effacé.
--   2. Il réécrit le montant des journées des MOIS NON CLÔTURÉS
--      seulement : un mois payé et déclaré ne se réécrit pas.
--   3. Il dit combien de lignes ont changé, et de combien.
--
--  POUR REVENIR EN ARRIÈRE : la dernière requête, en commentaire au
--  bas du fichier, remet les montants de la sauvegarde.
-- ============================================================================

-- 1. La sauvegarde ------------------------------------------------------------

create table if not exists public.sauvegarde_remplacant_journees (
  sauve_le timestamptz not null default now(),
  journee_id uuid not null,
  remplacant_id uuid,
  company_id uuid,
  employee_id uuid,
  date_jour date,
  montant numeric(10, 2)
);

insert into public.sauvegarde_remplacant_journees
  (journee_id, remplacant_id, company_id, employee_id, date_jour, montant)
select j.id, j.remplacant_id, j.company_id, j.employee_id, j.date_jour, j.montant
  from public.remplacant_journees j;

-- 2. Le nouveau tarif, sur les mois non clôturés ------------------------------

do $tarif$
declare
  v_n integer;
  v_avant numeric;
  v_apres numeric;
begin
  select coalesce(sum(j.montant), 0) into v_avant
    from public.remplacant_journees j
    join public.remplacants r on r.id = j.remplacant_id
   where j.montant <> coalesce(r.tarif_journalier, public.tarif_remplacant_defaut())
     and not exists (select 1 from public.periodes_paie pp
                      where pp.company_id = j.company_id
                        and pp.annee = extract(year from j.date_jour)::int
                        and pp.mois = extract(month from j.date_jour)::int
                        and pp.statut = 'paie_validee');

  update public.remplacant_journees j
     set montant = coalesce(r.tarif_journalier, public.tarif_remplacant_defaut())
    from public.remplacants r
   where r.id = j.remplacant_id
     and j.montant <> coalesce(r.tarif_journalier, public.tarif_remplacant_defaut())
     and not exists (select 1 from public.periodes_paie pp
                      where pp.company_id = j.company_id
                        and pp.annee = extract(year from j.date_jour)::int
                        and pp.mois = extract(month from j.date_jour)::int
                        and pp.statut = 'paie_validee');
  get diagnostics v_n = row_count;

  select coalesce(sum(j.montant), 0) into v_apres
    from public.remplacant_journees j
   where j.id in (select journee_id from public.sauvegarde_remplacant_journees);

  raise notice '% journée(s) repassée(s) au tarif en vigueur.', v_n;
  raise notice 'Total des journées concernées avant : % DH', v_avant;
  raise notice 'Sauvegarde prise : % ligne(s).',
    (select count(*) from public.sauvegarde_remplacant_journees);
end $tarif$;

-- 3. Ce qu'il reste hors du tarif commun (mois clôturés) ----------------------
select to_char(j.date_jour, 'YYYY-MM') as mois_cloture,
       count(*) as journees_laissees_telles_quelles,
       sum(j.montant) as total
  from public.remplacant_journees j
  join public.remplacants r on r.id = j.remplacant_id
 where j.montant <> coalesce(r.tarif_journalier, public.tarif_remplacant_defaut())
 group by 1
 order by 1 desc;


-- ▶ POUR REVENIR EN ARRIÈRE (à n'exécuter que si l'on veut annuler) :
-- update public.remplacant_journees j
--    set montant = s.montant
--   from public.sauvegarde_remplacant_journees s
--  where s.journee_id = j.id
--    and s.sauve_le = (select max(sauve_le) from public.sauvegarde_remplacant_journees);
