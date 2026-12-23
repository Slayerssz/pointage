-- ═══════════════════════════════════════════════════════════════════
-- 142 — LA PHOTO DU REMPLAÇANT (23 déc. 2026, BLOC 127)
--
-- La fiche du remplaçant avait sa colonne photo_path depuis le début,
-- mais rien pour l'écrire : la table n'a pas de règle d'écriture, tout
-- passe par des fonctions. Celle-ci pose (ou retire) le chemin de la
-- photo, avec les mêmes contrôles que l'enregistrement de la fiche
-- (section, poste, bureau / administrateur / personnel — les rôles qui
-- peuvent déjà écrire dans le bucket « photos »).
--
-- Elle rend l'ancien chemin : l'écran efface l'ancien fichier, comme
-- pour la photo d'un employé. Le chemin est rangé sous
-- remplacants/<id>/… : on ne peut pas faire pointer une fiche vers la
-- photo de quelqu'un d'autre.
--
-- Rien d'autre ne change : ni la paie, ni le pointage, ni les règles
-- du bucket. Pour revenir en arrière :
--   drop function if exists public.photo_remplacant(uuid, text);
-- ═══════════════════════════════════════════════════════════════════
create or replace function public.photo_remplacant(p_id uuid, p_chemin text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ancien text;
begin
  perform public.exiger_section('remplacants');
  perform public.exiger_poste();
  perform public.exiger_role('validator', 'admin', 'rh');

  if p_chemin is not null and p_chemin not like 'remplacants/' || p_id::text || '/%' then
    raise exception 'Chemin de photo invalide.';
  end if;

  select photo_path into v_ancien from public.remplacants where id = p_id for update;
  if not found then
    raise exception 'Remplaçant introuvable.';
  end if;

  update public.remplacants set photo_path = p_chemin where id = p_id;
  return v_ancien;
end;
$$;

revoke all on function public.photo_remplacant(uuid, text) from public;
grant execute on function public.photo_remplacant(uuid, text) to authenticated;
