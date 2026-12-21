-- ============================================================
-- 133 — Retirer un site au superviseur le rend au bureau
--       (BLOC 118)
-- À exécuter après 132_plus_de_demi_garde.sql
--
-- Constat du 21 déc. 2026 : quand l'admin retire un site à un
-- superviseur, le bureau ne peut toujours pas pointer ce site (« Ce site
-- est tenu par un superviseur… »). Cause : retirer_superviseur_site()
-- ferme l'affectation à la date du jour (jusqu_au = aujourd'hui), mais le
-- blocage du bureau se lisait JOUR PAR JOUR dans l'historique. Tous les
-- jours passés où l'affectation courait (du « depuis » à la veille du
-- retrait) restaient donc bloqués pour toujours.
-- Exemple : UNIQUE FRUIT PRO affecté du 15 au 17 déc., retiré le 17 :
-- le 15 et le 16 restaient fermés au bureau.
--
-- Nouvelle règle (côté serveur) : le bureau n'est bloqué que par une
-- affectation ENCORE EN COURS (pas retirée, ou retirée à une date future).
-- Une affectation retirée ne bloque plus aucun jour, passé compris.
-- Un site encore affecté reste fermé au bureau comme avant (même jour,
-- même porte de secours, même message).
--
-- CE QUI NE CHANGE PAS : site_autonome() et tout ce que le superviseur
-- voit ou fait ; les fiches de présence ; les mois validés (gelés par
-- leurs propres règles) ; aucun pointage, aucune ligne de paie n'est
-- touché.
--
-- Retour arrière : rejouer la fonction refuser_saisie_site_autonome()
-- de 095_superviseur_reglages.sql (sauvegardée aussi dans
-- sauvegardes.fonctions), puis
--   drop function public.site_tenu_pour_le_bureau(uuid, date);
-- ============================================================

-- Le superviseur qui tient encore ce site pour ce jour, en ignorant
-- les affectations déjà retirées. Même ordre que site_autonome() :
-- l'annexe nommément affectée l'emporte sur le site entier.
create or replace function public.site_tenu_pour_le_bureau(p_site uuid, p_jour date)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select ss.superviseur
    from public.superviseur_sites ss
    join public.sites s on s.id = p_site
   where (ss.site_id = s.id or ss.site_principal_id = s.site_principal_id)
     and ss.depuis <= p_jour
     and (ss.jusqu_au is null
          or ss.jusqu_au > greatest(p_jour,
                                    (now() at time zone 'Africa/Casablanca')::date))
   order by (ss.site_id is not null) desc, ss.depuis desc
   limit 1;
$$;

comment on function public.site_tenu_pour_le_bureau(uuid, date) is
  'BLOC 118 : superviseur qui bloque la saisie du bureau sur ce site et ce jour ; une affectation retirée ne bloque plus rien.';

revoke all on function public.site_tenu_pour_le_bureau(uuid, date) from public;
grant execute on function public.site_tenu_pour_le_bureau(uuid, date) to authenticated;

create or replace function public.refuser_saisie_site_autonome()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(public.current_user_role()::text, '');
  v_site uuid;
  v_superviseur uuid;
begin
  -- Seul le bureau est concerné.
  if v_role not in ('validator', 'rh', 'paie') then
    return new;
  end if;
  -- La vérification d'une fiche écrit légitimement : elle l'annonce.
  if coalesce(current_setting('app.verification_fiche', true), 'off') = 'on' then
    return new;
  end if;
  -- Et la pose automatique aussi.
  if coalesce(current_setting('app.pointage_auto', true), 'off') = 'on' then
    return new;
  end if;

  v_site := coalesce(new.site_id,
                     (select site_id from public.employees where id = new.employee_id));
  if v_site is null then
    return new;
  end if;

  -- BLOC 118 : seule une affectation encore en cours bloque le bureau.
  v_superviseur := public.site_tenu_pour_le_bureau(v_site, new.pointed_on);
  if v_superviseur is null then
    return new;
  end if;

  -- LA PORTE DE SECOURS.
  if public.superviseur_reglage('saisie_manuelle_si_absente') = 'oui'
     and public.heure_limite_passee(new.pointed_on)
     and not exists (
       select 1 from public.fiches_presence f
        where f.site_id = v_site and f.jour = new.pointed_on
          and f.statut in ('soumise', 'verifiee'))
  then
    return new;
  end if;

  raise exception
    'Ce site est tenu par un superviseur : passez par la vérification de sa fiche.';
end;
$$;
