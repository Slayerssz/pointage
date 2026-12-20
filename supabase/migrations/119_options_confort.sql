-- ============================================================
-- BLOC 104 — LES OPTIONS DE CONFORT
-- À exécuter APRÈS le BLOC 103. Rien n'est supprimé, rien n'est
-- recalculé : ni le pointage ni la paie ne bougent.
--
-- 1. Douze interrupteurs dans Paramètres > Paramètres Programme. Tous
--    sont sur « Non » au départ : tant qu'on ne les allume pas, le
--    logiciel marche exactement comme avant.
-- 2. Deux colonnes neuves sur la fiche d'un agent : la date de validité
--    de la C.I.N., et le salaire brut d'un agent payé au mois (une
--    indication : la paie au mois continue de verser le salaire
--    mensuel tel qu'il est saisi).
-- 3. Le journal : l'administrateur le lit quand l'option est allumée,
--    et il note aussi les changements de paramètres et de paie.
-- 4. Des fonctions de LECTURE pour le résumé de clôture, les alertes,
--    les agents libres, la fiche historique ; et la position du
--    téléphone au pointage, notée à côté, sans rien bloquer.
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
    -- BLOC 104 — les options de confort. Aucune ne change le pointage
    -- ni la paie : éteinte, elle se cache ; ses données restent.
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
     'non', 'oui_non', false)
  ) as t(cle, libelle, aide, defaut, genre, secret);
$$;

grant execute on function public.parametres_programme_connus() to authenticated;


/* Le réglage d'un nombre se vérifie comme celui d'un oui/non : un
   « 3OO » tapé avec deux lettres O ne doit pas s'enregistrer. */
create or replace function public.regler_programme(p_cle text, p_valeur text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_genre text;
begin
  perform public.exiger_role('admin');

  select genre into v_genre from public.parametres_programme_connus() where cle = p_cle;
  if v_genre is null then
    raise exception 'Réglage inconnu : « % ».', p_cle;
  end if;
  if v_genre = 'oui_non' and coalesce(p_valeur, '') not in ('oui', 'non') then
    raise exception 'Répondez « oui » ou « non ».';
  end if;
  if v_genre = 'nombre' and (coalesce(trim(p_valeur), '') !~ '^[0-9]{1,6}$'
                             or trim(p_valeur)::int <= 0) then
    raise exception 'Écrivez un nombre entier positif.';
  end if;

  insert into public.parametres_programme (cle, valeur, maj_par, maj_le)
  values (p_cle, case when v_genre = 'nombre' then trim(p_valeur) else p_valeur end,
          auth.uid(), now())
  on conflict (cle) do update
    set valeur = excluded.valeur, maj_par = excluded.maj_par, maj_le = excluded.maj_le;
end;
$$;

revoke all on function public.regler_programme(text, text) from public;
grant execute on function public.regler_programme(text, text) to authenticated;


/* Tout l'écran lit ses options d'un coup : un aller-retour, pas douze.
   Rien de secret là-dedans, tout le monde connecté peut le lire. */
create or replace function public.options_programme()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(c.cle,
           coalesce(pp.valeur, c.defaut)), '{}'::jsonb)
    from public.parametres_programme_connus() c
    left join public.parametres_programme pp on pp.cle = c.cle
   where c.cle like 'opt\_%';
$$;

revoke all on function public.options_programme() from public;
grant execute on function public.options_programme() to authenticated;


create or replace function public.option_active(p_cle text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select coalesce(public.parametre_programme(p_cle), 'non') = 'oui'; $$;

revoke all on function public.option_active(text) from public;
grant execute on function public.option_active(text) to authenticated;


-- ═══════ 2. LES DEUX COLONNES DE LA FICHE ═══════

alter table public.employees
  add column if not exists cin_valide_jusqu_au date;

comment on column public.employees.cin_valide_jusqu_au is
  'BLOC 104 — dernier jour de validité de la C.I.N. Sert aux alertes.';

alter table public.employees
  add column if not exists salaire_brut_mois numeric(12, 2)
    check (salaire_brut_mois is null or salaire_brut_mois >= 0);

comment on column public.employees.salaire_brut_mois is
  'BLOC 104 — agent au mois : le brut qui correspond au salaire mensuel '
  '(le net à payer). Une indication : la paie au mois verse le salaire '
  'mensuel tel qu''il est saisi, et ne lit pas cette colonne.';


-- ═══════ 3. LE JOURNAL ═══════

/* L'administrateur lit le journal quand l'option est allumée. Le
   propriétaire et le développeur le lisent toujours, comme avant. */
create or replace function public.voit_le_journal()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.role_reel()::text, '') in ('owner', 'dev')
      or (coalesce(public.role_reel()::text, '') = 'admin'
          and public.option_active('opt_journal_admin'));
$$;


/* CE QUE LE JOURNAL NE NOTAIT PAS : les paramètres de paie, ceux du
   programme, et ce que la paie saisit à la main sur une ligne (prime,
   retenues, frais, heures). Les recalculs ne sont pas notés : ils
   n'apprennent rien. Un autre déclencheur que « journaliser » : celui-ci
   est réécrit par plusieurs blocs, on n'y touche pas. */
create or replace function public.journaliser_reglages()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auteur text;
  v_details jsonb := '[]'::jsonb;
  v_resume text;
  v_company uuid;
  v_objet_id uuid;
  v_lien text;
  k text;
  v_old jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  v_new jsonb := to_jsonb(new);
  v_champs text[];
begin
  if auth.uid() is null then
    return new;
  end if;

  if tg_table_name = 'lignes_paie' then
    v_champs := array['prime', 'retenue_dette', 'autres_retenues', 'frais_transport',
                      'frais_panier', 'heures_saisies'];
  elsif tg_table_name = 'parametres_paie' then
    select array_agg(x) into v_champs
      from jsonb_object_keys(v_new) x
     where x not in ('company_id', 'updated_at', 'maj_le', 'maj_par', 'updated_by');
  else
    v_champs := array['valeur'];
  end if;

  foreach k in array v_champs loop
    if (v_old -> k) is distinct from (v_new -> k) then
      v_details := v_details || jsonb_build_array(jsonb_build_object(
        'champ', k, 'avant', v_old -> k, 'apres', v_new -> k));
    end if;
  end loop;

  if jsonb_array_length(v_details) = 0 then
    return new;
  end if;

  select coalesce(full_name, username) into v_auteur
    from public.profiles where user_id = auth.uid();

  if tg_table_name = 'lignes_paie' then
    select pp.company_id into v_company from public.periodes_paie pp
     where pp.id = new.periode_id;
    v_objet_id := new.employee_id;
    v_lien := 'paie';
    v_resume := 'a modifié la ligne de paie de ' || coalesce(new.nom_prenom, '?');
  elsif tg_table_name = 'parametres_paie' then
    v_company := new.company_id;
    v_lien := 'parametres';
    v_resume := 'a modifié les paramètres de paie';
  else
    v_lien := 'parametres';
    v_resume := 'a réglé « ' || coalesce(
      (select c.libelle from public.parametres_programme_connus() c where c.cle = new.cle),
      new.cle) || ' »';
    -- Une clé secrète ne s'écrit pas au journal, même cachée dans un
    -- détail : on dit seulement qu'elle a changé.
    if exists (select 1 from public.parametres_programme_connus() c
                where c.cle = new.cle and c.secret) then
      v_details := jsonb_build_array(jsonb_build_object(
        'champ', 'valeur', 'avant', '•••', 'apres', '•••'));
    end if;
  end if;

  insert into public.journal
    (user_id, auteur, action, objet, objet_id, company_id, resume, lien, details)
  values (auth.uid(), v_auteur,
          case when tg_table_name = 'lignes_paie' then 'paie' else 'modification' end,
          tg_table_name, v_objet_id, v_company, v_resume, v_lien, v_details);
  return new;
end;
$$;

revoke all on function public.journaliser_reglages() from public, authenticated;

drop trigger if exists journal_reglages_paie on public.parametres_paie;
create trigger journal_reglages_paie
  after update on public.parametres_paie
  for each row execute function public.journaliser_reglages();

drop trigger if exists journal_reglages_programme on public.parametres_programme;
create trigger journal_reglages_programme
  after insert or update on public.parametres_programme
  for each row execute function public.journaliser_reglages();

drop trigger if exists journal_saisies_paie on public.lignes_paie;
create trigger journal_saisies_paie
  after update on public.lignes_paie
  for each row execute function public.journaliser_reglages();


/* LA RECHERCHE DU JOURNAL : par agent, par site, par date. Le site
   d'un geste est celui de l'agent concerné, ou le site lui-même. */
create or replace function public.journal_rechercher(
  p_company uuid default null,
  p_agent text default null,
  p_site uuid default null,
  p_du date default null,
  p_au date default null,
  p_limite integer default 200
)
returns table (id bigint, fait_le timestamptz, auteur text, action text, objet text,
               company_id uuid, resume text, lien text, details jsonb,
               agent text, site text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_agent text := nullif(trim(coalesce(p_agent, '')), '');
begin
  if not public.voit_le_journal() then
    raise exception 'Le journal n''est pas ouvert à votre compte.';
  end if;

  return query
    select j.id, j.fait_le, j.auteur, j.action, j.objet, j.company_id, j.resume, j.lien,
           j.details, e.nom_prenom::text, coalesce(se.name, sj.name)::text
      from public.journal j
      left join public.employees e
        on j.objet in ('employees', 'pointages', 'conges', 'contrats', 'lignes_paie',
                       'demandes_conge', 'demandes_avance')
       and e.id = j.objet_id
      left join public.sites se on se.id = e.site_id
      left join public.sites sj on j.objet = 'sites' and sj.id = j.objet_id
     where (p_company is null or j.company_id = p_company or j.company_id is null)
       and (p_du is null or j.fait_le >= (p_du::timestamp at time zone 'Africa/Casablanca'))
       and (p_au is null or j.fait_le < ((p_au + 1)::timestamp at time zone 'Africa/Casablanca'))
       and (p_site is null or e.site_id = p_site or sj.id = p_site)
       and (v_agent is null
            or e.nom_prenom ilike '%' || v_agent || '%'
            or coalesce(e.cin, '') ilike '%' || v_agent || '%'
            or j.resume ilike '%' || v_agent || '%')
     order by j.fait_le desc
     limit least(greatest(coalesce(p_limite, 200), 1), 2000);
end;
$$;

revoke all on function public.journal_rechercher(uuid, text, uuid, date, date, integer) from public;
grant execute on function public.journal_rechercher(uuid, text, uuid, date, date, integer) to authenticated;


/* UNE ANNULATION SE DIT AU JOURNAL. Le pointage remis en place y est
   déjà, comme tout pointage ; on ajoute la ligne qui dit que c'était
   une annulation, pour qu'on ne la prenne pas pour une saisie. */
create or replace function public.noter_annulation_pointage(
  p_employee uuid, p_jour date, p_avant text, p_apres text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_e record;
begin
  select id, company_id, nom_prenom into v_e from public.employees where id = p_employee;
  if v_e.id is null then
    raise exception 'Agent introuvable.';
  end if;
  if not public.peut_pointer(v_e.company_id) then
    raise exception 'Le pointage de cette société ne vous a pas été confié.';
  end if;
  -- Option éteinte : rien ne s'écrit.
  if not public.option_active('opt_annuler_pointage') then
    return;
  end if;

  insert into public.journal
    (user_id, auteur, action, objet, objet_id, company_id, resume, lien, details)
  values (auth.uid(),
    (select coalesce(full_name, username) from public.profiles where user_id = auth.uid()),
    'annulation', 'pointages', p_employee, v_e.company_id,
    'a annulé le pointage de ' || v_e.nom_prenom || ' du ' || to_char(p_jour, 'DD/MM/YYYY')
      || ' : ' || coalesce(nullif(p_avant, ''), 'vide') || ' → '
      || coalesce(nullif(p_apres, ''), 'vide'),
    'validation',
    jsonb_build_array(jsonb_build_object('champ', 'type_garde',
      'avant', nullif(p_avant, ''), 'apres', nullif(p_apres, ''))));
end;
$$;

revoke all on function public.noter_annulation_pointage(uuid, date, text, text) from public;
grant execute on function public.noter_annulation_pointage(uuid, date, text, text) to authenticated;


-- ═══════ 4. LE RÉSUMÉ AVANT LA CLÔTURE ═══════

create or replace function public.resume_cloture_mois(
  p_company uuid, p_annee integer, p_mois integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_debut date := make_date(p_annee, p_mois, 1);
  v_fin date := (make_date(p_annee, p_mois, 1) + interval '1 month - 1 day')::date;
  v_jusqua date;
  v_periode uuid;
  v_lignes boolean;
  v_trous jsonb;
  v_nb_trous integer;
  v_sans_ligne jsonb;
  v_heures jsonb;
  v_demandes jsonb;
begin
  perform public.exiger_role('validator', 'admin', 'rh', 'paie');
  if not public.peut_voir_societe(p_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  -- On ne compte pas comme « non pointé » un jour qui n'est pas arrivé.
  v_jusqua := least(v_fin, (now() at time zone 'Africa/Casablanca')::date);

  -- LES JOURS NON POINTÉS : chaque agent présent dans le mois, chaque
  -- jour de son contrat jusqu'à aujourd'hui, sans aucune journée posée.
  with agents as (
    select e.id, e.nom_prenom, s.name as site,
           greatest(v_debut, coalesce(e.date_embauche, v_debut)) as de,
           least(v_jusqua, coalesce(e.date_sortie, v_jusqua)) as a
      from public.employees e
      join public.sites s on s.id = e.site_id
     where e.company_id = p_company
       and e.archive_le is null
       and s.pointage_actif
       and (e.date_sortie is null or e.date_sortie >= v_debut)
       and (e.date_embauche is null or e.date_embauche <= v_fin)
  ),
  manque as (
    select a.id, a.nom_prenom, a.site,
           (select count(*) from generate_series(a.de, a.a, interval '1 day') d
             where not exists (select 1 from public.pointages p
                                where p.employee_id = a.id
                                  and p.pointed_on = d::date
                                  and p.status <> 'refused'))::int as jours
      from agents a
     where a.de <= a.a
  )
  select coalesce(sum(jours), 0)::int,
         coalesce(jsonb_agg(jsonb_build_object('nom', nom_prenom, 'site', site, 'jours', jours)
                            order by jours desc, nom_prenom)
                  filter (where jours > 0), '[]'::jsonb)
    into v_nb_trous, v_trous
    from manque;

  select id into v_periode from public.periodes_paie
   where company_id = p_company and annee = p_annee and mois = p_mois;
  v_lignes := v_periode is not null
              and exists (select 1 from public.lignes_paie where periode_id = v_periode);

  -- LES AGENTS SANS LIGNE DE PAIE. Tant que la paie du mois n'a jamais
  -- été calculée, la question n'a pas de sens : elle le sera à la
  -- validation. On le dit au lieu de compter tout le monde.
  if v_lignes then
    select coalesce(jsonb_agg(jsonb_build_object('nom', e.nom_prenom, 'site', s.name)
                              order by e.nom_prenom), '[]'::jsonb)
      into v_sans_ligne
      from public.employees e
      join public.sites s on s.id = e.site_id
     where e.company_id = p_company
       and e.archive_le is null
       and public.dans_la_paie(e.id, v_debut, v_fin)
       and not exists (select 1 from public.lignes_paie lp
                        where lp.periode_id = v_periode and lp.employee_id = e.id);

    select coalesce(jsonb_agg(jsonb_build_object('nom', lp.nom_prenom,
                     'site', lp.site_nom, 'heures_sup', lp.heures_sup)
                     order by lp.heures_sup desc), '[]'::jsonb)
      into v_heures
      from public.lignes_paie lp
     where lp.periode_id = v_periode and coalesce(lp.heures_sup, 0) > 0;
  end if;

  select jsonb_build_object(
      'conge', (select count(*) from public.demandes_conge d
                 where d.company_id = p_company and d.statut = 'en_attente'),
      'avance', (select count(*) from public.demandes_avance d
                  where d.company_id = p_company and d.statut = 'en_attente'),
      'materiel', (select count(*) from public.demandes_materiel d
                    where d.company_id = p_company and d.statut = 'en_attente'),
      'sortie', (select count(*) from public.demandes_sortie d
                  where d.company_id = p_company and d.statut = 'en_attente'),
      'salaire', (select count(*) from public.propositions_salaire d
                   where d.company_id = p_company and d.statut = 'en_attente'))
    into v_demandes;

  return jsonb_build_object(
    'jours_non_pointes', v_nb_trous,
    'agents_non_pointes', v_trous,
    'paie_calculee', v_lignes,
    'agents_sans_ligne', coalesce(v_sans_ligne, '[]'::jsonb),
    'heures_au_dela', coalesce(v_heures, '[]'::jsonb),
    'demandes', v_demandes);
end;
$$;

revoke all on function public.resume_cloture_mois(uuid, integer, integer) from public;
grant execute on function public.resume_cloture_mois(uuid, integer, integer) to authenticated;


-- ═══════ 5. LES ALERTES ═══════

/* Calculées à la lecture : la cloche dit l'état du matin même, sans
   tâche planifiée à oublier. Option éteinte : rien. */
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
end;
$$;

revoke all on function public.alertes_du_jour(uuid) from public;
grant execute on function public.alertes_du_jour(uuid) to authenticated;


-- ═══════ 6. LES AGENTS LIBRES POUR REMPLACER UN ABSENT ═══════

/* Libre : en poste ce jour-là, sans journée travaillée posée — au
   repos, ou pas encore pointé. Du même site d'abord, puis du même site
   principal, puis de la même ville. Une proposition, jamais une
   écriture : on appelle, et l'on pointe comme d'habitude. */
create or replace function public.agents_libres(p_employee uuid, p_jour date)
returns table (employee_id uuid, nom_prenom text, site text, ville text,
               telephone text, etat text, proximite integer)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_e record;
  v_role text := coalesce(public.current_user_role()::text, '');
  v_tel boolean;
begin
  if not public.option_active('opt_remplacement_absent') then
    return;
  end if;

  select e.id, e.company_id, e.site_id, e.ville, s.site_principal_id
    into v_e
    from public.employees e join public.sites s on s.id = e.site_id
   where e.id = p_employee;
  if v_e.id is null then
    raise exception 'Agent introuvable.';
  end if;
  if not public.peut_voir_societe(v_e.company_id) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if v_role = 'superviseur' then
    if not public.superviseur_voit_site(v_e.site_id) then
      raise exception 'Ce site ne vous a pas été confié.';
    end if;
    v_tel := public.superviseur_peut('voir_agents');
  elsif v_role in ('validator', 'admin', 'rh', 'paie') then
    v_tel := true;
  else
    raise exception 'Action réservée au bureau et aux superviseurs.';
  end if;

  return query
    select e.id, e.nom_prenom::text, s.name::text, e.ville::text,
           -- Le superviseur ne voit le téléphone que des agents de ses
           -- propres sites, et seulement s'il a le droit de voir les agents.
           case when v_role <> 'superviseur'
                     or (v_tel and public.superviseur_voit_site(e.site_id))
                then e.telephone::text end,
           case when p.type_garde = 'R' then 'au repos'
                when fl.type_garde = 'R' then 'au repos'
                else 'pas encore pointé' end,
           case when e.site_id = v_e.site_id then 1
                when v_e.site_principal_id is not null
                     and s.site_principal_id = v_e.site_principal_id then 2
                else 3 end
      from public.employees e
      join public.sites s on s.id = e.site_id
      left join public.pointages p
        on p.employee_id = e.id and p.pointed_on = p_jour and p.status <> 'refused'
      left join lateral (
        select l.type_garde from public.fiches_presence_lignes l
          join public.fiches_presence f on f.id = l.fiche_id
         where l.employee_id = e.id and f.jour = p_jour
         order by l.saisie_le desc nulls last limit 1) fl on true
     where e.company_id = v_e.company_id
       and e.id <> v_e.id
       and e.actif and e.archive_le is null
       and (e.date_embauche is null or e.date_embauche <= p_jour)
       and (e.date_sortie is null or e.date_sortie >= p_jour)
       and (e.site_id = v_e.site_id
            or (v_e.site_principal_id is not null
                and s.site_principal_id = v_e.site_principal_id)
            or (nullif(trim(coalesce(v_e.ville, '')), '') is not null
                and upper(trim(e.ville)) = upper(trim(v_e.ville))))
       and coalesce(p.type_garde, 'R') = 'R'
       and coalesce(fl.type_garde, 'R') = 'R'
     order by 7, e.nom_prenom
     limit 30;
end;
$$;

revoke all on function public.agents_libres(uuid, date) from public;
grant execute on function public.agents_libres(uuid, date) to authenticated;


-- ═══════ 7. LA FICHE HISTORIQUE DE L'AGENT ═══════

create or replace function public.historique_agent(p_employee uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_e record;
  v_depuis date := ((now() at time zone 'Africa/Casablanca')::date - interval '12 months')::date;
begin
  perform public.exiger_role('validator', 'admin', 'rh', 'paie');
  select e.*, s.name as site_nom into v_e
    from public.employees e join public.sites s on s.id = e.site_id
   where e.id = p_employee;
  if v_e.id is null then
    raise exception 'Agent introuvable.';
  end if;
  if not public.peut_voir_societe(v_e.company_id) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  return jsonb_build_object(
    'depuis', v_depuis,
    'agent', jsonb_build_object('nom', v_e.nom_prenom, 'matricule', v_e.matricule,
             'cin', v_e.cin, 'site', v_e.site_nom, 'qualification', v_e.qualification,
             'date_embauche', v_e.date_embauche, 'date_sortie', v_e.date_sortie),
    -- Les sites où il a réellement travaillé, du premier au dernier jour.
    'sites', coalesce((
      select jsonb_agg(jsonb_build_object('site', x.nom, 'du', x.du, 'au', x.au,
                                          'jours', x.n) order by x.du)
        from (select s.name as nom, min(p.pointed_on) du, max(p.pointed_on) au,
                     count(*) n
                from public.pointages p join public.sites s on s.id = p.site_id
               where p.employee_id = p_employee and p.pointed_on >= v_depuis
                 and p.status = 'validated'
               group by s.name) x), '[]'::jsonb),
    -- Les absences, mois par mois.
    'absences', coalesce((
      select jsonb_agg(jsonb_build_object('mois', x.mois, 'absent', x.aj, 'malade', x.m,
                                          'conge', x.c, 'sans_solde', x.cs) order by x.mois)
        from (select to_char(p.pointed_on, 'YYYY-MM') mois,
                     count(*) filter (where p.type_garde = 'AJ') aj,
                     count(*) filter (where p.type_garde = 'M') m,
                     count(*) filter (where p.type_garde = 'C') c,
                     count(*) filter (where p.type_garde = 'CS') cs
                from public.pointages p
               where p.employee_id = p_employee and p.pointed_on >= v_depuis
                 and p.status = 'validated'
                 and p.type_garde in ('AJ', 'M', 'C', 'CS')
               group by 1) x), '[]'::jsonb),
    'avances', coalesce((
      select jsonb_agg(jsonb_build_object('date', d.date_avance, 'montant', d.montant,
                                          'statut', d.statut, 'motif', d.motif)
                       order by d.date_avance desc)
        from public.demandes_avance d
       where d.employee_id = p_employee and d.date_avance >= v_depuis), '[]'::jsonb),
    -- La dette en cours, telle que la fiche la porte.
    'dette', coalesce(v_e.dette, 0),
    'conges', coalesce((
      select jsonb_agg(jsonb_build_object('type', c.type, 'du', c.date_debut,
                                          'au', c.date_fin, 'jours', c.jours,
                                          'motif', c.motif) order by c.date_debut desc)
        from public.conges c
       where c.employee_id = p_employee and c.date_fin >= v_depuis), '[]'::jsonb));
end;
$$;

revoke all on function public.historique_agent(uuid) from public;
grant execute on function public.historique_agent(uuid) to authenticated;


-- ═══════ 8. LA POSITION AU POINTAGE ═══════

create table if not exists public.positions_pointage (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  site_id uuid not null references public.sites(id) on delete cascade,
  jour date not null,
  user_id uuid references public.profiles(user_id) on delete set null,
  latitude numeric(9, 6) not null check (latitude between -90 and 90),
  longitude numeric(9, 6) not null check (longitude between -180 and 180),
  precision_m numeric(10, 1),
  -- Nulle quand le site n'a pas encore d'emplacement.
  distance_m numeric(12, 1),
  loin boolean not null default false,
  note_le timestamptz not null default now()
);

create index if not exists positions_pointage_site_jour_idx
  on public.positions_pointage (site_id, jour);
create index if not exists positions_pointage_company_jour_idx
  on public.positions_pointage (company_id, jour);

-- On n'y lit et l'on n'y écrit QUE par les deux fonctions ci-dessous.
alter table public.positions_pointage enable row level security;


create or replace function public.noter_position(
  p_site uuid, p_jour date, p_latitude numeric, p_longitude numeric,
  p_precision numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s record;
  v_role text := coalesce(public.current_user_role()::text, '');
  v_dist numeric;
  v_seuil numeric;
begin
  if not public.option_active('opt_pointage_position') then
    return jsonb_build_object('notee', false);
  end if;
  if p_latitude is null or p_longitude is null
     or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'Position illisible.';
  end if;

  select id, company_id, latitude, longitude into v_s from public.sites where id = p_site;
  if v_s.id is null then
    raise exception 'Site introuvable.';
  end if;
  if not public.peut_voir_societe(v_s.company_id) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if v_role = 'superviseur' and not public.superviseur_voit_site(p_site) then
    raise exception 'Ce site ne vous a pas été confié.';
  end if;

  v_seuil := coalesce(nullif(public.parametre_programme('opt_position_distance'), '')::numeric, 300);

  -- La distance à vol d'oiseau (formule de haversine), en mètres.
  if v_s.latitude is not null and v_s.longitude is not null then
    v_dist := round((2 * 6371000 * asin(sqrt(
        power(sin(radians(p_latitude - v_s.latitude) / 2), 2)
      + cos(radians(v_s.latitude)) * cos(radians(p_latitude))
        * power(sin(radians(p_longitude - v_s.longitude) / 2), 2))))::numeric, 1);
  end if;

  insert into public.positions_pointage
    (company_id, site_id, jour, user_id, latitude, longitude, precision_m, distance_m, loin)
  values (v_s.company_id, p_site, coalesce(p_jour, (now() at time zone 'Africa/Casablanca')::date),
          auth.uid(), round(p_latitude, 6), round(p_longitude, 6),
          round(p_precision, 1), v_dist, coalesce(v_dist > v_seuil, false));

  return jsonb_build_object('notee', true, 'distance_m', v_dist,
                            'loin', coalesce(v_dist > v_seuil, false));
end;
$$;

revoke all on function public.noter_position(uuid, date, numeric, numeric, numeric) from public;
grant execute on function public.noter_position(uuid, date, numeric, numeric, numeric) to authenticated;


/* Ce que l'administrateur voit : pour chaque fiche, la position la plus
   éloignée du jour. Option éteinte : rien ne s'affiche, rien ne se perd. */
create or replace function public.positions_des_fiches(p_company uuid, p_du date, p_au date)
returns table (site_id uuid, jour date, distance_m numeric, loin boolean,
               nb integer, superviseur text, derniere timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.option_active('opt_pointage_position') then
    return;
  end if;
  perform public.exiger_role('validator', 'admin', 'rh');
  if not public.peut_voir_societe(p_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  return query
    select pp.site_id, pp.jour,
           max(pp.distance_m), bool_or(pp.loin), count(*)::int,
           string_agg(distinct coalesce(pr.full_name, pr.username), ', '),
           max(pp.note_le)
      from public.positions_pointage pp
      left join public.profiles pr on pr.user_id = pp.user_id
     where pp.company_id = p_company and pp.jour between p_du and p_au
     group by pp.site_id, pp.jour;
end;
$$;

revoke all on function public.positions_des_fiches(uuid, date, date) from public;
grant execute on function public.positions_des_fiches(uuid, date, date) to authenticated;


select cle, genre, defaut from public.parametres_programme_connus() order by cle;
