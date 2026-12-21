-- ============================================================
-- 129 — La fiche légale de chaque société (BLOC 114)
-- À exécuter après 128_bulletin_depuis_fiche.sql
--
-- La raison sociale, le siège, le R.C., la patente, l'I.F., l'I.C.E.,
-- la C.N.S.S., le gérant… étaient écrits dans le code, pour quelques
-- sociétés seulement. Ils se saisissent désormais une fois, dans
-- Gestion → Entreprises → « Infos de la société », et chaque document
-- (Documents RH, démission, solde de tout compte) les reprend.
--
-- Purement additif : une colonne et une fonction. Rien de la paie ni
-- du pointage n'y touche.
-- ============================================================

alter table public.companies
  add column if not exists infos_legales jsonb not null default '{}'::jsonb;

comment on column public.companies.infos_legales is
  'Fiche légale marocaine de la société (raison sociale, siège, R.C., patente, '
  'I.F., I.C.E., C.N.S.S., gérant, contacts). Reprise par les documents.';

create or replace function public.admin_definir_infos_societe(
  p_company uuid,
  p_infos jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Les seules clés acceptées : rien d'autre n'entre dans la fiche.
  v_cles text[] := array[
    'raison_sociale', 'forme_juridique', 'capital',
    'siege', 'siege_ar', 'ville', 'ville_ar',
    'telephone', 'email',
    'rc', 'rc_tribunal', 'patente', 'identifiant_fiscal', 'ice', 'cnss',
    'gerant', 'gerant_qualite', 'gerant_cin'];
  v_propre jsonb := '{}'::jsonb;
  v_avant jsonb;
  v_details jsonb := '[]'::jsonb;
  v_nom text;
  v_auteur text;
  k text;
  v text;
begin
  perform public.exiger_role('admin');

  if p_infos is null or jsonb_typeof(p_infos) <> 'object' then
    raise exception 'Fiche invalide.';
  end if;

  foreach k in array v_cles loop
    v := btrim(regexp_replace(coalesce(p_infos ->> k, ''), '\s+', ' ', 'g'));
    if length(v) > 300 then
      raise exception 'Le champ « % » est trop long (300 caractères au plus).', k;
    end if;
    if v <> '' then
      v_propre := v_propre || jsonb_build_object(k, v);
    end if;
  end loop;

  -- L'I.C.E. marocain compte 15 chiffres.
  if v_propre ? 'ice' then
    v := regexp_replace(v_propre ->> 'ice', '\s', '', 'g');
    if v !~ '^[0-9]{15}$' then
      raise exception 'L''I.C.E. compte 15 chiffres (% reçus).', length(v);
    end if;
    v_propre := v_propre || jsonb_build_object('ice', v);
  end if;
  if v_propre ? 'email' and (v_propre ->> 'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Adresse e-mail invalide.';
  end if;

  select infos_legales, name into v_avant, v_nom
    from public.companies where id = p_company;
  if not found then
    raise exception 'Société introuvable.';
  end if;

  update public.companies set infos_legales = v_propre where id = p_company;

  foreach k in array v_cles loop
    if (v_avant -> k) is distinct from (v_propre -> k) then
      v_details := v_details || jsonb_build_array(jsonb_build_object(
        'champ', k, 'avant', v_avant -> k, 'apres', v_propre -> k));
    end if;
  end loop;

  if jsonb_array_length(v_details) > 0 then
    select coalesce(full_name, username) into v_auteur
      from public.profiles where user_id = auth.uid();
    insert into public.journal
      (user_id, auteur, action, objet, objet_id, company_id, resume, lien, details)
    values (auth.uid(), v_auteur, 'modification', 'companies', p_company, p_company,
            'a modifié les infos légales de ' || v_nom, 'entreprises', v_details);
  end if;

  return v_propre;
end;
$$;

revoke all on function public.admin_definir_infos_societe(uuid, jsonb) from public, anon;
grant execute on function public.admin_definir_infos_societe(uuid, jsonb) to authenticated;
