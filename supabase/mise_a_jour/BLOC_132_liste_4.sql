-- ═══════════════════════════════════════════════════════════════════
-- 147 — LA QUATRIÈME LISTE D'IDÉES D'AYOUB (24 déc. 2026, BLOC 132)
--
-- Liste validée par AYOUB le 24 déc. (fichier idees-liste-4.md) :
-- trente petites améliorations de l'interface, chacune derrière son
-- interrupteur, allumé au départ. Éteint, l'écran est celui d'avant.
--
-- 1. 30 interrupteurs neufs (Paramètres > Paramètres de programme).
-- 2. Mot de passe oublié : l'écran de connexion dépose une demande que
--    les administrateurs voient dans la cloche (table
--    demandes_mot_de_passe). Rien n'est changé tout seul : c'est
--    l'administrateur qui donne le nouveau mot de passe.
-- 3. Rappel sur une note : une date facultative (notes.rappel_le), que
--    seul l'auteur pose, et que la cloche montre ce jour-là.
-- 4. Annuler une demande : le superviseur retire sa demande de sortie ou
--    sa proposition de salaire tant qu'elle est en attente (congés,
--    avances et matériel le pouvaient déjà).
-- 5. Tout allumer par catégorie : un seul appel pour régler plusieurs
--    interrupteurs (administrateur seulement).
--
-- Ni la paie ni le pointage ne changent : aucune fonction de paie ou de
-- pointage n'est touchée, aucune ligne existante n'est modifiée.
--
-- Annuler :
--   do $$ begin execute replace(pg_get_functiondef(
--     'public.parametres_programme_connus_avant_132()'::regprocedure),
--     'parametres_programme_connus_avant_132', 'parametres_programme_connus'); end $$;
--   drop function public.mot_de_passe_oublie_ouvert();
--   drop function public.demander_mot_de_passe(text);
--   drop function public.demandes_mot_de_passe_en_attente();
--   drop function public.traiter_demande_mot_de_passe(uuid);
--   drop table public.demandes_mot_de_passe;
--   drop function public.poser_rappel_note(uuid, date);
--   drop function public.mes_rappels_notes();
--   alter table public.notes drop column rappel_le;
--   drop function public.retirer_ma_demande(text, uuid);
--   drop function public.regler_programme_plusieurs(text[], text);
-- ═══════════════════════════════════════════════════════════════════

-- ═══════ 1. LES INTERRUPTEURS ═══════
do $$
declare d text := pg_get_functiondef('public.parametres_programme_connus()'::regprocedure);
begin
  if position('opt_non_pointes_haut' in d) > 0 then return; end if;
  -- La liste d'avant, gardée pour revenir en arrière.
  execute replace(d, 'public.parametres_programme_connus()', 'public.parametres_programme_connus_avant_132()');
  d := replace(d, '  ) as t(cle, libelle, aide, defaut, genre, secret);', $v$,
    -- BLOC 132 — la quatrième liste d'idées (24 déc. 2026).
    ('opt_non_pointes_haut', 'Pas encore pointés en haut',
     'Sur la fiche du jour du superviseur, les agents qui restent à pointer passent en tête de liste.',
     'oui', 'oui_non', false),
    ('opt_contraste_soleil', 'Contraste fort au soleil',
     'Un bouton en haut du téléphone du superviseur rend l’écran plus contrasté, pour pointer dehors.',
     'oui', 'oui_non', false),
    ('opt_agent_suivant', 'Agent suivant dans la fiche',
     'Des flèches dans la fiche employé passent à l’agent précédent ou suivant de la liste sans la fermer.',
     'oui', 'oui_non', false),
    ('opt_confirmations_style', 'Confirmations au style du logiciel',
     'Déplacer un agent, supprimer un poste, restaurer : une fenêtre propre remplace la petite fenêtre grise du navigateur.',
     'oui', 'oui_non', false),
    ('opt_categorie_tout', 'Tout allumer par catégorie',
     'Ici, un bouton par catégorie allume ou éteint tous ses interrupteurs d’un coup.',
     'oui', 'oui_non', false),
    ('opt_clic_droit_agent', 'Clic droit sur un agent',
     'Dans la liste des employés, un clic droit ouvre un petit menu : fiche, impression, sortie, document RH.',
     'oui', 'oui_non', false),
    ('opt_notification_fiche', 'Notification à l’arrivée d’une fiche',
     'Quand un superviseur envoie une fiche, une notification de l’ordinateur apparaît même si Pointage est en arrière-plan.',
     'oui', 'oui_non', false),
    ('opt_recap_envoi', 'Récap avant envoi',
     'Avant d’envoyer la fiche du jour, le superviseur voit « 18 présents, 2 absents » dans une fenêtre claire et confirme.',
     'oui', 'oui_non', false),
    ('opt_vibration_envoi', 'Vibration à l’envoi',
     'Le téléphone vibre quand la fiche du jour est bien partie.',
     'oui', 'oui_non', false),
    ('opt_recherche_fiche_jour', 'Recherche dans la fiche du jour',
     'La recherche de la fiche du jour ignore les accents et l’ordre des mots, avec un bouton pour l’effacer.',
     'oui', 'oui_non', false),
    ('opt_etiquette_nouveau', 'Étiquette « Nouveau »',
     'Un agent embauché depuis moins de 30 jours porte la mention « Nouveau » dans la liste des employés.',
     'oui', 'oui_non', false),
    ('opt_modeles_rh_favoris', 'Modèles RH favoris',
     'Une étoile épingle en haut les documents RH qu’on utilise le plus (sur ce poste).',
     'oui', 'oui_non', false),
    ('opt_dernier_document_rh', 'Dernier document RH en premier',
     'Le modèle de document RH utilisé la dernière fois apparaît en premier (sur ce poste).',
     'oui', 'oui_non', false),
    ('opt_mot_de_passe_oublie', 'Mot de passe oublié',
     'Depuis l’écran de connexion, l’utilisateur envoie une demande que l’administrateur voit dans la cloche.',
     'oui', 'oui_non', false),
    ('opt_mois_en_cours', 'Mois en cours mis en avant',
     'Dans le choix du mois, le mois actuel est en couleur pour le retrouver vite.',
     'oui', 'oui_non', false),
    ('opt_brouillon_telephone', 'Brouillon gardé sur le téléphone',
     'Si l’appli se ferme, la fiche du jour commencée s’affiche tout de suite à la réouverture, avec la remarque en cours.',
     'oui', 'oui_non', false),
    ('opt_dernier_site', 'Dernier site retenu sur le téléphone',
     'À l’ouverture, le superviseur retrouve directement le site qu’il pointait la dernière fois.',
     'oui', 'oui_non', false),
    ('opt_reponse_visible', 'Réponse visible pour le superviseur',
     'Sur son accueil, le superviseur voit tout de suite si sa demande de congé ou d’avance est acceptée ou refusée.',
     'oui', 'oui_non', false),
    ('opt_ligne_paie_surlignee', 'Ligne surlignée dans la paie',
     'Dans le tableau de paie, la ligne sous la souris est surlignée, pour ne pas se tromper d’agent.',
     'oui', 'oui_non', false),
    ('opt_f5_donnees', 'F5 recharge les données',
     'La touche F5 actualise les chiffres de l’écran sans recharger tout le logiciel.',
     'oui', 'oui_non', false),
    ('opt_heure_envoi', 'Heure d’envoi',
     'Sur le téléphone, « Envoyée à 9 h 12 » sous chaque fiche partie.',
     'oui', 'oui_non', false),
    ('opt_fiche_renvoyee_haut', 'Fiche renvoyée en avant',
     'Sur le téléphone, une fiche renvoyée par le bureau passe en haut, avec le motif en rouge.',
     'oui', 'oui_non', false),
    ('opt_sites_faits_vert', 'Sites faits en vert',
     'Sur l’accueil du superviseur, les sites déjà envoyés aujourd’hui en vert, les autres en gris.',
     'oui', 'oui_non', false),
    ('opt_tirer_actualiser', 'Tirer pour actualiser',
     'Sur le téléphone, on tire l’écran vers le bas pour voir les dernières réponses.',
     'oui', 'oui_non', false),
    ('opt_annuler_demande', 'Annuler une demande',
     'Le superviseur retire une demande de sortie ou une proposition de salaire tant que le bureau ne l’a pas tranchée.',
     'oui', 'oui_non', false),
    ('opt_langue_geste', 'Langue en un geste',
     'Un bouton en haut du téléphone passe de l’arabe au français, et inversement.',
     'oui', 'oui_non', false),
    ('opt_valider_conformes', 'Valider les fiches conformes d’un coup',
     'Un bouton valide toutes les fiches soumises du jour qui sont complètes et remplies sur place.',
     'oui', 'oui_non', false),
    ('opt_changer_mot_de_passe', 'Changer son mot de passe',
     'Chaque utilisateur change son propre mot de passe : Réglages au bureau, Compte sur le téléphone.',
     'oui', 'oui_non', false),
    ('opt_rappel_note', 'Rappel sur une note',
     'Une note peut avoir une date de rappel, et la cloche la rappelle ce jour-là.',
     'oui', 'oui_non', false),
    ('opt_tout_lu', 'Tout marquer comme lu',
     'Un bouton dans la cloche range les alertes déjà vues ; seules les nouvelles se comptent.',
     'oui', 'oui_non', false)
  ) as t(cle, libelle, aide, defaut, genre, secret);$v$);
  if position('opt_non_pointes_haut' in d) = 0 then
    raise exception 'BLOC 132 : la liste des interrupteurs n''a pas la forme attendue.';
  end if;
  execute d;
end $$;

-- ═══════ 2. MOT DE PASSE OUBLIÉ ═══════
create table if not exists public.demandes_mot_de_passe (
  id          uuid primary key default gen_random_uuid(),
  identifiant text not null check (length(identifiant) between 1 and 60),
  user_id     uuid references public.profiles(user_id) on delete cascade,
  demande_le  timestamptz not null default now(),
  traitee_par uuid references public.profiles(user_id) on delete set null,
  traitee_le  timestamptz
);

comment on table public.demandes_mot_de_passe is
  'BLOC 132 — « Mot de passe oublié » depuis l''écran de connexion : la demande attend qu''un administrateur donne un nouveau mot de passe. Personne ne la lit directement : tout passe par les fonctions.';

create index if not exists demandes_mot_de_passe_attente
  on public.demandes_mot_de_passe (demande_le desc) where traitee_le is null;

alter table public.demandes_mot_de_passe enable row level security;
revoke all on public.demandes_mot_de_passe from anon, authenticated;

-- L'écran de connexion demande si l'option est allumée (avant toute session).
create or replace function public.mot_de_passe_oublie_ouvert()
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select coalesce(public.parametre_programme('opt_mot_de_passe_oublie'), 'non') = 'oui'; $$;

revoke all on function public.mot_de_passe_oublie_ouvert() from public;
grant execute on function public.mot_de_passe_oublie_ouvert() to anon, authenticated;

/* DÉPOSER LA DEMANDE. On ne dit jamais si le compte existe : la réponse
   est la même dans tous les cas. Freinée simplement : une demande par
   identifiant toutes les 10 minutes, et 30 par heure en tout. */
create or replace function public.demander_mot_de_passe(p_identifiant text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := lower(trim(coalesce(p_identifiant, '')));
begin
  if coalesce(public.parametre_programme('opt_mot_de_passe_oublie'), 'non') <> 'oui' then
    raise exception 'Cette demande n''est pas ouverte.';
  end if;
  if v_id = '' or length(v_id) > 60 then
    raise exception 'Écrivez votre nom d''utilisateur.';
  end if;
  if exists (select 1 from public.demandes_mot_de_passe
              where identifiant = v_id and demande_le > now() - interval '10 minutes')
     or (select count(*) from public.demandes_mot_de_passe
          where demande_le > now() - interval '1 hour') >= 30 then
    return;
  end if;
  insert into public.demandes_mot_de_passe (identifiant, user_id)
  values (v_id, (select p.user_id from public.profiles p where lower(p.username) = v_id limit 1));
end;
$$;

revoke all on function public.demander_mot_de_passe(text) from public;
grant execute on function public.demander_mot_de_passe(text) to anon, authenticated;

-- Les demandes en attente (7 derniers jours) : administrateurs seulement.
create or replace function public.demandes_mot_de_passe_en_attente()
returns table (id uuid, identifiant text, nom text, demande_le timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.identifiant, coalesce(p.full_name, p.username), d.demande_le
    from public.demandes_mot_de_passe d
    left join public.profiles p on p.user_id = d.user_id
   where d.traitee_le is null
     and d.demande_le > now() - interval '7 days'
     and coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
   order by d.demande_le desc
   limit 50;
$$;

revoke all on function public.demandes_mot_de_passe_en_attente() from public;
grant execute on function public.demandes_mot_de_passe_en_attente() to authenticated;

create or replace function public.traiter_demande_mot_de_passe(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');
  update public.demandes_mot_de_passe
     set traitee_par = auth.uid(), traitee_le = now()
   where id = p_id and traitee_le is null;
end;
$$;

revoke all on function public.traiter_demande_mot_de_passe(uuid) from public;
grant execute on function public.traiter_demande_mot_de_passe(uuid) to authenticated;

-- ═══════ 3. RAPPEL SUR UNE NOTE ═══════
alter table public.notes add column if not exists rappel_le date;

comment on column public.notes.rappel_le is
  'BLOC 132 — le jour où la cloche rappelle la note à son auteur. Facultatif.';

create or replace function public.poser_rappel_note(p_id uuid, p_jour date)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.notes set rappel_le = p_jour where id = p_id and auteur = auth.uid();
  if not found then
    raise exception 'Cette note n''est pas la vôtre.';
  end if;
end;
$$;

revoke all on function public.poser_rappel_note(uuid, date) from public;
grant execute on function public.poser_rappel_note(uuid, date) to authenticated;

-- Ses notes qui portent un rappel : l'écran des notes et la cloche.
create or replace function public.mes_rappels_notes()
returns table (id uuid, rappel_le date, titre text, texte text, company_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select n.id, n.rappel_le, n.titre, left(n.texte, 120), n.company_id
    from public.notes n
   where n.auteur = auth.uid() and n.rappel_le is not null
   order by n.rappel_le
   limit 200;
$$;

revoke all on function public.mes_rappels_notes() from public;
grant execute on function public.mes_rappels_notes() to authenticated;

-- ═══════ 4. ANNULER UNE DEMANDE (sortie, salaire) ═══════
create or replace function public.retirer_ma_demande(p_genre text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_genre = 'sortie' then
    delete from public.demandes_sortie
     where id = p_id and statut = 'en_attente' and demande_par = auth.uid();
  elsif p_genre = 'salaire' then
    delete from public.propositions_salaire
     where id = p_id and statut = 'en_attente' and propose_par = auth.uid();
  else
    raise exception 'Genre de demande inconnu.';
  end if;
  if not found then
    raise exception 'Cette demande n''est plus en attente.';
  end if;
end;
$$;

revoke all on function public.retirer_ma_demande(text, uuid) from public;
grant execute on function public.retirer_ma_demande(text, uuid) to authenticated;

-- ═══════ 5. TOUT ALLUMER PAR CATÉGORIE ═══════
create or replace function public.regler_programme_plusieurs(p_cles text[], p_valeur text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare c text;
begin
  perform public.exiger_role('admin');
  foreach c in array coalesce(p_cles, '{}') loop
    perform public.regler_programme(c, p_valeur);
  end loop;
end;
$$;

revoke all on function public.regler_programme_plusieurs(text[], text) from public;
grant execute on function public.regler_programme_plusieurs(text[], text) to authenticated;
