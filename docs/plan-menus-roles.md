# Menus, rôles, et le Superviseur introuvable

## Ce que le code dit déjà (relevé avant de toucher à quoi que ce soit)

**Le rôle Superviseur n'est pas absent : il est inatteignable.** Deux
verrous, l'un derrière l'autre.

1. `src/pages/admin/UsersPage.tsx` écrit la liste des rôles À LA MAIN :
   un `type Role` ligne 10, un tableau de libellés ligne 24, un de
   couleurs ligne 34, et sept `<option>` ligne 313. `superviseur` ne
   figure dans aucun des quatre.
2. Même corrigé, le serveur refuserait : `admin_creer_utilisateur` et
   `admin_modifier_utilisateur` (dernière définition au BLOC 41)
   valident contre une liste écrite en dur qui s'arrête à `owner`.
   Le message serait « Rôle invalide ».

C'est pourquoi aucun site n'est autonome aujourd'hui : sans compte
superviseur, tout le BLOC 76 dort.

**« Pointeur » est le LIBELLÉ du rôle `agent`**, pas un rôle à part.
Deux comptes le portent, tous deux actifs, tous deux à zéro pointage :
`adam` et `supervisor1` — ce dernier étant, à l'évidence, la tentative
de créer un superviseur avec la seule case qui s'offrait.

## Les décisions que je prends, et pourquoi

- **La liste des rôles descend en base** (`roles_attribuables()`), et
  l'écran la lit. C'est la cause de fond : une liste écrite à la main
  dans un écran se désynchronise de la base au premier rôle ajouté.
  Corriger seulement l'oubli du jour laisserait le piège en place.
- **`agent` disparaît des listes, pas de l'énumération.** PostgreSQL ne
  sait pas retirer une valeur d'un `enum` sans recréer le type — donc
  sans réécrire une colonne dont dépend toute la base. La valeur reste
  dans le type, inerte : aucun code ne l'accepte plus, aucun compte ne
  la porte. C'est la seule façon non destructrice.
- **`supervisor1` devient `superviseur`**, et non `validator`. La
  consigne dit de migrer les Pointeurs vers l'utilisateur normal, mais
  ce compte-là était une tentative de superviseur : lui donner le
  Bureau lui ouvrirait les employés, les sites et la validation du
  pointage, c'est-à-dire PLUS que ce qu'on voulait lui donner. Le rôle
  superviseur est plus étroit : c'est le choix prudent des deux.
  `adam` passe à `validator`, comme demandé.
- **Mon écran « Espace superviseur » devient la quatrième carte** de la
  nouvelle section (réglages + tableau du jour). Il a été écrit après
  la rédaction de ce prompt, qui n'en nomme donc que trois ; le perdre
  serait perdre l'heure limite et la porte de secours.

## Les blocs

- **BLOC 82** — `roles_attribuables()` ; les trois fonctions de compte
  consultent cette liste ; `superviseur` entre, `agent` sort ; migration
  des deux comptes ; sauvegarde préalable des rôles dans une table.

## Les écrans

| Nouvelle section | Cartes | Qui la voit |
|---|---|---|
| **Gestion** | Utilisateurs · Entreprises · Analytics | administrateurs seuls |
| **Espace superviseur** | Fiches superviseurs · Propositions de salaires · Superviseurs · Réglages | carte par carte (voir ci-dessous) |
| **Paie** | *(ses écrans)* · Validation de paiement | comme aujourd'hui |

Dans « Espace superviseur » : *Fiches superviseurs* aux administrateurs
et aux utilisateurs qui vérifient ; *Propositions*, *Superviseurs* et
*Réglages* aux administrateurs seuls. L'entrée de menu ne paraît que
si le compte a droit à au moins une carte.

Toutes les anciennes adresses redirigent vers la bonne carte, filtres
compris — comme `/sorties` redirige déjà vers `/sortie?vue=sorties`.

## La recette

Administrateur, utilisateur normal, superviseur ; téléphone et bureau ;
chaque entrée, chaque carte, chaque « retour », et les anciennes URL.
