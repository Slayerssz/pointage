-- ============================================================
-- 131 — Le superviseur ne pose plus de demi-garde ni de garde et
--       demie (BLOC 116)
-- À exécuter après 130_jour_nuit_cin_expiree.sql
--
-- Demande du 21 déc. 2026 : sur le téléphone du superviseur, les
-- lettres X05 (demi-garde) et X15 (garde et demie) disparaissent. La
-- règle est tenue ici aussi, côté serveur : une ligne de fiche de
-- présence ne peut pas PRENDRE l'une de ces lettres quand c'est un
-- superviseur qui écrit, quel que soit le chemin (fiche_saisir,
-- fiche_remplacer, fiche_tout_present, ou toute fonction à venir).
--
-- Ce qui ne change pas :
--   - le bureau (validateur, RH, paie, admin) garde ces lettres ;
--   - une ligne qui porte déjà X05 ou X15 (posée par le bureau) se
--     relit et se commente comme avant : seule l'ARRIVÉE de la lettre
--     est refusée, pas sa présence ;
--   - aucune ligne, aucun pointage, aucun calcul de paie n'est touché.
--
-- Retour arrière :
--   drop trigger fiches_lignes_superviseur_sans_demi on public.fiches_presence_lignes;
--   drop function public.refuser_demi_garde_superviseur();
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
  if coalesce(public.current_user_role()::text, '') = 'superviseur' then
    raise exception 'La demi-garde et la garde et demie ne se posent plus depuis le téléphone du superviseur : demandez au bureau.';
  end if;
  return new;
end;
$$;

comment on function public.refuser_demi_garde_superviseur() is
  'BLOC 116 : un superviseur ne peut pas poser X05 ni X15 sur une ligne de fiche. Le bureau le peut.';

drop trigger if exists fiches_lignes_superviseur_sans_demi on public.fiches_presence_lignes;
create trigger fiches_lignes_superviseur_sans_demi
  before insert or update of type_garde on public.fiches_presence_lignes
  for each row execute function public.refuser_demi_garde_superviseur();
