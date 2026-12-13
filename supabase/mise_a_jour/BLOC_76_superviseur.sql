-- ============================================================
-- BLOC 76 — L'Espace Superviseur : le rôle, les affectations,
--           les permissions et les fiches de présence
-- À exécuter après le BLOC 75. Une instruction à la fois.
--
-- ─────────────────────────────────────────────────────────────
-- CE QUE C'EST
--
-- Aujourd'hui le superviseur écrit sur une feuille de papier, la
-- feuille arrive au bureau, et quelqu'un la retape. Deux jours, deux
-- mains, et toutes les erreurs de recopie.
--
-- Demain il saisit depuis son téléphone, sur ses sites à lui, et le
-- bureau VÉRIFIE au lieu de retaper.
--
-- ─────────────────────────────────────────────────────────────
-- LA RÈGLE QUI COMMANDE TOUT LE RESTE
--
-- **Tant qu'aucun compte ne porte le rôle « superviseur », et tant
-- qu'aucun site ne lui est affecté, RIEN NE CHANGE.** Pas une entrée de
-- menu, pas un écran, pas un refus nouveau. Les sites non affectés
-- restent traditionnels : le Pointeur saisit comme hier, depuis la
-- feuille de papier.
--
-- Le mode d'un site ne se range donc pas dans une colonne : il se
-- DÉDUIT des affectations, jour par jour. C'est ce qui permet à un site
-- de basculer en cours de mois sans toucher aux jours d'avant — la
-- question se pose pour chaque journée, et la réponse d'hier ne change
-- pas.
--
-- ─────────────────────────────────────────────────────────────
-- CE QUE LA FICHE DEVIENT, UNE FOIS VÉRIFIÉE
--
-- Des cases de pointage ORDINAIRES, dans la table `pointages`, avec
-- `origine = 'manuel'`. Donc : la paie, les bulletins, les états, la
-- fiche de contrôle, les exports — rien n'a besoin d'être touché. Une
-- fiche vérifiée deux fois met à jour ses cases, elle n'en crée pas de
-- secondes.
-- ============================================================

-- ════════════════════════ 1. LE RÔLE ════════════════════════

alter type public.user_role add value if not exists 'superviseur';

-- ════════════════ 2. À QUI, ET SUR QUOI ════════════════
--
-- Deux affectations, et de l'HISTOIRE dans les deux : on garde les
-- dates, parce que le mode d'un site se lit à une date donnée. Effacer
-- une affectation réécrirait le passé.

create table if not exists public.superviseur_societes (
  id uuid primary key default gen_random_uuid(),
  superviseur uuid not null references public.profiles(user_id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  depuis date not null default (now() at time zone 'Africa/Casablanca')::date,
  jusqu_au date,
  affecte_par uuid references public.profiles(user_id) on delete set null,
  affecte_le timestamptz not null default now()
);

create unique index if not exists superviseur_societe_vivante
  on public.superviseur_societes (superviseur, company_id) where jusqu_au is null;

create table if not exists public.superviseur_sites (
  id uuid primary key default gen_random_uuid(),
  superviseur uuid not null references public.profiles(user_id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  /* L'un des deux est renseigné, jamais les deux :
       site_principal_id → tout le site, annexes présentes ET futures ;
       site_id           → cette annexe-là, et elle seule. */
  site_principal_id uuid references public.sites_principaux(id) on delete cascade,
  site_id uuid references public.sites(id) on delete cascade,
  depuis date not null default (now() at time zone 'Africa/Casablanca')::date,
  jusqu_au date,
  affecte_par uuid references public.profiles(user_id) on delete set null,
  affecte_le timestamptz not null default now(),
  constraint superviseur_site_ou_principal
    check ((site_principal_id is null) <> (site_id is null))
);

create index if not exists superviseur_sites_vivants
  on public.superviseur_sites (superviseur, company_id) where jusqu_au is null;
create index if not exists superviseur_sites_par_lieu
  on public.superviseur_sites (site_id, site_principal_id) where jusqu_au is null;

-- ════════════ 3. LES PERMISSIONS, EN DEUX ÉTAGES ════════════
--
-- Un défaut qui vaut pour TOUS les superviseurs, et une exception par
-- superviseur. L'exception l'emporte quand elle existe ; sinon le
-- défaut ; sinon ce que dit la table ci-dessous.

create table if not exists public.superviseur_permissions (
  id uuid primary key default gen_random_uuid(),
  /* Nul = le défaut global. Renseigné = l'exception de ce compte. */
  superviseur uuid references public.profiles(user_id) on delete cascade,
  permission text not null,
  valeur boolean not null,
  maj_par uuid references public.profiles(user_id) on delete set null,
  maj_le timestamptz not null default now()
);

create unique index if not exists superviseur_permission_unique
  on public.superviseur_permissions (coalesce(superviseur, '00000000-0000-0000-0000-000000000000'::uuid), permission);

/* Les treize permissions, et ce qu'elles valent quand personne n'a rien
   réglé. « Tout marquer présent » est fermée par défaut : c'est le
   geste qui permet de signer un mois sans regarder. */
create or replace function public.superviseur_permissions_connues()
returns table (permission text, libelle text, defaut boolean)
language sql
immutable
as $$
  select * from (values
    ('saisir_presence',     'Saisir la présence',                         true),
    ('remarque',            'Ajouter une remarque après la saisie',       true),
    ('planifier',           'Planifier les jours de travail',             true),
    ('proposer_salaire',    'Proposer un salaire',                        true),
    ('ajouter_remplacant',  'Ajouter un remplaçant',                      true),
    ('supprimer_remplacant','Supprimer un remplaçant',                    false),
    ('remplacer_repos',     'Remplacer un agent permanent en jour de repos', true),
    ('demander_sortie',     'Demander la sortie d''un agent',             true),
    ('tout_present',        '« Tout marquer présent »',                   false),
    ('soumettre',           'Soumettre la fiche',                         true),
    ('notes',               'Accéder à ses notes',                        true),
    ('historique',          'Consulter l''historique (30 jours)',         true),
    ('voir_agents',         'Voir les informations des agents de ses sites', true)
  ) as t(permission, libelle, defaut);
$$;

grant execute on function public.superviseur_permissions_connues() to authenticated;

-- ════════════════ 4. LES FICHES DE PRÉSENCE ════════════════
--
-- Une fiche par annexe et par jour. Elle vit à part de `pointages` tant
-- qu'elle n'est pas vérifiée : c'est un brouillon, et un brouillon ne
-- doit pas compter dans la paie.

create table if not exists public.fiches_presence (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  site_id uuid not null references public.sites(id) on delete cascade,
  jour date not null,
  statut text not null default 'brouillon'
    check (statut in ('brouillon', 'soumise', 'verifiee', 'retournee')),
  verrouillee boolean not null default false,
  soumise_par uuid references public.profiles(user_id) on delete set null,
  soumise_le timestamptz,
  verifiee_par uuid references public.profiles(user_id) on delete set null,
  verifiee_le timestamptz,
  motif_retour text,
  /* Contre les écritures simultanées : le téléphone et le bureau
     peuvent toucher la même fiche à la même seconde. */
  version integer not null default 1,
  creee_le timestamptz not null default now()
);

create unique index if not exists fiche_une_par_jour_et_annexe
  on public.fiches_presence (company_id, site_id, jour);
create index if not exists fiches_a_verifier
  on public.fiches_presence (company_id, statut, jour desc);

create table if not exists public.fiches_presence_lignes (
  id uuid primary key default gen_random_uuid(),
  fiche_id uuid not null references public.fiches_presence(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete cascade,
  remplacant_id uuid references public.remplacants(id) on delete cascade,
  /* La lettre de garde, celles qui existent déjà. Nulle = pas encore
     pointé, et ce n'est pas une absence. */
  type_garde text,
  remarque text,
  /* Qui tient le poste à sa place, le cas échéant. */
  remplace_par_employee uuid references public.employees(id) on delete set null,
  remplace_par_remplacant uuid references public.remplacants(id) on delete set null,
  saisie_par uuid references public.profiles(user_id) on delete set null,
  saisie_le timestamptz not null default now(),
  /* Ce que le superviseur avait écrit, quand le bureau a corrigé. */
  type_garde_origine text,
  corrigee_par uuid references public.profiles(user_id) on delete set null,
  corrigee_le timestamptz,
  motif_correction text,
  constraint ligne_agent_ou_remplacant
    check ((employee_id is null) <> (remplacant_id is null))
);

create unique index if not exists ligne_un_agent_par_fiche
  on public.fiches_presence_lignes (fiche_id, employee_id) where employee_id is not null;
create unique index if not exists ligne_un_remplacant_par_fiche
  on public.fiches_presence_lignes (fiche_id, remplacant_id) where remplacant_id is not null;

-- Les trois demandes qui attendent un administrateur
create table if not exists public.jours_planifies (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete cascade,
  remplacant_id uuid references public.remplacants(id) on delete cascade,
  site_id uuid not null references public.sites(id) on delete cascade,
  jour date not null,
  genre text not null default 'travail' check (genre in ('travail', 'repos', 'remplacement')),
  planifie_par uuid references public.profiles(user_id) on delete set null,
  planifie_le timestamptz not null default now()
);

create unique index if not exists jour_planifie_unique
  on public.jours_planifies (
    site_id, jour,
    coalesce(employee_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(remplacant_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table if not exists public.propositions_salaire (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete cascade,
  remplacant_id uuid references public.remplacants(id) on delete cascade,
  site_id uuid references public.sites(id) on delete set null,
  du date,
  au date,
  montant numeric(10, 2) not null check (montant >= 0),
  motif text,
  statut text not null default 'en_attente'
    check (statut in ('en_attente', 'approuvee', 'refusee')),
  propose_par uuid references public.profiles(user_id) on delete set null,
  propose_le timestamptz not null default now(),
  decide_par uuid references public.profiles(user_id) on delete set null,
  decide_le timestamptz,
  motif_decision text
);

create table if not exists public.demandes_sortie (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  date_sortie date not null,
  motif text,
  /* LE REMPLAÇANT EST OBLIGATOIRE : un poste vide est un poste perdu,
     et c'est précisément la question qui suit tout départ. */
  remplacant_employee uuid references public.employees(id) on delete set null,
  remplacant_id uuid references public.remplacants(id) on delete set null,
  statut text not null default 'en_attente'
    check (statut in ('en_attente', 'confirmee', 'refusee')),
  demande_par uuid references public.profiles(user_id) on delete set null,
  demande_le timestamptz not null default now(),
  decide_par uuid references public.profiles(user_id) on delete set null,
  decide_le timestamptz,
  motif_decision text,
  constraint sortie_avec_remplacant
    check (remplacant_employee is not null or remplacant_id is not null)
);

create index if not exists demandes_sortie_en_attente
  on public.demandes_sortie (company_id, statut, demande_le desc);

-- ═══════════ 5. LE MODE D'UN SITE, DÉDUIT À UNE DATE ═══════════
--
-- Pas de colonne « mode » : la question se pose pour un site ET un
-- jour, et la réponse d'hier ne doit pas changer parce qu'on affecte le
-- site aujourd'hui.
create or replace function public.site_autonome(p_site uuid, p_jour date default null)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  -- Rend le superviseur responsable ce jour-là, ou NULL : le site est
  -- alors traditionnel, et le Pointeur y saisit comme hier.
  select ss.superviseur
    from public.superviseur_sites ss
    join public.sites s on s.id = p_site
   where (ss.site_id = s.id or ss.site_principal_id = s.site_principal_id)
     and ss.depuis <= coalesce(p_jour, (now() at time zone 'Africa/Casablanca')::date)
     and (ss.jusqu_au is null
          or ss.jusqu_au >= coalesce(p_jour, (now() at time zone 'Africa/Casablanca')::date))
   -- L'annexe nommément affectée l'emporte sur le site entier.
   order by (ss.site_id is not null) desc, ss.depuis desc
   limit 1;
$$;

grant execute on function public.site_autonome(uuid, date) to authenticated;

-- ═══════════ 6. LA PERMISSION EFFECTIVE ═══════════
create or replace function public.superviseur_peut(
  p_permission text,
  p_superviseur uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  -- L'exception du compte d'abord, le défaut global ensuite, et à
  -- défaut ce que la table des permissions connues dit.
  select coalesce(
    (select valeur from public.superviseur_permissions
      where superviseur = coalesce(p_superviseur, auth.uid())
        and permission = p_permission),
    (select valeur from public.superviseur_permissions
      where superviseur is null and permission = p_permission),
    (select defaut from public.superviseur_permissions_connues()
      where permission = p_permission),
    false
  );
$$;

grant execute on function public.superviseur_peut(text, uuid) to authenticated;

/* Celle qui refuse, et qui dit pourquoi. */
create or replace function public.exiger_superviseur_peut(p_permission text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if coalesce(public.current_user_role()::text, '') <> 'superviseur' then
    return;   -- l'administrateur et le bureau ne sont pas concernés
  end if;
  if not public.superviseur_peut(p_permission) then
    raise exception 'Désactivé par l''administrateur.';
  end if;
end;
$$;

grant execute on function public.exiger_superviseur_peut(text) to authenticated;

-- ═══════════ 7. CE QUE LE SUPERVISEUR A LE DROIT DE VOIR ═══════════
create or replace function public.superviseur_voit_site(p_site uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.superviseur_sites ss
      join public.sites s on s.id = p_site
     where ss.superviseur = auth.uid()
       and (ss.site_id = s.id or ss.site_principal_id = s.site_principal_id)
       and ss.jusqu_au is null
  );
$$;

grant execute on function public.superviseur_voit_site(uuid) to authenticated;

/* Ses sites, dans une société. Rien tant qu'on ne lui a rien donné. */
create or replace function public.superviseur_mes_sites(p_company uuid default null)
returns table (
  site_id uuid,
  annexe text,
  site_principal text,
  company_id uuid,
  societe text,
  agents integer
)
language sql
stable
security definer
set search_path = public
as $$
  select distinct s.id, s.name, sp.name, s.company_id, c.name,
         (select count(*)::int from public.employees e
           where e.site_id = s.id and e.actif and e.archive_le is null)
    from public.superviseur_sites ss
    join public.sites s
      on (ss.site_id = s.id or ss.site_principal_id = s.site_principal_id)
    join public.companies c on c.id = s.company_id
    left join public.sites_principaux sp on sp.id = s.site_principal_id
   where ss.superviseur = auth.uid()
     and ss.jusqu_au is null
     and (p_company is null or s.company_id = p_company)
     -- La société doit elle aussi lui être confiée.
     and exists (select 1 from public.superviseur_societes sc
                  where sc.superviseur = auth.uid()
                    and sc.company_id = s.company_id and sc.jusqu_au is null)
   order by sp.name nulls first, s.name;
$$;

grant execute on function public.superviseur_mes_sites(uuid) to authenticated;

-- ═══════════ 8. LA FICHE DU JOUR ═══════════
--
-- Elle s'ouvre à la première saisie, pas avant : une fiche vide n'a
-- rien à dire, et le bureau n'a pas à voir trente brouillons jamais
-- commencés.
create or replace function public.ouvrir_fiche(p_site uuid, p_jour date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
  v_role text := coalesce(public.current_user_role()::text, '');
  v_id uuid;
begin
  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Site introuvable.';
  end if;

  -- L'AVENIR NE SE POINTE PAS. L'administrateur, lui, prépare ce qu'il
  -- décide : c'est lui qui en répond.
  if p_jour > v_today and v_role not in ('admin', 'owner', 'dev') then
    raise exception 'Le % n''est pas encore arrivé.', to_char(p_jour, 'DD/MM/YYYY');
  end if;

  -- Un mois clos ne s'écrit plus, par aucun chemin.
  if exists (select 1 from public.periodes_paie pp
              where pp.company_id = v_company
                and pp.annee = extract(year from p_jour)::int
                and pp.mois = extract(month from p_jour)::int
                and pp.statut <> 'ouvert') then
    raise exception 'Le mois de %/% est clôturé : demandez sa réouverture.',
      lpad(extract(month from p_jour)::text, 2, '0'), extract(year from p_jour);
  end if;

  if v_role = 'superviseur' then
    if public.site_autonome(p_site, p_jour) is distinct from auth.uid() then
      raise exception 'Ce site ne vous a pas été confié ce jour-là.';
    end if;
    perform public.exiger_superviseur_peut('saisir_presence');
  elsif v_role not in ('validator', 'rh', 'paie', 'admin', 'owner', 'dev') then
    raise exception 'Action réservée au bureau et aux superviseurs.';
  end if;

  select id into v_id from public.fiches_presence
   where company_id = v_company and site_id = p_site and jour = p_jour;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.fiches_presence (company_id, site_id, jour)
  values (v_company, p_site, p_jour)
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function public.ouvrir_fiche(uuid, date) to authenticated;

/* Poser une lettre sur une ligne de la fiche. */
create or replace function public.fiche_saisir(
  p_fiche uuid,
  p_employee uuid,
  p_remplacant uuid,
  p_type text,
  p_remarque text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_f record;
  v_role text := coalesce(public.current_user_role()::text, '');
begin
  select * into v_f from public.fiches_presence where id = p_fiche;
  if v_f.id is null then
    raise exception 'Fiche introuvable.';
  end if;
  if v_f.verrouillee then
    raise exception 'Cette fiche est verrouillée par l''administrateur.';
  end if;

  if v_role = 'superviseur' then
    perform public.exiger_superviseur_peut('saisir_presence');
    if public.site_autonome(v_f.site_id, v_f.jour) is distinct from auth.uid() then
      raise exception 'Ce site ne vous a pas été confié ce jour-là.';
    end if;
    -- UNE FICHE SOUMISE NE SE RETOUCHE PLUS. C'est ce qui donne un sens
    -- à la vérification : le bureau regarde quelque chose d'arrêté.
    if v_f.statut not in ('brouillon', 'retournee') then
      raise exception 'Fiche déjà soumise : demandez au bureau de vous la retourner.';
    end if;
  elsif v_role not in ('validator', 'rh', 'paie', 'admin', 'owner', 'dev') then
    raise exception 'Action réservée au bureau et aux superviseurs.';
  end if;

  if p_type is not null and p_type <> all (public.types_de_garde()) then
    raise exception 'La lettre « % » n''est pas un type de garde connu.', p_type;
  end if;

  -- Mettre à jour, sinon insérer. Les index d'unicité sont PARTIELS
  -- (l'un pour les agents, l'autre pour les remplaçants) : « on
  -- conflict » ne sait pas lequel viser selon la ligne, et se tromper
  -- créerait une seconde ligne pour le même agent.
  update public.fiches_presence_lignes
     set type_garde = p_type,
         remarque = coalesce(nullif(trim(coalesce(p_remarque, '')), ''), remarque),
         saisie_par = auth.uid(),
         saisie_le = now()
   where fiche_id = p_fiche
     and (employee_id is not distinct from p_employee)
     and (remplacant_id is not distinct from p_remplacant);

  if not found then
    insert into public.fiches_presence_lignes
      (fiche_id, employee_id, remplacant_id, type_garde, remarque, saisie_par)
    values (p_fiche, p_employee, p_remplacant, p_type,
            nullif(trim(coalesce(p_remarque, '')), ''), auth.uid());
  end if;

  -- Première saisie : la fiche passe de « non commencée » à brouillon,
  -- et une fiche retournée redevient brouillon le temps d'être refaite.
  update public.fiches_presence
     set statut = case when statut = 'retournee' then 'retournee' else 'brouillon' end,
         version = version + 1
   where id = p_fiche;
end;
$$;

grant execute on function public.fiche_saisir(uuid, uuid, uuid, text, text) to authenticated;

-- ═══════════ 9. SOUMETTRE, VÉRIFIER, RETOURNER ═══════════

create or replace function public.fiche_soumettre(p_fiche uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_f record;
  v_manquants integer;
begin
  perform public.exiger_superviseur_peut('soumettre');
  select * into v_f from public.fiches_presence where id = p_fiche;
  if v_f.id is null then raise exception 'Fiche introuvable.'; end if;
  if v_f.verrouillee then raise exception 'Cette fiche est verrouillée.'; end if;
  if v_f.statut not in ('brouillon', 'retournee') then
    raise exception 'Cette fiche est déjà soumise.';
  end if;

  -- ON NE SOUMET PAS UNE FICHE À MOITIÉ FAITE. Une case vide veut dire
  -- « pas encore pointé » : la laisser passerait pour une absence le
  -- jour où quelqu'un la relira.
  select count(*) into v_manquants from public.fiches_presence_lignes
   where fiche_id = p_fiche and type_garde is null;
  if v_manquants > 0 then
    raise exception '% agent(s) ne sont pas encore pointés.', v_manquants;
  end if;

  update public.fiches_presence
     set statut = 'soumise', soumise_par = auth.uid(), soumise_le = now(),
         motif_retour = null, version = version + 1
   where id = p_fiche;
end;
$$;

grant execute on function public.fiche_soumettre(uuid) to authenticated;

/* Corriger une ligne en vérifiant : on garde ce que le superviseur
   avait écrit, et le motif. Sans quoi la correction est une parole
   contre une autre. */
create or replace function public.fiche_corriger(
  p_ligne uuid,
  p_type text,
  p_motif text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ancien text;
begin
  perform public.exiger_role('validator', 'rh', 'paie', 'admin', 'owner', 'dev');
  if coalesce(trim(p_motif), '') = '' then
    raise exception 'Dites pourquoi vous corrigez : le superviseur doit pouvoir le lire.';
  end if;
  if p_type <> all (public.types_de_garde()) then
    raise exception 'La lettre « % » n''est pas un type de garde connu.', p_type;
  end if;

  select type_garde into v_ancien from public.fiches_presence_lignes where id = p_ligne;
  if v_ancien is null and not exists
     (select 1 from public.fiches_presence_lignes where id = p_ligne) then
    raise exception 'Ligne introuvable.';
  end if;

  update public.fiches_presence_lignes
     set type_garde_origine = coalesce(type_garde_origine, v_ancien),
         type_garde = p_type,
         corrigee_par = auth.uid(), corrigee_le = now(),
         motif_correction = trim(p_motif)
   where id = p_ligne;
end;
$$;

grant execute on function public.fiche_corriger(uuid, text, text) to authenticated;

create or replace function public.fiche_retourner(p_fiche uuid, p_motif text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exiger_role('validator', 'rh', 'paie', 'admin', 'owner', 'dev');
  if coalesce(trim(p_motif), '') = '' then
    raise exception 'Dites pourquoi vous la retournez : sans motif, elle reviendra pareille.';
  end if;
  update public.fiches_presence
     set statut = 'retournee', motif_retour = trim(p_motif), version = version + 1
   where id = p_fiche and statut = 'soumise';
  if not found then
    raise exception 'Seule une fiche soumise se retourne.';
  end if;
end;
$$;

grant execute on function public.fiche_retourner(uuid, text) to authenticated;

-- ═══════════ 10. LA VÉRIFICATION ÉCRIT LE POINTAGE ═══════════
--
-- C'EST LA CLÉ DE TOUT. Une fiche vérifiée ne crée pas un pointage
-- parallèle : elle écrit des cases ORDINAIRES dans `pointages`, avec
-- `origine = 'manuel'`. La paie, les bulletins, les états, la fiche de
-- contrôle et les exports continuent donc de marcher sans qu'une ligne
-- de leur code ait changé — ils ne savent même pas qu'un superviseur
-- existe.
--
-- Vérifier deux fois MET À JOUR les cases ; cela n'en crée pas de
-- secondes. Et comme elles sont manuelles, aucune automatisation ne
-- viendra les reprendre.
create or replace function public.fiche_verifier(p_fiche uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_f record;
  v_l record;
  v_n integer := 0;
  v_periode uuid;
begin
  perform public.exiger_role('validator', 'rh', 'paie', 'admin', 'owner', 'dev');

  select * into v_f from public.fiches_presence where id = p_fiche;
  if v_f.id is null then raise exception 'Fiche introuvable.'; end if;
  if v_f.statut not in ('soumise', 'verifiee') then
    raise exception 'Seule une fiche soumise se vérifie.';
  end if;
  if exists (select 1 from public.periodes_paie pp
              where pp.company_id = v_f.company_id
                and pp.annee = extract(year from v_f.jour)::int
                and pp.mois = extract(month from v_f.jour)::int
                and pp.statut <> 'ouvert') then
    raise exception 'Le mois de cette fiche est clôturé : rouvrez-le d''abord.';
  end if;

  -- Le drapeau : ce qui s'écrit sous lui vient d'une fiche vérifiée, et
  -- le déclencheur du point 11 laisse passer.
  perform set_config('app.verification_fiche', 'on', true);

  for v_l in
    select * from public.fiches_presence_lignes
     where fiche_id = p_fiche and employee_id is not null and type_garde is not null
  loop
    -- « marquer_present » fait déjà tout : les gardes, les règles du
    -- mois, le compteur de jours travaillés. On passe par elle plutôt
    -- que d'écrire la table à la main.
    perform public.marquer_present(v_l.employee_id, v_f.jour, v_l.type_garde);

    -- Le remplaçant du jour, s'il y en a un.
    if v_l.remplace_par_remplacant is not null then
      begin
        perform public.poser_remplacement(
          v_l.remplace_par_remplacant, v_l.employee_id, v_f.jour,
          'Fiche du superviseur');
      exception when others then
        raise notice 'Remplacement non posé pour % le % : %',
          v_l.employee_id, v_f.jour, sqlerrm;
      end;
    end if;
    v_n := v_n + 1;
  end loop;

  perform set_config('app.verification_fiche', 'off', true);

  update public.fiches_presence
     set statut = 'verifiee', verifiee_par = auth.uid(), verifiee_le = now(),
         version = version + 1
   where id = p_fiche;

  -- La paie du mois suit tout de suite : sans cela l'écran Paie
  -- montrerait encore le mois d'avant la vérification.
  select id into v_periode from public.periodes_paie
   where company_id = v_f.company_id
     and annee = extract(year from v_f.jour)::int
     and mois = extract(month from v_f.jour)::int
     and statut = 'ouvert';
  if v_periode is not null then
    begin
      perform public.generer_lignes_paie(v_periode);
    exception when others then
      raise notice 'Paie non refaite, à relancer depuis l''écran : %', sqlerrm;
    end;
  end if;

  return v_n;
end;
$$;

grant execute on function public.fiche_verifier(uuid) to authenticated;

-- ═══════════ 11. LE POINTEUR NE SAISIT PLUS UN SITE AUTONOME ═══════════
--
-- Sur un site confié à un superviseur, le bureau VÉRIFIE au lieu de
-- retaper : s'il saisissait aussi, on aurait deux vérités pour la même
-- journée.
--
-- UN DÉCLENCHEUR, ET NON UNE FONCTION RÉÉCRITE. « marquer_present » a
-- été complétée par plusieurs blocs successifs — la section, le poste,
-- les jours à venir de l'administrateur. La réécrire pour y glisser une
-- ligne reviendrait à parier que je n'oublie rien. Le déclencheur, lui,
-- voit TOUS les chemins d'écriture, y compris ceux qu'on ajoutera.
--
-- Les exceptions sont nommées : la vérification d'une fiche (qui lève
-- le drapeau), et l'administrateur, qui répond de ce qu'il écrit. Sur
-- un site traditionnel, le déclencheur ne dit rien : c'est la règle
-- d'isolement, et elle se lit ici.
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
  if v_superviseur is not null then
    raise exception
      'Ce site est tenu par un superviseur : passez par la vérification de sa fiche.';
  end if;
  return new;
end;
$$;

drop trigger if exists pointages_site_autonome on public.pointages;
create trigger pointages_site_autonome
  before insert or update of type_garde on public.pointages
  for each row execute function public.refuser_saisie_site_autonome();

-- ═══════════ 12. LA SÉCURITÉ AU NIVEAU LIGNE ═══════════
--
-- Lire : sa société pour tout le monde, et pour un superviseur
-- uniquement ses sites. Écrire : par les fonctions ci-dessus, jamais en
-- direct — c'est ce qui rend les règles impossibles à contourner depuis
-- le téléphone.

alter table public.superviseur_societes enable row level security;
alter table public.superviseur_sites enable row level security;
alter table public.superviseur_permissions enable row level security;
alter table public.fiches_presence enable row level security;
alter table public.fiches_presence_lignes enable row level security;
alter table public.jours_planifies enable row level security;
alter table public.propositions_salaire enable row level security;
alter table public.demandes_sortie enable row level security;

drop policy if exists superviseur_societes_select on public.superviseur_societes;
create policy superviseur_societes_select on public.superviseur_societes
  for select to authenticated
  using (superviseur = auth.uid() or public.peut_voir_societe(company_id));

drop policy if exists superviseur_sites_select on public.superviseur_sites;
create policy superviseur_sites_select on public.superviseur_sites
  for select to authenticated
  using (superviseur = auth.uid() or public.peut_voir_societe(company_id));

drop policy if exists superviseur_permissions_select on public.superviseur_permissions;
create policy superviseur_permissions_select on public.superviseur_permissions
  for select to authenticated
  using (superviseur is null or superviseur = auth.uid()
      or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'));

/* Une fiche : son superviseur, et le bureau de la société. */
drop policy if exists fiches_presence_select on public.fiches_presence;
create policy fiches_presence_select on public.fiches_presence
  for select to authenticated
  using (
    public.peut_voir_societe(company_id)
    and (coalesce(public.current_user_role()::text, '') <> 'superviseur'
         or public.superviseur_voit_site(site_id))
  );

drop policy if exists fiches_lignes_select on public.fiches_presence_lignes;
create policy fiches_lignes_select on public.fiches_presence_lignes
  for select to authenticated
  using (exists (select 1 from public.fiches_presence f
                  where f.id = fiche_id and public.peut_voir_societe(f.company_id)
                    and (coalesce(public.current_user_role()::text, '') <> 'superviseur'
                         or public.superviseur_voit_site(f.site_id))));

drop policy if exists jours_planifies_select on public.jours_planifies;
create policy jours_planifies_select on public.jours_planifies
  for select to authenticated using (public.peut_voir_societe(company_id));

drop policy if exists propositions_salaire_select on public.propositions_salaire;
create policy propositions_salaire_select on public.propositions_salaire
  for select to authenticated using (public.peut_voir_societe(company_id));

drop policy if exists demandes_sortie_select on public.demandes_sortie;
create policy demandes_sortie_select on public.demandes_sortie
  for select to authenticated using (public.peut_voir_societe(company_id));

-- ═══════════ 13. LA SECTION, POUR LE MENU ═══════════
insert into public.sections_logiciel (code, libelle, ordre) values
  ('superviseurs', 'Superviseurs', 13),
  ('fiches_superviseurs', 'Fiches superviseurs', 14)
on conflict (code) do update set libelle = excluded.libelle, ordre = excluded.ordre;

-- Vérification : ce que le bloc a posé, et qu'il n'a RIEN changé tant
-- qu'aucun compte ne porte le rôle.
select 'tables' as quoi, count(*)::text as combien
  from information_schema.tables
 where table_schema = 'public'
   and table_name in ('superviseur_societes', 'superviseur_sites',
                      'superviseur_permissions', 'fiches_presence',
                      'fiches_presence_lignes', 'jours_planifies',
                      'propositions_salaire', 'demandes_sortie')
union all
select 'permissions connues', count(*)::text
  from public.superviseur_permissions_connues()
union all
select 'comptes superviseur', count(*)::text
  from public.profiles where role::text = 'superviseur'
union all
select 'sites autonomes aujourd''hui', count(*)::text
  from public.sites s where public.site_autonome(s.id) is not null;

-- ═══════════ 14. LE JOUR, ET LA FICHE TELLE QU'ON LA REMPLIT ═══════════

/* « Aujourd'hui » se demande à la base, jamais au téléphone : une
   tablette à l'heure fausse décalerait tout un mois. */
create or replace function public.jour_de_casablanca()
returns date
language sql
stable
as $$ select (now() at time zone 'Africa/Casablanca')::date; $$;

grant execute on function public.jour_de_casablanca() to authenticated;

/* Qui doit figurer sur la fiche d'un site un jour donné, et ce qui a
   déjà été saisi. C'est la seule lecture dont le téléphone a besoin. */
create or replace function public.fiche_du_jour(p_site uuid, p_jour date)
returns table (
  fiche_id uuid,
  statut text,
  motif_retour text,
  verrouillee boolean,
  employee_id uuid,
  nom_prenom text,
  matricule integer,
  qualification text,
  est_remplacant boolean,
  type_garde text,
  remarque text,
  remplace_par text,
  ligne_id uuid
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_fiche uuid;
begin
  select company_id into v_company from public.sites where id = p_site;
  if v_company is null then
    raise exception 'Site introuvable.';
  end if;
  if not public.peut_voir_societe(v_company) then
    raise exception 'Cette société ne vous a pas été confiée.';
  end if;
  if coalesce(public.current_user_role()::text, '') = 'superviseur'
     and not public.superviseur_voit_site(p_site) then
    raise exception 'Ce site ne vous a pas été confié.';
  end if;

  select id into v_fiche from public.fiches_presence
   where company_id = v_company and site_id = p_site and jour = p_jour;

  return query
    -- LES AGENTS DU JOUR : entrés, pas encore sortis. La règle de la
    -- date d'embauche est la même que partout ailleurs.
    select v_fiche,
           coalesce(f.statut, 'non_commencee'),
           f.motif_retour,
           coalesce(f.verrouillee, false),
           e.id, e.nom_prenom, e.matricule, e.qualification,
           false,
           l.type_garde, l.remarque,
           coalesce(er.nom_prenom, rr.nom_prenom),
           l.id
      from public.employees e
      left join public.fiches_presence f on f.id = v_fiche
      left join public.fiches_presence_lignes l
             on l.fiche_id = v_fiche and l.employee_id = e.id
      left join public.employees er on er.id = l.remplace_par_employee
      left join public.remplacants rr on rr.id = l.remplace_par_remplacant
     where e.site_id = p_site
       and e.archive_le is null
       and (e.date_embauche is null or e.date_embauche <= p_jour)
       and (e.date_sortie is null or e.date_sortie >= p_jour)
     order by e.nom_prenom;
end;
$$;

grant execute on function public.fiche_du_jour(uuid, date) to authenticated;
