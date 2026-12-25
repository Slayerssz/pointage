-- ═══════════════════════════════════════════════════════════════════
-- 149 — LA CINQUIÈME LISTE D'IDÉES D'AYOUB (24 déc. 2026, BLOC 134)
--
-- Liste validée par AYOUB le 24 déc. (fichier idees-liste-5.md) :
-- vingt-sept idées générales, chacune derrière son interrupteur, allumé
-- au départ. Éteint, l'écran est celui d'avant. Rien sur le matériel,
-- les tenues ou les produits.
--
--  1. 27 interrupteurs neufs (Paramètres > Paramètres de programme).
--  2. Transfert entre sociétés : la fiche est recréée dans l'autre
--     société (identité recopiée), le lien est gardé dans les deux sens,
--     et la date de sortie est posée dans l'ancienne. Rien des mois
--     passés n'est déplacé : pointages et paies restent où ils sont.
--  3. Candidats proposés par le superviseur : le bureau accepte (il ouvre
--     « Ajouter un employé » déjà rempli, rien n'est créé tout seul) ou
--     refuse avec un motif.
--  4. Déconnexion à distance d'un poste, comptes bloqués après 5 essais,
--     fermeture des sessions d'un compte désactivé, comptes temporaires.
--     Tout passe par auth.users.banned_until et auth.sessions.
--  5. Sites confiés pendant un congé : une délégation datée, sans toucher
--     aux affectations. site_autonome, superviseur_voit_site et
--     superviseur_mes_sites en tiennent compte (copies d'avant gardées).
--  6. Pièce jointe sur une note (bucket « pieces_notes »), arrivée du
--     remplaçant, réglages qui suivent l'utilisateur, lectures pour la
--     cloche, Analytics et l'espace superviseur.
--
-- Ni la paie ni le pointage ne changent : aucune fonction de paie ou de
-- pointage n'est réécrite, aucune ligne existante n'est modifiée.
--
-- Annuler :
--   do $$ begin execute replace(pg_get_functiondef(
--     'public.parametres_programme_connus_avant_134()'::regprocedure),
--     'parametres_programme_connus_avant_134', 'parametres_programme_connus'); end $$;
--   do $$ begin execute replace(pg_get_functiondef(
--     'public.site_autonome_avant_134(uuid, date)'::regprocedure),
--     'site_autonome_avant_134', 'site_autonome'); end $$;
--   do $$ begin execute replace(pg_get_functiondef(
--     'public.superviseur_voit_site_avant_134(uuid)'::regprocedure),
--     'superviseur_voit_site_avant_134', 'superviseur_voit_site'); end $$;
--   do $$ begin execute replace(pg_get_functiondef(
--     'public.superviseur_mes_sites_avant_134(uuid)'::regprocedure),
--     'superviseur_mes_sites_avant_134', 'superviseur_mes_sites'); end $$;
--   update auth.users u set banned_until = null
--    where exists (select 1 from public.blocages_comptes b where b.user_id = u.id)
--       or exists (select 1 from public.comptes_temporaires t where t.user_id = u.id);
--   puis supprimer les fonctions et tables neuves : transferts_employes,
--   candidats, blocages_comptes, comptes_temporaires,
--   delegations_superviseur, reglages_utilisateurs, arrivees_remplacants,
--   les colonnes notes.piece_chemin, notes.piece_nom,
--   postes_connexion.deconnexion_demandee, et les règles pieces_notes_*
--   de storage.objects.
-- ═══════════════════════════════════════════════════════════════════

-- ═══════ 1. LES INTERRUPTEURS ═══════
do $$
declare d text := pg_get_functiondef('public.parametres_programme_connus()'::regprocedure);
begin
  if position('opt_transfert_societes' in d) > 0 then return; end if;
  -- La liste d'avant, gardée pour revenir en arrière.
  execute replace(d, 'public.parametres_programme_connus()', 'public.parametres_programme_connus_avant_134()');
  d := replace(d, '  ) as t(cle, libelle, aide, defaut, genre, secret);', $v$,
    -- BLOC 134 — la cinquième liste d'idées (24 déc. 2026).
    ('opt_transfert_societes', 'Transfert entre sociétés',
     'Sur la fiche, l’administrateur passe un agent dans une autre société : nouvelle fiche, lien dans les deux sens, sortie posée dans l’ancienne.',
     'oui', 'oui_non', false),
    ('opt_candidat_superviseur', 'Candidat envoyé par le superviseur',
     'Le superviseur propose une recrue depuis le téléphone ; le bureau l’accepte (fiche préremplie) ou la refuse avec un motif.',
     'oui', 'oui_non', false),
    ('opt_deconnexion_distance', 'Déconnexion à distance',
     'Dans Postes, un bouton ferme la session d’un poste perdu ou oublié (dans la minute s’il est ouvert, sinon à sa prochaine ouverture).',
     'oui', 'oui_non', false),
    ('opt_lettre_client', 'Lettre au client',
     'Un modèle de document RH pour prévenir un client d’un remplacement ou d’un changement d’agent.',
     'oui', 'oui_non', false),
    ('opt_rappel_cnss', 'Rappel C.N.S.S.',
     'Du 5 au 10 de chaque mois, la cloche rappelle la déclaration C.N.S.S. à faire avant le 10.',
     'oui', 'oui_non', false),
    ('opt_remplacants_frequents', 'Remplaçants les plus utilisés en tête',
     'La liste des remplaçants commence par ceux qu’on a appelés le plus souvent ces six derniers mois.',
     'oui', 'oui_non', false),
    ('opt_document_rh_pdf', 'Document RH en PDF',
     'Un bouton « PDF » enregistre le document RH rempli, nommé au nom de l’agent, prêt à lui envoyer.',
     'oui', 'oui_non', false),
    ('opt_recherche_remplacant', 'Recherche de remplaçant',
     'Chercher un remplaçant par son nom ou son téléphone, au bureau et sur le téléphone du superviseur.',
     'oui', 'oui_non', false),
    ('opt_blocage_essais', 'Compte bloqué après 5 essais',
     'Après 5 mauvais mots de passe de suite, le compte est bloqué jusqu’à ce que l’administrateur le débloque.',
     'oui', 'oui_non', false),
    ('opt_desactiver_compte', 'Désactiver un compte',
     'Désactiver demande une confirmation, garde tout l’historique et ferme tout de suite les sessions ouvertes du compte.',
     'oui', 'oui_non', false),
    ('opt_lettre_transfert', 'Lettre de transfert',
     'Un modèle de document RH remis à l’agent quand il change de site ou de société.',
     'oui', 'oui_non', false),
    ('opt_sans_contrat_en_cours', 'Agents sans contrat en cours',
     'En haut des Employés, les agents en poste qui n’ont aucun contrat en cours, cliquables.',
     'oui', 'oui_non', false),
    ('opt_dupliquer_modele_rh', 'Dupliquer un modèle RH',
     'Un bouton copie un document RH pour en faire une variante, sans toucher à l’original.',
     'oui', 'oui_non', false),
    ('opt_piece_jointe_note', 'Pièce jointe sur une note',
     'Une photo ou un PDF attaché à une note, que l’on rouvre depuis la liste des notes.',
     'oui', 'oui_non', false),
    ('opt_compte_temporaire', 'Compte temporaire',
     'Un compte qui se ferme tout seul à la date choisie, par exemple pour un stagiaire.',
     'oui', 'oui_non', false),
    ('opt_sites_confies', 'Sites confiés pendant un congé',
     'Le superviseur passe ses sites à un collègue pour la durée de son congé ; le collègue les pointe pendant ces jours-là seulement.',
     'oui', 'oui_non', false),
    ('opt_feries_a_venir', 'Fériés à venir',
     'Sur l’accueil du téléphone du superviseur, les prochains jours fériés.',
     'oui', 'oui_non', false),
    ('opt_compte_a_rebours', 'Compte à rebours de l’heure limite',
     'Sur le téléphone, le temps qui reste avant l’heure limite d’envoi de la fiche.',
     'oui', 'oui_non', false),
    ('opt_superviseur_silencieux', 'Superviseur silencieux',
     'La cloche signale aux administrateurs un superviseur qui a des sites et n’a envoyé aucune fiche depuis 2 jours.',
     'oui', 'oui_non', false),
    ('opt_reglages_utilisateur', 'Réglages qui suivent l’utilisateur',
     'La langue, le fond et la taille du texte sont gardés sur le compte et retrouvés sur tous ses PC.',
     'oui', 'oui_non', false),
    ('opt_motif_sortie', 'Motif de sortie',
     'À la sortie d’un agent, le motif se choisit dans une liste : démission, fin de contrat, abandon de poste, licenciement, autre.',
     'oui', 'oui_non', false),
    ('opt_agents_par_superviseur', 'Agents par superviseur',
     'Sur Analytics, combien d’agents en poste suit chaque superviseur.',
     'oui', 'oui_non', false),
    ('opt_arrivee_remplacant', 'Arrivée du remplaçant',
     'Le superviseur confirme sur le téléphone que le remplaçant est arrivé ; le bureau voit l’heure.',
     'oui', 'oui_non', false),
    ('opt_carte_fiches_jour', 'Carte des fiches du jour',
     'Dans les fiches superviseurs, chaque site en vert quand la fiche du jour est reçue, en rouge sinon.',
     'oui', 'oui_non', false),
    ('opt_pyramide_ages', 'Pyramide des âges',
     'Sur Analytics, la répartition par âge des agents en poste, société par société.',
     'oui', 'oui_non', false),
    ('opt_telephones_superviseurs', 'Téléphones des superviseurs',
     'Dans les réglages des superviseurs, la liste de leurs appareils, de leur dernière connexion et de la version de l’appli.',
     'oui', 'oui_non', false),
    ('opt_photo_note_telephone', 'Photo sur une note du téléphone',
     'Le superviseur prend une photo avec son téléphone et la joint à sa note.',
     'oui', 'oui_non', false)
  ) as t(cle, libelle, aide, defaut, genre, secret);$v$);
  if position('opt_transfert_societes' in d) = 0 then
    raise exception 'BLOC 134 : la liste des interrupteurs n''a pas la forme attendue.';
  end if;
  execute d;
end $$;

-- Une option lue par la base : éteinte (ou inconnue), la fonction ne fait rien.
create or replace function public.option_allumee(p_cle text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select coalesce(public.parametre_programme(p_cle), 'non') = 'oui'; $$;

revoke all on function public.option_allumee(text) from public;
grant execute on function public.option_allumee(text) to anon, authenticated;

-- ═══════ 2. TRANSFERT ENTRE SOCIÉTÉS ═══════
create table if not exists public.transferts_employes (
  id                 uuid primary key default gen_random_uuid(),
  ancien_employee    uuid not null references public.employees(id) on delete cascade,
  nouvel_employee    uuid not null references public.employees(id) on delete cascade,
  ancienne_societe   uuid not null references public.companies(id) on delete cascade,
  nouvelle_societe   uuid not null references public.companies(id) on delete cascade,
  date_effet         date not null,
  fait_par           uuid references public.profiles(user_id) on delete set null,
  fait_le            timestamptz not null default now()
);

comment on table public.transferts_employes is
  'BLOC 134 — un agent passé d''une société à une autre : la nouvelle fiche et l''ancienne, reliées. Les mois passés restent dans l''ancienne société.';

create unique index if not exists transferts_un_depart on public.transferts_employes (ancien_employee);

alter table public.transferts_employes enable row level security;
revoke all on public.transferts_employes from anon, authenticated;

create or replace function public.transferer_employe(
  p_employee uuid, p_societe uuid, p_site uuid, p_date date, p_sortie boolean default true)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_e public.employees%rowtype;
  v_id uuid;
  v_fin date := p_date - 1;
begin
  perform public.exiger_role('admin');
  if not public.option_allumee('opt_transfert_societes') then
    raise exception 'Le transfert entre sociétés est éteint.';
  end if;
  select * into v_e from public.employees where id = p_employee;
  if v_e.id is null then raise exception 'Employé introuvable.'; end if;
  if p_date is null then raise exception 'La date du transfert est obligatoire.'; end if;
  if p_societe is null or p_societe = v_e.company_id then
    raise exception 'Choisissez une autre société.';
  end if;
  if not (public.peut_voir_societe(v_e.company_id) and public.peut_voir_societe(p_societe)) then
    raise exception 'Vous n''avez pas accès à ces deux sociétés.';
  end if;
  if not exists (select 1 from public.sites where id = p_site and company_id = p_societe) then
    raise exception 'Choisissez un site de la nouvelle société.';
  end if;
  if exists (select 1 from public.transferts_employes where ancien_employee = p_employee) then
    raise exception 'Cet agent a déjà été transféré.';
  end if;
  if p_sortie and exists (select 1 from public.periodes_paie pp
              where pp.company_id = v_e.company_id
                and pp.annee = extract(year from v_fin)::int
                and pp.mois = extract(month from v_fin)::int
                and pp.statut <> 'ouvert') then
    raise exception 'Le mois de la sortie est clôturé dans l''ancienne société.';
  end if;

  -- L'identité et les conditions de travail sont recopiées ; tout se
  -- corrige ensuite dans la nouvelle fiche. Rien de l'historique ne suit.
  insert into public.employees (company_id, site_id, nom_prenom, cin, cnss, date_naissance,
    date_embauche, qualification, departement, adresse, ville, mode_reglement, telephone,
    rib, banque, salaire, heures_par_jour, situation_familiale, nombre_enfants, horaire,
    mode_paiement, jours_par_semaine, heures_mensuelles_agent, salaire_net,
    salaire_brut_mois, personnes_a_charge, photo_path, cin_valide_jusqu_au)
  values (p_societe, p_site, v_e.nom_prenom, v_e.cin, v_e.cnss, v_e.date_naissance,
    p_date, v_e.qualification, v_e.departement, v_e.adresse, v_e.ville, v_e.mode_reglement,
    v_e.telephone, v_e.rib, v_e.banque, v_e.salaire, v_e.heures_par_jour,
    v_e.situation_familiale, v_e.nombre_enfants, v_e.horaire, v_e.mode_paiement,
    v_e.jours_par_semaine, v_e.heures_mensuelles_agent, v_e.salaire_net,
    v_e.salaire_brut_mois, v_e.personnes_a_charge, v_e.photo_path,
    case when v_e.cin_valide_jusqu_au >= p_date then v_e.cin_valide_jusqu_au end)
  returning id into v_id;

  insert into public.transferts_employes
    (ancien_employee, nouvel_employee, ancienne_societe, nouvelle_societe, date_effet, fait_par)
  values (p_employee, v_id, v_e.company_id, p_societe, p_date, auth.uid());

  -- La sortie de l'ancienne société, par le chemin habituel : la date,
  -- puis le ménage des journées posées après elle.
  if p_sortie and (v_e.date_sortie is null or v_e.date_sortie > v_fin) then
    update public.employees set date_sortie = v_fin where id = p_employee;
    perform public.nettoyer_pointages_apres_sortie(p_employee);
  end if;
  return v_id;
end;
$$;

revoke all on function public.transferer_employe(uuid, uuid, uuid, date, boolean) from public;
grant execute on function public.transferer_employe(uuid, uuid, uuid, date, boolean) to authenticated;

-- Les transferts d'une fiche, dans les deux sens (bureau).
create or replace function public.transferts_de_employe(p_employee uuid)
returns table (sens text, autre_employee uuid, autre_societe uuid, societe text, date_effet date)
language sql
stable
security definer
set search_path = public
as $$
  select 'vers', t.nouvel_employee, t.nouvelle_societe, c.name, t.date_effet
    from public.transferts_employes t join public.companies c on c.id = t.nouvelle_societe
   where t.ancien_employee = p_employee
     and coalesce(public.current_user_role()::text, '') in ('validator', 'rh', 'paie', 'admin')
     and public.peut_voir_societe(t.ancienne_societe)
  union all
  select 'depuis', t.ancien_employee, t.ancienne_societe, c.name, t.date_effet
    from public.transferts_employes t join public.companies c on c.id = t.ancienne_societe
   where t.nouvel_employee = p_employee
     and coalesce(public.current_user_role()::text, '') in ('validator', 'rh', 'paie', 'admin')
     and public.peut_voir_societe(t.nouvelle_societe);
$$;

revoke all on function public.transferts_de_employe(uuid) from public;
grant execute on function public.transferts_de_employe(uuid) to authenticated;

-- ═══════ 3. CANDIDATS PROPOSÉS PAR LE SUPERVISEUR ═══════
create table if not exists public.candidats (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  site_id     uuid references public.sites(id) on delete set null,
  nom_prenom  text not null check (length(trim(nom_prenom)) between 2 and 120),
  telephone   text check (length(telephone) <= 30),
  cin         text check (length(cin) <= 20),
  note        text check (length(note) <= 1000),
  photo_path  text,
  propose_par uuid references public.profiles(user_id) on delete set null,
  propose_le  timestamptz not null default now(),
  statut      text not null default 'en_attente' check (statut in ('en_attente', 'acceptee', 'refusee')),
  motif_refus text,
  traite_par  uuid references public.profiles(user_id) on delete set null,
  traite_le   timestamptz
);

comment on table public.candidats is
  'BLOC 134 — une recrue proposée depuis le terrain. Le bureau décide ; rien n''est créé tout seul. Tout passe par les fonctions.';

create index if not exists candidats_attente on public.candidats (company_id, propose_le desc) where statut = 'en_attente';

alter table public.candidats enable row level security;
revoke all on public.candidats from anon, authenticated;

create or replace function public.proposer_candidat(
  p_site uuid, p_nom text, p_telephone text, p_cin text, p_note text, p_photo text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(public.current_user_role()::text, '');
  v_company uuid;
  v_id uuid;
begin
  if not public.option_allumee('opt_candidat_superviseur') then
    raise exception 'Cette demande n''est pas ouverte.';
  end if;
  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then raise exception 'Site introuvable.'; end if;
  if not ((v_role = 'superviseur' and public.superviseur_voit_site(p_site))
          or (v_role in ('validator', 'rh', 'admin') and public.peut_voir_societe(v_company))) then
    raise exception 'Ce site ne vous a pas été confié.';
  end if;
  if length(trim(coalesce(p_nom, ''))) < 2 then
    raise exception 'Écrivez le nom du candidat.';
  end if;
  if p_photo is not null and split_part(p_photo, '/', 1) <> auth.uid()::text then
    raise exception 'Photo refusée.';
  end if;
  insert into public.candidats (company_id, site_id, nom_prenom, telephone, cin, note, photo_path, propose_par)
  values (v_company, p_site, upper(trim(p_nom)), nullif(trim(coalesce(p_telephone, '')), ''),
          nullif(upper(trim(coalesce(p_cin, ''))), ''), nullif(trim(coalesce(p_note, '')), ''),
          p_photo, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.proposer_candidat(uuid, text, text, text, text, text) from public;
grant execute on function public.proposer_candidat(uuid, text, text, text, text, text) to authenticated;

-- Ses propositions, avec la réponse du bureau.
create or replace function public.mes_candidats()
returns table (id uuid, nom_prenom text, site text, statut text, motif_refus text, propose_le timestamptz, traite_le timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.nom_prenom, s.name, c.statut, c.motif_refus, c.propose_le, c.traite_le
    from public.candidats c left join public.sites s on s.id = c.site_id
   where c.propose_par = auth.uid()
   order by c.propose_le desc
   limit 50;
$$;

revoke all on function public.mes_candidats() from public;
grant execute on function public.mes_candidats() to authenticated;

-- Le bureau : les candidats d'une société (en attente d'abord, puis les 30 derniers jours).
create or replace function public.candidats_societe(p_company uuid)
returns table (id uuid, nom_prenom text, telephone text, cin text, note text, photo_path text,
               site_id uuid, site text, propose_par_nom text, propose_le timestamptz,
               statut text, motif_refus text)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.nom_prenom, c.telephone, c.cin, c.note, c.photo_path, c.site_id, s.name,
         coalesce(p.full_name, p.username), c.propose_le, c.statut, c.motif_refus
    from public.candidats c
    left join public.sites s on s.id = c.site_id
    left join public.profiles p on p.user_id = c.propose_par
   where c.company_id = p_company
     and coalesce(public.current_user_role()::text, '') in ('validator', 'rh', 'admin')
     and public.peut_voir_societe(p_company)
     and (c.statut = 'en_attente' or c.traite_le > now() - interval '30 days')
   order by (c.statut = 'en_attente') desc, c.propose_le desc
   limit 100;
$$;

revoke all on function public.candidats_societe(uuid) from public;
grant execute on function public.candidats_societe(uuid) to authenticated;

create or replace function public.traiter_candidat(p_id uuid, p_accepte boolean, p_motif text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_company uuid;
begin
  perform public.exiger_role('validator', 'rh', 'admin');
  select company_id into v_company from public.candidats where id = p_id and statut = 'en_attente';
  if v_company is null then raise exception 'Cette demande n''est plus en attente.'; end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Vous n''avez pas accès à cette société.';
  end if;
  if not p_accepte and length(trim(coalesce(p_motif, ''))) = 0 then
    raise exception 'Donnez le motif du refus.';
  end if;
  update public.candidats
     set statut = case when p_accepte then 'acceptee' else 'refusee' end,
         motif_refus = case when p_accepte then null else trim(p_motif) end,
         traite_par = auth.uid(), traite_le = now()
   where id = p_id;
end;
$$;

revoke all on function public.traiter_candidat(uuid, boolean, text) from public;
grant execute on function public.traiter_candidat(uuid, boolean, text) to authenticated;

-- ═══════ 4. COMPTES : DÉCONNEXION, BLOCAGE, DÉSACTIVATION, TEMPORAIRE ═══════
alter table public.postes_connexion add column if not exists deconnexion_demandee timestamptz;

comment on column public.postes_connexion.deconnexion_demandee is
  'BLOC 134 — l''administrateur a demandé la fermeture de la session de ce poste. Effacé quand le poste l''a lue.';

create table if not exists public.blocages_comptes (
  user_id   uuid primary key references public.profiles(user_id) on delete cascade,
  essais    integer not null default 0,
  bloque_le timestamptz
);

comment on table public.blocages_comptes is
  'BLOC 134 — les mauvais mots de passe de suite. À 5, le compte est bloqué (banned_until) jusqu''à ce qu''un administrateur le débloque.';

alter table public.blocages_comptes enable row level security;
revoke all on public.blocages_comptes from anon, authenticated;

create table if not exists public.comptes_temporaires (
  user_id   uuid primary key references public.profiles(user_id) on delete cascade,
  expire_le date not null,
  pose_par  uuid references public.profiles(user_id) on delete set null,
  pose_le   timestamptz not null default now()
);

comment on table public.comptes_temporaires is
  'BLOC 134 — un compte qui se ferme tout seul le lendemain de expire_le, à minuit à Casablanca (banned_until).';

alter table public.comptes_temporaires enable row level security;
revoke all on public.comptes_temporaires from anon, authenticated;

/* LA SEULE ÉCRITURE DE banned_until DE CE BLOC. Elle part de tout ce qui
   ferme un compte : désactivé, bloqué, ou arrivé à sa date. */
create or replace function public.appliquer_fermeture_compte(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_actif boolean;
  v_bloque boolean;
  v_fin date;
begin
  select actif into v_actif from public.profiles where user_id = p_user;
  if v_actif is null then return; end if;
  v_bloque := exists (select 1 from public.blocages_comptes where user_id = p_user and bloque_le is not null);
  select expire_le into v_fin from public.comptes_temporaires where user_id = p_user;
  update auth.users
     set banned_until = case
           when not v_actif or v_bloque then 'infinity'::timestamptz
           when v_fin is not null then ((v_fin + 1)::timestamp at time zone 'Africa/Casablanca')
           else null end
   where id = p_user;
end;
$$;

revoke all on function public.appliquer_fermeture_compte(uuid) from public, anon, authenticated;

/* Les sessions ouvertes d'un compte : fermées. Le jeton en main vit
   encore au plus une heure, mais il ne se renouvelle plus. */
create or replace function public.fermer_sessions_compte(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  begin
    delete from auth.refresh_tokens where user_id::text = p_user::text;
  exception when undefined_table or undefined_column or insufficient_privilege then null;
  end;
  begin
    delete from auth.sessions where user_id = p_user;
  exception when undefined_table or undefined_column or insufficient_privilege then null;
  end;
end;
$$;

revoke all on function public.fermer_sessions_compte(uuid) from public, anon, authenticated;

-- Le dernier administrateur actif ne se ferme jamais.
create or replace function public.est_dernier_admin(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where user_id = p_user and actif
                    and role::text in ('admin', 'owner', 'dev'))
     and not exists (select 1 from public.profiles p where p.user_id <> p_user and p.actif
                        and p.role::text in ('admin', 'owner', 'dev')
                        and not exists (select 1 from public.blocages_comptes b
                                         where b.user_id = p.user_id and b.bloque_le is not null));
$$;

revoke all on function public.est_dernier_admin(uuid) from public, anon, authenticated;

-- ── Déconnexion à distance d'un poste ──
create or replace function public.admin_deconnecter_poste(p_poste uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_user uuid;
begin
  perform public.exiger_role('admin');
  if not public.option_allumee('opt_deconnexion_distance') then
    raise exception 'La déconnexion à distance est éteinte.';
  end if;
  update public.postes_connexion set deconnexion_demandee = now()
   where id = p_poste returning user_id into v_user;
  if v_user is null then raise exception 'Poste introuvable.'; end if;
  perform public.fermer_sessions_compte(v_user);
end;
$$;

revoke all on function public.admin_deconnecter_poste(uuid) from public;
grant execute on function public.admin_deconnecter_poste(uuid) to authenticated;

/* LE POSTE DEMANDE S'IL DOIT SE DÉCONNECTER (au démarrage, puis chaque
   minute). Une demande plus ancienne que la dernière connexion de ce
   poste est périmée : on l'efface sans déconnecter. */
create or replace function public.poste_a_deconnecter(p_empreinte text)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_quand timestamptz;
  v_entree timestamptz;
begin
  if auth.uid() is null or coalesce(p_empreinte, '') = '' then return false; end if;
  select deconnexion_demandee into v_quand from public.postes_connexion
   where user_id = auth.uid() and empreinte = p_empreinte;
  if v_quand is null then return false; end if;
  update public.postes_connexion set deconnexion_demandee = null
   where user_id = auth.uid() and empreinte = p_empreinte;
  select max(ouverte_le) into v_entree from public.connexions
   where user_id = auth.uid() and empreinte = p_empreinte;
  begin
    select greatest(v_entree, last_sign_in_at) into v_entree from auth.users where id = auth.uid();
  exception when undefined_column or insufficient_privilege then null;
  end;
  return not (v_entree is not null and v_entree > v_quand);
end;
$$;

revoke all on function public.poste_a_deconnecter(text) from public;
grant execute on function public.poste_a_deconnecter(text) to authenticated;

-- ── Compte bloqué après 5 essais ──
create or replace function public.compter_essai_rate(p_identifiant text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
  v_n integer;
begin
  if not public.option_allumee('opt_blocage_essais') then return; end if;
  select user_id into v_user from public.profiles
   where lower(username) = lower(trim(coalesce(p_identifiant, ''))) limit 1;
  if v_user is null then return; end if;   -- même réponse pour un compte inconnu
  insert into public.blocages_comptes (user_id, essais) values (v_user, 1)
  on conflict (user_id) do update set essais = public.blocages_comptes.essais + 1
  returning essais into v_n;
  if v_n >= 5 and not public.est_dernier_admin(v_user)
     and not exists (select 1 from public.blocages_comptes where user_id = v_user and bloque_le is not null) then
    update public.blocages_comptes set bloque_le = now() where user_id = v_user;
    perform public.appliquer_fermeture_compte(v_user);
  end if;
end;
$$;

revoke all on function public.compter_essai_rate(text) from public;
grant execute on function public.compter_essai_rate(text) to anon, authenticated;

-- Une connexion réussie remet le compteur à zéro.
create or replace function public.essai_reussi()
returns void
language sql
security definer
set search_path = public
as $$ delete from public.blocages_comptes where user_id = auth.uid() and bloque_le is null; $$;

revoke all on function public.essai_reussi() from public;
grant execute on function public.essai_reussi() to authenticated;

create or replace function public.comptes_bloques()
returns table (user_id uuid, username text, nom text, bloque_le timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select b.user_id, p.username, coalesce(p.full_name, p.username), b.bloque_le
    from public.blocages_comptes b join public.profiles p on p.user_id = b.user_id
   where b.bloque_le is not null
     and coalesce(public.current_user_role()::text, '') = 'admin'
     and (p.role::text not in ('owner', 'dev') or public.voit_comptes_caches())
   order by b.bloque_le desc;
$$;

revoke all on function public.comptes_bloques() from public;
grant execute on function public.comptes_bloques() to authenticated;

create or replace function public.debloquer_compte(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');
  delete from public.blocages_comptes where user_id = p_user;
  perform public.appliquer_fermeture_compte(p_user);
end;
$$;

revoke all on function public.debloquer_compte(uuid) from public;
grant execute on function public.debloquer_compte(uuid) to authenticated;

-- ── Désactiver un compte : ses sessions se ferment aussitôt ──
create or replace function public.admin_fermer_sessions(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');
  if p_user = auth.uid() then
    raise exception 'Vous ne pouvez pas fermer votre propre session ici.';
  end if;
  if not exists (select 1 from public.profiles where user_id = p_user) then
    raise exception 'Compte introuvable';
  end if;
  perform public.fermer_sessions_compte(p_user);
end;
$$;

revoke all on function public.admin_fermer_sessions(uuid) from public;
grant execute on function public.admin_fermer_sessions(uuid) to authenticated;

-- ── Compte temporaire ──
create or replace function public.admin_compte_temporaire(p_user uuid, p_jusqu_au date)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');
  if p_user = auth.uid() then
    raise exception 'Vous ne pouvez pas limiter votre propre compte.';
  end if;
  if not exists (select 1 from public.profiles where user_id = p_user) then
    raise exception 'Compte introuvable';
  end if;
  if p_jusqu_au is null then
    delete from public.comptes_temporaires where user_id = p_user;
  else
    if public.est_dernier_admin(p_user) then
      raise exception 'Impossible : ce serait le dernier administrateur actif';
    end if;
    insert into public.comptes_temporaires (user_id, expire_le, pose_par)
    values (p_user, p_jusqu_au, auth.uid())
    on conflict (user_id) do update set expire_le = excluded.expire_le,
      pose_par = excluded.pose_par, pose_le = now();
  end if;
  perform public.appliquer_fermeture_compte(p_user);
end;
$$;

revoke all on function public.admin_compte_temporaire(uuid, date) from public;
grant execute on function public.admin_compte_temporaire(uuid, date) to authenticated;

create or replace function public.comptes_temporaires_liste()
returns table (user_id uuid, expire_le date)
language sql
stable
security definer
set search_path = public
as $$
  select t.user_id, t.expire_le from public.comptes_temporaires t
   where coalesce(public.current_user_role()::text, '') = 'admin';
$$;

revoke all on function public.comptes_temporaires_liste() from public;
grant execute on function public.comptes_temporaires_liste() to authenticated;

-- ═══════ 5. SITES CONFIÉS PENDANT UN CONGÉ ═══════
create table if not exists public.delegations_superviseur (
  id          uuid primary key default gen_random_uuid(),
  superviseur uuid not null references public.profiles(user_id) on delete cascade,
  delegue     uuid not null references public.profiles(user_id) on delete cascade,
  du          date not null,
  au          date not null,
  cree_par    uuid references public.profiles(user_id) on delete set null,
  cree_le     timestamptz not null default now(),
  annulee_le  timestamptz,
  constraint delegation_dates check (au >= du),
  constraint delegation_autre check (delegue <> superviseur)
);

comment on table public.delegations_superviseur is
  'BLOC 134 — un superviseur confie TOUS ses sites à un collègue, du … au … (bornes comprises). Les affectations ne bougent pas.';

create index if not exists delegations_vivantes on public.delegations_superviseur (superviseur, du, au) where annulee_le is null;
create index if not exists delegations_par_delegue on public.delegations_superviseur (delegue, du, au) where annulee_le is null;

alter table public.delegations_superviseur enable row level security;
revoke all on public.delegations_superviseur from anon, authenticated;

-- Les copies d'avant, pour revenir en arrière.
do $$
begin
  if to_regprocedure('public.site_autonome_avant_134(uuid, date)') is null then
    execute replace(pg_get_functiondef('public.site_autonome(uuid, date)'::regprocedure),
      'public.site_autonome(', 'public.site_autonome_avant_134(');
  end if;
  if to_regprocedure('public.superviseur_voit_site_avant_134(uuid)') is null then
    execute replace(pg_get_functiondef('public.superviseur_voit_site(uuid)'::regprocedure),
      'public.superviseur_voit_site(', 'public.superviseur_voit_site_avant_134(');
  end if;
  if to_regprocedure('public.superviseur_mes_sites_avant_134(uuid)') is null then
    execute replace(pg_get_functiondef('public.superviseur_mes_sites(uuid)'::regprocedure),
      'public.superviseur_mes_sites(', 'public.superviseur_mes_sites_avant_134(');
  end if;
end $$;

/* QUI TIENT LE SITE CE JOUR-LÀ : le superviseur affecté, sauf s'il a
   confié ses sites à un collègue pour ce jour (option allumée). */
create or replace function public.site_autonome(p_site uuid, p_jour date default null)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select public.site_autonome_avant_134(p_site, p_jour) as sup,
           coalesce(p_jour, (now() at time zone 'Africa/Casablanca')::date) as d
  )
  select coalesce(
    (select dl.delegue from public.delegations_superviseur dl, base
      where dl.superviseur = base.sup and dl.annulee_le is null
        and base.d between dl.du and dl.au
        and public.option_allumee('opt_sites_confies')
      order by dl.cree_le desc limit 1),
    (select sup from base));
$$;

grant execute on function public.site_autonome(uuid, date) to authenticated;

create or replace function public.superviseur_voit_site(p_site uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.superviseur_voit_site_avant_134(p_site)
      or (exists (select 1 from public.delegations_superviseur dl
                   where dl.delegue = auth.uid() and dl.annulee_le is null
                     and (now() at time zone 'Africa/Casablanca')::date between dl.du and dl.au)
          and public.site_autonome(p_site, null) = auth.uid());
$$;

grant execute on function public.superviseur_voit_site(uuid) to authenticated;

create or replace function public.superviseur_mes_sites(p_company uuid default null)
returns table (site_id uuid, annexe text, site_principal text, company_id uuid, societe text, agents integer)
language sql
stable
security definer
set search_path = public
as $$
  select * from public.superviseur_mes_sites_avant_134(p_company)
  union
  select s.id, s.name, sp.name, s.company_id, c.name,
         (select count(*)::int from public.employees e
           where e.site_id = s.id and e.actif and e.archive_le is null)
    from public.delegations_superviseur dl
    join public.superviseur_sites ss on ss.superviseur = dl.superviseur and ss.jusqu_au is null
    join public.sites s on (ss.site_id = s.id or ss.site_principal_id = s.site_principal_id)
    join public.companies c on c.id = s.company_id
    left join public.sites_principaux sp on sp.id = s.site_principal_id
   where dl.delegue = auth.uid() and dl.annulee_le is null
     and (now() at time zone 'Africa/Casablanca')::date between dl.du and dl.au
     and (p_company is null or s.company_id = p_company)
     and public.site_autonome(s.id, null) = auth.uid();
$$;

grant execute on function public.superviseur_mes_sites(uuid) to authenticated;

-- Les collègues à qui confier ses sites : superviseurs actifs des mêmes sociétés.
create or replace function public.collegues_superviseurs()
returns table (user_id uuid, nom text)
language sql
stable
security definer
set search_path = public
as $$
  select p.user_id, coalesce(p.full_name, p.username)
    from public.profiles p
   where p.role::text = 'superviseur' and p.actif and p.user_id <> auth.uid()
     and exists (select 1 from public.superviseur_societes a
                   join public.superviseur_societes b on b.company_id = a.company_id
                  where a.superviseur = auth.uid() and a.jusqu_au is null
                    and b.superviseur = p.user_id and b.jusqu_au is null)
   order by 2;
$$;

revoke all on function public.collegues_superviseurs() from public;
grant execute on function public.collegues_superviseurs() to authenticated;

create or replace function public.confier_mes_sites(
  p_delegue uuid, p_du date, p_au date, p_superviseur uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(public.current_user_role()::text, '');
  v_sup uuid := coalesce(p_superviseur, auth.uid());
  v_id uuid;
begin
  if not public.option_allumee('opt_sites_confies') then
    raise exception 'Cette demande n''est pas ouverte.';
  end if;
  if v_sup <> auth.uid() and v_role <> 'admin' then
    raise exception 'Action réservée à l''administrateur.';
  end if;
  if not exists (select 1 from public.profiles where user_id = v_sup and role::text = 'superviseur') then
    raise exception 'Seul un superviseur confie ses sites.';
  end if;
  if p_du is null or p_au is null or p_au < p_du then
    raise exception 'La date de fin doit être après la date de début.';
  end if;
  if v_role <> 'admin' and p_du < public.jour_de_casablanca() then
    raise exception 'La date de début est déjà passée.';
  end if;
  if p_au - p_du > 60 then
    raise exception 'Soixante jours au plus.';
  end if;
  if p_delegue is null or p_delegue = v_sup
     or not exists (select 1 from public.profiles where user_id = p_delegue
                      and role::text = 'superviseur' and actif) then
    raise exception 'Choisissez un collègue superviseur.';
  end if;
  -- Le collègue doit déjà tenir chacune des sociétés de ces sites.
  if exists (select 1 from public.superviseur_societes a
              where a.superviseur = v_sup and a.jusqu_au is null
                and not exists (select 1 from public.superviseur_societes b
                                 where b.superviseur = p_delegue and b.jusqu_au is null
                                   and b.company_id = a.company_id)) then
    raise exception 'Ce collègue n''a pas accès à toutes vos sociétés.';
  end if;
  if exists (select 1 from public.delegations_superviseur
              where superviseur = v_sup and annulee_le is null
                and du <= p_au and au >= p_du) then
    raise exception 'Vos sites sont déjà confiés sur ces dates.';
  end if;
  insert into public.delegations_superviseur (superviseur, delegue, du, au, cree_par)
  values (v_sup, p_delegue, p_du, p_au, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.confier_mes_sites(uuid, date, date, uuid) from public;
grant execute on function public.confier_mes_sites(uuid, date, date, uuid) to authenticated;

create or replace function public.annuler_delegation(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.delegations_superviseur set annulee_le = now()
   where id = p_id and annulee_le is null
     and (superviseur = auth.uid() or coalesce(public.current_user_role()::text, '') = 'admin');
  if not found then
    raise exception 'Cette demande n''est plus en attente.';
  end if;
end;
$$;

revoke all on function public.annuler_delegation(uuid) from public;
grant execute on function public.annuler_delegation(uuid) to authenticated;

-- Ce qu'il a confié, et ce qu'on lui a confié (pas encore fini).
create or replace function public.mes_delegations()
returns table (id uuid, sens text, collegue text, du date, au date)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, case when d.superviseur = auth.uid() then 'confie' else 'recu' end,
         coalesce(p.full_name, p.username), d.du, d.au
    from public.delegations_superviseur d
    join public.profiles p on p.user_id = case when d.superviseur = auth.uid() then d.delegue else d.superviseur end
   where (d.superviseur = auth.uid() or d.delegue = auth.uid())
     and d.annulee_le is null and d.au >= public.jour_de_casablanca()
   order by d.du;
$$;

revoke all on function public.mes_delegations() from public;
grant execute on function public.mes_delegations() to authenticated;

-- ═══════ 6. LECTURES : CLOCHE, ANALYTICS, ESPACE SUPERVISEUR ═══════

-- Les remplaçants, avec leur téléphone et combien de fois on les a appelés (6 mois).
create or replace function public.remplacants_appels()
returns table (id uuid, telephone text, appels integer)
language sql
stable
security definer
set search_path = public
as $$
  select r.id, r.telephone,
         (select count(*)::int from public.fiches_presence_lignes l
            join public.fiches_presence f on f.id = l.fiche_id
           where l.remplace_par_remplacant = r.id
             and f.jour >= public.jour_de_casablanca() - 180)
    from public.remplacants r
   where r.archive_le is null
     and coalesce(public.current_user_role()::text, '') in ('superviseur', 'validator', 'rh', 'paie', 'admin');
$$;

revoke all on function public.remplacants_appels() from public;
grant execute on function public.remplacants_appels() to authenticated;

-- Les superviseurs qui ont des sites et n'ont rien envoyé depuis 2 jours.
create or replace function public.superviseurs_silencieux()
returns table (superviseur uuid, nom text, derniere_fiche timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select p.user_id, coalesce(p.full_name, p.username),
         (select max(f.soumise_le) from public.fiches_presence f where f.soumise_par = p.user_id)
    from public.profiles p
   where p.role::text = 'superviseur' and p.actif
     and coalesce(public.current_user_role()::text, '') = 'admin'
     and exists (select 1 from public.superviseur_sites ss
                  where ss.superviseur = p.user_id and ss.jusqu_au is null
                    and ss.depuis <= public.jour_de_casablanca() - 2)
     and not exists (select 1 from public.fiches_presence f
                      where f.soumise_par = p.user_id and f.soumise_le >= now() - interval '2 days')
     -- En congé, ses sites confiés à un collègue : il n'a rien à envoyer.
     and not exists (select 1 from public.delegations_superviseur d
                      where d.superviseur = p.user_id and d.annulee_le is null
                        and public.jour_de_casablanca() between d.du and d.au)
   order by 2;
$$;

revoke all on function public.superviseurs_silencieux() from public;
grant execute on function public.superviseurs_silencieux() to authenticated;

-- Combien d'agents en poste suit chaque superviseur (Analytics).
create or replace function public.agents_par_superviseur(p_company uuid default null)
returns table (superviseur uuid, nom text, agents integer, sites integer)
language sql
stable
security definer
set search_path = public
as $$
  select p.user_id, coalesce(p.full_name, p.username),
         count(distinct e.id)::int, count(distinct s.id)::int
    from public.profiles p
    join public.superviseur_sites ss on ss.superviseur = p.user_id and ss.jusqu_au is null
    join public.sites s on (ss.site_id = s.id or ss.site_principal_id = s.site_principal_id)
    left join public.employees e on e.site_id = s.id and e.actif and e.archive_le is null
                                and e.date_sortie is null
   where p.role::text = 'superviseur' and p.actif
     and coalesce(public.current_user_role()::text, '') = 'admin'
     and (p_company is null or s.company_id = p_company)
   group by p.user_id, p.full_name, p.username
   order by 3 desc, 2;
$$;

revoke all on function public.agents_par_superviseur(uuid) from public;
grant execute on function public.agents_par_superviseur(uuid) to authenticated;

-- Les appareils des superviseurs et la version de l'appli.
create or replace function public.telephones_superviseurs()
returns table (compte text, nom text, navigateur text, derniere_fois timestamptz, version_app text)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(pr.full_name, pr.username), p.nom, p.navigateur, p.derniere_fois, p.version_app
    from public.postes_connexion p
    join public.profiles pr on pr.user_id = p.user_id
   where pr.role::text = 'superviseur'
     and coalesce(public.current_user_role()::text, '') = 'admin'
   order by p.derniere_fois desc
   limit 300;
$$;

revoke all on function public.telephones_superviseurs() from public;
grant execute on function public.telephones_superviseurs() to authenticated;

-- ═══════ 7. ARRIVÉE DU REMPLAÇANT ═══════
create table if not exists public.arrivees_remplacants (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete cascade,
  site_id       uuid not null references public.sites(id) on delete cascade,
  jour          date not null,
  employee_id   uuid not null references public.employees(id) on delete cascade,
  remplacant_id uuid references public.remplacants(id) on delete set null,
  arrive_le     timestamptz not null default now(),
  confirme_par  uuid references public.profiles(user_id) on delete set null,
  unique (site_id, jour, employee_id)
);

comment on table public.arrivees_remplacants is
  'BLOC 134 — le superviseur confirme que le remplaçant posé sur la fiche est bien arrivé. Ne touche ni à la fiche ni au pointage.';

alter table public.arrivees_remplacants enable row level security;
revoke all on public.arrivees_remplacants from anon, authenticated;

create or replace function public.confirmer_arrivee_remplacant(p_site uuid, p_jour date, p_employee uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(public.current_user_role()::text, '');
  v_company uuid;
  v_remp uuid;
  v_quand timestamptz;
begin
  if not public.option_allumee('opt_arrivee_remplacant') then
    raise exception 'Cette demande n''est pas ouverte.';
  end if;
  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then raise exception 'Site introuvable.'; end if;
  if not ((v_role = 'superviseur' and public.superviseur_voit_site(p_site))
          or (v_role in ('validator', 'rh', 'admin') and public.peut_voir_societe(v_company))) then
    raise exception 'Ce site ne vous a pas été confié.';
  end if;
  select l.remplace_par_remplacant into v_remp
    from public.fiches_presence f
    join public.fiches_presence_lignes l on l.fiche_id = f.id
   where f.site_id = p_site and f.jour = p_jour and l.employee_id = p_employee
     and (l.remplace_par_remplacant is not null or l.remplace_par_employee is not null);
  if not found then
    raise exception 'Aucun remplaçant n''est posé pour cet agent ce jour-là.';
  end if;
  insert into public.arrivees_remplacants (company_id, site_id, jour, employee_id, remplacant_id, confirme_par)
  values (v_company, p_site, p_jour, p_employee, v_remp, auth.uid())
  on conflict (site_id, jour, employee_id) do nothing;
  select arrive_le into v_quand from public.arrivees_remplacants
   where site_id = p_site and jour = p_jour and employee_id = p_employee;
  return v_quand;
end;
$$;

revoke all on function public.confirmer_arrivee_remplacant(uuid, date, uuid) from public;
grant execute on function public.confirmer_arrivee_remplacant(uuid, date, uuid) to authenticated;

-- Les arrivées d'un jour : un site (téléphone) ou une société (bureau).
create or replace function public.arrivees_remplacants_jour(p_company uuid, p_site uuid, p_jour date)
returns table (site_id uuid, site text, employee_id uuid, agent text, remplacant text, arrive_le timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select a.site_id, s.name, a.employee_id, e.nom_prenom, r.nom_prenom, a.arrive_le
    from public.arrivees_remplacants a
    join public.sites s on s.id = a.site_id
    join public.employees e on e.id = a.employee_id
    left join public.remplacants r on r.id = a.remplacant_id
   where a.jour = p_jour
     and (p_site is null or a.site_id = p_site)
     and (p_company is null or a.company_id = p_company)
     and ((coalesce(public.current_user_role()::text, '') = 'superviseur'
           and public.superviseur_voit_site(a.site_id))
          or (coalesce(public.current_user_role()::text, '') in ('validator', 'rh', 'paie', 'admin')
              and public.peut_voir_societe(a.company_id)))
   order by a.arrive_le desc;
$$;

revoke all on function public.arrivees_remplacants_jour(uuid, uuid, date) from public;
grant execute on function public.arrivees_remplacants_jour(uuid, uuid, date) to authenticated;

-- ═══════ 8. RÉGLAGES QUI SUIVENT L'UTILISATEUR ═══════
create table if not exists public.reglages_utilisateurs (
  user_id  uuid primary key references public.profiles(user_id) on delete cascade,
  reglages jsonb not null,
  maj_le   timestamptz not null default now()
);

comment on table public.reglages_utilisateurs is
  'BLOC 134 — la langue, le fond et la taille du texte d''un compte, retrouvés sur tous ses PC.';

alter table public.reglages_utilisateurs enable row level security;
revoke all on public.reglages_utilisateurs from anon, authenticated;

create or replace function public.mes_reglages()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$ select reglages from public.reglages_utilisateurs where user_id = auth.uid(); $$;

revoke all on function public.mes_reglages() from public;
grant execute on function public.mes_reglages() to authenticated;

create or replace function public.poser_mes_reglages(p_reglages jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  if jsonb_typeof(p_reglages) <> 'object' or length(p_reglages::text) > 2000 then
    raise exception 'Réglages illisibles.';
  end if;
  insert into public.reglages_utilisateurs (user_id, reglages) values (auth.uid(), p_reglages)
  on conflict (user_id) do update set reglages = excluded.reglages, maj_le = now();
end;
$$;

revoke all on function public.poser_mes_reglages(jsonb) from public;
grant execute on function public.poser_mes_reglages(jsonb) to authenticated;

-- ═══════ 9. PIÈCE JOINTE SUR UNE NOTE ═══════
alter table public.notes add column if not exists piece_chemin text;
alter table public.notes add column if not exists piece_nom text;

comment on column public.notes.piece_chemin is
  'BLOC 134 — une photo ou un PDF attaché, dans le bucket « pieces_notes » (<compte>/notes/<fichier>).';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pieces_notes', 'pieces_notes', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- Chacun dépose dans son dossier ; le bureau lit (les notes du terrain sont pour lui).
drop policy if exists pieces_notes_insert on storage.objects;
create policy pieces_notes_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'pieces_notes' and split_part(name, '/', 1) = auth.uid()::text);

drop policy if exists pieces_notes_select on storage.objects;
create policy pieces_notes_select on storage.objects
  for select to authenticated
  using (bucket_id = 'pieces_notes'
         and (split_part(name, '/', 1) = auth.uid()::text
              or coalesce(public.current_user_role()::text, '') in ('validator', 'rh', 'paie', 'admin')));

drop policy if exists pieces_notes_delete on storage.objects;
create policy pieces_notes_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'pieces_notes' and split_part(name, '/', 1) = auth.uid()::text);

create or replace function public.poser_piece_note(p_id uuid, p_chemin text, p_nom text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_chemin is not null and split_part(p_chemin, '/', 1) <> auth.uid()::text then
    raise exception 'Photo refusée.';
  end if;
  update public.notes
     set piece_chemin = p_chemin, piece_nom = case when p_chemin is null then null else left(p_nom, 120) end
   where id = p_id and auteur = auth.uid();
  if not found then
    raise exception 'Cette note n''est pas la vôtre.';
  end if;
end;
$$;

revoke all on function public.poser_piece_note(uuid, text, text) from public;
grant execute on function public.poser_piece_note(uuid, text, text) to authenticated;

-- Les pièces des notes affichées : les siennes, ou toutes pour le bureau.
create or replace function public.pieces_des_notes(p_ids uuid[])
returns table (id uuid, piece_chemin text, piece_nom text)
language sql
stable
security definer
set search_path = public
as $$
  select n.id, n.piece_chemin, n.piece_nom
    from public.notes n
   where n.id = any(coalesce(p_ids, '{}')) and n.piece_chemin is not null
     and (n.auteur = auth.uid()
          or coalesce(public.current_user_role()::text, '') in ('validator', 'rh', 'paie', 'admin'));
$$;

revoke all on function public.pieces_des_notes(uuid[]) from public;
grant execute on function public.pieces_des_notes(uuid[]) to authenticated;
