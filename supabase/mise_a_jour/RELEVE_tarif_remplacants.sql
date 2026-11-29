-- ============================================================================
--  RELEVÉ — LES JOURNÉES DE REMPLAÇANTS DÉJÀ POSÉES (lecture seule)
--  ============================================================
--  Ce fichier NE MODIFIE RIEN.
--
--  Le tarif commun est désormais de 100 DH la journée (BLOC 61). Les
--  journées posées AVANT gardent le montant figé à l'époque — celui de
--  la personne remplacée. Certaines ont déjà été payées : on ne les
--  réécrit pas sans les avoir regardées.
--
--  Lancez les trois sections, envoyez-moi les tableaux, et décidez
--  ensuite. Le fichier REPRICER_remplacants.sql est là pour appliquer
--  le nouveau tarif, avec une sauvegarde préalable — à ne lancer que si
--  vous le voulez vraiment.
-- ============================================================================


-- ▶ 1. CE QUI S'ÉCARTE DU TARIF COMMUN, MOIS PAR MOIS
select to_char(j.date_jour, 'YYYY-MM') as mois,
       count(*) as journees,
       count(*) filter (where j.montant = public.tarif_remplacant_defaut()) as deja_a_100,
       count(*) filter (where j.montant <> public.tarif_remplacant_defaut()) as a_un_autre_tarif,
       min(j.montant) as le_plus_bas,
       max(j.montant) as le_plus_haut,
       sum(j.montant) as total_actuel,
       count(*) * public.tarif_remplacant_defaut() as total_au_tarif_commun
  from public.remplacant_journees j
 group by 1
 order by 1 desc;


-- ▶ 2. LE DÉTAIL, REMPLAÇANT PAR REMPLAÇANT
select r.matricule,
       r.nom_prenom as remplacant,
       coalesce(r.tarif_journalier::text, 'tarif commun') as son_tarif,
       to_char(j.date_jour, 'YYYY-MM') as mois,
       count(*) as journees,
       sum(j.montant) as total_actuel,
       count(*) * coalesce(r.tarif_journalier, public.tarif_remplacant_defaut())
         as total_si_on_applique,
       sum(j.montant) - count(*) * coalesce(r.tarif_journalier,
                                            public.tarif_remplacant_defaut()) as ecart
  from public.remplacant_journees j
  join public.remplacants r on r.id = j.remplacant_id
 group by r.matricule, r.nom_prenom, r.tarif_journalier, 4
having sum(j.montant) <> count(*) * coalesce(r.tarif_journalier,
                                             public.tarif_remplacant_defaut())
 order by abs(sum(j.montant) - count(*) * coalesce(r.tarif_journalier,
                                                   public.tarif_remplacant_defaut())) desc
 limit 300;


-- ▶ 3. LIGNE À LIGNE, POUR LES MOIS ENCORE OUVERTS
--   Un mois clôturé a été payé : on n'y touche pas sans le dire.
select c.name as societe,
       j.date_jour,
       r.nom_prenom as remplacant,
       e.nom_prenom as remplace,
       s.name as annexe,
       j.montant as montant_fige,
       coalesce(r.tarif_journalier, public.tarif_remplacant_defaut()) as tarif_actuel,
       coalesce(pp.statut::text, 'mois sans période') as etat_du_mois
  from public.remplacant_journees j
  join public.remplacants r on r.id = j.remplacant_id
  join public.companies c on c.id = j.company_id
  left join public.employees e on e.id = j.employee_id
  left join public.sites s on s.id = j.site_id
  left join public.periodes_paie pp
    on pp.company_id = j.company_id
   and pp.annee = extract(year from j.date_jour)::int
   and pp.mois = extract(month from j.date_jour)::int
 where j.montant <> coalesce(r.tarif_journalier, public.tarif_remplacant_defaut())
 order by j.date_jour desc
 limit 300;
