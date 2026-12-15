-- ============================================================
-- BLOC 87 — « PARAMÈTRES PROGRAMME »
-- À exécuter après le BLOC 86. Une instruction à la fois.
--
-- Les réglages qui regardent le LOGICIEL et non la paie : la clé de
-- la carte, et l'exigence de remplir toute la fiche d'un agent.
--
-- Ils vivent en base et non dans le code : une clé d'API qu'on écrit
-- dans un fichier finit sur un dépôt public, et un réglage qu'il faut
-- redéployer pour changer n'est pas un réglage.
-- ============================================================

create table if not exists public.parametres_programme (
  cle text primary key,
  valeur text,
  maj_par uuid references public.profiles(user_id) on delete set null,
  maj_le timestamptz not null default now()
);

alter table public.parametres_programme enable row level security;

/* LA CLÉ DE LA CARTE NE SE LIT PAS PAR TOUT LE MONDE. Les autres
   réglages, si : ils commandent l'affichage. */
drop policy if exists parametres_programme_select on public.parametres_programme;
create policy parametres_programme_select on public.parametres_programme
  for select to authenticated
  using (cle <> 'cle_google_maps'
         or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'));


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
     '', 'texte', true)
  ) as t(cle, libelle, aide, defaut, genre, secret);
$$;

grant execute on function public.parametres_programme_connus() to authenticated;


create or replace function public.parametre_programme(p_cle text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select pp.valeur from public.parametres_programme pp where pp.cle = p_cle),
    (select c.defaut from public.parametres_programme_connus() c where c.cle = p_cle));
$$;

grant execute on function public.parametre_programme(text) to authenticated;


create or replace function public.parametres_programme_tableau()
returns table (cle text, libelle text, aide text, genre text, secret boolean,
               valeur text, renseigne boolean, maj_le timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.cle, c.libelle, c.aide, c.genre, c.secret,
         -- Un secret ne se renvoie pas à l'écran : on dit seulement
         -- s'il est posé. Le relire sert à le voler, pas à le régler.
         case when c.secret then null else coalesce(pp.valeur, c.defaut) end,
         coalesce(nullif(pp.valeur, ''), nullif(c.defaut, '')) is not null,
         pp.maj_le
    from public.parametres_programme_connus() c
    left join public.parametres_programme pp on pp.cle = c.cle
   order by c.cle;
$$;

grant execute on function public.parametres_programme_tableau() to authenticated;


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

  insert into public.parametres_programme (cle, valeur, maj_par, maj_le)
  values (p_cle, p_valeur, auth.uid(), now())
  on conflict (cle) do update
    set valeur = excluded.valeur, maj_par = excluded.maj_par, maj_le = excluded.maj_le;
end;
$$;

revoke all on function public.regler_programme(text, text) from public;
grant execute on function public.regler_programme(text, text) to authenticated;


-- ═══════ LA FICHE COMPLÈTE NE VAUT QUE POUR LES NOUVEAUX ═══════
--
-- Un agent entré il y a trois ans sans numéro de C.N.S.S. ne doit pas
-- voir sa fiche refusée parce qu'on a serré la règle aujourd'hui. On
-- marque donc la date à laquelle l'exigence commence, et seuls les
-- agents créés APRÈS y sont soumis.

alter table public.employees
  add column if not exists fiche_complete_exigee boolean not null default false;

comment on column public.employees.fiche_complete_exigee is
  'Posé à la création si le réglage était actif. Les anciens restent à false.';


create or replace function public.champs_obligatoires_actifs()
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select public.parametre_programme('champs_obligatoires') = 'oui'; $$;

grant execute on function public.champs_obligatoires_actifs() to authenticated;


select cle, libelle, genre from public.parametres_programme_connus();
