-- ============================================================
-- BLOC 79 — L'HEURE LIMITE, LA PORTE DE SECOURS, ET LA VUE D'ENSEMBLE
-- À exécuter après le BLOC 78. Une instruction à la fois.
--
-- Deux réglages et un tableau. Les deux réglages répondent à la même
-- question, celle qui décide si tout ce système tient ou non :
--
--   QUE FAIT-ON LE JOUR OÙ UN SUPERVISEUR NE SOUMET RIEN ?
--
-- Sans réponse, la paie du mois est fausse et personne ne s'en aperçoit
-- avant le 30. Avec l'heure limite, le bureau sait À PARTIR DE QUAND
-- s'inquiéter ; avec la porte de secours, il peut reprendre la main
-- sans attendre qu'on retrouve l'homme.
-- ============================================================


-- ═══════════════ 1. LES RÉGLAGES ═══════════════

create table if not exists public.superviseur_reglages (
  cle text primary key,
  valeur text not null,
  maj_par uuid references public.profiles(user_id) on delete set null,
  maj_le timestamptz not null default now()
);

alter table public.superviseur_reglages enable row level security;

drop policy if exists superviseur_reglages_select on public.superviseur_reglages;
create policy superviseur_reglages_select on public.superviseur_reglages
  for select to authenticated using (true);

/* Les réglages connus, avec leur défaut et ce qu'ils veulent dire.
   Comme pour les permissions : la liste vit dans la base, l'écran la
   lit, et l'on n'ajoute un réglage qu'ici. */
create or replace function public.superviseur_reglages_connus()
returns table (cle text, libelle text, aide text, defaut text, genre text)
language sql
immutable
as $$
  select * from (values
    ('heure_limite', 'Heure limite de soumission',
     'Passé cette heure, une fiche non soumise est signalée au bureau comme manquante.',
     '20:00', 'heure'),
    ('saisie_manuelle_si_absente', 'Reprendre la main si rien n''est soumis',
     'Passé l''heure limite, le bureau peut saisir lui-même sur un site autonome dont aucune fiche n''est arrivée. La paie n''attend pas qu''on retrouve le superviseur.',
     'non', 'oui_non')
  ) as t(cle, libelle, aide, defaut, genre);
$$;

grant execute on function public.superviseur_reglages_connus() to authenticated;


create or replace function public.superviseur_reglage(p_cle text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select r.valeur from public.superviseur_reglages r where r.cle = p_cle),
    (select c.defaut from public.superviseur_reglages_connus() c where c.cle = p_cle)
  );
$$;

grant execute on function public.superviseur_reglage(text) to authenticated;


create or replace function public.superviseur_reglages_tableau()
returns table (cle text, libelle text, aide text, defaut text, genre text,
               valeur text, maj_le timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.cle, c.libelle, c.aide, c.defaut, c.genre,
         coalesce(r.valeur, c.defaut), r.maj_le
    from public.superviseur_reglages_connus() c
    left join public.superviseur_reglages r on r.cle = c.cle
   order by c.cle;
$$;

grant execute on function public.superviseur_reglages_tableau() to authenticated;


create or replace function public.regler_superviseur(p_cle text, p_valeur text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_genre text;
begin
  perform public.exiger_role('admin');

  select genre into v_genre
    from public.superviseur_reglages_connus() where cle = p_cle;
  if v_genre is null then
    raise exception 'Réglage inconnu : « % ».', p_cle;
  end if;

  -- On vérifie la FORME ici, pas à l'écran : une heure fausse dans la
  -- base ferait taire l'alerte des fiches manquantes sans rien dire.
  if v_genre = 'heure' then
    begin
      perform p_valeur::time;
    exception when others then
      raise exception 'Donnez une heure, comme « 20:00 ».';
    end;
  elsif v_genre = 'oui_non' and p_valeur not in ('oui', 'non') then
    raise exception 'Répondez « oui » ou « non ».';
  end if;

  insert into public.superviseur_reglages (cle, valeur, maj_par, maj_le)
  values (p_cle, p_valeur, auth.uid(), now())
  on conflict (cle) do update
    set valeur = excluded.valeur, maj_par = excluded.maj_par, maj_le = excluded.maj_le;
end;
$$;

revoke all on function public.regler_superviseur(text, text) from public;
grant execute on function public.regler_superviseur(text, text) to authenticated;


/* L'heure limite est-elle passée pour ce jour-là ? Un jour révolu l'a
   toujours passée ; aujourd'hui, cela dépend de l'heure qu'il est à
   Casablanca — jamais de l'heure du téléphone. */
create or replace function public.heure_limite_passee(p_jour date)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_jour < public.jour_de_casablanca()
      or (p_jour = public.jour_de_casablanca()
          and (now() at time zone 'Africa/Casablanca')::time
              >= public.superviseur_reglage('heure_limite')::time);
$$;

grant execute on function public.heure_limite_passee(date) to authenticated;


-- ═══════════════ 2. LA PORTE DE SECOURS ═══════════════
--
-- Le BLOC 76 fermait la saisie du bureau sur un site autonome, sans
-- exception. C'était juste tant que le superviseur soumet ; le jour où
-- il ne soumet pas — téléphone cassé, homme malade, compte oublié — le
-- site devenait un trou noir : personne ne pouvait plus y pointer, et
-- la paie du mois sortait fausse.
--
-- La porte s'ouvre SEULEMENT si les trois conditions tiennent
-- ensemble : le réglage est sur « oui », l'heure limite est passée, et
-- RIEN n'est arrivé pour ce site ce jour-là. Dès qu'une fiche est
-- soumise, la porte se referme — on ne veut pas deux vérités pour une
-- même journée.

create or replace function public.refuser_saisie_site_autonome()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(public.current_user_role()::text, '');
  v_site uuid;
  v_superviseur uuid;
begin
  -- Seul le bureau est concerné.
  if v_role not in ('validator', 'rh', 'paie') then
    return new;
  end if;
  -- La vérification d'une fiche écrit légitimement : elle l'annonce.
  if coalesce(current_setting('app.verification_fiche', true), 'off') = 'on' then
    return new;
  end if;
  -- Et la pose automatique aussi.
  if coalesce(current_setting('app.pointage_auto', true), 'off') = 'on' then
    return new;
  end if;

  v_site := coalesce(new.site_id,
                     (select site_id from public.employees where id = new.employee_id));
  if v_site is null then
    return new;
  end if;

  v_superviseur := public.site_autonome(v_site, new.pointed_on);
  if v_superviseur is null then
    return new;
  end if;

  -- LA PORTE DE SECOURS.
  if public.superviseur_reglage('saisie_manuelle_si_absente') = 'oui'
     and public.heure_limite_passee(new.pointed_on)
     and not exists (
       select 1 from public.fiches_presence f
        where f.site_id = v_site and f.jour = new.pointed_on
          and f.statut in ('soumise', 'verifiee'))
  then
    return new;
  end if;

  raise exception
    'Ce site est tenu par un superviseur : passez par la vérification de sa fiche.';
end;
$$;


-- ═══════════════ 3. LES FICHES MANQUANTES, À L'HEURE ═══════════════
--
-- Un site sans fiche à neuf heures du matin n'est pas en retard : la
-- journée commence. Signaler tout le monde dès l'aube apprend au
-- bureau à ne plus regarder l'alerte — et le jour où elle compte, il
-- ne la voit pas. Elle ne parle donc qu'après l'heure limite.

-- Elle gagne une colonne : « create or replace » ne sait pas changer
-- le type de retour d'une fonction, il faut la déposer d'abord.
drop function if exists public.fiches_manquantes(uuid, date);

create or replace function public.fiches_manquantes(p_company uuid, p_jour date)
returns table (
  site_id uuid, site text, superviseur uuid, superviseur_nom text,
  agents integer, heure_limite_passee boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id,
         s.name,
         public.site_autonome(s.id, p_jour),
         coalesce(p.full_name, p.username, '—'),
         (select count(*)::integer from public.employees e
           where e.site_id = s.id and e.archive_le is null
             and (e.date_embauche is null or e.date_embauche <= p_jour)
             and (e.date_sortie is null or e.date_sortie >= p_jour)),
         public.heure_limite_passee(p_jour)
    from public.sites s
    left join public.profiles p on p.user_id = public.site_autonome(s.id, p_jour)
   where s.company_id = p_company
     and public.peut_voir_societe(s.company_id)
     and public.site_autonome(s.id, p_jour) is not null
     and public.heure_limite_passee(p_jour)
     and not exists (
       select 1 from public.fiches_presence f
        where f.site_id = s.id and f.jour = p_jour
          and f.statut in ('soumise', 'verifiee'))
   order by s.name;
$$;

grant execute on function public.fiches_manquantes(uuid, date) to authenticated;


-- ═══════════════ 4. LE TABLEAU DU JOUR ═══════════════
--
-- Une ligne par site autonome : où en est-on, à cette heure. C'est la
-- vue que l'administrateur ouvre le matin et regarde dix secondes.
-- Elle ne dit rien des sites traditionnels : ceux-là se lisent déjà
-- partout ailleurs, et les mêler brouillerait les deux.

create or replace function public.tableau_superviseurs(p_company uuid, p_jour date default null)
returns table (
  site_id uuid, site text, superviseur uuid, superviseur_nom text,
  statut text, agents integer, pointes integer,
  soumise_le timestamptz, verifiee_le timestamptz, en_retard boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with j as (select coalesce(p_jour, public.jour_de_casablanca()) as d)
  select s.id,
         s.name,
         public.site_autonome(s.id, j.d),
         coalesce(pr.full_name, pr.username, '—'),
         coalesce(f.statut, 'non_commencee'),
         (select count(*)::integer from public.employees e
           where e.site_id = s.id and e.archive_le is null
             and (e.date_embauche is null or e.date_embauche <= j.d)
             and (e.date_sortie is null or e.date_sortie >= j.d)),
         (select count(*)::integer from public.fiches_presence_lignes l
           where l.fiche_id = f.id and l.type_garde is not null),
         f.soumise_le,
         f.verifiee_le,
         -- EN RETARD : l'heure est passée et rien n'est arrivé.
         (public.heure_limite_passee(j.d)
          and coalesce(f.statut, 'non_commencee') not in ('soumise', 'verifiee'))
    from j, public.sites s
    left join public.profiles pr on pr.user_id = public.site_autonome(s.id, (select d from j))
    left join public.fiches_presence f
           on f.site_id = s.id and f.jour = (select d from j)
   where s.company_id = p_company
     and public.peut_voir_societe(s.company_id)
     and public.site_autonome(s.id, j.d) is not null
   order by
     (public.heure_limite_passee(j.d)
      and coalesce(f.statut, 'non_commencee') not in ('soumise', 'verifiee')) desc,
     s.name;
$$;

grant execute on function public.tableau_superviseurs(uuid, date) to authenticated;


-- ═══════════════ 5. SON HISTORIQUE, TRENTE JOURS ═══════════════
--
-- Ce qu'il a soumis, et ce qu'on en a fait. Trente jours : assez pour
-- retrouver une journée contestée, assez court pour que la liste
-- reste lisible sur un téléphone.

create or replace function public.mes_fiches(p_jours integer default 30)
returns table (
  fiche_id uuid, site_id uuid, site text, jour date, statut text,
  agents integer, pointes integer, motif_retour text,
  soumise_le timestamptz, verifiee_le timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select f.id, f.site_id, s.name, f.jour, f.statut,
         (select count(*)::integer from public.fiches_presence_lignes l
           where l.fiche_id = f.id),
         (select count(*)::integer from public.fiches_presence_lignes l
           where l.fiche_id = f.id and l.type_garde is not null),
         f.motif_retour, f.soumise_le, f.verifiee_le
    from public.fiches_presence f
    join public.sites s on s.id = f.site_id
   where f.jour >= public.jour_de_casablanca() - greatest(coalesce(p_jours, 30), 1)
     and (f.soumise_par = auth.uid()
          or public.superviseur_voit_site(f.site_id))
     and coalesce(public.current_user_role()::text, '') = 'superviseur'
   order by f.jour desc, s.name;
$$;

grant execute on function public.mes_fiches(integer) to authenticated;


-- ═══════════════ 6. LA SECTION DES RÉGLAGES ═══════════════
insert into public.sections_logiciel (code, libelle, ordre) values
  ('espace_superviseur', 'Espace superviseur', 15)
on conflict (code) do update set libelle = excluded.libelle, ordre = excluded.ordre;


-- Vérification.
select 'réglages connus' as quoi, count(*)::text as combien
  from public.superviseur_reglages_connus()
union all
select 'heure limite', public.superviseur_reglage('heure_limite')
union all
select 'porte de secours', public.superviseur_reglage('saisie_manuelle_si_absente')
union all
select 'heure limite passée (aujourd''hui)',
       public.heure_limite_passee(public.jour_de_casablanca())::text;
