-- ============================================================
-- BLOC 93 — LES CONNEXIONS, LES POSTES, ET UNE RÈGLE DE VISIBILITÉ
-- À exécuter après le BLOC 92. Une instruction à la fois.
--
-- Rien n'enregistrait qui se connecte, ni d'où. On ne pouvait donc pas
-- répondre à « qui a ouvert ce compte hier soir ? », qui est la seule
-- question qu'on pose quand quelque chose cloche.
--
-- CE QU'ON GARDE, ET RIEN DE PLUS : le compte, le poste (un numéro
-- que l'application se donne au premier passage, plus un nom que
-- l'administrateur écrit), l'adresse I.P., le navigateur et le
-- système, et les heures. Pas d'empreinte de navigateur, pas de
-- relevé de ce qu'on fait : ce n'est pas une surveillance, c'est un
-- registre d'entrées.
-- ============================================================


-- ═══════════════ 1. LE POSTE EXISTE DÉJÀ ═══════════════
--
-- `postes_connexion` est là depuis le BLOC 65, et l'ouverture de
-- session l'alimente déjà : empreinte tirée au sort, nom, navigateur,
-- première et dernière fois, nombre de connexions. J'ai commencé par
-- en créer une seconde — c'était une faute : deux tables pour la même
-- idée divergent, et `exiger_poste()` lit celle-là.
--
-- Il n'y manquait que l'adresse I.P. et un registre des PASSAGES : la
-- table d'origine garde une ligne par poste, pas une par connexion, et
-- l'on ne pouvait donc pas dire « hier soir à 23 h ».

alter table public.postes_connexion
  add column if not exists derniere_ip text;

comment on column public.postes_connexion.derniere_ip is
  'La dernière adresse vue. Pas d''historique d''adresses : ce n''est pas une filature.';


create table if not exists public.connexions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  -- Le nom au moment de la connexion : un compte renommé plus tard ne
  -- doit pas effacer qui s'est connecté.
  username text,
  empreinte text,
  ip text,
  navigateur text,
  ouverte_le timestamptz not null default now(),
  derniere_activite timestamptz not null default now()
);

create index if not exists connexions_user_idx on public.connexions (user_id, ouverte_le desc);
create index if not exists connexions_poste_idx on public.connexions (empreinte, ouverte_le desc);

alter table public.connexions enable row level security;


-- ═══════════════ 2. LA RÈGLE DE VISIBILITÉ ═══════════════
--
-- « Masquer les connexions de X pour l'administrateur Y. »
--
-- UN REGISTRE QU'ON PEUT AVEUGLER EN SILENCE N'EN EST PLUS UN. La
-- règle existe donc, mais elle SE VOIT : tous les autres
-- administrateurs la lisent, et c'est à eux qu'elle est cachée — pas à
-- elle-même. Elle ne cache que des LIGNES DE CONNEXION ; elle ne
-- retire aucun droit, ne bloque aucune ouverture de session, et ne
-- change rien à ce que l'un ou l'autre peut faire.

create table if not exists public.connexions_masquees (
  id uuid primary key default gen_random_uuid(),
  -- Le compte dont les connexions sont masquées.
  masque_user uuid references public.profiles(user_id) on delete cascade,
  -- Ou le poste, quand c'est un poste qu'on veut taire.
  masque_poste text,   -- une empreinte de poste, le cas échéant
  -- Pour qui. Jamais « pour tout le monde » : cela se nommerait autrement.
  pour_user uuid not null references public.profiles(user_id) on delete cascade,
  motif text,
  cree_par uuid references public.profiles(user_id) on delete set null,
  cree_le timestamptz not null default now(),
  constraint masque_quelque_chose
    check (masque_user is not null or masque_poste is not null)
);

alter table public.connexions_masquees enable row level security;


/* Cette connexion doit-elle être cachée à CELUI QUI REGARDE ? */
create or replace function public.connexion_masquee(p_user uuid, p_poste text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.connexions_masquees m
     where m.pour_user = auth.uid()
       and (m.masque_user = p_user or (m.masque_poste is not null and m.masque_poste = p_poste))
  );
$$;

grant execute on function public.connexion_masquee(uuid, text) to authenticated;


-- La règle elle-même se lit par les administrateurs — SAUF par celui à
-- qui elle cache quelque chose : la lui montrer reviendrait à ne rien
-- cacher du tout.
drop policy if exists connexions_masquees_select on public.connexions_masquees;
create policy connexions_masquees_select on public.connexions_masquees
  for select to authenticated
  using (coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
         and pour_user <> auth.uid());


create or replace function public.masquer_connexions(
  p_masque_user uuid default null,
  p_masque_poste text default null,
  p_pour_user uuid default null,
  p_motif text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform public.exiger_role('admin');

  if p_pour_user is null then
    raise exception 'Dites à QUI cette connexion doit être cachée.';
  end if;
  if p_masque_user is null and p_masque_poste is null then
    raise exception 'Dites QUOI cacher : un compte ou un poste.';
  end if;
  -- On ne se cache pas des choses à soi-même : cela ne masquerait rien
  -- et rendrait la règle invisible à tous, elle comprise.
  if p_pour_user = auth.uid() then
    raise exception 'Une règle ne se pose pas sur soi-même.';
  end if;

  insert into public.connexions_masquees
    (masque_user, masque_poste, pour_user, motif, cree_par)
  values (p_masque_user, p_masque_poste, p_pour_user, nullif(trim(p_motif), ''), auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.masquer_connexions(uuid, text, uuid, text) from public;
grant execute on function public.masquer_connexions(uuid, text, uuid, text) to authenticated;


create or replace function public.retirer_masque_connexions(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');
  -- On ne retire pas une règle qui nous cache quelque chose : ce serait
  -- la contourner en un clic.
  if exists (select 1 from public.connexions_masquees
              where id = p_id and pour_user = auth.uid()) then
    raise exception 'Cette règle ne vous appartient pas.';
  end if;
  delete from public.connexions_masquees where id = p_id;
end;
$$;

revoke all on function public.retirer_masque_connexions(uuid) from public;
grant execute on function public.retirer_masque_connexions(uuid) to authenticated;


-- ═══════════════ 3. ENREGISTRER UNE CONNEXION ═══════════════
--
-- Appelée par l'application à l'ouverture de session. Elle ne refuse
-- JAMAIS : un registre qui empêche d'entrer n'est plus un registre,
-- c'est une serrure — et personne n'a demandé de serrure.

create or replace function public.enregistrer_connexion(
  p_poste text,
  p_nom_poste text default null,
  p_navigateur text default null,
  p_ip text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or coalesce(trim(p_poste), '') = '' then
    return;   -- rien à inscrire : on n'empêche rien pour autant
  end if;

  -- « annoncer_poste » tient déjà le poste à jour depuis le BLOC 66 :
  -- on la laisse faire son travail plutôt que d'écrire à côté d'elle.
  perform public.annoncer_poste(p_poste, p_navigateur);

  update public.postes_connexion
     set derniere_ip = coalesce(p_ip, derniere_ip),
         -- Le nom posé par un administrateur ne se fait pas écraser par
         -- ce que le navigateur raconte.
         nom = coalesce(nom, nullif(trim(p_nom_poste), ''))
   where user_id = v_user and empreinte = p_poste;

  insert into public.connexions (user_id, username, empreinte, ip, navigateur)
  values (v_user,
          (select username from public.profiles where user_id = v_user),
          p_poste, p_ip, p_navigateur);
end;
$$;

grant execute on function public.enregistrer_connexion(text, text, text, text) to authenticated;


create or replace function public.nommer_poste(p_poste text, p_nom text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');
  update public.postes_connexion set nom = nullif(trim(p_nom), '')
   where empreinte = p_poste;
end;
$$;

revoke all on function public.nommer_poste(text, text) from public;
grant execute on function public.nommer_poste(text, text) to authenticated;


-- ═══════════════ 4. CE QUE L'ÉCRAN LIT ═══════════════
--
-- LE MASQUAGE EST ICI, dans la base, et non dans l'écran : sans cela
-- il suffirait d'appeler la table en direct pour tout revoir.

create or replace function public.liste_connexions(p_jours integer default 30)
returns table (
  id bigint, user_id uuid, username text, nom_complet text,
  empreinte text, poste_nom text, ip text, navigateur text,
  ouverte_le timestamptz, derniere_activite timestamptz,
  plusieurs_postes boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with fenetre as (select now() - make_interval(days => greatest(coalesce(p_jours, 30), 1)) as depuis),
  comptage as (
    select c.user_id, count(distinct c.empreinte) as n
      from public.connexions c
     where c.ouverte_le >= (select depuis from fenetre) and c.empreinte is not null
     group by c.user_id
  )
  select c.id, c.user_id, c.username,
         coalesce(p.full_name, p.username),
         c.empreinte, po.nom, c.ip, c.navigateur,
         c.ouverte_le, c.derniere_activite,
         coalesce(cp.n, 0) > 1
    from public.connexions c
    left join public.profiles p on p.user_id = c.user_id
    left join public.postes_connexion po
           on po.empreinte = c.empreinte and po.user_id = c.user_id
    left join comptage cp on cp.user_id = c.user_id
   where c.ouverte_le >= (select depuis from fenetre)
     and coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
     -- LA RÈGLE DE VISIBILITÉ, appliquée au plus près de la donnée.
     and not public.connexion_masquee(c.user_id, c.empreinte)
   order by c.ouverte_le desc
   limit 500;
$$;

grant execute on function public.liste_connexions(integer) to authenticated;


/* Les comptes vus depuis plusieurs postes. Information, pas sanction :
   rien n'empêche personne d'entrer. */
create or replace function public.comptes_plusieurs_postes(p_jours integer default 30)
returns table (user_id uuid, nom_complet text, postes integer, detail text)
language sql
stable
security definer
set search_path = public
as $$
  -- `postes_connexion` tient déjà un poste par compte : on la lit,
  -- plutôt que de recompter des connexions qui disent la même chose.
  select pc.user_id,
         coalesce(p.full_name, p.username),
         count(*)::integer,
         string_agg(coalesce(pc.nom, left(pc.empreinte, 8)), ' · ' order by pc.derniere_fois desc)
    from public.postes_connexion pc
    left join public.profiles p on p.user_id = pc.user_id
   where pc.derniere_fois >= now() - make_interval(days => greatest(coalesce(p_jours, 30), 1))
     and coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
     and not public.connexion_masquee(pc.user_id, pc.empreinte)
   group by pc.user_id, p.full_name, p.username
  having count(*) > 1
   order by 3 desc;
$$;

grant execute on function public.comptes_plusieurs_postes(integer) to authenticated;


-- Les tables ne se lisent qu'à travers ces fonctions : une politique
-- ouverte laisserait contourner le masquage par un appel direct.
drop policy if exists connexions_select on public.connexions;


-- ═══════════════ 5. LA RÈGLE DEMANDÉE ═══════════════
--
-- Masquer les connexions d'Omar pour l'administratrice Sara. Posée
-- seulement si les deux comptes existent : sans cela le bloc échouerait
-- sur une base où ils portent d'autres noms.

do $bloc$
declare
  v_omar uuid;
  v_sara uuid;
begin
  select user_id into v_omar from public.profiles
   where lower(coalesce(full_name, username)) like '%omar%' order by username limit 1;
  select user_id into v_sara from public.profiles
   where lower(coalesce(full_name, username)) like '%sara%'
     and role::text in ('admin', 'owner', 'dev') order by username limit 1;

  if v_omar is null or v_sara is null then
    raise notice 'Règle non posée : Omar ou Sara introuvable. À poser depuis l''écran.';
    return;
  end if;
  if exists (select 1 from public.connexions_masquees
              where masque_user = v_omar and pour_user = v_sara) then
    return;
  end if;

  insert into public.connexions_masquees (masque_user, pour_user, motif)
  values (v_omar, v_sara, 'Demandé par la direction.');
end $bloc$;


select 'postes connus' as quoi, count(*)::text as combien from public.postes_connexion
union all
select 'connexions', count(*)::text from public.connexions
union all
select 'règles de masquage', count(*)::text from public.connexions_masquees;
