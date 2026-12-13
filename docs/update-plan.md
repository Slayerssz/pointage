# Espace Superviseur — relevé du code et plan

*Écrit le 13 décembre 2026, avant d'écrire une ligne de la partie B.*

## 1. Ce que le logiciel est aujourd'hui

**Pile.** React 19 + Vite + Tailwind v4, React Router, TanStack Query.
Supabase (Postgres) pour la base, l'authentification et les fonctions.
Vercel sert la branche `claude/groupe-triple-a-pointage-cu7q2i`. PWA
déjà en place (`vite-plugin-pwa`, `dist/sw.js` au build).

**Mobile.** L'application est responsive au sens de Tailwind — la barre
du bas (`AU_PLUS_EN_BAS`) existe déjà pour les petits écrans, les listes
de la paie ont une version « cartes » (`CartePaie`) à côté du tableau.
Mais ce sont des écrans de bureau rétrécis : la grille de pointage fait
1 500 px de large et défile horizontalement, les Paramètres sont des
onglets larges. **Un espace conçu pour le téléphone n'existe pas.**

**Rôles.** `profiles.role` : `agent`, `validator`, `paie`, `rh`,
`admin`, `owner`, `dev`. Le « Pointeur » du prompt est `validator`.
Les droits se vérifient en base (`exiger_role`, `peut_pointer`,
`peut_voir_societe`, `exiger_section`, `exiger_poste`) ET à l'écran
(`RequireRole`, `ongletsDuRole`). Les sections visibles par compte
passent par `sections_logiciel` / `permissions_sections`.

**Sociétés.** `companies`, choisies à la connexion ; accès par compte
via `acces_societes` (vide = tout voir). Le titre de la fenêtre porte le
nom de la société.

**Lieux.** `sites_principaux` (regroupements) et `sites` (les annexes,
`site_principal_id` nullable, `ordre`, `saisie_avant_jour`).

**Pointage.** `pointages` (une ligne par agent et par jour) :
`type_garde` parmi `X05, X, X15, XX, RT, M, C, CS, AJ, F, XF, R`,
`status` (`validated`, `pending`, `refused`), et **`origine`**
(`manuel` / `auto`, BLOC 69) posée par un déclencheur. `marquer_present`
écrit une case ; `assert_mois_ouvert` refuse un mois clos.

**Automatisation.** `automatisations`, `automatisations_agents`,
`automatisations_sites` (BLOC 73-74) : nom libre, jours de repos,
lettres, par agent ou par site, jour après jour.

**Mois.** `periodes_paie` : `ouvert` → `pointage_valide` →
`paie_validee`, avec `reouverture_demandee`. `generer_lignes_paie`
refait la paie d'un mois à partir de son seul pointage.

**Le reste.** `remplacants` (+ `remplacant_journees`, titularisation),
`sorties` et `sorties_controles`, `notes` typées, `validations_paiement`
et `paiements_agents`, documents RH (modèles dans le logiciel).

**Journal.** `journal` existe (écran Journal, rôles `owner`/`dev`).

## 2. Ce que je réutilise, ajoute, change

### Réutiliser tel quel
- Les lettres de garde — **aucun statut nouveau**.
- `pointages` et son déclencheur d'origine : une fiche vérifiée écrit
  des cases ordinaires, donc **la paie n'a rien à changer**.
- `peut_voir_societe`, `exiger_role`, `assert_mois_ouvert`.
- `notes` typées pour les notes du superviseur.
- `sorties` pour la sortie une fois approuvée.
- `remplacants` et ses règles (partagés, espèces, titularisation).

### Ajouter (tables)
`superviseur_societes`, `superviseur_sites`, `superviseur_permissions`,
`fiches_presence`, `fiches_presence_lignes`, `jours_planifies`,
`propositions_salaire`, `demandes_sortie`. Toutes portées par
`company_id`, toutes en RLS, toutes écrites par des fonctions
`security definer`.

### Ajouter (rôle)
`superviseur` dans l'énumération `user_role`. **Tant qu'aucun compte ne
le porte, rien ne change** : pas d'entrée de menu, pas de route
atteignable, tous les sites traditionnels.

### Changer (le moins possible)
- `marquer_present` : refuser la saisie ordinaire d'un Pointeur sur un
  site autonome (corrections et fiches manquantes exceptées).
- Le menu : deux entrées de plus pour l'administrateur et le Pointeur.
- `App.tsx` : un groupe de routes `/superviseur/...` avec sa propre
  mise en page.

## 3. Le mode d'un site, et d'où il vient

Le mode ne se range pas dans une colonne : **il se déduit** des
affectations actives à une date donnée.

```
mode(site, jour) = « autonome » s'il existe une affectation
                   superviseur_sites couvrant ce site (ou son site
                   principal) à cette date ; « traditionnel » sinon.
```

C'est ce qui permet qu'un site bascule en cours de mois sans toucher aux
jours d'avant : la question se pose jour par jour, et la réponse d'hier
ne change pas.

## 4. Ordre de construction

1. **SQL** : rôle, tables, permissions effectives, cycle de vie des
   fiches, écriture dans `pointages` à la vérification. Avec ses tests.
2. **Garde-fous** : routes `/superviseur`, refus côté serveur.
3. **Écran du superviseur** : accueil, fiche du jour, soumission.
4. **File de vérification** du Pointeur.
5. **Administration** : comptes, affectations, permissions.
6. Le reste : planification, propositions de salaire, demandes de
   sortie, tableau de bord, journal.

## 5. Ce que je tiens pour acquis (à corriger si je me trompe)

- « Pointeur » = rôle `validator`.
- Un superviseur ne voit **aucun** écran de bureau : il n'a que
  `/superviseur/...`.
- La fiche porte sur une **annexe** (`sites.id`), puisque c'est à elle
  que les agents sont rattachés ; « affecter un site principal » affecte
  toutes ses annexes, présentes et futures.
- L'heure limite et « aujourd'hui » se calculent **en base**, à
  Casablanca.
- Une fiche vérifiée écrit des cases `origine = 'manuel'` : une
  automatisation ne les reprend jamais.
