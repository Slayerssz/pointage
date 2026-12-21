-- ============================================================
-- 132 — Plus de demi-garde ni de garde et demie, pour personne
--       (BLOC 117)
-- À exécuter après 131_superviseur_sans_demi_garde.sql
--
-- Demande du 21 déc. 2026 : X05 (demi-garde) et X15 (garde et demie)
-- sont inutiles ; personne ne doit plus pouvoir les poser — ni le
-- superviseur, ni le bureau, ni une automatisation.
--
-- 1. Lignes de fiche de présence et pointages : une ligne ne peut plus
--    PRENDRE X05 ou X15 (création, ou lettre changée), quel que soit le
--    rôle. Le BLOC 116 ne visait que le superviseur : sa fonction est
--    élargie à tout le monde.
-- 2. Automatisations, raccourcis et programmations : ces deux lettres
--    sont refusées (aucune ne les porte aujourd'hui).
--
-- CE QUI NE CHANGE PAS : le seul pointage existant en X05 (septembre
-- 2026, mois de paie validé) reste tel quel, se relit et se paie comme
-- il a été payé : la contrainte de la table pointages et
-- types_de_garde() gardent les deux lettres pour l'historique. Aucune
-- ligne, aucun pointage, aucun calcul de paie n'est touché.
--
-- Retour arrière :
--   drop trigger pointages_sans_demi_garde on public.pointages;
--   alter table public.automatisations drop constraint automatisations_sans_demi_garde;
--   alter table public.raccourcis_pointage drop constraint raccourcis_sans_demi_garde;
--   alter table public.programmations_pointage drop constraint programmations_sans_demi_garde;
--   puis rejouer 131_superviseur_sans_demi_garde.sql (le superviseur seul).
-- ============================================================

create or replace function public.refuser_demi_garde_superviseur()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.type_garde is null or new.type_garde not in ('X05', 'X15') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.type_garde is not distinct from old.type_garde then
    return new;
  end if;
  raise exception 'La demi-garde (X05) et la garde et demie (X15) ne se posent plus : choisissez une autre lettre.';
end;
$$;

comment on function public.refuser_demi_garde_superviseur() is
  'BLOC 117 : personne ne pose plus X05 ni X15 (lignes de fiche et pointages). Les pointages anciens qui les portent restent.';

drop trigger if exists fiches_lignes_superviseur_sans_demi on public.fiches_presence_lignes;
create trigger fiches_lignes_superviseur_sans_demi
  before insert or update of type_garde on public.fiches_presence_lignes
  for each row execute function public.refuser_demi_garde_superviseur();

drop trigger if exists pointages_sans_demi_garde on public.pointages;
create trigger pointages_sans_demi_garde
  before insert or update of type_garde on public.pointages
  for each row execute function public.refuser_demi_garde_superviseur();

alter table public.automatisations drop constraint if exists automatisations_sans_demi_garde;
alter table public.automatisations add constraint automatisations_sans_demi_garde
  check (coalesce(lettre_travail, '') not in ('X05', 'X15')
         and coalesce(lettre_repos, '') not in ('X05', 'X15'));

alter table public.raccourcis_pointage drop constraint if exists raccourcis_sans_demi_garde;
alter table public.raccourcis_pointage add constraint raccourcis_sans_demi_garde
  check (coalesce(statut_travail, '') not in ('X05', 'X15'));

alter table public.programmations_pointage drop constraint if exists programmations_sans_demi_garde;
alter table public.programmations_pointage add constraint programmations_sans_demi_garde
  check (coalesce(statut_travail, '') not in ('X05', 'X15'));
