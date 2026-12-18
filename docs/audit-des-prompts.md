# Audit des prompts — ce qui manquait

Relu le 18 décembre 2026 : les huit prompts envoyés du 9 au 17 décembre,
point par point, chaque exigence vérifiée dans le code (et non de mémoire).

Le propriétaire avait raison : plusieurs choses n'étaient pas faites, ou
seulement à moitié. Elles sont listées ici, avec ce qui a été fait depuis.

Les points absents de cette liste ont été vérifiés et sont présents.

## Prompt du 11 décembre — réglages

| Demande | État |
|---|---|
| Langue arabe pour **tout** le logiciel (pas seulement l'espace superviseur) | Manquant — l'écran Réglages le disait lui-même : « la traduction n'est pas faite » |

## Prompt du 13 décembre — espace superviseur

| Demande | État |
|---|---|
| Ne jamais perdre une saisie : garder sur le téléphone si le réseau tombe, et renvoyer | Manquant |
| Le superviseur crée un **nouveau** remplaçant (nom, téléphone, C.I.N.) | Manquant — il ne pouvait que choisir un existant |
| L'administrateur **rouvre** une fiche vérifiée (avec motif) | Manquant |
| L'administrateur **verrouille / déverrouille** une fiche | Manquant |
| « Remplacer le superviseur » (passer les sites de A à B) | La fonction existait en base, **aucun bouton** ne l'appelait |
| « Valider le mois » prévient des fiches soumises / retournées / manquantes, des sorties et propositions en attente | Manquant — seules les photos en attente étaient comptées |
| Accueil du superviseur : compteur de ses demandes en attente | Manquant |

## Prompt du 15 décembre — fériés

| Demande | État |
|---|---|
| Le contour coloré des jours fériés sur la **fiche de pointage imprimée** | Manquant — présent sur la grille et la fiche du superviseur seulement |

## Prompt du 17 décembre (matin) — heures sup., explications, documents

| Demande | État |
|---|---|
| Heures supplémentaires sur le **bulletin**, les **exports** et la **réconciliation** | Manquant — seulement dans la colonne de la Paie et sous le nom au pointage |
| L'interrupteur des explications agit sur **tout le logiciel** | Partiel — un seul écran (la fiche employé) |
| Import : glisser-déposer | Manquant |
| Import : refuser les fichiers à macros (.docm) et les fichiers trop lourds (20 Mo) | Manquant |
| Import : garder le **fichier d'origine** avec le modèle | Manquant — seul son nom était gardé |
| Import : détecter aussi C.N.S.S., A.M.O., date et lieu de naissance, téléphone, date d'embauche, site, horaire, salaire, ville, I.C.E. / R.C. | Manquant |
| Import : niveau de confiance de chaque champ | Manquant |
| Import : accepter, rejeter, ajouter un champ, et le **relier à une donnée** (fiche employé, société, date, saisie libre) | Manquant — on pouvait seulement nommer un trou |
| Import : reconnaître dans le texte le nom de la société et des agents | Manquant |
| Recherche dans le **texte** des documents | Manquant — la recherche ne lisait que le nom |
| Éditeur : insérer un champ depuis une liste | Manquant |
| Modifier **une seule fois** un document généré, avant impression, sans toucher au modèle | Manquant |
| Garder une **copie figée** de chaque document généré | Manquant |

## Prompt du 17 décembre (soir) — la règle des heures

| Demande | État |
|---|---|
| Toute heure au-delà du total mensuel de l'agent est une heure supplémentaire, **à la paie** | Manquant — seul le **simulateur** l'appliquait ; la paie gardait l'ancienne règle, et le bulletin ne versait pas ce que le simulateur annonçait |
| Les heures du **samedi** comptent dans le total mensuel **à la paie** | Manquant — seul le simulateur les lisait |
| La majoration des heures au-delà du plafond, **lue par la paie** | Manquant — réglable, mais jamais lue |

## Trouvé en chemin — hors des prompts

| Défaut | Conséquence |
|---|---|
| La ligne de **TOTAL de l'export Excel de la paie** était décalée d'une colonne | Sous « NET À PAYER » s'affichait le total des **autres retenues** ; le vrai net tombait sous « Règlement ». Présent dans la version en ligne. |
| Le **récapitulatif** et le **bulletin** lisaient le brut sur la seule ligne 001 | Une fois les heures sup. séparées, leur total aurait été trop bas |

## Ce qui n'est pas possible tel quel, et pourquoi

- **Garder la mise en page exacte** d'un Word importé (polices, tableaux, images,
  en-têtes) : le logiciel garde le texte, sa structure et le sens de lecture.
  Reproduire Word à l'identique demande un moteur de rendu de Word ; le fichier
  d'origine est désormais conservé, on peut donc toujours le retrouver.
