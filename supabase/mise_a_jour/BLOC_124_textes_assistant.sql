-- ═══════════════════════════════════════════════════════════════════
-- 139 — DEUX TEXTES D'INTERRUPTEURS AJUSTÉS (23 déc. 2026, BLOC 124)
--
-- « Résumé du site » : il ne compte pas les remplaçants du jour (pas de
-- lecture légère pour eux) ; le texte ne le promet plus.
-- « Commandes vocales » : éteint au départ. La vérification de la dictée
-- sur l'appareil a fait tomber un navigateur d'essai ; on l'allume à la
-- main pour l'essayer sur un poste.
-- Rien d'autre ne change.
-- ═══════════════════════════════════════════════════════════════════
do $$
declare d text := pg_get_functiondef('public.parametres_programme_connus()'::regprocedure);
begin
  d := replace(d, 'malades, congés, remplaçants du jour et fiches en retard', 'malades, congés du jour et fiches en retard');
  d := regexp_replace(d, '(sans rien envoyer à un service extérieur\.'',\s*)''oui''', '\1''non''');
  execute d;
end $$;
