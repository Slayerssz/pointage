-- ============================================================
-- BLOC 85 — ANNULER UNE SAISIE, ET RANGER LA PROPOSITION DE SALAIRE
-- À exécuter après le BLOC 84. Une instruction à la fois.
-- ============================================================


-- ═══════════════ 1. ANNULER UNE SAISIE ═══════════════
--
-- Se tromper de bouton sur un téléphone arrive. Sans ce geste, il
-- fallait appeler le bureau pour faire corriger une lettre — et en
-- attendant, la fiche partait fausse.
--
-- On ne l'ouvre QUE tant que la fiche est un brouillon ou qu'elle a
-- été retournée : une fois soumise, le bureau la relit, et ce qu'il
-- relit ne doit pas bouger sous ses yeux.

create or replace function public.fiche_annuler_saisie(
  p_fiche uuid,
  p_employee uuid default null,
  p_remplacant uuid default null,
  p_garder_remarque boolean default true
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_f record;
  v_role text := coalesce(public.current_user_role()::text, '');
  v_avant text;
  v_nom text;
begin
  select * into v_f from public.fiches_presence where id = p_fiche;
  if v_f.id is null then
    raise exception 'Fiche introuvable.';
  end if;
  if v_f.verrouillee then
    raise exception 'Cette fiche est verrouillée par l''administrateur.';
  end if;
  if (p_employee is null) = (p_remplacant is null) then
    raise exception 'Dites quelle ligne annuler.';
  end if;

  if v_role = 'superviseur' then
    perform public.exiger_superviseur_peut('saisir_presence');
    if public.site_autonome(v_f.site_id, v_f.jour) is distinct from auth.uid() then
      raise exception 'Ce site ne vous a pas été confié ce jour-là.';
    end if;
    if v_f.statut not in ('brouillon', 'retournee') then
      raise exception 'Fiche déjà soumise : demandez au bureau de vous la retourner.';
    end if;
  elsif v_role not in ('validator', 'rh', 'paie', 'admin', 'owner', 'dev') then
    raise exception 'Action réservée au bureau et aux superviseurs.';
  end if;

  select l.type_garde into v_avant
    from public.fiches_presence_lignes l
   where l.fiche_id = p_fiche
     and l.employee_id is not distinct from p_employee
     and l.remplacant_id is not distinct from p_remplacant;

  if v_avant is null then
    return;   -- rien à annuler : ce n'est pas une erreur
  end if;

  -- La case redevient « non pointé ». On efface aussi le remplaçant :
  -- il n'y a plus d'absence à couvrir.
  update public.fiches_presence_lignes
     set type_garde = null,
         remplace_par_remplacant = null,
         remarque = case when p_garder_remarque then remarque else null end,
         saisie_par = auth.uid(),
         saisie_le = now()
   where fiche_id = p_fiche
     and employee_id is not distinct from p_employee
     and remplacant_id is not distinct from p_remplacant;

  update public.fiches_presence set version = version + 1 where id = p_fiche;

  -- LA TRACE. Effacer sans laisser de trace, c'est ce qui rend une
  -- fiche incontestable impossible à contester. Le journal garde la
  -- lettre d'avant, le nom, et qui l'a retirée.
  if auth.uid() is not null then
    select e.nom_prenom into v_nom from public.employees e where e.id = p_employee;
    insert into public.journal
      (user_id, auteur, action, objet, objet_id, company_id, resume, lien)
    values (
      auth.uid(),
      (select coalesce(full_name, username) from public.profiles where user_id = auth.uid()),
      'annulation', 'fiches_presence_lignes', p_employee, v_f.company_id,
      'a annulé la saisie de ' || coalesce(v_nom, 'un remplaçant')
        || ' du ' || to_char(v_f.jour, 'DD/MM/YYYY')
        || ' (c''était « ' || v_avant || ' »)',
      'fiches-superviseurs');
  end if;
end;
$$;

revoke all on function public.fiche_annuler_saisie(uuid, uuid, uuid, boolean) from public;
grant execute on function public.fiche_annuler_saisie(uuid, uuid, uuid, boolean) to authenticated;


-- ═══════════════ 2. LA PROPOSITION DE SALAIRE SE REFERME ═══════════════
--
-- La permission RESTE — c'est elle qui rallumera la fonction le jour
-- où vous le voudrez, globalement ou pour un seul compte. Ce qui
-- change, c'est son défaut : fermée, et fermée pour tout le monde
-- aujourd'hui, y compris ceux à qui on l'avait ouverte à la main.
--
-- LES PROPOSITIONS DÉJÀ FAITES NE SONT PAS EFFACÉES. Une demande en
-- attente est la parole de quelqu'un ; la supprimer parce qu'on
-- referme un robinet serait la perdre. Elles restent en base, et le
-- bureau les tranche dès que la carte reparaît.

create or replace function public.superviseur_permissions_connues()
returns table (permission text, libelle text, defaut boolean)
language sql
immutable
as $$
  select * from (values
    ('saisir_presence',     'Saisir la présence',                         true),
    ('remarque',            'Ajouter une remarque après la saisie',       true),
    ('planifier',           'Planifier les jours de travail',             true),
    -- Fermée depuis le BLOC 85, et réouvrable à tout moment.
    ('proposer_salaire',    'Proposer un salaire',                        false),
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

-- On ferme aussi les réglages posés à la main : global et par compte.
update public.superviseur_permissions
   set valeur = false, maj_le = now()
 where permission = 'proposer_salaire' and valeur;


-- Combien de propositions restent en attente ? Elles ne bougent pas.
select 'propositions conservées' as quoi, count(*)::text as combien
  from public.propositions_salaire
union all
select 'dont en attente', count(*)::text
  from public.propositions_salaire where statut = 'en_attente'
union all
select 'la permission est-elle fermée ?',
       case when (select defaut from public.superviseur_permissions_connues()
                   where permission = 'proposer_salaire') then 'NON' else 'oui' end;
