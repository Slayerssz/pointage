-- ============================================================
-- BLOC 80 — LES PERMISSIONS QUI NE SERVAIENT À RIEN
-- À exécuter après le BLOC 79. Une instruction à la fois.
--
-- Treize permissions étaient déclarées et réglables ; SIX n'étaient
-- vérifiées nulle part. L'administrateur fermait un interrupteur et
-- rien ne changeait — ce qui est pire que de ne pas offrir
-- l'interrupteur du tout : il croit avoir fermé une porte qui reste
-- grande ouverte.
--
-- Ce bloc met derrière chacune le geste qu'elle est censée gouverner :
--
--   remarque              → écrire une remarque sur une ligne
--   remplacer_repos       → poser un remplaçant sur un jour de repos
--   notes                 → lire et écrire ses notes
--   historique            → relire ses trente derniers jours
--   voir_agents           → voir matricule et qualification
--   ajouter_remplacant    → créer une fiche de remplaçant
--   supprimer_remplacant  → en supprimer une
--
-- Et rien ne change pour les autres rôles : chaque contrôle ne
-- s'applique qu'à un compte dont le rôle est « superviseur ».
-- ============================================================


-- ═══════ 1. LA REMARQUE, ET LE REMPLACEMENT EN JOUR DE REPOS ═══════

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
  v_remarque text := nullif(trim(coalesce(p_remarque, '')), '');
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

    -- LA REMARQUE : on ne la vérifie que si l'on en écrit une. Fermer
    -- cette permission n'empêche pas de pointer, seulement de commenter.
    if v_remarque is not null then
      perform public.exiger_superviseur_peut('remarque');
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
         remarque = coalesce(v_remarque, remarque),
         saisie_par = auth.uid(),
         saisie_le = now()
   where fiche_id = p_fiche
     and (employee_id is not distinct from p_employee)
     and (remplacant_id is not distinct from p_remplacant);

  if not found then
    insert into public.fiches_presence_lignes
      (fiche_id, employee_id, remplacant_id, type_garde, remarque, saisie_par)
    values (p_fiche, p_employee, p_remplacant, p_type, v_remarque, auth.uid());
  end if;

  update public.fiches_presence
     set statut = case when statut = 'retournee' then 'retournee' else 'brouillon' end,
         version = version + 1
   where id = p_fiche;
end;
$$;

grant execute on function public.fiche_saisir(uuid, uuid, uuid, text, text) to authenticated;


-- ═══════ 2. L'HISTORIQUE ═══════

create or replace function public.mes_fiches(p_jours integer default 30)
returns table (
  fiche_id uuid, site_id uuid, site text, jour date, statut text,
  agents integer, pointes integer, motif_retour text,
  soumise_le timestamptz, verifiee_le timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.exiger_superviseur_peut('historique');
  return query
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
end;
$$;

grant execute on function public.mes_fiches(integer) to authenticated;


-- ═══════ 3. VOIR LES INFORMATIONS DES AGENTS ═══════
--
-- Fermer cette permission n'empêche PAS de pointer : sans les noms, la
-- fiche ne veut plus rien dire. Ce qu'elle retire, ce sont les
-- informations qui ne servent pas à pointer — le matricule et la
-- qualification. Un superviseur de passage sur un site qu'on lui
-- confie une semaine n'a pas besoin du dossier des hommes.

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
  v_detail boolean;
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

  v_detail := coalesce(public.current_user_role()::text, '') <> 'superviseur'
              or public.superviseur_peut('voir_agents');

  select id into v_fiche from public.fiches_presence
   where company_id = v_company and site_id = p_site and jour = p_jour;

  return query
    select v_fiche,
           coalesce(f.statut, 'non_commencee'),
           f.motif_retour,
           coalesce(f.verrouillee, false),
           e.id, e.nom_prenom,
           case when v_detail then e.matricule end,
           case when v_detail then e.qualification end,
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


-- ═══════ 4. LES REMPLAÇANTS ═══════
--
-- Le vivier est commun aux dix-huit sociétés : un superviseur qui y
-- ajoute ou en retire une fiche agit sur tout le groupe. C'est
-- exactement pourquoi « supprimer » est fermé par défaut.

create or replace function public.superviseur_peut_remplacants(p_geste text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if coalesce(public.current_user_role()::text, '') <> 'superviseur' then
    return;
  end if;
  perform public.exiger_superviseur_peut(p_geste);
end;
$$;

grant execute on function public.superviseur_peut_remplacants(text) to authenticated;


-- Les deux fonctions d'origine, à l'identique, sauf la porte d'entrée.

-- ⚠ ATTENTION, POUR PLUS TARD.
--
-- Le BLOC 65 ne déclare pas ses contrôles de section : il RÉÉCRIT les
-- fonctions existantes, en relisant leur source et en glissant
-- « exiger_section » et « exiger_poste » juste après le « begin ».
--
-- Conséquence : tout « create or replace » d'une de ces fonctions
-- EFFACE ces deux lignes sans rien dire. C'est ce qui est arrivé ici,
-- et seul un essai l'a vu — la fonction marchait, elle ne gardait plus
-- la porte. Les deux lignes sont donc écrites en clair ci-dessous, à
-- leur place d'origine. Quiconque réécrira ces fonctions devra les
-- recopier.



create or replace function public.enregistrer_remplacant(
  p_id uuid,
  p_fiche jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_nom text := trim(coalesce(p_fiche ->> 'nom_prenom', ''));
  v_tarif numeric := (nullif(p_fiche ->> 'tarif_journalier', ''))::numeric;
  v_ancien numeric;
  v_admin boolean;
begin
  -- Les deux lignes que le BLOC 65 posait, remises en clair (voir
  -- l'avertissement plus haut).
  perform public.exiger_section('remplacants');
  perform public.exiger_poste();

  -- Un superviseur y a droit SI la permission est ouverte — c'est elle
  -- qui porte la décision, et non plus le rôle seul. Pour tous les
  -- autres comptes, la règle d'avant, mot pour mot.
  if coalesce(public.current_user_role()::text, '') = 'superviseur' then
    perform public.exiger_superviseur_peut('ajouter_remplacant');
  else
    perform public.exiger_role('validator', 'admin', 'rh');
  end if;
  if v_nom = '' then
    raise exception 'Le nom est obligatoire.';
  end if;

  v_admin := coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev');

  if p_id is null then
    -- À la création, seul un administrateur pose un tarif à part. Pour
    -- les autres, c'est le tarif commun — cent dirhams.
    if v_tarif is not null and not v_admin then
      raise exception 'Seul un administrateur fixe le tarif d''un remplaçant.';
    end if;
    insert into public.remplacants (
      nom_prenom, cin, cnss, date_naissance, telephone, adresse, ville,
      qualification, departement, mode_reglement, banque, rib,
      tarif_journalier, cree_par)
    values (
      v_nom,
      nullif(p_fiche ->> 'cin', ''),
      nullif(p_fiche ->> 'cnss', ''),
      (nullif(p_fiche ->> 'date_naissance', ''))::date,
      nullif(p_fiche ->> 'telephone', ''),
      nullif(p_fiche ->> 'adresse', ''),
      nullif(p_fiche ->> 'ville', ''),
      nullif(p_fiche ->> 'qualification', ''),
      nullif(p_fiche ->> 'departement', ''),
      nullif(p_fiche ->> 'mode_reglement', ''),
      nullif(p_fiche ->> 'banque', ''),
      nullif(p_fiche ->> 'rib', ''),
      v_tarif,
      auth.uid())
    returning id into v_id;
  else
    select tarif_journalier into v_ancien from public.remplacants where id = p_id;
    if v_tarif is distinct from v_ancien and not v_admin then
      raise exception 'Seul un administrateur change le tarif d''un remplaçant.';
    end if;
    update public.remplacants set
      nom_prenom = v_nom,
      cin = nullif(p_fiche ->> 'cin', ''),
      cnss = nullif(p_fiche ->> 'cnss', ''),
      date_naissance = (nullif(p_fiche ->> 'date_naissance', ''))::date,
      telephone = nullif(p_fiche ->> 'telephone', ''),
      adresse = nullif(p_fiche ->> 'adresse', ''),
      ville = nullif(p_fiche ->> 'ville', ''),
      qualification = nullif(p_fiche ->> 'qualification', ''),
      departement = nullif(p_fiche ->> 'departement', ''),
      mode_reglement = nullif(p_fiche ->> 'mode_reglement', ''),
      banque = nullif(p_fiche ->> 'banque', ''),
      rib = nullif(p_fiche ->> 'rib', ''),
      tarif_journalier = v_tarif,
      actif = coalesce((p_fiche ->> 'actif')::boolean, actif)
     where id = p_id
     returning id into v_id;
    if v_id is null then
      raise exception 'Remplaçant introuvable.';
    end if;
  end if;

  return v_id;
end;
$$;

revoke all on function public.enregistrer_remplacant(uuid, jsonb) from public;
grant execute on function public.enregistrer_remplacant(uuid, jsonb) to authenticated;

grant execute on function public.enregistrer_remplacant(uuid, jsonb) to authenticated;


create or replace function public.supprimer_remplacant(p_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_journees integer;
begin
  -- Les deux lignes que le BLOC 65 posait, remises en clair.
  perform public.exiger_section('remplacants');
  perform public.exiger_poste();

  -- Fermée par défaut : le vivier est commun aux dix-huit sociétés, et
  -- supprimer une fiche ici la retire à tout le groupe.
  if coalesce(public.current_user_role()::text, '') = 'superviseur' then
    perform public.exiger_superviseur_peut('supprimer_remplacant');
  else
    perform public.exiger_role('admin');
  end if;

  if not exists (select 1 from public.remplacants where id = p_id) then
    raise exception 'Remplaçant introuvable.';
  end if;

  select count(*) into v_journees
    from public.remplacant_journees where remplacant_id = p_id;

  if v_journees > 0 then
    update public.remplacants
       set archive_le = now(), actif = false
     where id = p_id;
    return format('archivé : %s journée(s) de paie portent son nom', v_journees);
  end if;

  delete from public.remplacants where id = p_id;
  return 'supprimé';
end;
$$;

revoke all on function public.supprimer_remplacant(uuid) from public;
grant execute on function public.supprimer_remplacant(uuid) to authenticated;


-- ═══════ 5. LES NOTES ═══════
--
-- « Accéder à ses notes » était une case qui ne fermait rien : la
-- politique de lecture ne regardait que l'auteur. Un superviseur à qui
-- on retire les notes ne doit plus ni les lire ni en écrire.

drop policy if exists notes_select on public.notes;
create policy notes_select on public.notes
  for select to authenticated
  using (
    (auteur = auth.uid()
     or coalesce(public.current_user_role()::text, '') in ('admin', 'owner', 'dev'))
    and (coalesce(public.current_user_role()::text, '') <> 'superviseur'
         or public.superviseur_peut('notes'))
  );

drop policy if exists notes_insert on public.notes;
create policy notes_insert on public.notes
  for insert to authenticated
  with check (
    auteur = auth.uid()
    and (coalesce(public.current_user_role()::text, '') <> 'superviseur'
         or public.superviseur_peut('notes'))
  );


-- ═══════ 7. DIRE QUI REMPLACE QUI, SUR LA FICHE ═══════
--
-- La colonne « remplace_par_remplacant » existait depuis le BLOC 76,
-- et la vérification s'en servait pour poser le remplacement dans le
-- pointage officiel — mais AUCUNE fonction ne l'écrivait jamais. Le
-- superviseur ne pouvait donc pas dire « Hassan est absent, c'est le
-- joker Karim qui tient le poste », qui est pourtant la moitié de son
-- métier.
--
-- Une ligne de fiche porte soit un agent, soit un remplaçant — jamais
-- les deux (la contrainte de la table le dit). Le remplacement
-- s'inscrit donc SUR LA LIGNE DE L'AGENT, et c'est pour cela qu'il
-- fallait une fonction à part plutôt qu'un argument de plus.

create or replace function public.fiche_remplacer(
  p_fiche uuid,
  p_employee uuid,
  p_remplacant uuid,
  p_type text default 'X',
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
  v_remarque text := nullif(trim(coalesce(p_remarque, '')), '');
begin
  select * into v_f from public.fiches_presence where id = p_fiche;
  if v_f.id is null then
    raise exception 'Fiche introuvable.';
  end if;
  if v_f.verrouillee then
    raise exception 'Cette fiche est verrouillée par l''administrateur.';
  end if;
  if p_employee is null then
    raise exception 'Dites QUI est remplacé.';
  end if;

  if v_role = 'superviseur' then
    perform public.exiger_superviseur_peut('saisir_presence');
    if public.site_autonome(v_f.site_id, v_f.jour) is distinct from auth.uid() then
      raise exception 'Ce site ne vous a pas été confié ce jour-là.';
    end if;
    if v_f.statut not in ('brouillon', 'retournee') then
      raise exception 'Fiche déjà soumise : demandez au bureau de vous la retourner.';
    end if;
    if v_remarque is not null then
      perform public.exiger_superviseur_peut('remarque');
    end if;

    -- REMPLACER UN PERMANENT EN JOUR DE REPOS. Faire tenir le poste un
    -- jour où il devait chômer, c'est une dépense que personne n'avait
    -- prévue : voilà pourquoi cela se règle compte par compte.
    if p_remplacant is not null
       and exists (select 1 from public.jours_planifies jp
                    where jp.site_id = v_f.site_id and jp.jour = v_f.jour
                      and jp.employee_id = p_employee and jp.genre = 'repos')
    then
      perform public.exiger_superviseur_peut('remplacer_repos');
    end if;
  elsif v_role not in ('validator', 'rh', 'paie', 'admin', 'owner', 'dev') then
    raise exception 'Action réservée au bureau et aux superviseurs.';
  end if;

  if p_type is not null and p_type <> all (public.types_de_garde()) then
    raise exception 'La lettre « % » n''est pas un type de garde connu.', p_type;
  end if;
  if p_remplacant is not null
     and not exists (select 1 from public.remplacants where id = p_remplacant) then
    raise exception 'Remplaçant introuvable.';
  end if;

  update public.fiches_presence_lignes
     set type_garde = p_type,
         remplace_par_remplacant = p_remplacant,
         remarque = coalesce(v_remarque, remarque),
         saisie_par = auth.uid(),
         saisie_le = now()
   where fiche_id = p_fiche and employee_id = p_employee;

  if not found then
    insert into public.fiches_presence_lignes
      (fiche_id, employee_id, type_garde, remplace_par_remplacant, remarque, saisie_par)
    values (p_fiche, p_employee, p_type, p_remplacant, v_remarque, auth.uid());
  end if;

  update public.fiches_presence
     set statut = case when statut = 'retournee' then 'retournee' else 'brouillon' end,
         version = version + 1
   where id = p_fiche;
end;
$$;

revoke all on function public.fiche_remplacer(uuid, uuid, uuid, text, text) from public;
grant execute on function public.fiche_remplacer(uuid, uuid, uuid, text, text) to authenticated;


/* Les remplaçants disponibles, pour la liste déroulante du téléphone. */
create or replace function public.remplacants_disponibles()
returns table (id uuid, nom_prenom text, matricule integer)
language sql
stable
security definer
set search_path = public
as $$
  select r.id, r.nom_prenom, r.matricule
    from public.remplacants r
   where r.actif and r.archive_le is null
   order by r.nom_prenom;
$$;

grant execute on function public.remplacants_disponibles() to authenticated;


-- ═══════ 6. CE QUE CHAQUE PERMISSION GOUVERNE DÉSORMAIS ═══════
--
-- À lancer pour voir le tableau : chaque permission, son défaut, et la
-- fonction qui la vérifie. Aucune ne doit rester sans gardien.
select c.permission,
       c.libelle,
       case when c.defaut then 'ouverte' else 'fermée' end as par_defaut,
       case c.permission
         when 'saisir_presence'      then 'fiche_saisir'
         when 'remarque'             then 'fiche_saisir (si une remarque est écrite)'
         when 'planifier'            then 'planifier_jour, retirer_jour_planifie'
         when 'proposer_salaire'     then 'proposer_salaire'
         when 'ajouter_remplacant'   then 'enregistrer_remplacant'
         when 'supprimer_remplacant' then 'supprimer_remplacant'
         when 'remplacer_repos'      then 'fiche_remplacer (jour prévu en repos)'
         when 'demander_sortie'      then 'demander_sortie'
         when 'tout_present'         then 'fiche_tout_present'
         when 'soumettre'            then 'fiche_soumettre'
         when 'notes'                then 'politiques notes_select / notes_insert'
         when 'historique'           then 'mes_fiches'
         when 'voir_agents'          then 'fiche_du_jour (matricule, qualification)'
       end as verifiee_par
  from public.superviseur_permissions_connues() c
 order by c.permission;
