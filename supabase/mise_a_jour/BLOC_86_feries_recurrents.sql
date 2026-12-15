-- ============================================================
-- BLOC 86 — LES JOURS FÉRIÉS, TOUS LES ANS, SANS RIEN CHANGER
-- À exécuter après le BLOC 85. Une instruction à la fois.
--
-- CE QUI EXISTAIT DÉJÀ, ET POURQUOI JE N'Y TOUCHE PAS. La table
-- `jours_feries` sert à POSER un férié dans le pointage : elle écrit
-- la lettre « F », et la paie la compte. C'est un geste, daté, décidé.
--
-- Ce qui est demandé ici est l'inverse : un CALENDRIER. Les fêtes
-- reviennei nt chaque année, ne marquent rien, ne changent ni le
-- pointage ni la paie — elles se voient, et c'est tout : la case est
-- cerclée d'une couleur, et le nom apparaît au survol.
--
-- Mêler les deux aurait fait écrire « F » à 1er Moharram sur toute la
-- société. Ce sont donc deux tables, et deux idées.
-- ============================================================


-- ═══════════════ 1. LA RÈGLE, QUI NE CHANGE PAS ═══════════════

create table if not exists public.feries_recurrents (
  code text primary key,
  nom text not null,
  -- « gregorien » : même date chaque année. « hijri » : calculée.
  calendrier text not null check (calendrier in ('gregorien', 'hijri')),
  mois integer not null check (mois between 1 and 12),
  jour integer not null check (jour between 1 and 30),
  duree integer not null default 1 check (duree between 1 and 5),
  ordre integer not null default 0
);

comment on table public.feries_recurrents is
  'Le CALENDRIER des fêtes. Ne pose rien dans le pointage : sert à les montrer.';

alter table public.feries_recurrents enable row level security;
drop policy if exists feries_recurrents_select on public.feries_recurrents;
create policy feries_recurrents_select on public.feries_recurrents
  for select to authenticated using (true);

insert into public.feries_recurrents (code, nom, calendrier, mois, jour, duree, ordre) values
  ('nouvel_an',      'Nouvel an',                        'gregorien',  1,  1, 1,  1),
  ('manifeste',      'Manifeste de l''Indépendance',     'gregorien',  1, 11, 1,  2),
  ('amazigh',        'Nouvel an Amazigh',                'gregorien',  1, 14, 1,  3),
  ('travail',        'Fête du travail',                  'gregorien',  5,  1, 1,  4),
  ('trone',          'Fête du trône',                    'gregorien',  7, 30, 1,  5),
  ('oued_eddahab',   'Allégeance Oued Eddahab',          'gregorien',  8, 14, 1,  6),
  ('revolution',     'Révolution du Roi et du Peuple',   'gregorien',  8, 20, 1,  7),
  ('jeunesse',       'Fête de la jeunesse',              'gregorien',  8, 21, 1,  8),
  ('marche_verte',   'La marche verte',                  'gregorien', 11,  6, 1,  9),
  ('independance',   'Fête de l''Indépendance',          'gregorien', 11, 18, 1, 10),
  ('moharram',       '1er Moharram',                     'hijri',      1,  1, 1, 11),
  ('mawlid',         'Aïd Al Mawlid',                    'hijri',      3, 12, 2, 12),
  ('aid_fitr',       'Aïd Al Fitr',                      'hijri',     10,  1, 2, 13),
  ('aid_adha',       'Aïd Al Adha',                      'hijri',     12, 10, 2, 14)
on conflict (code) do update set
  nom = excluded.nom, calendrier = excluded.calendrier,
  mois = excluded.mois, jour = excluded.jour,
  duree = excluded.duree, ordre = excluded.ordre;


-- ═══════════════ 2. L'AJUSTEMENT D'UNE ANNÉE ═══════════════
--
-- Une fête hijri se calcule, mais sa vraie date dépend de
-- l'observation de la lune : elle tombe souvent un jour avant ou après
-- le calcul. On corrige donc UNE ANNÉE sans toucher à la règle.

create table if not exists public.feries_ajustements (
  code text not null references public.feries_recurrents(code) on delete cascade,
  annee integer not null check (annee between 2020 and 2100),
  date_debut date not null,
  motif text,
  regle_par uuid references public.profiles(user_id) on delete set null,
  regle_le timestamptz not null default now(),
  primary key (code, annee)
);

alter table public.feries_ajustements enable row level security;
drop policy if exists feries_ajustements_select on public.feries_ajustements;
create policy feries_ajustements_select on public.feries_ajustements
  for select to authenticated using (true);


-- ═══════════════ 3. DU CALENDRIER HIJRI AU NÔTRE ═══════════════
--
-- La conversion tabulaire, celle des almanachs : elle donne la date à
-- un jour près, ce qui suffit pour cercler une case — et c'est
-- justement pourquoi l'ajustement existe au-dessus.

create or replace function public.hijri_vers_date(p_annee integer, p_mois integer, p_jour integer)
returns date
language sql
immutable
as $$
  -- Jour julien de la date hijri, puis retour au calendrier grégorien.
  -- 2451545 est le jour julien du 1er janvier 2000.
  select (date '2000-01-01' + (
    floor((11 * p_annee + 3) / 30.0)::int
    + 354 * p_annee
    + 30 * p_mois
    - floor((p_mois - 1) / 2.0)::int
    + p_jour + 1948440 - 385
    - 2451545))::date;
$$;

grant execute on function public.hijri_vers_date(integer, integer, integer) to authenticated;


/* Les fêtes d'une année grégorienne, dates comprises.
   Une fête hijri peut tomber deux fois dans la même année civile
   (l'année lunaire est plus courte) : on balaie donc trois années
   hijri autour et l'on garde ce qui tombe dans l'année demandée. */
create or replace function public.feries_de_annee(p_annee integer)
returns table (code text, nom text, jour date, calendrier text, ajuste boolean)
language sql
stable
security definer
set search_path = public
as $$
  with regles as (select * from public.feries_recurrents),
  base as (
    -- Les fêtes à date fixe.
    select r.code, r.nom, make_date(p_annee, r.mois, r.jour) as debut,
           r.duree, r.calendrier
      from regles r where r.calendrier = 'gregorien'
    union all
    -- Les fêtes lunaires, sur trois années hijri possibles.
    select r.code, r.nom,
           public.hijri_vers_date(h.a, r.mois, r.jour), r.duree, r.calendrier
      from regles r
      cross join generate_series(
        (((p_annee - 622) * 33 / 32) - 1), (((p_annee - 622) * 33 / 32) + 1)) as h(a)
     where r.calendrier = 'hijri'
  ),
  avec_ajustement as (
    select b.code, b.nom, coalesce(aj.date_debut, b.debut) as debut,
           b.duree, b.calendrier, (aj.code is not null) as ajuste
      from base b
      left join public.feries_ajustements aj
             on aj.code = b.code and aj.annee = p_annee
  )
  select a.code, a.nom, (a.debut + g.i)::date, a.calendrier, a.ajuste
    from avec_ajustement a
    cross join generate_series(0, a.duree - 1) as g(i)
   where extract(year from (a.debut + g.i)) = p_annee
   order by 3;
$$;

grant execute on function public.feries_de_annee(integer) to authenticated;


/* Ce que l'écran demande : les fêtes d'un mois, à cercler. */
create or replace function public.feries_du_mois(p_annee integer, p_mois integer)
returns table (jour date, nom text, calendrier text, ajuste boolean)
language sql
stable
security definer
set search_path = public
as $$
  select f.jour, string_agg(f.nom, ' · ' order by f.nom),
         min(f.calendrier), bool_or(f.ajuste)
    from public.feries_de_annee(p_annee) f
   where extract(month from f.jour) = p_mois
   group by f.jour
   order by f.jour;
$$;

grant execute on function public.feries_du_mois(integer, integer) to authenticated;


create or replace function public.ajuster_ferie(
  p_code text, p_annee integer, p_date date, p_motif text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');

  if not exists (select 1 from public.feries_recurrents where code = p_code) then
    raise exception 'Fête inconnue : « % ».', p_code;
  end if;
  if p_date is null then
    delete from public.feries_ajustements where code = p_code and annee = p_annee;
    return;
  end if;
  if extract(year from p_date)::int <> p_annee then
    raise exception 'La date doit tomber dans l''année %.', p_annee;
  end if;

  insert into public.feries_ajustements (code, annee, date_debut, motif, regle_par)
  values (p_code, p_annee, p_date, nullif(trim(p_motif), ''), auth.uid())
  on conflict (code, annee) do update
    set date_debut = excluded.date_debut, motif = excluded.motif,
        regle_par = excluded.regle_par, regle_le = now();
end;
$$;

revoke all on function public.ajuster_ferie(text, integer, date, text) from public;
grant execute on function public.ajuster_ferie(text, integer, date, text) to authenticated;


-- Vérification : les quatorze fêtes, et ce que donne l'année prochaine.
select 'fêtes au calendrier' as quoi, count(*)::text as combien
  from public.feries_recurrents
union all
select 'jours fériés en ' || (extract(year from current_date)::int + 1),
       count(*)::text from public.feries_de_annee(extract(year from current_date)::int + 1);

select jour, nom, calendrier from public.feries_de_annee(extract(year from current_date)::int + 1);
