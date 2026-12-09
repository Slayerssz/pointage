-- ============================================================
-- BLOC 69 — Les agents programmés, repris à zéro
-- À exécuter après le BLOC 68. Une instruction à la fois.
--
-- CE QUI N'ALLAIT PAS
--
--   • la programmation remplissait le mois ENTIER d'avance pour un
--     administrateur (BLOC 66). Un mois posé d'avance est un mensonge :
--     le 20 novembre est écrit alors que personne n'a travaillé le 20 ;
--   • arrêter une programmation ne retirait rien, si bien qu'un mois
--     rempli par erreur restait rempli ;
--   • rien ne distinguait une case écrite PAR LE LOGICIEL d'une case
--     écrite PAR QUELQU'UN. On ne pouvait donc ni défaire l'une sans
--     toucher l'autre, ni savoir laquelle faisait foi.
--
-- CE QUE CE BLOC POSE
--
--   1. CHAQUE CASE DIT D'OÙ ELLE VIENT (« pointages.origine ») :
--      « manuel » quand une main l'a écrite, « auto » quand la
--      programmation l'a posée. Tout ce qui existe déjà est déclaré
--      MANUEL — c'est le choix prudent : on n'effacera jamais un mois
--      de novembre en croyant défaire une programmation.
--
--   2. LA MAIN L'EMPORTE TOUJOURS. Repointer une case automatique la
--      rend manuelle : elle survivra à l'annulation. Et la
--      programmation ne touche JAMAIS une case qui existe.
--
--   3. ON S'ARRÊTE À AUJOURD'HUI, pour tout le monde, sans exception.
--      Activer « 26 jours » le 8 remplit le 1er au 8 — les jours encore
--      vides — puis chaque jour s'écrit le jour venu.
--
--   4. ARRÊTER, C'EST DÉFAIRE. L'annulation retire les cases
--      automatiques et laisse les manuelles, dans les mois encore
--      ouverts seulement : un mois validé ne se rouvre pas par la
--      bande.
--
--   5. REMISE À ZÉRO. Les programmations existantes sont recopiées dans
--      « programmations_avant_bloc_69 » puis supprimées. Les JOURNÉES
--      qu'elles ont posées restent : elles sont déclarées manuelles au
--      point 1, et rien ne permet de les distinguer à coup sûr d'une
--      saisie humaine. Mieux vaut un mois à corriger à la main qu'un
--      mois effacé par erreur.
-- ============================================================

-- ── 1. D'où vient chaque case
alter table public.pointages
  add column if not exists origine text not null default 'manuel';

alter table public.pointages drop constraint if exists pointages_origine_valide;
alter table public.pointages add constraint pointages_origine_valide
  check (origine in ('manuel', 'auto'));

create index if not exists pointages_origine_idx
  on public.pointages (employee_id, origine) where origine = 'auto';

-- ── 2. Le drapeau qui marque les poses automatiques
--
-- Un déclencheur plutôt qu'une fonction réécrite : TOUS les chemins
-- d'écriture — l'écran, la photo d'un agent, la poignée de recopie, les
-- reprises — deviennent manuels sans qu'on y touche, et seule
-- « appliquer_programmation » lève le drapeau.
create or replace function public.marquer_origine_pointage()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(current_setting('app.pointage_auto', true), 'off') = 'on' then
    new.origine := 'auto';
  else
    new.origine := 'manuel';
  end if;
  return new;
end;
$$;

/* À l'insertion : l'origine se décide là.
   À la modification : seulement quand la LETTRE change, c'est-à-dire
   quand quelqu'un repointe vraiment la journée. Une validation de mois
   qui ne touche que le statut ne doit pas transformer en manuelles
   toutes les cases automatiques — sinon l'annulation ne retirerait
   plus rien. */
drop trigger if exists pointages_origine_insert on public.pointages;
create trigger pointages_origine_insert
  before insert on public.pointages
  for each row execute function public.marquer_origine_pointage();

drop trigger if exists pointages_origine_update on public.pointages;
create trigger pointages_origine_update
  before update of type_garde on public.pointages
  for each row
  when (new.type_garde is distinct from old.type_garde)
  execute function public.marquer_origine_pointage();

-- ── 3. La remise à zéro, après copie
create table if not exists public.programmations_avant_bloc_69
  as select *, now() as copie_le from public.programmations_pointage;

-- Au cas où le bloc serait relancé : on complète la copie plutôt que
-- de la refaire, et l'on n'y remet pas ce qu'elle contient déjà.
insert into public.programmations_avant_bloc_69
select p.*, now()
  from public.programmations_pointage p
 where not exists (select 1 from public.programmations_avant_bloc_69 a
                    where a.id = p.id);

-- La copie est une archive : personne n'y lit par l'application. La
-- sécurité au niveau ligne est activée et AUCUNE règle n'est posée —
-- seules les fonctions « security definer », et l'éditeur SQL,
-- l'atteignent.
alter table public.programmations_avant_bloc_69 enable row level security;

delete from public.programmations_pointage;

-- ── 4. Programmer : à partir du PREMIER DU MOIS, jamais plus loin
--      qu'aujourd'hui
create or replace function public.programmer_agent(
  p_employee uuid,
  p_raccourci uuid default null,
  p_jours_cible integer default null,
  p_jours_repos smallint[] default null,
  p_statut text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_r public.raccourcis_pointage%rowtype;
  v_cible integer;
  v_repos smallint[];
  v_statut text;
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
  v_id uuid;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employé introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;

  if p_raccourci is not null then
    select * into v_r from public.raccourcis_pointage where id = p_raccourci;
    if v_r.id is null then
      raise exception 'Raccourci introuvable.';
    end if;
  end if;

  v_cible  := coalesce(p_jours_cible, v_r.jours_cible, 26);
  v_repos  := coalesce(p_jours_repos, v_r.jours_repos, '{7}'::smallint[]);
  v_statut := coalesce(p_statut, v_r.statut_travail, 'X');

  -- Une seule programmation vivante par agent : la nouvelle remplace
  -- l'ancienne, sans rien effacer de ce qui est déjà saisi.
  update public.programmations_pointage
     set actif = false, arrete_le = now()
   where employee_id = p_employee and actif;

  -- LE PREMIER DU MOIS, et non aujourd'hui : activer « 26 jours » le 8
  -- doit rattraper les sept jours encore vides derrière, comme on le
  -- ferait à la main.
  insert into public.programmations_pointage
    (employee_id, raccourci_id, jours_cible, statut_travail, jours_repos,
     depuis, cree_par)
  values (p_employee, p_raccourci, v_cible, v_statut, v_repos,
          date_trunc('month', v_today)::date, auth.uid())
  returning id into v_id;

  update public.employees set jours_travail = v_cible where id = p_employee;

  -- Et l'on rattrape tout de suite ce qui est derrière nous, pas plus.
  perform public.appliquer_programmation(v_id);

  return v_id;
end;
$$;

revoke all on function public.programmer_agent(uuid, uuid, integer, smallint[], text) from public;
grant execute on function public.programmer_agent(uuid, uuid, integer, smallint[], text) to authenticated;

-- ── 5. Poser les journées : jusqu'à aujourd'hui, et pas une de plus
create or replace function public.appliquer_programmation(
  p_programmation uuid,
  p_jusqu_au date default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p record;
  v_e record;
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
  v_fin date;
  v_jour date;
  v_debut date;
  v_lettre text;
  v_n integer := 0;
begin
  select * into v_p from public.programmations_pointage where id = p_programmation;
  if v_p.id is null or not v_p.actif then
    return 0;
  end if;

  select * into v_e from public.employees where id = v_p.employee_id;
  if v_e.id is null or v_e.archive_le is not null then
    return 0;
  end if;

  -- AUJOURD'HUI EST LA LIMITE, POUR TOUT LE MONDE.
  -- Un mois posé d'avance affirme ce que personne n'a encore fait.
  v_fin := least(coalesce(p_jusqu_au, v_today), v_today);
  if v_e.date_sortie is not null then
    v_fin := least(v_fin, v_e.date_sortie);
  end if;

  -- D'où l'on repart : le lendemain du dernier jour écrit, sinon le
  -- début de la programmation — le premier du mois. Jamais plus de deux
  -- mois en arrière.
  v_debut := greatest(
    coalesce(v_p.dernier_jour + 1, v_p.depuis),
    v_p.depuis,
    coalesce(v_e.date_embauche, v_p.depuis),
    v_today - 62
  );
  if v_debut > v_fin then
    return 0;
  end if;

  -- Le drapeau : tout ce qui s'insère sous lui est marqué « auto ».
  perform set_config('app.pointage_manuel', 'on', true);
  perform set_config('app.pointage_auto', 'on', true);

  for v_jour in select generate_series(v_debut, v_fin, interval '1 day')::date loop
    -- Un mois clos ne se remplit plus.
    if exists (select 1 from public.periodes_paie pp
                where pp.company_id = v_e.company_id
                  and pp.annee = extract(year from v_jour)::int
                  and pp.mois = extract(month from v_jour)::int
                  and pp.statut <> 'ouvert') then
      continue;
    end if;

    -- UNE CASE QUI EXISTE NE SE TOUCHE PAS, quelle qu'en soit l'origine.
    -- C'est ce qui garantit qu'on garde la main : ce qu'on a écrit
    -- soi-même ne sera jamais réécrit par la programmation.
    if exists (select 1 from public.pointages p
                where p.employee_id = v_e.id
                  and p.pointed_on = v_jour
                  and p.status <> 'refused') then
      continue;
    end if;

    v_lettre := case
      when extract(isodow from v_jour)::smallint = any (v_p.jours_repos) then 'R'
      else v_p.statut_travail
    end;

    insert into public.pointages
      (company_id, site_id, employee_id, agent_id, photo_path,
       pointed_at, pointed_on, status, type_garde, validated_by, validated_at)
    values
      (v_e.company_id, v_e.site_id, v_e.id, coalesce(auth.uid(), v_p.cree_par), null,
       now(), v_jour, 'validated', v_lettre,
       coalesce(auth.uid(), v_p.cree_par), now());

    if public.garde_valeur(v_lettre) > 0 then
      update public.employees
         set jours_travailles = jours_travailles + public.garde_valeur(v_lettre)
       where id = v_e.id;
    end if;
    v_n := v_n + 1;
  end loop;

  perform set_config('app.pointage_auto', 'off', true);
  perform set_config('app.pointage_manuel', 'off', true);

  update public.programmations_pointage
     set dernier_jour = v_fin
   where id = p_programmation;

  if v_e.date_sortie is not null and v_fin >= v_e.date_sortie then
    update public.programmations_pointage
       set actif = false, arrete_le = now()
     where id = p_programmation;
  end if;

  return v_n;
end;
$$;

revoke all on function public.appliquer_programmation(uuid, date) from public;
grant execute on function public.appliquer_programmation(uuid, date) to authenticated;

-- ── 6. Arrêter : défaire ce que le logiciel a écrit, rien d'autre
--
-- L'ancienne version ne rendait qu'un nombre et ne défaisait rien. Elle
-- part : deux fonctions du même nom rendraient tout appel ambigu.
drop function if exists public.arreter_programmation(uuid);

create or replace function public.arreter_programmation(
  p_employee uuid,
  p_retirer_auto boolean default true
)
returns table (programmations integer, journees_retirees integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company uuid;
  v_n integer := 0;
  v_retirees integer := 0;
  v_depuis date;
  v_periode uuid;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employé introuvable.';
  end if;
  if not public.peut_pointer(v_company) then
    raise exception 'Réservé aux validateurs, ou au personnel autorisé sur cette société.';
  end if;

  -- Depuis quand cette programmation écrivait : on ne défait pas
  -- au-delà.
  select min(depuis) into v_depuis
    from public.programmations_pointage
   where employee_id = p_employee and actif;

  update public.programmations_pointage
     set actif = false, arrete_le = now()
   where employee_id = p_employee and actif;
  get diagnostics v_n = row_count;

  if p_retirer_auto and v_depuis is not null then
    -- Les jours de travail comptés sur la fiche se défont d'abord :
    -- après la suppression, on ne saurait plus combien retirer.
    update public.employees e
       set jours_travailles = greatest(0, e.jours_travailles - coalesce((
             select sum(public.garde_valeur(p.type_garde))
               from public.pointages p
               join public.periodes_paie pp
                 on pp.company_id = p.company_id
                and pp.annee = extract(year from p.pointed_on)::int
                and pp.mois = extract(month from p.pointed_on)::int
              where p.employee_id = p_employee
                and p.origine = 'auto'
                and p.pointed_on >= v_depuis
                and pp.statut = 'ouvert'), 0))
     where e.id = p_employee;

    -- LES CASES AUTOMATIQUES SEULEMENT, ET DANS LES MOIS OUVERTS
    -- SEULEMENT. Un mois validé a déjà donné ses bulletins : il ne se
    -- défait pas par la bande, il se rouvre.
    delete from public.pointages p
     using public.periodes_paie pp
     where p.employee_id = p_employee
       and p.origine = 'auto'
       and p.pointed_on >= v_depuis
       and pp.company_id = p.company_id
       and pp.annee = extract(year from p.pointed_on)::int
       and pp.mois = extract(month from p.pointed_on)::int
       and pp.statut = 'ouvert';
    get diagnostics v_retirees = row_count;

    -- Un mois dont on vient de retirer des journées n'a plus la même
    -- paie : on la refait tout de suite, sinon l'écran Paie montrerait
    -- des journées qui n'existent plus. Chaque mois touché, le sien —
    -- et les mois validés sont laissés tranquilles.
    for v_periode in
      select pp.id from public.periodes_paie pp
       where pp.company_id = v_company
         and pp.statut = 'ouvert'
         and make_date(pp.annee, pp.mois, 1)
               >= date_trunc('month', v_depuis)::date
    loop
      perform public.generer_lignes_paie(v_periode);
    end loop;
  end if;

  return query select v_n, v_retirees;
end;
$$;

revoke all on function public.arreter_programmation(uuid, boolean) from public;
grant execute on function public.arreter_programmation(uuid, boolean) to authenticated;

-- ── 7. L'écran des agents programmés : ce qu'il montre
--
-- Il manquait l'essentiel : combien de journées cette programmation a
-- posées, et donc ce que l'annulation retirerait. On ne décoche pas à
-- l'aveugle.
drop function if exists public.agents_programmes();
create or replace function public.agents_programmes()
returns table (
  programmation_id uuid,
  employee_id uuid,
  nom_prenom text,
  matricule integer,
  societe text,
  site_principal text,
  annexe text,
  raccourci text,
  jours_cible integer,
  jours_repos smallint[],
  depuis date,
  dernier_jour date,
  journees_auto integer
)
language sql
stable
security definer
set search_path = public
as $$
  select pr.id, e.id, e.nom_prenom, e.matricule,
         c.name, sp.name, s.name,
         r.nom, pr.jours_cible, pr.jours_repos, pr.depuis, pr.dernier_jour,
         (select count(*)::int from public.pointages p
           where p.employee_id = e.id
             and p.origine = 'auto'
             and p.pointed_on >= pr.depuis)
    from public.programmations_pointage pr
    join public.employees e on e.id = pr.employee_id
    join public.companies c on c.id = e.company_id
    left join public.sites s on s.id = e.site_id
    left join public.sites_principaux sp on sp.id = s.site_principal_id
    left join public.raccourcis_pointage r on r.id = pr.raccourci_id
   where pr.actif
     and public.peut_voir_societe(e.company_id)
   order by c.name, e.nom_prenom;
$$;

revoke all on function public.agents_programmes() from public;
grant execute on function public.agents_programmes() to authenticated;

-- Vérification : la colonne, les déclencheurs, et le compte remis à zéro.
select 'origine' as quoi,
       (select count(*)::text from information_schema.columns
         where table_schema = 'public' and table_name = 'pointages'
           and column_name = 'origine') as combien
union all
select 'declencheurs', (select count(*)::text from pg_trigger
                         where tgname in ('pointages_origine_insert',
                                          'pointages_origine_update'))
union all
select 'programmations restantes', (select count(*)::text
                                      from public.programmations_pointage)
union all
select 'programmations sauvegardées', (select count(*)::text
                                         from public.programmations_avant_bloc_69);
