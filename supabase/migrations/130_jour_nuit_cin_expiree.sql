-- ============================================================
-- 130 — Horaire « Jour/Nuit » et C.I.N. expirée refusée (BLOC 115)
-- À exécuter après 129_infos_societe.sql
--
-- 1. L'horaire d'un agent accepte JOUR_NUIT (l'agent qui alterne),
--    en plus de MATIN, NUIT et JOURNEE. La contrainte s'élargit :
--    aucune fiche existante n'est touchée.
--
-- 2. Une date de validité de C.I.N. déjà passée est refusée quand on
--    la saisit (création, ou date changée). Une fiche qui garde sa
--    date, même passée depuis, se modifie comme avant.
--
-- Rien de la paie ni du pointage n'y touche.
-- Retour arrière : remettre l'ancienne contrainte
--   check (horaire is null or horaire in ('MATIN','NUIT','JOURNEE'))
-- (après avoir vidé les JOUR_NUIT), et
--   drop trigger employees_refus_cin_expiree on public.employees;
--   drop function public.refuser_cin_expiree();
-- ============================================================

alter table public.employees drop constraint if exists employees_horaire_check;
alter table public.employees add constraint employees_horaire_check
  check (horaire is null or horaire in ('MATIN', 'NUIT', 'JOURNEE', 'JOUR_NUIT'));

comment on column public.employees.horaire is
  'MATIN, NUIT, JOURNEE ou JOUR_NUIT. Null quand l''horaire n''est pas fixe.';

create or replace function public.refuser_cin_expiree()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_jour date := (now() at time zone 'Africa/Casablanca')::date;
begin
  if new.cin_valide_jusqu_au is null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.cin_valide_jusqu_au is not distinct from old.cin_valide_jusqu_au then
    return new;
  end if;
  if new.cin_valide_jusqu_au < v_jour then
    raise exception using
      errcode = 'check_violation',
      message = 'La C.I.N. a expiré le ' || to_char(new.cin_valide_jusqu_au, 'DD/MM/YYYY')
             || '. Saisissez la date de validité de la nouvelle C.I.N.';
  end if;
  return new;
end;
$$;

drop trigger if exists employees_refus_cin_expiree on public.employees;
create trigger employees_refus_cin_expiree
  before insert or update of cin_valide_jusqu_au on public.employees
  for each row execute function public.refuser_cin_expiree();
