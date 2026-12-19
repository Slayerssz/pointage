-- ============================================================
-- BLOC 100 — FERMER CE QUI ÉTAIT LISIBLE SANS SE CONNECTER
-- À exécuter après le BLOC 99. Déjà appliqué en base le 19/12/2026.
--
-- LE DÉFAUT CORRIGÉ ICI. Le conseiller de sécurité Supabase signalait
-- trois objets ouverts à la clé publique du site (rôle « anon ») —
-- donc à n'importe qui, sans compte :
--
--   • contrats_courants : la vue des contrats en cours, avec le
--     salaire. Elle tournait avec les droits de son créateur et
--     passait au-dessus de la règle « chacun ne voit que ses
--     sociétés ». Elle suit désormais les droits de celui qui lit
--     (security_invoker) : mêmes lignes que la table contrats.
--
--   • import_rapprochement : la vue de l'import (CIN, CNSS, adresses).
--     Elle ne sert qu'aux blocs IMPORT_* lancés dans l'éditeur SQL ;
--     l'application ne la lit pas. Fermée à anon et authenticated.
--
--   • sauvegarde_sites_remplacants : la copie de sûreté faite par
--     TRANSFERER_remplacants.sql, sans aucune protection (RLS éteinte).
--     RLS allumée, accès retiré à anon et authenticated. Elle reste
--     lisible depuis l'éditeur SQL pour défaire un transfert.
--
-- CE QUI NE BOUGE PAS : l'éditeur SQL (rôle postgres) voit tout comme
-- avant ; l'écran Employés et la paie lisent contrats_courants comme
-- avant, dans les sociétés du compte.
-- ============================================================

alter view public.contrats_courants set (security_invoker = true);
revoke all on public.contrats_courants from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.contrats_courants from authenticated;
grant select on public.contrats_courants to authenticated;

alter view public.import_rapprochement set (security_invoker = true);
revoke all on public.import_rapprochement from anon, authenticated;

alter table public.sauvegarde_sites_remplacants enable row level security;
revoke all on public.sauvegarde_sites_remplacants from anon, authenticated;
