-- ============================================================
-- BLOC 95 — LES DOCUMENTS IMPORTÉS
-- À exécuter après le BLOC 94. Une instruction à la fois.
--
-- Jusqu'ici, un document RH se programmait : on recevait un modèle
-- Word, on le recopiait dans le logiciel, on le déployait. Il fallait
-- attendre. Désormais le bureau importe son .docx lui-même, le
-- logiciel y repère les trous, et le document est prêt.
--
-- ILS NE VIVENT PAS AU MÊME ENDROIT QUE LES AUTRES, ET C'EST VOULU.
-- Les vingt-huit documents d'origine sont dans le code : un papierdkne 
-- signé au nom d'une société ne doit pas pouvoir changer sans que
-- personne ne le voie. Un document importé, lui, se modifie depuis
-- l'écran — c'est tout son intérêt, et c'est aussi son risque.
--
-- D'OÙ TROIS GARDES :
--   1. Il est marqué comme importé, partout, sans qu'on puisse
--      l'ôter : on doit voir d'un coup d'œil ce qui a été relu par
--      quelqu'un et ce qui vient d'un fichier déposé ce matin.
--   2. Chaque version est gardée. On ne réécrit jamais par-dessus :
--      on empile. Un texte signé la semaine dernière doit pouvoir se
--      relire tel qu'il était.
--   3. Tout passe au journal : qui a importé, qui a modifié, quand.
--
-- QUI IMPORTE : le bureau (rh, admin, dev). Pas les superviseurs.
-- ============================================================

create table if not exists public.documents_importes (
  id uuid primary key default gen_random_uuid(),
  -- La société à qui il appartient. Nul = commun à tout le groupe.
  company_id uuid references public.companies(id) on delete cascade,
  libelle text not null,
  a_quoi text not null default '',
  dossier text not null default 'Importés',
  langue text not null default 'fr' check (langue in ('fr', 'ar')),
  -- Le modèle complet, au format que l'écran sait déjà rendre.
  modele jsonb not null,
  -- Le nom du fichier d'origine : on doit pouvoir remonter à la source.
  fichier_origine text,
  actif boolean not null default true,
  cree_par uuid references public.profiles(user_id) on delete set null,
  cree_le timestamptz not null default now(),
  maj_par uuid references public.profiles(user_id) on delete set null,
  maj_le timestamptz not null default now()
);

comment on table public.documents_importes is
  'Les documents déposés depuis l''écran. Ils se modifient sans déploiement, donc ils sont marqués et versionnés.';

create index if not exists documents_importes_societe
  on public.documents_importes (company_id, actif);


-- ── L'HISTORIQUE ────────────────────────────────────────────────────
-- On n'écrase jamais : on empile. Un document signé la semaine
-- dernière doit pouvoir se relire tel qu'il était ce jour-là.
create table if not exists public.documents_importes_versions (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.documents_importes(id) on delete cascade,
  version integer not null,
  modele jsonb not null,
  libelle text not null,
  fait_par uuid references public.profiles(user_id) on delete set null,
  fait_le timestamptz not null default now(),
  unique (document_id, version)
);

comment on table public.documents_importes_versions is
  'Chaque état par lequel un document importé est passé. On n''écrase jamais.';

alter table public.documents_importes enable row level security;
alter table public.documents_importes_versions enable row level security;


-- ── QUI VOIT QUOI ───────────────────────────────────────────────────
drop policy if exists documents_importes_select on public.documents_importes;
create policy documents_importes_select on public.documents_importes
  for select to authenticated
  using (company_id is null or public.peut_voir_societe(company_id));

drop policy if exists documents_importes_versions_select
  on public.documents_importes_versions;
create policy documents_importes_versions_select
  on public.documents_importes_versions
  for select to authenticated
  using (exists (
    select 1 from public.documents_importes d
    where d.id = document_id
      and (d.company_id is null or public.peut_voir_societe(d.company_id))
  ));


-- ── IMPORTER ────────────────────────────────────────────────────────
create or replace function public.importer_document(
  p_libelle   text,
  p_modele    jsonb,
  p_a_quoi    text default '',
  p_dossier   text default 'Importés',
  p_langue    text default 'fr',
  p_societe   uuid default null,
  p_fichier   text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_titre text;
begin
  perform public.exiger_role('rh', 'admin', 'dev');

  if coalesce(trim(p_libelle), '') = '' then
    raise exception 'Donnez un nom au document.';
  end if;

  -- UN MODÈLE VIDE N'EST PAS UN DOCUMENT. Sans ce contrôle, un
  -- fichier illisible entrerait quand même et l'on s'en apercevrait
  -- le jour où quelqu'un l'imprime devant un agent.
  if p_modele is null or jsonb_typeof(p_modele -> 'blocs') is distinct from 'array'
     or jsonb_array_length(p_modele -> 'blocs') = 0 then
    raise exception 'Ce document est vide : rien n''a pu être lu du fichier.';
  end if;

  v_titre := coalesce(p_modele ->> 'titre', '');
  if coalesce(trim(v_titre), '') = '' then
    raise exception 'Ce document n''a pas de titre.';
  end if;

  if p_societe is not null and not public.peut_voir_societe(p_societe) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  insert into public.documents_importes
    (company_id, libelle, a_quoi, dossier, langue, modele, fichier_origine,
     cree_par, maj_par)
  values
    (p_societe, trim(p_libelle), coalesce(p_a_quoi, ''),
     coalesce(nullif(trim(p_dossier), ''), 'Importés'),
     case when p_langue = 'ar' then 'ar' else 'fr' end,
     p_modele, p_fichier, auth.uid(), auth.uid())
  returning id into v_id;

  insert into public.documents_importes_versions
    (document_id, version, modele, libelle, fait_par)
  values (v_id, 1, p_modele, trim(p_libelle), auth.uid());

  insert into public.journal (user_id, auteur, action, objet, objet_id,
                              company_id, resume, lien)
  select auth.uid(), p.full_name, 'import', 'document', v_id, p_societe,
         'Document importé : ' || trim(p_libelle)
           || coalesce(' (' || p_fichier || ')', ''),
         'documents'
  from public.profiles p where p.user_id = auth.uid();

  return v_id;
end;
$$;


-- ── MODIFIER ────────────────────────────────────────────────────────
-- On n'écrase pas : on empile une version de plus.
create or replace function public.modifier_document_importe(
  p_id      uuid,
  p_modele  jsonb,
  p_libelle text default null,
  p_a_quoi  text default null,
  p_dossier text default null
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_version integer;
  v_societe uuid;
  v_libelle text;
begin
  perform public.exiger_role('rh', 'admin', 'dev');

  select company_id, libelle into v_societe, v_libelle
  from public.documents_importes where id = p_id;
  if not found then
    raise exception 'Document introuvable.';
  end if;
  if v_societe is not null and not public.peut_voir_societe(v_societe) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  if p_modele is null or jsonb_typeof(p_modele -> 'blocs') is distinct from 'array'
     or jsonb_array_length(p_modele -> 'blocs') = 0 then
    raise exception 'Ce document est vide : rien n''a pu être lu du fichier.';
  end if;

  select coalesce(max(version), 0) + 1 into v_version
  from public.documents_importes_versions where document_id = p_id;

  update public.documents_importes set
    modele  = p_modele,
    libelle = coalesce(nullif(trim(p_libelle), ''), libelle),
    a_quoi  = coalesce(p_a_quoi, a_quoi),
    dossier = coalesce(nullif(trim(p_dossier), ''), dossier),
    maj_par = auth.uid(),
    maj_le  = now()
  where id = p_id;

  insert into public.documents_importes_versions
    (document_id, version, modele, libelle, fait_par)
  select p_id, v_version, p_modele, libelle, auth.uid()
  from public.documents_importes where id = p_id;

  insert into public.journal (user_id, auteur, action, objet, objet_id,
                              company_id, resume, lien)
  select auth.uid(), p.full_name, 'modification', 'document', p_id, v_societe,
         'Document importé modifié : ' || v_libelle || ' (version ' || v_version || ')',
         'documents'
  from public.profiles p where p.user_id = auth.uid();

  return v_version;
end;
$$;


-- ── RETIRER ─────────────────────────────────────────────────────────
-- On ne supprime pas : on désactive. Les versions restent, et un
-- document retiré par erreur se retrouve.
create or replace function public.retirer_document_importe(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_societe uuid;
  v_libelle text;
begin
  perform public.exiger_role('rh', 'admin', 'dev');

  select company_id, libelle into v_societe, v_libelle
  from public.documents_importes where id = p_id;
  if not found then
    raise exception 'Document introuvable.';
  end if;
  if v_societe is not null and not public.peut_voir_societe(v_societe) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  update public.documents_importes
  set actif = false, maj_par = auth.uid(), maj_le = now()
  where id = p_id;

  insert into public.journal (user_id, auteur, action, objet, objet_id,
                              company_id, resume, lien)
  select auth.uid(), p.full_name, 'retrait', 'document', p_id, v_societe,
         'Document importé retiré : ' || v_libelle, 'documents'
  from public.profiles p where p.user_id = auth.uid();
end;
$$;


-- ── LIRE ────────────────────────────────────────────────────────────
create or replace function public.documents_importes_liste(p_societe uuid default null)
returns table (
  id uuid, company_id uuid, libelle text, a_quoi text, dossier text,
  langue text, modele jsonb, fichier_origine text,
  versions integer, maj_le timestamptz, maj_par_nom text
)
language sql
security definer
set search_path = public
as $$
  select d.id, d.company_id, d.libelle, d.a_quoi, d.dossier, d.langue,
         d.modele, d.fichier_origine,
         (select count(*)::integer from public.documents_importes_versions v
          where v.document_id = d.id),
         d.maj_le, p.full_name
  from public.documents_importes d
  left join public.profiles p on p.user_id = d.maj_par
  where d.actif
    and (d.company_id is null or public.peut_voir_societe(d.company_id))
    and (p_societe is null or d.company_id is null or d.company_id = p_societe)
  order by d.dossier, d.libelle;
$$;


create or replace function public.document_importe_versions(p_id uuid)
returns table (version integer, libelle text, fait_le timestamptz,
               fait_par_nom text, modele jsonb)
language sql
security definer
set search_path = public
as $$
  select v.version, v.libelle, v.fait_le, p.full_name, v.modele
  from public.documents_importes_versions v
  left join public.profiles p on p.user_id = v.fait_par
  join public.documents_importes d on d.id = v.document_id
  where v.document_id = p_id
    and (d.company_id is null or public.peut_voir_societe(d.company_id))
  order by v.version desc;
$$;


grant execute on function public.importer_document(text, jsonb, text, text, text, uuid, text) to authenticated;
grant execute on function public.modifier_document_importe(uuid, jsonb, text, text, text) to authenticated;
grant execute on function public.retirer_document_importe(uuid) to authenticated;
grant execute on function public.documents_importes_liste(uuid) to authenticated;
grant execute on function public.document_importe_versions(uuid) to authenticated;
