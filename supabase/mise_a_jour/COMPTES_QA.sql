-- ============================================================
-- DEUX COMPTES POUR LA RECETTE (QA)
-- À lancer dans l'éditeur SQL de Supabase. Une instruction à la fois.
--
-- POURQUOI DEUX. La recette se fait des deux côtés : ce que
-- l'administrateur voit, et ce qu'un compte ordinaire voit. Un seul
-- compte tout-puissant ne dirait rien des écrans tels que le bureau les
-- rencontre — c'est justement là que se cachent les boutons grisés et
-- les refus mal formulés.
--
--   • « qa.dev »    — rôle « dev » : tout,i didn Journal compris.
--   • « qa.bureau » — rôle « validator » : le bureau ordinaire.
--
-- ⚠ LE MOT DE PASSE N'EST PAS ÉCRIT ICI, ET NE DOIT PAS L'ÊTRE.
--    Ce dépôt est public. Remplacez « REMPLACEZ-MOI » ci-dessous par ce
--    que vous voulez (six caractères au moins), lancez, et ne
--    réenregistrez pas le fichier avec votre mot de passe dedans.
--
-- ⚠ CE SONT DES COMPTES SUR LA BASE DE PRODUCTION. Ils voient les
--    vraies données. Le dernier paragraphe du fichier les supprime :
--    lancez-le dès que la recette est finie.
-- ============================================================

do $qa$
declare
  -- ▼▼▼ LA SEULE LIGNE À CHANGER ▼▼▼
  v_mot_de_passe text := 'REMPLACEZ-MOI';
  -- ▲▲▲ LA SEULE LIGNE À CHANGER ▲▲▲

  v_comptes text[][] := array[
    ['qa.dev', 'Recette — développeur', 'dev'],
    ['qa.bureau', 'Recette — bureau', 'validator']
  ];
  v_i integer;
  v_id uuid;
  v_username text;
  v_login text;
begin
  if v_mot_de_passe = 'REMPLACEZ-MOI' or length(v_mot_de_passe) < 6 then
    raise exception
      'Choisissez d''abord un mot de passe (six caractères au moins) à la place de REMPLACEZ-MOI.';
  end if;

  for v_i in 1 .. array_length(v_comptes, 1) loop
    v_username := v_comptes[v_i][1];
    v_login := v_username || '@pointage.local';

    -- Relancer le script ne crée pas de doublon : il remet seulement le
    -- mot de passe du compte existant.
    select user_id into v_id from public.profiles where username = v_username;

    if v_id is not null then
      update auth.users
         set encrypted_password = extensions.crypt(v_mot_de_passe,
                                                   extensions.gen_salt('bf')),
             updated_at = now()
       where id = v_id;
      raise notice 'Compte % : mot de passe remis.', v_username;
      continue;
    end if;

    v_id := gen_random_uuid();

    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
      v_login, extensions.crypt(v_mot_de_passe, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('username', v_username), now(), now(),
      '', '', '', ''
    );

    insert into auth.identities (
      id, user_id, provider_id, identity_data, provider,
      last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), v_id, v_id::text,
      jsonb_build_object('sub', v_id::text, 'email', v_login, 'email_verified', true),
      'email', now(), now(), now()
    );

    insert into public.profiles (user_id, username, full_name, role)
    values (v_id, v_username, v_comptes[v_i][2], v_comptes[v_i][3]::public.user_role);

    raise notice 'Compte % créé.', v_username;
  end loop;
end $qa$;

-- Vérification : les deux comptes, et leur rôle.
select p.username, p.full_name, p.role, u.email, u.created_at
  from public.profiles p
  join auth.users u on u.id = p.user_id
 where p.username in ('qa.dev', 'qa.bureau')
 order by p.username;


-- ============================================================
-- APRÈS LA RECETTE : ON SUPPRIME LES DEUX COMPTES
--
-- ⚠ SUPPRIMER LE COMPTE SUPPRIME SES NOTES. « notes.auteur » est en
--   « on delete cascade » : les notes écrites pendant la recette
--   partiront avec le compte. Les automatisations, les coches de
--   paiement et les pointages, eux, restent — ils ne gardent qu'un
--   « posé par » qui passe à vide.
--
--   Si une note écrite en recette doit survivre, réécrivez-la depuis
--   votre vrai compte avant de lancer la suppression.
--
-- Sélectionnez les trois lignes ci-dessous et lancez-les.
-- ============================================================
-- delete from auth.users
--  where id in (select user_id from public.profiles
--                where username in ('qa.dev', 'qa.bureau'));
