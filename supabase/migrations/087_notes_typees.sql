-- ============================================================
-- BLOC 71 — Les notes deviennent des lignes qui se lisent
-- À exécuter après le BLOC 70. Une instruction à la fois.
--
-- CE QU'ÉTAIT UNE NOTE : un titre et un paragraphe. « Remplacement
-- Hassan » — et il fallait l'ouvrir pour savoir qui remplaçait qui, et
-- où. Sur deux cents notes, personne ne les ouvre.
--
-- CE QU'ELLE DEVIENT : une ligne qui dit l'essentiel SANS QU'ON CLIQUE.
--
--   • un TYPE, parmi sept, celui du geste qu'on note :
--     remplacement, démission, sortie, réception du solde de compte
--     légalisé, nouvel agent ajouté, agent malade, agent en congé ;
--   • l'AGENT CONCERNÉ, par sa fiche — donc son nom et son site, à
--     jour, et non recopiés à la main dans un paragraphe ;
--   • QUI TIENT LE POSTE à sa place : un employé, ou un remplaçant.
--     Un poste vide est un poste perdu, et c'est la question qui suit
--     toujours un départ ou une maladie ;
--   • pour une démission, DEUX CASES : le solde de compte légalisé, et
--     la démission légalisée. L'administrateur voit d'un coup d'œil
--     lesquelles manquent — ce sont elles qui bloquent un dossier.
--
-- Le texte libre reste : c'est ce qu'on lit en dépliant la ligne.
--
-- RIEN NE SE PERD. Les notes déjà écrites gardent leur titre et leur
-- texte, sans type : elles s'affichent comme avant, en bas de liste.
-- Les permissions ne changent pas d'un pouce : chacun les siennes,
-- l'administrateur les voit toutes.
-- ============================================================

alter table public.notes
  add column if not exists type text,
  add column if not exists employee_id uuid
    references public.employees(id) on delete set null,
  add column if not exists remplacant_employee_id uuid
    references public.employees(id) on delete set null,
  add column if not exists remplacant_id uuid
    references public.remplacants(id) on delete set null,
  add column if not exists solde_legalise boolean not null default false,
  add column if not exists demission_legalisee boolean not null default false,
  add column if not exists date_effet date;

-- Le type est libre de rester vide : c'est le cas des notes d'avant.
alter table public.notes drop constraint if exists notes_type_valide;
alter table public.notes add constraint notes_type_valide
  check (type is null or type in (
    'remplacement', 'demission', 'sortie', 'solde_legalise',
    'nouvel_agent', 'malade', 'conge'));

-- UNE NOTE TYPÉE N'A PAS BESOIN DE PHRASE.
--
-- « Démission — Hassan, le 12, solde légalisé » dit déjà tout. La table
-- exigeait un texte non vide ; elle exige désormais l'un OU l'autre :
-- un type, ou du texte. Une note sans ni l'un ni l'autre ne dit rien,
-- et reste refusée.
alter table public.notes drop constraint if exists notes_texte_check;
alter table public.notes drop constraint if exists notes_dit_quelque_chose;
alter table public.notes add constraint notes_dit_quelque_chose
  check (type is not null or length(trim(texte)) > 0);

create index if not exists notes_type_idx on public.notes (type, cree_le desc);
create index if not exists notes_employe_idx on public.notes (employee_id, cree_le desc);

-- ── Écrire une note, typée ou non
--
-- Une seule fonction, et tous les paramètres facultatifs : une note de
-- texte libre s'écrit comme avant, une note typée ajoute ce qu'elle
-- sait. L'ancienne signature part, sans quoi tout appel serait ambigu.
drop function if exists public.enregistrer_note(uuid, text, text, uuid);

create or replace function public.enregistrer_note(
  p_id uuid,
  p_titre text,
  p_texte text,
  p_company uuid default null,
  p_type text default null,
  p_employee uuid default null,
  p_remplacant_employee uuid default null,
  p_remplacant uuid default null,
  p_solde_legalise boolean default false,
  p_demission_legalisee boolean default false,
  p_date_effet date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_texte text := trim(coalesce(p_texte, ''));
begin
  -- Les deux gardes que le BLOC 65 posait sur l'ancienne version : la
  -- section confiée au compte, et le poste reconnu. Réécrire la fonction
  -- les aurait emportées.
  perform public.exiger_section('notes');
  perform public.exiger_poste();

  if auth.uid() is null then
    raise exception 'Connectez-vous pour écrire une note.';
  end if;

  -- UNE NOTE TYPÉE N'A PAS BESOIN DE PHRASE. « Démission — Hassan, le
  -- 12 » dit déjà tout ; obliger à écrire un paragraphe en plus ferait
  -- écrire « démission » une seconde fois. Une note SANS type, elle,
  -- n'est que son texte : vide, elle ne dit rien.
  if v_texte = '' and p_type is null then
    raise exception 'Une note vide ne s''enregistre pas : choisissez un type, ou écrivez.';
  end if;

  -- Un agent nommé doit appartenir à la société de la note : sans quoi
  -- une note de Vigilma citerait un agent d'Eden Vert.
  if p_employee is not null and p_company is not null
     and not exists (select 1 from public.employees e
                      where e.id = p_employee and e.company_id = p_company) then
    raise exception 'Cet agent n''appartient pas à la société de la note.';
  end if;

  if p_id is null then
    insert into public.notes (
      auteur, company_id, titre, texte, type, employee_id,
      remplacant_employee_id, remplacant_id,
      solde_legalise, demission_legalisee, date_effet
    ) values (
      auth.uid(), p_company, nullif(trim(coalesce(p_titre, '')), ''), v_texte,
      p_type, p_employee, p_remplacant_employee, p_remplacant,
      coalesce(p_solde_legalise, false), coalesce(p_demission_legalisee, false),
      p_date_effet
    )
    returning id into v_id;
  else
    -- On ne corrige que les siennes, administrateur compris : une note
    -- porte un nom, et ce nom doit rester celui de qui l'a écrite.
    update public.notes
       set titre = nullif(trim(coalesce(p_titre, '')), ''),
           texte = v_texte,
           company_id = p_company,
           type = p_type,
           employee_id = p_employee,
           remplacant_employee_id = p_remplacant_employee,
           remplacant_id = p_remplacant,
           solde_legalise = coalesce(p_solde_legalise, false),
           demission_legalisee = coalesce(p_demission_legalisee, false),
           date_effet = p_date_effet,
           modifie_le = now()
     where id = p_id and auteur = auth.uid()
     returning id into v_id;
    if v_id is null then
      raise exception 'Cette note n''est pas la vôtre.';
    end if;
  end if;

  return v_id;
end;
$$;

revoke all on function public.enregistrer_note(
  uuid, text, text, uuid, text, uuid, uuid, uuid, boolean, boolean, date) from public;
grant execute on function public.enregistrer_note(
  uuid, text, text, uuid, text, uuid, uuid, uuid, boolean, boolean, date) to authenticated;

-- ── Lire les notes : avec de quoi remplir la ligne
--
-- Les noms viennent des fiches, à chaque lecture. Une annexe renommée,
-- un agent muté, et la note dit la vérité d'aujourd'hui sans qu'on l'ait
-- rouverte. Les recopier dans le texte aurait figé un état de 2025.
drop function if exists public.lire_notes(uuid, text);

create or replace function public.lire_notes(
  p_auteur uuid default null,
  p_recherche text default null,
  p_type text default null,
  p_company uuid default null
)
returns table (
  id uuid,
  auteur uuid,
  auteur_nom text,
  company_id uuid,
  societe text,
  titre text,
  texte text,
  cree_le timestamptz,
  modifie_le timestamptz,
  est_la_mienne boolean,
  type text,
  date_effet date,
  solde_legalise boolean,
  demission_legalisee boolean,
  employee_id uuid,
  agent_nom text,
  agent_site text,
  remplacant_nom text,
  remplacant_site text
)
language sql
stable
security definer
set search_path = public
as $$
  select n.id,
         n.auteur,
         coalesce(p.full_name, p.username),
         n.company_id,
         c.name,
         n.titre,
         n.texte,
         n.cree_le,
         n.modifie_le,
         n.auteur = auth.uid(),
         n.type,
         n.date_effet,
         n.solde_legalise,
         n.demission_legalisee,
         n.employee_id,
         ea.nom_prenom,
         sa.name,
         -- Celui qui tient le poste : un employé, ou un remplaçant.
         coalesce(er.nom_prenom, rr.nom_prenom),
         sr.name
    from public.notes n
    left join public.profiles p on p.user_id = n.auteur
    left join public.companies c on c.id = n.company_id
    left join public.employees ea on ea.id = n.employee_id
    left join public.sites sa on sa.id = ea.site_id
    left join public.employees er on er.id = n.remplacant_employee_id
    left join public.sites sr on sr.id = er.site_id
    left join public.remplacants rr on rr.id = n.remplacant_id
   where (
           n.auteur = auth.uid()
           or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev')
         )
     and (p_auteur is null or n.auteur = p_auteur)
     and (p_type is null or n.type = p_type)
     and (p_company is null or n.company_id = p_company)
     and (coalesce(trim(p_recherche), '') = ''
       or n.texte ilike '%' || trim(p_recherche) || '%'
       or coalesce(n.titre, '') ilike '%' || trim(p_recherche) || '%'
       or coalesce(ea.nom_prenom, '') ilike '%' || trim(p_recherche) || '%'
       or coalesce(er.nom_prenom, rr.nom_prenom, '') ilike '%' || trim(p_recherche) || '%')
   order by n.cree_le desc
   limit 500;
$$;

revoke all on function public.lire_notes(uuid, text, text, uuid) from public;
grant execute on function public.lire_notes(uuid, text, text, uuid) to authenticated;

-- ── La section « Documents RH », pour les permissions par compte
insert into public.sections_logiciel (code, libelle, ordre) values
  ('documents_rh', 'Documents RH', 10)
on conflict (code) do update set libelle = excluded.libelle, ordre = excluded.ordre;

-- Vérification : les colonnes, et les deux fonctions à leur nouvelle forme.
select 'colonnes' as quoi, count(*)::text as combien
  from information_schema.columns
 where table_schema = 'public' and table_name = 'notes'
   and column_name in ('type', 'employee_id', 'remplacant_employee_id',
                       'remplacant_id', 'solde_legalise', 'demission_legalisee',
                       'date_effet')
union all
select 'lire_notes', count(*)::text
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'lire_notes'
union all
select 'section documents_rh', count(*)::text
  from public.sections_logiciel where code = 'documents_rh';
