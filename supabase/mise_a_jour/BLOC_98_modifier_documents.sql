-- ============================================================
-- BLOC 98 — MODIFIER ET RETIRER UN DOCUMENT
-- À exécuter après le BLOC 97. Une instruction à la fois.
--
-- Les trente-sept documents d'origine vivent dans le code : on les a
-- relus, puis déployés. Mais une formule change, un article de loi
-- bouge, une tournure ne convient pas — et il fallait me le demander
-- et attendre un déploiement.
--
-- DÉSORMAIS LE BUREAU LES MODIFIE LUI-MÊME. Le texte d'origine ne
-- bouge pas d'un caractère : la version corrigée est écrite à côté,
-- en base, et vient le RECOUVRIR. On peut donc toujours revenir au
-- texte relu, et l'on voit d'un coup d'œil ce qui a été retouché.
--
-- ET RETIRER NE SUPPRIME RIEN. Un document d'origine se masque — il
-- sort des listes et se retrouve. Un document importé se désactive,
-- ses versions restent. Rien de ce qui a pu être imprimé au nom
-- d'une société ne disparaît jamais tout à fait.
-- ============================================================

alter table public.documents_importes
  add column if not exists remplace_cle text;

comment on column public.documents_importes.remplace_cle is
  'La clé du document d''origine que celui-ci recouvre. Nul = document importé de toutes pièces.';

create unique index if not exists documents_importes_remplace
  on public.documents_importes (remplace_cle, coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where remplace_cle is not null and actif;


-- ── ENREGISTRER LA VERSION MODIFIÉE D'UN DOCUMENT D'ORIGINE ─────────
create or replace function public.modifier_document_origine(
  p_cle     text,
  p_modele  jsonb,
  p_libelle text,
  p_a_quoi  text default '',
  p_dossier text default null,
  p_langue  text default 'fr',
  p_societe uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_version integer;
begin
  perform public.exiger_role('rh', 'admin', 'dev');

  if coalesce(trim(p_cle), '') = '' then
    raise exception 'Quel document ?';
  end if;
  if p_modele is null or jsonb_typeof(p_modele -> 'blocs') is distinct from 'array' then
    raise exception 'Ce document est vide : rien n''a pu être lu.';
  end if;
  if coalesce(trim(p_modele ->> 'titre'), '') = '' then
    raise exception 'Ce document n''a pas de titre.';
  end if;
  if p_societe is not null and not public.peut_voir_societe(p_societe) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;

  select id into v_id from public.documents_importes
   where remplace_cle = p_cle and actif
     and coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid)
         = coalesce(p_societe, '00000000-0000-0000-0000-000000000000'::uuid);

  if v_id is null then
    insert into public.documents_importes
      (company_id, libelle, a_quoi, dossier, langue, modele, remplace_cle,
       fichier_origine, cree_par, maj_par)
    values (p_societe, trim(p_libelle), coalesce(p_a_quoi, ''),
            coalesce(nullif(trim(p_dossier), ''), 'Modifiés'),
            case when p_langue = 'ar' then 'ar' else 'fr' end,
            p_modele, p_cle, 'modèle d''origine : ' || p_cle,
            auth.uid(), auth.uid())
    returning id into v_id;
    v_version := 1;
  else
    select coalesce(max(version), 0) + 1 into v_version
      from public.documents_importes_versions where document_id = v_id;
    update public.documents_importes set
      modele = p_modele,
      libelle = coalesce(nullif(trim(p_libelle), ''), libelle),
      a_quoi = coalesce(p_a_quoi, a_quoi),
      langue = case when p_langue = 'ar' then 'ar' else 'fr' end,
      maj_par = auth.uid(), maj_le = now()
    where id = v_id;
  end if;

  -- ON N'ÉCRASE JAMAIS : on empile.
  insert into public.documents_importes_versions
    (document_id, version, modele, libelle, fait_par)
  values (v_id, v_version, p_modele, trim(p_libelle), auth.uid());

  insert into public.journal (user_id, auteur, action, objet, objet_id,
                              company_id, resume, lien)
  select auth.uid(), p.full_name, 'modification', 'document', v_id, p_societe,
         'Document d''origine modifié : ' || trim(p_libelle)
           || ' (version ' || v_version || ', recouvre « ' || p_cle || ' »)',
         'documents'
  from public.profiles p where p.user_id = auth.uid();

  return v_id;
end;
$$;

grant execute on function public.modifier_document_origine(text, jsonb, text, text, text, text, uuid) to authenticated;


-- ── REVENIR AU TEXTE D'ORIGINE ──────────────────────────────────────
/* ON DOIT POUVOIR DÉFAIRE. Sans cela, une mauvaise retouche
   remplacerait pour toujours un texte qui avait été relu, et
   personne n'oserait plus toucher à rien. */
create or replace function public.retablir_document_origine(
  p_cle text, p_societe uuid default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform public.exiger_role('rh', 'admin', 'dev');

  select id into v_id from public.documents_importes
   where remplace_cle = p_cle and actif
     and coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid)
         = coalesce(p_societe, '00000000-0000-0000-0000-000000000000'::uuid);
  if v_id is null then
    raise exception 'Ce document n''a pas été modifié : il est déjà d''origine.';
  end if;

  update public.documents_importes
     set actif = false, maj_par = auth.uid(), maj_le = now()
   where id = v_id;

  insert into public.journal (user_id, auteur, action, objet, objet_id,
                              company_id, resume, lien)
  select auth.uid(), p.full_name, 'retrait', 'document', v_id, p_societe,
         'Retour au texte d''origine : « ' || p_cle || ' »', 'documents'
  from public.profiles p where p.user_id = auth.uid();
end;
$$;

grant execute on function public.retablir_document_origine(text, uuid) to authenticated;


-- ── LA LISTE DIT CE QU'ELLE RECOUVRE ────────────────────────────────
/* ON RETIRE D'ABORD L'ANCIENNE : elle rendait une colonne de moins,
   et Postgres refuse de changer le type de retour d'une fonction
   existante. Sans ce « drop », le bloc s'arrête ici. */
drop function if exists public.documents_importes_liste(uuid);

create or replace function public.documents_importes_liste(p_societe uuid default null)
returns table (
  id uuid, company_id uuid, libelle text, a_quoi text, dossier text,
  langue text, modele jsonb, fichier_origine text,
  versions integer, maj_le timestamptz, maj_par_nom text, remplace_cle text
)
language sql
security definer
set search_path = public
as $$
  select d.id, d.company_id, d.libelle, d.a_quoi, d.dossier, d.langue,
         d.modele, d.fichier_origine,
         (select count(*)::integer from public.documents_importes_versions v
          where v.document_id = d.id),
         d.maj_le, p.full_name, d.remplace_cle
  from public.documents_importes d
  left join public.profiles p on p.user_id = d.maj_par
  where d.actif
    and (d.company_id is null or public.peut_voir_societe(d.company_id))
    and (p_societe is null or d.company_id is null or d.company_id = p_societe)
  order by d.dossier, d.libelle;
$$;

grant execute on function public.documents_importes_liste(uuid) to authenticated;
