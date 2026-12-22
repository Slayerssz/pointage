-- ============================================================
-- 134 — LES NOUVELLES IDÉES (22 décembre 2026)
--       (BLOC 119)
-- À exécuter après 133_retrait_superviseur_libere_le_site.sql
--
-- Ce que le bloc ajoute — rien n'est supprimé, rien n'est recalculé :
-- ni le pointage, ni la paie, ni une ligne existante ne bougent.
--
-- 1. Vingt-cinq interrupteurs neufs dans Paramètres > Paramètres
--    Programme, allumés au départ (AYOUB les a demandés). Éteint, chacun
--    se cache et l'écran redevient celui d'avant.
-- 2. La fin des marchés : une date sur le site (et sur le site
--    principal) ; la cloche prévient 60 jours avant.
-- 3. La corbeille de 30 jours : un agent, un site ou des cases de
--    pointage supprimés se gardent 30 jours (avec ce qui partait avec
--    eux), et l'administrateur les restaure d'un clic.
-- 4. Les sites favoris de chaque compte.
-- 5. La recherche tolérante : une colonne nom_cle (calculée) sur les
--    employés, que l'écran interroge.
--
-- Retour arrière (dans cet ordre) :
--   drop trigger corbeille_employees on public.employees;
--   drop trigger corbeille_sites on public.sites;
--   drop trigger corbeille_pointages on public.pointages;
--   drop function public.corbeille_avant_suppression() cascade;
--   drop function public.restaurer_corbeille(bigint);
--   drop function public.corbeille_liste(uuid);
--   drop function public.corbeille_photo(text, text, uuid, uuid, uuid, smallint, bigint, text);
--   drop table public.corbeille;
--   drop table public.sites_favoris;
--   alter table public.employees drop column nom_cle;
--   drop function public.cle_recherche(text);
--   drop function public.regler_fin_marche(text, uuid, date);
--   alter table public.sites drop column fin_marche;
--   alter table public.sites_principaux drop column fin_marche;
--   puis rejouer parametres_programme_connus() et alertes_du_jour() de
--   119_options_confort.sql.
-- ============================================================


-- ═══════ 1. LES INTERRUPTEURS ═══════

create or replace function public.parametres_programme_connus()
returns table (cle text, libelle text, aide text, defaut text, genre text, secret boolean)
language sql
immutable
as $$
  select * from (values
    ('champs_obligatoires', 'Tous les champs obligatoires pour les nouveaux agents',
     'À partir du moment où vous l''activez, chaque champ de la fiche d''un NOUVEL agent devient obligatoire et porte une étoile. Les agents déjà enregistrés ne sont pas touchés : leur fiche s''ouvre et se modifie comme avant.',
     'non', 'oui_non', false),
    ('cle_google_maps', 'Clé Google Maps',
     'Sans elle, la vue carte du Pointage reste fermée et le dit. Elle ne s''écrit pas dans le code : une clé dans un fichier finit sur un dépôt public.',
     '', 'texte', true),
    -- BLOC 104 — les options de confort.
    ('opt_impression_periode', 'Impression sur une période choisie',
     'Fiches de pointage : choisir une date de début et une date de fin, et sortir une feuille par jour de cette période.',
     'non', 'oui_non', false),
    ('opt_resume_cloture', 'Résumé avant la clôture du mois',
     'En validant un mois, un résumé de ce qui manque s''affiche d''abord : jours non pointés, agents sans ligne de paie, heures au-delà du plafond, demandes non traitées.',
     'non', 'oui_non', false),
    ('opt_alertes', 'Alertes automatiques (la cloche)',
     'Une cloche en haut de l''écran : sites sans pointage, C.I.N. et contrats qui expirent dans 30 jours, demandes en attente depuis plus de 48 heures.',
     'non', 'oui_non', false),
    ('opt_cin_validite', 'Date de validité de la C.I.N.',
     'Un champ « Date de validité » sous la C.I.N. dans la fiche de l''agent. Les alertes s''en servent.',
     'non', 'oui_non', false),
    ('opt_journal_admin', 'Journal des modifications pour les administrateurs',
     'Les administrateurs lisent le journal dans Gestion : qui a changé quoi, quand, l''ancienne et la nouvelle valeur, avec une recherche par agent, site ou date.',
     'non', 'oui_non', false),
    ('opt_pointage_position', 'Pointage avec position (téléphone du superviseur)',
     'Le téléphone du superviseur note sa position avec la fiche du jour. Un pointage fait loin du site est marqué en orange pour l''administrateur, sans rien bloquer. À activer seulement après avoir prévenu les employés et fait la déclaration à la CNDP (loi 09-08).',
     'non', 'oui_non', false),
    ('opt_position_distance', 'Distance au-delà de laquelle le pointage est « loin du site » (mètres)',
     'Utilisée par le pointage avec position. 300 mètres par défaut.',
     '300', 'nombre', false),
    ('opt_remplacement_absent', 'Proposer un remplaçant pour un absent',
     'Quand un agent est marqué absent, la liste des agents libres du même site ou de la même ville s''affiche, avec leur téléphone.',
     'non', 'oui_non', false),
    ('opt_pointage_hors_ligne', 'Pointage hors ligne (superviseur)',
     'Le superviseur peut pointer sans réseau : ce qu''il saisit attend sur son téléphone et part dès que la connexion revient.',
     'non', 'oui_non', false),
    ('opt_sauvegarde_mois', 'Sauvegarde Excel à la validation du mois',
     'À la validation d''un mois, un fichier Excel de la paie et du pointage se télécharge sur l''ordinateur, à ranger dans Google Drive.',
     'non', 'oui_non', false),
    ('opt_fiche_historique', 'Fiche historique de l''agent',
     'Dans Employés : une page imprimable avec les sites, les absences, les avances et les congés de l''agent sur les 12 derniers mois.',
     'non', 'oui_non', false),
    ('opt_recherche_rapide', 'Recherche rapide (Ctrl+F)',
     'Ctrl+F ouvre une recherche d''agent par nom ou C.I.N. ; un clic ouvre sa fiche. Dans un champ de saisie, Ctrl+F garde son effet habituel.',
     'non', 'oui_non', false),
    ('opt_annuler_pointage', 'Bouton Annuler du pointage (Ctrl+Z)',
     'Dans la grille du pointage, « Annuler » et Ctrl+Z défont le dernier changement de case. Pas sur un mois validé, jamais dans un champ de saisie, et chaque annulation est notée au journal.',
     'non', 'oui_non', false),
    -- BLOC 119 — les nouvelles idées (22 déc. 2026). Allumées au départ :
    -- AYOUB les a demandées. Aucune ne change le pointage ni la paie ;
    -- éteinte, chacune se cache et l'écran est celui d'avant.
    ('opt_fin_marche', 'Fin des marchés',
     'Chaque site garde la date de fin de son marché client (Sites, fiche du site). La cloche prévient 60 jours avant, pour préparer le renouvellement.',
     'oui', 'oui_non', false),
    ('opt_corbeille', 'Corbeille de 30 jours',
     'Un agent, un site ou des cases de pointage supprimés par erreur se restaurent pendant 30 jours, depuis Gestion > Corbeille (administrateurs). Les suppressions restent notées même option éteinte ; seule la page se cache.',
     'oui', 'oui_non', false),
    ('opt_arabe_complet', 'Tout le logiciel en arabe',
     'Avec la langue arabe choisie dans les Réglages du poste, toute l’interface passe en arabe, pas seulement l’espace superviseur. Les noms, montants et documents ne changent pas.',
     'oui', 'oui_non', false),
    ('opt_sites_favoris', 'Sites favoris',
     'Chaque compte épingle (étoile) les sites qu’il ouvre le plus ; ils restent en haut de la liste.',
     'oui', 'oui_non', false),
    ('opt_ecarts_paie', 'Écarts avec le mois d’avant',
     'Dans La Paie, avant de valider : la liste des agents dont le net change beaucoup par rapport au mois précédent, pour repérer une erreur avant de payer.',
     'oui', 'oui_non', false),
    ('opt_filtres_memorises', 'Filtres mémorisés',
     'Employés, Sites, La Paie et le Pointage rouvrent avec les filtres et le tri de la dernière fois (sur ce poste, pour ce compte).',
     'oui', 'oui_non', false),
    ('opt_brouillon_fiche', 'Brouillon de la fiche employé',
     'Si la fenêtre de la fiche se ferme avant l’enregistrement, ce qui avait été tapé revient à la prochaine ouverture (gardé sur ce poste 7 jours).',
     'oui', 'oui_non', false),
    ('opt_son_fiche', 'Son à l’arrivée d’une fiche',
     'Un petit son et un compteur sur le menu quand un superviseur soumet la fiche du jour.',
     'oui', 'oui_non', false),
    ('opt_rib_verifie', 'R.I.B. vérifié à la saisie',
     'Le R.I.B. doit faire exactement 24 chiffres, sinon la fiche ne s’enregistre pas et un message le dit. La banque est reconnue d’après le R.I.B.',
     'oui', 'oui_non', false),
    ('opt_telephone_verifie', 'Téléphone vérifié',
     'Le numéro doit faire 10 chiffres et commencer par 05, 06 ou 07, sinon la fiche ne s’enregistre pas.',
     'oui', 'oui_non', false),
    ('opt_cnss_verifie', 'N° C.N.S.S. vérifié',
     'Le numéro C.N.S.S. doit faire 9 chiffres, sinon la fiche ne s’enregistre pas et un message le dit.',
     'oui', 'oui_non', false),
    ('opt_cin_format', 'Format de la C.I.N. vérifié',
     'Une ou deux lettres suivies de chiffres (ex. AB123456), rangées en majuscules sans espace.',
     'oui', 'oui_non', false),
    ('opt_noms_nettoyes', 'Noms nettoyés',
     'Les noms sont enregistrés en majuscules, espaces en trop retirés.',
     'oui', 'oui_non', false),
    ('opt_dates_rapides', 'Dates rapides',
     'Dans un champ de date, taper 151226 donne 15/12/2026.',
     'oui', 'oui_non', false),
    ('opt_entree_suivant', 'Entrée = champ suivant',
     'Dans la fiche employé, la touche Entrée passe au champ suivant, comme dans Excel.',
     'oui', 'oui_non', false),
    ('opt_telephone_espace', 'Téléphone espacé',
     'Les numéros s’affichent 06 12 34 56 78. La façon dont ils sont gardés en base ne change pas.',
     'oui', 'oui_non', false),
    ('opt_carte_survol', 'Carte au survol',
     'En passant la souris sur le nom d’un agent (Employés, Pointage), une petite carte montre sa photo, sa C.I.N., son téléphone et son site.',
     'oui', 'oui_non', false),
    ('opt_ctrl_s', 'Ctrl+S enregistre',
     'Dans la fiche employé, Ctrl+S enregistre sans aller chercher le bouton.',
     'oui', 'oui_non', false),
    ('opt_echap_ferme', 'Échap ferme',
     'La touche Échap ferme la fiche employé, et demande d’abord si quelque chose n’est pas enregistré.',
     'oui', 'oui_non', false),
    ('opt_ligne_colonne', 'Ligne et colonne surlignées',
     'Dans la grille de pointage, la ligne et le jour sous la souris s’éclairent.',
     'oui', 'oui_non', false),
    ('opt_aujourdhui', 'Aujourd’hui marqué',
     'Dans la grille de pointage, la colonne du jour se distingue.',
     'oui', 'oui_non', false),
    ('opt_compteur', 'Compteur de résultats',
     'Chaque liste affiche son nombre de lignes (ex. 142 agents), mis à jour avec les filtres.',
     'oui', 'oui_non', false),
    ('opt_champ_manquant', 'Aller au champ manquant',
     'Quand une fiche ne s’enregistre pas, le curseur va directement au premier champ vide ou incorrect.',
     'oui', 'oui_non', false),
    ('opt_photos_listes', 'Photos dans les listes',
     'Une petite photo à côté de chaque nom dans la liste des employés.',
     'oui', 'oui_non', false),
    ('opt_recherche_tolerante', 'Recherche tolérante',
     'Chercher Mohamed trouve aussi Mohammed, avec ou sans accents, et les mots dans n’importe quel ordre.',
     'oui', 'oui_non', false)
  ) as t(cle, libelle, aide, defaut, genre, secret);
$$;

grant execute on function public.parametres_programme_connus() to authenticated;


-- ═══════ 2. LA FIN DES MARCHÉS ═══════

alter table public.sites add column if not exists fin_marche date;
alter table public.sites_principaux add column if not exists fin_marche date;
comment on column public.sites.fin_marche is
  'BLOC 119 — dernier jour du marché client de ce site. La cloche prévient 60 jours avant.';
comment on column public.sites_principaux.fin_marche is
  'BLOC 119 — dernier jour du marché client de ce site principal.';

/* Poser (ou effacer) la date : le bureau et l'administrateur, pour une
   société qui leur est ouverte. */
create or replace function public.regler_fin_marche(p_genre text, p_id uuid, p_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
begin
  perform public.exiger_role('validator', 'admin');
  if p_genre = 'site' then
    select company_id into v_company from public.sites where id = p_id;
  elsif p_genre = 'principal' then
    select company_id into v_company from public.sites_principaux where id = p_id;
  else
    raise exception 'Genre inconnu : %', p_genre;
  end if;
  if v_company is null then raise exception 'Site introuvable.'; end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous est pas ouverte.';
  end if;
  if p_genre = 'site' then
    update public.sites set fin_marche = p_date where id = p_id;
  else
    update public.sites_principaux set fin_marche = p_date where id = p_id;
  end if;
end;
$$;
revoke all on function public.regler_fin_marche(text, uuid, date) from public, anon;
grant execute on function public.regler_fin_marche(text, uuid, date) to authenticated;

/* La cloche, telle qu'en 119, plus les marchés qui finissent. Rien
   d'autre ne change : mêmes alertes, même ordre, mêmes droits. */
create or replace function public.alertes_du_jour(p_company uuid)
returns table (genre text, titre text, detail text, lien text, ref_id uuid, quand date)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_jour date := (now() at time zone 'Africa/Casablanca')::date;
  v_heure integer := extract(hour from (now() at time zone 'Africa/Casablanca'))::int;
begin
  if not public.option_active('opt_alertes') then
    return;
  end if;
  if coalesce(public.current_user_role()::text, '') not in ('validator', 'admin', 'rh', 'paie') then
    return;
  end if;
  if not public.peut_voir_societe(p_company) then
    return;
  end if;

  -- 1. Les sites sans aucun pointage : hier toujours, aujourd'hui à
  --    partir de 11 heures (le matin, tout le monde est encore à zéro).
  return query
    select 'site_sans_pointage'::text,
           s.name::text,
           case when d.jour = v_jour then 'Aucun pointage aujourd''hui'
                else 'Aucun pointage hier' end,
           'validation'::text, s.id, d.jour
      from public.sites s
      cross join (select v_jour - 1 as jour
                  union all select v_jour where v_heure >= 11) d
     where s.company_id = p_company
       and s.pointage_actif
       and exists (select 1 from public.employees e
                    where e.site_id = s.id and e.actif and e.archive_le is null
                      and (e.date_embauche is null or e.date_embauche <= d.jour)
                      and (e.date_sortie is null or e.date_sortie >= d.jour))
       and not exists (select 1 from public.pointages p
                       where p.site_id = s.id and p.pointed_on = d.jour
                         and p.status <> 'refused')
     order by d.jour desc, s.name;

  -- 2. Les C.I.N. qui expirent dans 30 jours, ou déjà expirées.
  return query
    select 'cin'::text, e.nom_prenom::text,
           case when e.cin_valide_jusqu_au < v_jour then 'C.I.N. expirée le '
                else 'C.I.N. valable jusqu''au ' end
             || to_char(e.cin_valide_jusqu_au, 'DD/MM/YYYY'),
           'employes'::text, e.id, e.cin_valide_jusqu_au
      from public.employees e
     where e.company_id = p_company and e.actif and e.archive_le is null
       and e.date_sortie is null
       and e.cin_valide_jusqu_au is not null
       and e.cin_valide_jusqu_au <= v_jour + 30
     order by e.cin_valide_jusqu_au;

  -- 3. Les contrats qui finissent dans 30 jours, sans contrat suivant.
  return query
    select 'contrat'::text, e.nom_prenom::text,
           'Contrat ' || c.type_contrat || ' jusqu''au ' || to_char(c.date_fin, 'DD/MM/YYYY'),
           'employes'::text, e.id, c.date_fin
      from public.contrats c
      join public.employees e on e.id = c.employee_id
     where c.company_id = p_company and not c.archive
       and e.actif and e.archive_le is null and e.date_sortie is null
       and c.date_fin is not null
       and c.date_fin between v_jour and v_jour + 30
       and not exists (select 1 from public.contrats c2
                        where c2.employee_id = c.employee_id and not c2.archive
                          and c2.id <> c.id
                          and (c2.date_fin is null or c2.date_fin > c.date_fin)
                          and c2.date_debut > c.date_debut)
     order by c.date_fin;

  -- 4. Les demandes en attente depuis plus de 48 heures.
  return query
    select 'demande'::text, x.titre, x.n || ' en attente depuis plus de 48 heures',
           x.lien, null::uuid, null::date
      from (
        select 'Demandes de congé'::text as titre, 'demandes'::text as lien, count(*) as n
          from public.demandes_conge d
         where d.company_id = p_company and d.statut = 'en_attente'
           and d.demande_le < now() - interval '48 hours'
        union all
        select 'Demandes d''avance', 'demandes', count(*)
          from public.demandes_avance d
         where d.company_id = p_company and d.statut = 'en_attente'
           and d.demande_le < now() - interval '48 hours'
        union all
        select 'Demandes de tenues', 'espace-superviseur?vue=tenues', count(*)
          from public.demandes_materiel d
         where d.company_id = p_company and d.statut = 'en_attente'
           and d.demande_le < now() - interval '48 hours'
        union all
        select 'Demandes de sortie', 'sortie', count(*)
          from public.demandes_sortie d
         where d.company_id = p_company and d.statut = 'en_attente'
           and d.demande_le < now() - interval '48 hours'
      ) x
     where x.n > 0;
  -- 5. BLOC 119 — les marchés qui finissent dans 60 jours (ou déjà
  --    finis depuis moins de 30 jours), quand l'option est allumée.
  if public.option_active('opt_fin_marche') then
    return query
      select 'fin_marche'::text, m.nom,
             case when m.fin < v_jour then 'Marché terminé le '
                  else 'Marché jusqu''au ' end || to_char(m.fin, 'DD/MM/YYYY')
               || case when m.fin >= v_jour then ' (dans ' || (m.fin - v_jour) || ' j)' else '' end,
             'sites'::text, m.id, m.fin
        from (
          select sp.id, sp.name::text as nom, sp.fin_marche as fin
            from public.sites_principaux sp
           where sp.company_id = p_company and sp.fin_marche is not null
          union all
          select s.id, s.name::text, s.fin_marche
            from public.sites s
           where s.company_id = p_company and s.fin_marche is not null
        ) m
       where m.fin <= v_jour + 60 and m.fin >= v_jour - 30
       order by m.fin;
  end if;
end;
$$;

revoke all on function public.alertes_du_jour(uuid) from public;
grant execute on function public.alertes_du_jour(uuid) to authenticated;


-- ═══════ 3. LA CORBEILLE DE 30 JOURS ═══════

/* Une ligne par enregistrement parti. Un « lot » = une suppression (la
   transaction) : l'agent, et tout ce qui est parti ou s'est détaché
   avec lui (pointages, contrats, congés…). La restauration remet le
   lot entier, dans l'ordre. */
create table if not exists public.corbeille (
  id           bigserial primary key,
  lot          bigint      not null,
  genre        text        not null check (genre in ('employe', 'site', 'pointage')),
  libelle      text,
  company_id   uuid,
  table_nom    text        not null,
  profondeur   smallint    not null default 0,
  liaison      text        not null default 'objet' check (liaison in ('objet', 'cascade', 'lien')),
  colonne_lien text,
  objet_id     uuid,
  donnees      jsonb       not null,
  supprime_par uuid,
  supprime_le  timestamptz not null default now(),
  restaure_le  timestamptz,
  restaure_par uuid
);
create index if not exists corbeille_lot on public.corbeille (lot);
create index if not exists corbeille_date on public.corbeille (supprime_le);
alter table public.corbeille enable row level security;
-- Aucune politique : on n'y touche que par les fonctions ci-dessous.
revoke all on public.corbeille from anon, authenticated;


/* Garde un enregistrement, puis — pour ce qui partait en cascade ou
   se détachait — ses enfants, sur trois niveaux au plus. */
create or replace function public.corbeille_photo(
  p_table text, p_genre text, p_id uuid, p_company uuid, p_objet uuid,
  p_profondeur smallint, p_lot bigint, p_libelle text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  fk record;
  enfant record;
begin
  if p_profondeur >= 3 then return; end if;
  for fk in
    select quote_ident(n.nspname) || '.' || quote_ident(cl.relname) as enfant_table,
           a.attname::text as colonne,
           c.confdeltype as regle
      from pg_constraint c
      join pg_class cl on cl.oid = c.conrelid
      join pg_namespace n on n.oid = cl.relnamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid = p_table::regclass
       and array_length(c.conkey, 1) = 1
       and c.confdeltype in ('c', 'n')
       and c.conrelid <> 'public.corbeille'::regclass
  loop
    if fk.regle = 'c' then
      for enfant in execute format(
        'select to_jsonb(t) as d, (to_jsonb(t)->>''id'') as id from %s t where t.%I = $1',
        fk.enfant_table, fk.colonne) using p_id
      loop
        insert into public.corbeille (lot, genre, libelle, company_id, table_nom, profondeur,
                                      liaison, objet_id, donnees, supprime_par)
        values (p_lot, p_genre, null, p_company, fk.enfant_table, p_profondeur + 1,
                'cascade', p_objet, enfant.d, auth.uid());
        -- Ses propres enfants (une ligne de fiche sous une fiche…).
        if enfant.id ~ '^[0-9a-f-]{36}$' then
          perform public.corbeille_photo(fk.enfant_table, p_genre, enfant.id::uuid, p_company,
                                         p_objet, (p_profondeur + 1)::smallint, p_lot, null);
        end if;
      end loop;
    else
      for enfant in execute format(
        'select to_jsonb(t) as d from %s t where t.%I = $1', fk.enfant_table, fk.colonne) using p_id
      loop
        insert into public.corbeille (lot, genre, libelle, company_id, table_nom, profondeur,
                                      liaison, colonne_lien, objet_id, donnees, supprime_par)
        values (p_lot, p_genre, null, p_company, fk.enfant_table, p_profondeur + 1,
                'lien', fk.colonne, p_id, enfant.d, auth.uid());
      end loop;
    end if;
  end loop;
end;
$$;
revoke all on function public.corbeille_photo(text, text, uuid, uuid, uuid, smallint, bigint, text) from public, anon, authenticated;


create or replace function public.corbeille_avant_suppression()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lot bigint := txid_current();
  v_genre text;
  v_libelle text;
begin
  -- Le ménage des 30 jours, au passage (une fois par suppression d'objet).
  delete from public.corbeille where supprime_le < now() - interval '30 days';

  if tg_table_name = 'pointages' then
    -- Partie avec son agent ou son site : déjà gardée par eux.
    if exists (select 1 from public.corbeille c
                where c.lot = v_lot and c.liaison = 'objet' and c.genre <> 'pointage') then
      return old;
    end if;
    insert into public.corbeille (lot, genre, libelle, company_id, table_nom, liaison,
                                  objet_id, donnees, supprime_par)
    values (v_lot, 'pointage', null, old.company_id, 'public.pointages', 'objet',
            old.id, to_jsonb(old), auth.uid());
    return old;
  end if;

  if tg_table_name = 'employees' then
    v_genre := 'employe';
    v_libelle := old.nom_prenom;
  else
    v_genre := 'site';
    v_libelle := old.name;
  end if;
  insert into public.corbeille (lot, genre, libelle, company_id, table_nom, liaison,
                                objet_id, donnees, supprime_par)
  values (v_lot, v_genre, v_libelle, old.company_id, tg_table_schema || '.' || tg_table_name,
          'objet', old.id, to_jsonb(old), auth.uid());
  perform public.corbeille_photo(tg_table_schema || '.' || tg_table_name, v_genre, old.id,
                                 old.company_id, old.id, 0::smallint, v_lot, v_libelle);
  return old;
end;
$$;

drop trigger if exists corbeille_employees on public.employees;
create trigger corbeille_employees before delete on public.employees
  for each row execute function public.corbeille_avant_suppression();
drop trigger if exists corbeille_sites on public.sites;
create trigger corbeille_sites before delete on public.sites
  for each row execute function public.corbeille_avant_suppression();
drop trigger if exists corbeille_pointages on public.pointages;
create trigger corbeille_pointages before delete on public.pointages
  for each row execute function public.corbeille_avant_suppression();


/* Ce que la page Corbeille montre : un lot par ligne, le plus récent
   d'abord. Administrateurs seulement. */
create or replace function public.corbeille_liste(p_company uuid)
returns table (lot bigint, genre text, libelle text, elements integer, cases integer,
               jours_min date, jours_max date, site_nom text,
               supprime_le timestamptz, supprime_par text, restaure_le timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');
  return query
    select c.lot,
           min(c.genre) filter (where c.liaison = 'objet'),
           coalesce(string_agg(distinct c.libelle, ', ') filter (where c.liaison = 'objet'), ''),
           count(*)::int,
           (count(*) filter (where c.table_nom = 'public.pointages'))::int,
           min((c.donnees->>'pointed_on')::date) filter (where c.table_nom = 'public.pointages'),
           max((c.donnees->>'pointed_on')::date) filter (where c.table_nom = 'public.pointages'),
           (select s.name::text from public.sites s
             where s.id = (min(c.donnees->>'site_id') filter (where c.table_nom = 'public.pointages'))::uuid),
           min(c.supprime_le),
           (select coalesce(p.full_name, p.username)::text from public.profiles p
             where p.user_id = min(c.supprime_par::text)::uuid),
           max(c.restaure_le)
      from public.corbeille c
     where c.company_id = p_company
       and c.supprime_le >= now() - interval '30 days'
     group by c.lot
     order by min(c.supprime_le) desc
     limit 300;
end;
$$;
revoke all on function public.corbeille_liste(uuid) from public, anon;
grant execute on function public.corbeille_liste(uuid) to authenticated;


/* Remet un lot entier : d'abord l'objet, puis ce qui partait en cascade
   (niveau par niveau), puis on rattache ce qui s'était détaché. Une
   ligne revenue entre-temps (même identifiant) n'est pas écrasée. Les
   règles habituelles s'appliquent à la remise : un mois validé reste
   fermé, et la restauration échoue alors en entier, avec son message. */
create or replace function public.restaurer_corbeille(p_lot bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_cols text;
  v_n int := 0;
  v_ignores int := 0;
  v_liens int := 0;
  v_ok int;
begin
  perform public.exiger_role('admin');
  if not exists (select 1 from public.corbeille c where c.lot = p_lot
                  and c.restaure_le is null and c.supprime_le >= now() - interval '30 days') then
    raise exception 'Rien à restaurer : cette suppression a déjà été restaurée, ou elle a plus de 30 jours.';
  end if;
  if not public.peut_voir_societe((select c.company_id from public.corbeille c where c.lot = p_lot limit 1)) then
    raise exception 'Cette société ne vous est pas ouverte.';
  end if;

  for r in
    select * from public.corbeille c
     where c.lot = p_lot and c.restaure_le is null and c.liaison in ('objet', 'cascade')
     order by c.profondeur, c.id
  loop
    -- Toutes les colonnes qu'on peut écrire (pas les colonnes calculées).
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols
      from pg_attribute a
     where a.attrelid = r.table_nom::regclass and a.attnum > 0
       and not a.attisdropped and a.attgenerated = '';
    execute format(
      'insert into %s (%s) overriding system value select %s from jsonb_populate_record(null::%s, $1) on conflict do nothing',
      r.table_nom, v_cols, v_cols, r.table_nom) using r.donnees;
    get diagnostics v_ok = row_count;
    if v_ok > 0 then v_n := v_n + 1; else v_ignores := v_ignores + 1; end if;
  end loop;

  for r in
    select * from public.corbeille c
     where c.lot = p_lot and c.restaure_le is null and c.liaison = 'lien'
  loop
    execute format('update %s set %I = $1 where id::text = $2 and %I is null',
                   r.table_nom, r.colonne_lien, r.colonne_lien)
      using r.objet_id, r.donnees->>'id';
    get diagnostics v_ok = row_count;
    v_liens := v_liens + v_ok;
  end loop;

  update public.corbeille set restaure_le = now(), restaure_par = auth.uid()
   where lot = p_lot and restaure_le is null;

  return jsonb_build_object('remis', v_n, 'deja_la', v_ignores, 'rattaches', v_liens);
end;
$$;
revoke all on function public.restaurer_corbeille(bigint) from public, anon;
grant execute on function public.restaurer_corbeille(bigint) to authenticated;


-- ═══════ 4. LES SITES FAVORIS ═══════

create table if not exists public.sites_favoris (
  user_id  uuid not null default auth.uid(),
  site_id  uuid not null,
  cree_le  timestamptz not null default now(),
  primary key (user_id, site_id)
);
alter table public.sites_favoris enable row level security;
drop policy if exists sites_favoris_les_miens on public.sites_favoris;
create policy sites_favoris_les_miens on public.sites_favoris
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
grant select, insert, delete on public.sites_favoris to authenticated;


-- ═══════ 5. LA RECHERCHE TOLÉRANTE ═══════

/* La clé d'un nom : sans accents, en minuscules, tirets et apostrophes
   retirés, « ou » et « o » ramenés à « u », lettres doublées ramenées à
   une. « Mohammed » et « Mouhamed » donnent « muhamed ». LA MÊME RÈGLE
   que cleRecherche() dans src/lib/verifications.ts (un test compare). */
create or replace function public.cle_recherche(v text)
returns text
language sql
immutable
parallel safe
as $$
  select trim(regexp_replace(
           regexp_replace(
             replace(replace(
               regexp_replace(
                 translate(lower(coalesce(v, '')),
                   'àáâãäåāăąçćĉċčďèéêëēĕėęěĝğġģĥìíîïĩīĭįĵķĺļľñńņňòóôõöōŏőŕŗřśŝşšţťùúûüũūŭůűųŵýÿŷźżž',
                   'aaaaaaaaacccccdeeeeeeeeegggghiiiiiiiijklllnnnnoooooooorrrssssttuuuuuuuuuuwyyyzzz'),
                 '[’''`_.-]', '', 'g'),
               'ou', 'u'), 'o', 'u'),
             '([a-z])\1+', '\1', 'g'),
           '\s+', ' ', 'g'));
$$;

alter table public.employees
  add column if not exists nom_cle text generated always as (public.cle_recherche(nom_prenom)) stored;
