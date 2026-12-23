-- ═══════════════════════════════════════════════════════════════════
-- 137 — LA SYNCHRONISATION INSTANTANÉE NE CHARGE PLUS LA BASE (23 déc. 2026, BLOC 122)
--
-- Le 23 déc. à 14h15 puis à 14h58, les pages ont attendu jusqu'à deux
-- minutes et la base a répondu « canceling statement due to statement
-- timeout ». Cause : la synchronisation passait par « postgres_changes »,
-- où le serveur Realtime relit chaque ligne changée et la vérifie contre
-- les droits de CHAQUE poste ouvert, sur 21 tables. Un recalcul de paie
-- (des centaines de lignes) suffisait à saturer ses connexions, et la
-- base attendait avec lui (journaux : « connection not available »).
--
-- Désormais chaque écriture envoie UN petit signal par instruction (le
-- nom de la table et qui a écrit, aucune donnée) sur un canal privé,
-- réservé aux comptes connectés ; chaque écran relit alors ses listes
-- avec ses propres droits. Les 21 tables sortent de la publication
-- « supabase_realtime » : plus de relecture ligne à ligne.
--
-- Ni la paie ni le pointage ne changent : aucune fonction de calcul,
-- aucune ligne n'est touchée.
--
-- Annuler : rejouer la partie 2 du BLOC 121 (publication), puis
--   drop trigger synchro_signal on <chaque table> ; drop function public.synchro_signaler();
--   drop policy synchro_lecture on realtime.messages;
-- ═══════════════════════════════════════════════════════════════════

-- ═══════ LA SYNCHRONISATION PAR SIGNAL ═══════

create or replace function public.synchro_signaler()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Un signal raté ne doit JAMAIS faire échouer une écriture.
  begin
    perform realtime.send(
      jsonb_build_object('t', tg_table_name, 'u', auth.uid()),
      'change', 'synchro', true);
  exception when others then
    null;
  end;
  return null;
end $$;

comment on function public.synchro_signaler() is
  'BLOC 122 — un signal par instruction (table, auteur) sur le canal privé « synchro » ; les écrans relisent leurs listes.';

do $$
declare t text;
begin
  foreach t in array array['pointages', 'employees', 'sites', 'sites_principaux', 'lignes_paie', 'periodes_paie', 'sorties', 'fiches_presence', 'fiches_presence_lignes', 'demandes_conge', 'demandes_avance', 'demandes_materiel', 'demandes_sortie', 'propositions_salaire', 'notes', 'remplacant_journees', 'paiements_agents', 'bulletins_emis', 'conges', 'contrats', 'remplacants'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists synchro_signal on public.%I', t);
    execute format('create trigger synchro_signal after insert or update or delete on public.%I '
                   'for each statement execute function public.synchro_signaler()', t);
    if exists (select 1 from pg_publication_tables
                where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end $$;

-- Le canal « synchro » est privé : seuls les comptes connectés l'écoutent.
do $$
begin
  if to_regclass('realtime.messages') is null then return; end if;
  execute 'drop policy if exists synchro_lecture on realtime.messages';
  execute $p$create policy synchro_lecture on realtime.messages for select to authenticated
           using (realtime.topic() = 'synchro' and extension = 'broadcast')$p$;
end $$;


