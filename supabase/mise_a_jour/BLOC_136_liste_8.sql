-- ═══════════════════════════════════════════════════════════════════
-- 151 — LISTE 8 : FICHES, NOTES ET DOCUMENTS (26 déc. 2026, BLOC 136)
--
-- Les 28 idées choisies par AYOUB le 26 déc. (idees-liste-8.md). Chaque
-- idée a son interrupteur, allumé au départ ; éteinte, l'écran est
-- celui d'avant.
--
--  1. 28 interrupteurs neufs (Paramètres > Paramètres de programme).
--  2. Le nom en arabe sur la fiche (idée 464) : une colonne vide de plus.
--  3. Les notes « à faire » (idée 529) : trois colonnes vides de plus,
--     et deux fonctions pour les poser et les lire.
--  4. Les mentions @collègue dans une note (idée 516) : une table neuve,
--     lue seulement par les fonctions, et la liste des collègues.
--  5. La mention DUPLICATA (idée 471) : une table neuve qui retient ce
--     qui a déjà été imprimé (un reçu, un bulletin, un document RH).
--  6. Le superviseur d'un site (idée 539), pour la lettre d'affectation.
--
-- Ni la paie ni le pointage ne changent : aucune fonction de paie ou de
-- pointage n'est touchée, aucune ligne existante n'est modifiée.
--
-- Annuler :
--   do $$ begin execute replace(pg_get_functiondef(
--     'public.parametres_programme_connus_avant_136()'::regprocedure),
--     'parametres_programme_connus_avant_136', 'parametres_programme_connus'); end $$;
--   drop function public.poser_note_a_faire(uuid, boolean, boolean);
--   drop function public.etat_des_notes(uuid[]);
--   drop function public.collegues_mentionnables();
--   drop function public.mentionner_collegues(uuid, uuid[]);
--   drop function public.mes_mentions();
--   drop function public.impressions_deja_faites(text, text[]);
--   drop function public.noter_impressions(text, text[], uuid);
--   drop function public.superviseurs_du_site(uuid);
--   (les colonnes et tables neuves peuvent rester : rien ne les lit plus)
-- ═══════════════════════════════════════════════════════════════════

-- ═══════ 1. LES INTERRUPTEURS ═══════
do $$
declare d text := pg_get_functiondef('public.parametres_programme_connus()'::regprocedure);
begin
  if position('opt_rib_cle' in d) > 0 then return; end if;
  execute replace(d, 'public.parametres_programme_connus()', 'public.parametres_programme_connus_avant_136()');
  d := replace(d, '  ) as t(cle, libelle, aide, defaut, genre, secret);', $v$,
    -- BLOC 136 — liste 8 : fiches, notes et documents (26 déc. 2026).
    ('opt_rib_cle', 'Clé du R.I.B. vérifiée',
     'Les 2 derniers chiffres du R.I.B. sont recalculés : un chiffre faux est signalé, et refusé pour un nouvel agent.',
     'oui', 'oui_non', false),
    ('opt_cin_connue', 'C.I.N. déjà connue',
     'À la création d’un agent, une C.I.N. déjà en base dit à qui elle est, avec « Reprendre » si cet agent était sorti.',
     'oui', 'oui_non', false),
    ('opt_rib_tel_pris', 'R.I.B. ou téléphone déjà pris',
     'Un message prévient si un autre agent a déjà ce R.I.B. ou ce numéro de téléphone.',
     'oui', 'oui_non', false),
    ('opt_nom_arabe', 'Nom en arabe sur la fiche',
     'Le nom en arabe s’écrit une fois sur la fiche et remplit tout seul les documents en arabe.',
     'oui', 'oui_non', false),
    ('opt_duplicata', 'Mention DUPLICATA',
     'Un reçu d’espèces, un bulletin ou un document RH déjà imprimé porte « DUPLICATA » à la réimpression.',
     'oui', 'oui_non', false),
    ('opt_recherche_tel_cnss', 'Ctrl+F par téléphone ou C.N.S.S.',
     'La recherche rapide trouve aussi un agent par son numéro de téléphone ou de C.N.S.S.',
     'oui', 'oui_non', false),
    ('opt_resume_changements', 'Résumé avant d’enregistrer',
     'Avant d’enregistrer une fiche déjà créée, un message dit ce qui change, par exemple « R.I.B. et téléphone ».',
     'oui', 'oui_non', false),
    ('opt_notes_sur_fiche', 'Notes de l’agent sur sa fiche',
     'Les notes écrites sur un agent s’affichent dans sa fiche.',
     'oui', 'oui_non', false),
    ('opt_derniere_societe', 'Dernière société en premier',
     'Sur l’écran de choix, la société ouverte la dernière fois sur ce poste est en haut et en couleur.',
     'oui', 'oui_non', false),
    ('opt_lettre_rappel_cin', 'Lettre de rappel C.I.N.',
     'Un document RH qui demande à l’agent de renouveler sa C.I.N., rempli depuis sa fiche.',
     'oui', 'oui_non', false),
    ('opt_cnss_pris', 'N° C.N.S.S. déjà pris',
     'Un message prévient si un autre agent a déjà ce numéro C.N.S.S.',
     'oui', 'oui_non', false),
    ('opt_recherche_remplacants', 'Remplaçants dans Ctrl+F',
     'La recherche rapide trouve aussi les remplaçants et ouvre leur fiche.',
     'oui', 'oui_non', false),
    ('opt_recherche_sites', 'Sites dans Ctrl+F',
     'Taper le nom d’un site dans la recherche rapide ouvre directement sa grille.',
     'oui', 'oui_non', false),
    ('opt_mention_note', 'Mentionner un collègue dans une note',
     'Écrire @ et le nom d’un collègue dans une note le prévient dans sa cloche.',
     'oui', 'oui_non', false),
    ('opt_lettre_pieces', 'Demande de pièces manquantes',
     'Un document RH qui liste ce que l’agent doit apporter, d’après ce qui manque sur sa fiche.',
     'oui', 'oui_non', false),
    ('opt_remplacant_deja_agent', 'Remplaçant déjà agent',
     'En ajoutant un remplaçant, un message prévient si sa C.I.N. est déjà celle d’un agent.',
     'oui', 'oui_non', false),
    ('opt_candidat_connu', 'Candidat déjà connu',
     'Un candidat proposé par un superviseur montre s’il est un ancien agent, et pourquoi il était parti.',
     'oui', 'oui_non', false),
    ('opt_note_a_faire', 'Note à faire',
     'Une note peut être marquée « à faire », avec une case « Fait » à cocher quand c’est réglé.',
     'oui', 'oui_non', false),
    ('opt_note_diese', 'Lier une note à un agent avec #',
     'Écrire # et le nom d’un agent dans une note la rattache à sa fiche.',
     'oui', 'oui_non', false),
    ('opt_certificat_travail', 'Certificat de travail',
     'Un document RH rempli avec les dates d’entrée et de sortie et le poste, pour l’agent qui part.',
     'oui', 'oui_non', false),
    ('opt_attestation_travail', 'Attestation de travail',
     'Un document RH rempli depuis la fiche, pour un agent toujours en poste.',
     'oui', 'oui_non', false),
    ('opt_lettre_affectation', 'Lettre d’affectation',
     'Un document RH qui dit au nouvel agent son site, son superviseur et sa date de début.',
     'oui', 'oui_non', false),
    ('opt_notes_grille', 'Notes du site dans la grille',
     'En haut de la grille d’un site, une icône montre les notes sur ses agents ou sur le site.',
     'oui', 'oui_non', false),
    ('opt_lettre_fin_contrat', 'Lettre de fin de contrat',
     'Un document RH rempli depuis la fiche, pour un contrat qui n’est pas renouvelé.',
     'oui', 'oui_non', false),
    ('opt_attestation_conge', 'Attestation de congé',
     'Un document RH rempli avec les dates du dernier congé accepté de l’agent.',
     'oui', 'oui_non', false),
    ('opt_attestation_travail_ar', 'Attestation de travail en arabe',
     'L’attestation de travail en arabe, remplie depuis la fiche et le nom en arabe.',
     'oui', 'oui_non', false),
    ('opt_recherche_modeles', 'Ctrl+F trouve les modèles RH',
     'Taper par exemple « attestation » dans la recherche rapide ouvre ce modèle de document.',
     'oui', 'oui_non', false),
    ('opt_recherche_notes', 'Ctrl+F trouve les notes',
     'La recherche rapide trouve aussi une note par un mot de son texte.',
     'oui', 'oui_non', false)
  ) as t(cle, libelle, aide, defaut, genre, secret);$v$);
  if position('opt_rib_cle' in d) = 0 then
    raise exception 'BLOC 136 : la liste des interrupteurs n''a pas la forme attendue.';
  end if;
  execute d;
end $$;

-- ═══════ 2. LE NOM EN ARABE (idée 464) ═══════
alter table public.employees add column if not exists nom_arabe text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'employees_nom_arabe_court') then
    alter table public.employees add constraint employees_nom_arabe_court
      check (nom_arabe is null or length(nom_arabe) <= 120);
  end if;
end $$;

-- ═══════ 3. LES NOTES À FAIRE (idée 529) ═══════
alter table public.notes add column if not exists a_faire boolean not null default false;
alter table public.notes add column if not exists fait_le timestamptz;
alter table public.notes add column if not exists fait_par uuid references public.profiles(user_id) on delete set null;

-- Poser « à faire » et cocher « Fait ». L'auteur pose « à faire » ; l'auteur
-- ou l'administrateur coche « Fait ».
create or replace function public.poser_note_a_faire(p_id uuid, p_a_faire boolean, p_fait boolean default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auteur uuid;
  v_admin boolean := coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev');
begin
  if auth.uid() is null then raise exception 'Connectez-vous.'; end if;
  select auteur into v_auteur from public.notes where id = p_id;
  if v_auteur is null then raise exception 'Note introuvable.'; end if;
  if v_auteur <> auth.uid() and not v_admin then
    raise exception 'Cette note n''est pas la vôtre.';
  end if;
  update public.notes
     set a_faire = case when v_auteur = auth.uid() and p_a_faire is not null then p_a_faire else a_faire end,
         fait_le = case when p_fait is null then fait_le when p_fait then coalesce(fait_le, now()) else null end,
         fait_par = case when p_fait is null then fait_par when p_fait then coalesce(fait_par, auth.uid()) else null end
   where id = p_id;
end;
$$;
revoke all on function public.poser_note_a_faire(uuid, boolean, boolean) from public;
grant execute on function public.poser_note_a_faire(uuid, boolean, boolean) to authenticated;

-- L'état « à faire » des notes qu'on a le droit de lire.
create or replace function public.etat_des_notes(p_ids uuid[])
returns table (id uuid, a_faire boolean, fait_le timestamptz, fait_par_nom text)
language sql
stable
security definer
set search_path = public
as $$
  select n.id, n.a_faire, n.fait_le, coalesce(p.full_name, p.username)
    from public.notes n
    left join public.profiles p on p.user_id = n.fait_par
   where n.id = any (p_ids)
     and (n.auteur = auth.uid()
          or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'));
$$;
revoke all on function public.etat_des_notes(uuid[]) from public;
grant execute on function public.etat_des_notes(uuid[]) to authenticated;

-- ═══════ 4. LES MENTIONS @COLLÈGUE (idée 516) ═══════
create table if not exists public.notes_mentions (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes(id) on delete cascade,
  mentionne uuid not null references public.profiles(user_id) on delete cascade,
  par uuid references public.profiles(user_id) on delete set null,
  le timestamptz not null default now(),
  unique (note_id, mentionne)
);
create index if not exists notes_mentions_qui on public.notes_mentions (mentionne, le desc);
alter table public.notes_mentions enable row level security;
revoke all on public.notes_mentions from anon, authenticated;

-- Les collègues qu'on peut mentionner : les comptes du bureau, actifs.
create or replace function public.collegues_mentionnables()
returns table (user_id uuid, nom text)
language sql
stable
security definer
set search_path = public
as $$
  select p.user_id, coalesce(nullif(trim(p.full_name), ''), p.username)
    from public.profiles p
   where coalesce(p.actif, true)
     and p.user_id <> auth.uid()
     and p.role::text in ('admin', 'validator', 'rh', 'paie')
     and coalesce(public.current_user_role()::text, '') in ('admin', 'validator', 'rh', 'paie', 'owner', 'dev')
   order by 2;
$$;
revoke all on function public.collegues_mentionnables() from public;
grant execute on function public.collegues_mentionnables() to authenticated;

-- Mentionner des collègues dans SA note. Une mention déjà posée ne se répète pas.
create or replace function public.mentionner_collegues(p_note uuid, p_users uuid[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'Connectez-vous.'; end if;
  if not exists (select 1 from public.notes where id = p_note and auteur = auth.uid()) then
    raise exception 'Cette note n''est pas la vôtre.';
  end if;
  if coalesce(array_length(p_users, 1), 0) > 20 then
    raise exception 'Vingt collègues au plus dans une note.';
  end if;
  insert into public.notes_mentions (note_id, mentionne, par)
  select p_note, p.user_id, auth.uid()
    from public.profiles p
   where p.user_id = any (p_users) and p.user_id <> auth.uid()
     and p.role::text in ('admin', 'validator', 'rh', 'paie')
  on conflict (note_id, mentionne) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.mentionner_collegues(uuid, uuid[]) from public;
grant execute on function public.mentionner_collegues(uuid, uuid[]) to authenticated;

-- Mes mentions des 30 derniers jours, avec le texte de la note : la
-- personne mentionnée ne lit pas les notes des autres, la cloche lui
-- montre donc ce qu'on lui a écrit.
create or replace function public.mes_mentions()
returns table (id uuid, note_id uuid, auteur_nom text, titre text, texte text, le timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select m.id, m.note_id, coalesce(p.full_name, p.username), n.titre, left(n.texte, 240), m.le
    from public.notes_mentions m
    join public.notes n on n.id = m.note_id
    left join public.profiles p on p.user_id = m.par
   where m.mentionne = auth.uid()
     and m.le > now() - interval '30 days'
   order by m.le desc
   limit 50;
$$;
revoke all on function public.mes_mentions() from public;
grant execute on function public.mes_mentions() to authenticated;

-- ═══════ 5. CE QUI A DÉJÀ ÉTÉ IMPRIMÉ (idée 471) ═══════
create table if not exists public.impressions_documents (
  genre text not null,
  cle text not null,
  company_id uuid references public.companies(id) on delete cascade,
  nb integer not null default 1,
  premiere_le timestamptz not null default now(),
  premiere_par uuid references public.profiles(user_id) on delete set null,
  derniere_le timestamptz not null default now(),
  primary key (genre, cle)
);
alter table public.impressions_documents enable row level security;
revoke all on public.impressions_documents from anon, authenticated;

create or replace function public.impressions_deja_faites(p_genre text, p_cles text[])
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select i.cle from public.impressions_documents i
   where i.genre = p_genre and i.cle = any (p_cles)
     and coalesce(public.current_user_role()::text, '') in ('admin', 'validator', 'rh', 'paie', 'owner', 'dev')
     and (i.company_id is null or public.peut_voir_societe(i.company_id));
$$;
revoke all on function public.impressions_deja_faites(text, text[]) from public;
grant execute on function public.impressions_deja_faites(text, text[]) to authenticated;

create or replace function public.noter_impressions(p_genre text, p_cles text[], p_company uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  if coalesce(public.current_user_role()::text, '') not in ('admin', 'validator', 'rh', 'paie', 'owner', 'dev') then
    raise exception 'Seul le bureau imprime ces documents.';
  end if;
  if p_genre not in ('recu', 'recu_remplacant', 'bulletin', 'document_rh') then
    raise exception 'Genre de document inconnu.';
  end if;
  if coalesce(array_length(p_cles, 1), 0) > 3000 then
    raise exception 'Trop de documents d''un coup.';
  end if;
  if p_company is not null and not public.peut_voir_societe(p_company) then
    raise exception 'Cette société ne vous est pas confiée.';
  end if;
  insert into public.impressions_documents (genre, cle, company_id, premiere_par)
  select p_genre, c, p_company, auth.uid() from unnest(p_cles) c where length(c) between 1 and 300
  on conflict (genre, cle) do update set nb = impressions_documents.nb + 1, derniere_le = now();
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.noter_impressions(text, text[], uuid) from public;
grant execute on function public.noter_impressions(text, text[], uuid) to authenticated;

-- ═══════ 6. LE SUPERVISEUR D'UN SITE (idée 539) ═══════
create or replace function public.superviseurs_du_site(p_site uuid)
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select distinct coalesce(nullif(trim(p.full_name), ''), p.username)
    from public.sites s
    join public.superviseur_sites a
      on a.company_id = s.company_id
     and (a.site_id = s.id or (a.site_principal_id is not null and a.site_principal_id = s.site_principal_id))
    join public.profiles p on p.user_id = a.superviseur
   where s.id = p_site
     and a.depuis <= (now() at time zone 'Africa/Casablanca')::date
     and (a.jusqu_au is null or a.jusqu_au >= (now() at time zone 'Africa/Casablanca')::date)
     and coalesce(public.current_user_role()::text, '') in ('admin', 'validator', 'rh', 'paie', 'owner', 'dev')
     and public.peut_voir_societe(s.company_id);
$$;
revoke all on function public.superviseurs_du_site(uuid) from public;
grant execute on function public.superviseurs_du_site(uuid) to authenticated;
