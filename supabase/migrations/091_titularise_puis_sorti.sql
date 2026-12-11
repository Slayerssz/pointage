-- ============================================================
-- BLOC 75 — Le titularisé qui est parti ensuite reste titularisé
-- À exécuter après le BLOC 74. Une instruction à la fois. Très court.
--
-- CE QUI RESTAIT. Le BLOC 73 retrouvait la date de titularisation des
-- jokers d'avant le BLOC 70 en cherchant un employé du même nom —
-- mais seulement un employé ENCORE EN POSTE.
--
-- Adnane Khalife a été titularisé le 1er novembre, puis il est sorti le
-- 30. L'employé né de sa fiche porte donc une date de sortie, le
-- rapprochement l'a sauté, et il est resté dans la liste des
-- remplaçants — exactement le cas signalé.
--
-- LA RÈGLE JUSTE : avoir quitté la société plus tard ne remet personne
-- dans le vivier des jokers. Ce qui compte est qu'il ait pris un poste,
-- pas qu'il l'occupe encore.
--
-- Les mois passés continuent de le montrer comme joker : c'est ce
-- qu'il était en octobre, et les états déjà sortis restent vrais.
-- ============================================================

update public.remplacants r
   set titularise_le = t.date_embauche,
       titularise_employee_id = t.id
  from (
    select distinct on (r2.id) r2.id as remplacant_id, e.id, e.date_embauche
      from public.remplacants r2
      join public.employees e
        on e.archive_le is null
       and (upper(trim(e.nom_prenom)) = upper(trim(r2.nom_prenom))
         or (e.cin is not null and r2.cin is not null
             and upper(trim(e.cin)) = upper(trim(r2.cin))))
     where r2.titularise_le is null
       and not r2.actif
       and e.date_embauche is not null
     -- Celui qui est encore en poste d'abord ; sinon le plus récemment
     -- embauché. Une personne réembauchée deux fois garde la date de
     -- la fois où elle a pris le poste pour de bon.
     order by r2.id,
              (e.date_sortie is null) desc,
              e.date_embauche desc
  ) t
 where r.id = t.remplacant_id;

-- Vérification : qui reste dans la liste sans être titularisé.
select r.nom_prenom,
       r.actif,
       r.titularise_le,
       (select count(*) from public.employees e
         where e.archive_le is null
           and upper(trim(e.nom_prenom)) = upper(trim(r.nom_prenom))) as employes_du_meme_nom
  from public.remplacants r
 where r.archive_le is null
   and not r.actif
   and r.titularise_le is null
 order by r.nom_prenom;
