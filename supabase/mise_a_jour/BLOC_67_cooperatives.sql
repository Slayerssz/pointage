-- ============================================================
-- BLOC 67 — Les deux coopératives reprennent leur nom entier
-- À exécuter après le BLOC 66. Une instruction à la fois.
--
-- « EDEN VERT SERVICE » et « AL SAFAE EL MAGHREB » ne sont pas des
-- sociétés : ce sont des coopératives, et leurs papiers le disent.
-- Le logiciel les appelait par leur nom court — celui de la reprise
-- des fichiers, en 2026 — et ce nom ressortait tel quel sur les
-- contrats, les bulletins et les reçus.
--
-- LE NOM EST ÉCRIT À UN SEUL ENDROIT : la ligne de la société dans
-- « companies ». Tout le reste y renvoie par son identifiant — les
-- employés, les sites, les périodes de paie, les bulletins déjà
-- validés. Le renommer ici le renomme partout, hier compris, et ne
-- déplace pas une seule ligne.
--
-- Le logiciel, lui, reconnaît les deux écritures : « COOPERATIVE EDEN
-- VERT SERVICE » retombe sur la même identité légale, le même logo et
-- le même modèle de contrat que « EDEN VERT SERVICE ». Les accents et
-- la casse ne comptent pas dans cette comparaison. Rien à faire donc
-- du côté des en-têtes.
-- ============================================================

update public.companies
set name = 'Coopérative Eden Vert Service'
where upper(name) in ('EDEN VERT SERVICE', 'COOPERATIVE EDEN VERT SERVICE');

update public.companies
set name = 'Coopérative Al Safae el Maghreb'
where upper(name) in (
  'AL SAFAE EL MAGHREB', 'AL SAFAE EL MAGHRIB',
  'COOPERATIVE AL SAFAE EL MAGHREB', 'COOPERATIVE AL SAFAE EL MAGHRIB'
);

-- Vérification : les deux lignes, et ce qu'elles emportent.
select c.name,
       (select count(*) from public.employees e where e.company_id = c.id) as employes,
       (select count(*) from public.sites s where s.company_id = c.id) as sites
from public.companies c
where c.name in ('Coopérative Eden Vert Service', 'Coopérative Al Safae el Maghreb')
order by c.name;
