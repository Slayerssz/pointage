-- ============================================================
-- BLOC 82 — LE SUPERVISEUR DEVIENT ATTRIBUABLE, LE POINTEUR S'EN VA
-- À exécuter après le BLOC 81. Une instruction à la fois.
--
-- LE BOGUE. Le rôle « superviseur » existe dans l'énumération depuis le
-- BLOC 76, mais personne ne pouvait le donner : deux verrous l'un
-- derrière l'autre.
--
--   1. L'écran des utilisateurs écrit la liste des rôles À LA MAIN.
--   2. Et même corrigé, le serveur aurait répondu « Rôle invalide » :
--      « admin_creer_utilisateur » et « admin_modifier_utilisateur »
--      valident contre une liste écrite en dur qui s'arrête à « owner ».
--
-- D'où le symptôme que tout le reste expliquait mal : aucun site
-- autonome nulle part, et tout le BLOC 76 qui dort faute d'un seul
-- compte.
--
-- LA CAUSE DE FOND est la liste écrite à la main. Corriger l'oubli du
-- jour laisserait le piège : le prochain rôle ajouté manquerait pareil.
-- La liste descend donc EN BASE, à un seul endroit, et l'écran la lit.
-- ============================================================


-- ═══════════════ 1. LA LISTE, À UN SEUL ENDROIT ═══════════════

create or replace function public.roles_attribuables()
returns table (role text, libelle text, aide text, ordre integer,
               reserve_au_dessus boolean)
language sql
immutable
as $$
  select * from (values
    ('validator', 'Utilisateur',
     'Saisit le pointage, vérifie les fiches des superviseurs, gère les employés et les sites.',
     1, false),
    ('superviseur', 'Superviseur',
     'Saisit la présence depuis son téléphone, sur les sites qu''on lui confie.',
     2, false),
    ('paie', 'Paie',
     'Calcule et valide la paie, imprime les bulletins.',
     3, false),
    ('rh', 'Personnel',
     'Consulte, ajoute, modifie et imprime les employés.',
     4, false),
    ('admin', 'Administrateur',
     'Tout, plus les entreprises et les utilisateurs.',
     5, false),
    -- Au-dessus de l'administrateur : seuls ceux qui ont déjà le droit
    -- de les donner les voient. Les autres n'ont pas à savoir qu'ils
    -- existent.
    ('dev', 'Développeur', 'Tout, plus le journal.', 6, true),
    ('owner', 'Propriétaire', 'Tout, plus le journal.', 7, true)
  ) as t(role, libelle, aide, ordre, reserve_au_dessus);
$$;

grant execute on function public.roles_attribuables() to authenticated;


/* Ce que l'écran affiche : la liste, amputée de ce que le compte n'a
   pas le droit de donner. Un rôle qu'on ne peut pas attribuer n'a pas
   à figurer dans une liste déroulante. */
create or replace function public.roles_que_je_peux_donner()
returns table (role text, libelle text, aide text)
language sql
stable
security definer
set search_path = public
as $$
  select r.role, r.libelle, r.aide
    from public.roles_attribuables() r
   where public.current_user_role()::text = 'admin'
     and (not r.reserve_au_dessus
          or coalesce(public.role_reel()::text, '') in ('dev', 'owner'))
   order by r.ordre;
$$;

grant execute on function public.roles_que_je_peux_donner() to authenticated;


-- ═══════════════ 2. LA SAUVEGARDE, AVANT DE TOUCHER AUX COMPTES ═══════════════
--
-- On ne migre pas des rôles sans garder ce qu'ils étaient. La table
-- reste : c'est elle qu'on relira si quelqu'un conteste.

create table if not exists public.roles_avant_bloc_82 (
  user_id uuid primary key,
  username text,
  role_avant text not null,
  role_apres text,
  migre_le timestamptz not null default now()
);

comment on table public.roles_avant_bloc_82 is
  'Les rôles tels qu''ils étaient avant le retrait de « agent » (Pointeur).';

-- Qui a été quoi ne regarde que l'administrateur : c'est une pièce du
-- journal, pas une donnée de travail.
alter table public.roles_avant_bloc_82 enable row level security;

drop policy if exists roles_avant_bloc_82_select on public.roles_avant_bloc_82;
create policy roles_avant_bloc_82_select on public.roles_avant_bloc_82
  for select to authenticated
  using (coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'));

insert into public.roles_avant_bloc_82 (user_id, username, role_avant)
select p.user_id, p.username, p.role::text
  from public.profiles p
 where p.role::text = 'agent'
on conflict (user_id) do nothing;


-- ═══════════════ 3. LA MIGRATION DES DEUX COMPTES ═══════════════
--
-- « Pointeur » n'était pas un rôle à part : c'était le LIBELLÉ du rôle
-- « agent ». Les comptes qui le portent passent à l'utilisateur normal
-- — SAUF ceux qui, à l'évidence, étaient une tentative de créer un
-- superviseur avec la seule case qui s'offrait. Leur donner le Bureau
-- leur ouvrirait les employés, les sites et la validation du pointage :
-- plus que ce qu'on voulait leur donner. Le rôle superviseur est le
-- choix prudent des deux.

update public.profiles
   set role = 'superviseur'::public.user_role
 where role::text = 'agent'
   and (username ilike '%supervis%' or username ilike '%superv%');

update public.profiles
   set role = 'validator'::public.user_role
 where role::text = 'agent';

update public.roles_avant_bloc_82 b
   set role_apres = p.role::text
  from public.profiles p
 where p.user_id = b.user_id and b.role_apres is null;


-- ═══════════════ 4. LES FONCTIONS DE COMPTE LISENT LA LISTE ═══════════════
--
-- « agent » n'est plus accepté nulle part. La valeur reste dans
-- l'énumération — PostgreSQL ne sait pas l'en retirer sans recréer le
-- type, donc sans réécrire une colonne dont dépend toute la base —
-- mais plus aucun code ne l'accepte et plus aucun compte ne la porte.

create or replace function public.admin_creer_utilisateur(
  p_username text, p_password text, p_full_name text, p_role text)
returns text
language plpgsql
security definer
set search_path to 'public', 'auth', 'extensions'
as $function$
declare
  v_id uuid := gen_random_uuid();
  v_username text := lower(trim(p_username));
  v_login_id text := lower(trim(p_username)) || '@pointage.local';
begin
  perform public.exiger_role('admin');

  if v_username = '' or v_username !~ '^[a-z0-9._-]+$' then
    raise exception 'Nom d''utilisateur invalide (lettres, chiffres, . _ - ; sans espace)';
  end if;
  if length(p_password) < 6 then
    raise exception 'Le mot de passe doit contenir au moins 6 caractères';
  end if;

  -- LA LISTE VIENT DE LA BASE, et non plus d'une énumération recopiée.
  if not exists (select 1 from public.roles_attribuables() r where r.role = coalesce(p_role, '')) then
    raise exception 'Rôle invalide : « % ».', coalesce(p_role, '(vide)');
  end if;

  if p_role = 'owner' and public.role_reel()::text <> 'dev'
     and public.role_reel()::text <> 'owner' then
    raise exception 'Rôle invalide';
  end if;
  if p_role = 'dev' and public.role_reel()::text not in ('dev', 'owner') then
    raise exception 'Seul un développeur peut nommer un développeur.';
  end if;
  if exists (select 1 from public.profiles where username = v_username) then
    raise exception 'Ce nom d''utilisateur existe déjà';
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
    v_login_id, extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', v_username), now(), now(), '', '', '', ''
  );
  insert into auth.identities (
    id, user_id, provider_id, identity_data, provider,
    last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_login_id),
    'email', now(), now(), now()
  );

  insert into public.profiles (user_id, username, full_name, role, actif)
  values (v_id, v_username, nullif(trim(coalesce(p_full_name, '')), ''),
          p_role::public.user_role, true)
  on conflict (user_id) do update
    set username = excluded.username, full_name = excluded.full_name,
        role = excluded.role, actif = true;

  return v_id::text;
end;
$function$;

revoke all on function public.admin_creer_utilisateur(text, text, text, text) from public;
grant execute on function public.admin_creer_utilisateur(text, text, text, text) to authenticated;


create or replace function public.admin_modifier_utilisateur(
  p_user_id uuid, p_full_name text, p_role text, p_password text default null)
returns void
language plpgsql
security definer
set search_path to 'public', 'auth', 'extensions'
as $function$
begin
  perform public.exiger_role('admin');

  if not exists (select 1 from public.roles_attribuables() r where r.role = coalesce(p_role, '')) then
    raise exception 'Rôle invalide : « % ».', coalesce(p_role, '(vide)');
  end if;
  if p_role = 'owner' and public.role_reel()::text <> 'dev'
     and public.role_reel()::text <> 'owner' then
    raise exception 'Rôle invalide';
  end if;
  if p_role = 'dev' and public.role_reel()::text not in ('dev', 'owner') then
    raise exception 'Seul un développeur peut nommer un développeur.';
  end if;
  -- On ne se retire pas à soi-même les clés de la maison.
  if p_user_id = auth.uid() and p_role not in ('admin', 'dev', 'owner') then
    raise exception 'Vous ne pouvez pas retirer votre propre rôle d''administrateur';
  end if;

  update public.profiles
     set full_name = nullif(trim(p_full_name), ''), role = p_role::public.user_role
   where user_id = p_user_id;

  if p_password is not null and length(p_password) >= 6 then
    update auth.users
       set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
           updated_at = now()
     where id = p_user_id;
  end if;
end;
$function$;

revoke all on function public.admin_modifier_utilisateur(uuid, text, text, text) from public;
grant execute on function public.admin_modifier_utilisateur(uuid, text, text, text) to authenticated;


-- « admin_creer_utilisateur_avec_acces » appelle celle du dessus :
-- elle hérite du correctif, rien à y changer.


-- ═══════════════ 5. CE QUE LE BLOC A FAIT ═══════════════

select 'comptes migrés' as quoi,
       coalesce(string_agg(b.username || ' : ' || b.role_avant || ' → '
                           || coalesce(b.role_apres, '?'), ', '), 'aucun') as detail
  from public.roles_avant_bloc_82 b
union all
select 'reste-t-il un compte « agent » ?',
       coalesce((select string_agg(username, ', ') from public.profiles
                  where role::text = 'agent'), 'non, aucun')
union all
select 'rôles attribuables',
       (select string_agg(libelle, ', ' order by ordre) from public.roles_attribuables())
union all
select 'superviseur est-il donnable ?',
       case when exists (select 1 from public.roles_attribuables() where role = 'superviseur')
            then 'oui' else 'NON — le bloc a échoué' end;


-- ═══════════════ 6. LES SECTIONS SUIVENT LES MENUS ═══════════════
--
-- Une section du logiciel, c'est une ENTRÉE DE MENU qu'on ouvre ou
-- qu'on ferme à un compte. Trois entrées devenues trois fenêtres d'une
-- même section ne font plus qu'une permission : garder les anciennes
-- laisserait à l'administrateur des interrupteurs qui ne commandent
-- plus rien — exactement ce que ce bloc répare ailleurs.

insert into public.sections_logiciel (code, libelle, ordre) values
  ('gestion', 'Gestion', 13)
on conflict (code) do update set libelle = excluded.libelle, ordre = excluded.ordre;

update public.sections_logiciel
   set libelle = 'Espace superviseur', ordre = 14
 where code = 'espace_superviseur';

-- Les codes que plus aucune entrée de menu ne porte. Les comptes qui
-- les avaient dans leur liste gardent leurs autres sections : c'est un
-- retrait de ligne, pas une remise à zéro.
delete from public.permissions_sections
 where section in ('fiches_superviseurs', 'superviseurs', 'paiements', 'sortis');
delete from public.sections_logiciel
 where code in ('fiches_superviseurs', 'superviseurs', 'paiements', 'sortis');

select code, libelle, ordre from public.sections_logiciel order by ordre;
