-- ============================================================
-- BLOC 89 — RANGER LES DOCUMENTS RH
-- À exécuter après le BLOC 88. Une instruction à la fois.
--
-- Vingt-huit documents dans une seule liste, on ne trouve plus rien :
-- un avertissement, un engagement et un avis à l'inspection ne se
-- cherchent pas au même moment.
--
-- LES TEXTES RESTENT DANS LE LOGICIEL. Un papier signé au nom d'une
-- société ne doit pas pouvoir changer sans que personne ne le voie :
-- on les relit et on les déploie avec le reste. Ce qui descend en
-- base, c'est le RANGEMENT — le nom affiché, le dossier, l'ordre.
--
-- ET SEUL L'ADMINISTRATEUR RANGE. Les autres s'en servent.
-- ============================================================

create table if not exists public.documents_rh_rangement (
  cle text primary key,
  -- Nuls = on garde ce que le logiciel propose.
  libelle text,
  dossier text,
  ordre integer,
  masque boolean not null default false,
  maj_par uuid references public.profiles(user_id) on delete set null,
  maj_le timestamptz not null default now()
);

comment on table public.documents_rh_rangement is
  'Le rangement des documents RH : nom affiché, dossier, ordre. Les TEXTES restent dans le logiciel.';

alter table public.documents_rh_rangement enable row level security;

drop policy if exists documents_rh_rangement_select on public.documents_rh_rangement;
create policy documents_rh_rangement_select on public.documents_rh_rangement
  for select to authenticated using (true);


create or replace function public.documents_rh_rangement_liste()
returns table (cle text, libelle text, dossier text, ordre integer, masque boolean)
language sql
stable
security definer
set search_path = public
as $$
  select r.cle, r.libelle, r.dossier, r.ordre, r.masque
    from public.documents_rh_rangement r;
$$;

grant execute on function public.documents_rh_rangement_liste() to authenticated;


create or replace function public.ranger_document_rh(
  p_cle text,
  p_libelle text default null,
  p_dossier text default null,
  p_ordre integer default null,
  p_masque boolean default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');

  if coalesce(trim(p_cle), '') = '' then
    raise exception 'Quel document ?';
  end if;
  -- Un nom vide rendrait le document introuvable dans sa propre liste.
  if p_libelle is not null and trim(p_libelle) = '' then
    raise exception 'Le nom ne peut pas être vide.';
  end if;

  insert into public.documents_rh_rangement
    (cle, libelle, dossier, ordre, masque, maj_par, maj_le)
  values (p_cle, nullif(trim(p_libelle), ''), nullif(trim(p_dossier), ''),
          p_ordre, coalesce(p_masque, false), auth.uid(), now())
  on conflict (cle) do update set
    -- Nul = « ne touche pas à celui-ci » : on règle un seul réglage à
    -- la fois sans effacer les autres par mégarde.
    libelle = coalesce(nullif(trim(excluded.libelle), ''), documents_rh_rangement.libelle),
    dossier = coalesce(nullif(trim(excluded.dossier), ''), documents_rh_rangement.dossier),
    ordre   = coalesce(excluded.ordre, documents_rh_rangement.ordre),
    masque  = coalesce(p_masque, documents_rh_rangement.masque),
    maj_par = auth.uid(), maj_le = now();
end;
$$;

revoke all on function public.ranger_document_rh(text, text, text, integer, boolean) from public;
grant execute on function public.ranger_document_rh(text, text, text, integer, boolean) to authenticated;


/* Remettre un document tel que le logiciel le propose. */
create or replace function public.reinitialiser_document_rh(p_cle text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('admin');
  delete from public.documents_rh_rangement where cle = p_cle;
end;
$$;

revoke all on function public.reinitialiser_document_rh(text) from public;
grant execute on function public.reinitialiser_document_rh(text) to authenticated;


/* Les dossiers existants, pour la liste déroulante. */
create or replace function public.dossiers_documents_rh()
returns table (dossier text, combien integer)
language sql
stable
security definer
set search_path = public
as $$
  select r.dossier, count(*)::integer
    from public.documents_rh_rangement r
   where r.dossier is not null
   group by r.dossier
   order by r.dossier;
$$;

grant execute on function public.dossiers_documents_rh() to authenticated;


select count(*)::text || ' document(s) rangé(s) à la main'
  from public.documents_rh_rangement;
