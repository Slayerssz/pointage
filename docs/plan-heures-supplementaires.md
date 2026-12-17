# Heures supplémentaires, simulateur, et le reste

## Étape 0 : ce que le code dit déjà

**Les deux lettres existent**, et elles valent déjà DOUBLE en journées :

| Lettre | Libellé | `garde_valeur` |
|---|---|---|
| `XX` | Travaillé deux gardes | 2 |
| `RT` | Repos travaillé (compte double) | 2 |

Je n'ai donc rien à inventer : il reste à **séparer** ce qui est déjà
compté double. Une journée `XX` ou `RT` = **une garde normale + une
garde supplémentaire**. L'heure supplémentaire vaut donc
`heures_par_jour` par journée marquée, et le compte des JOURNÉES ne
bouge pas — sans quoi la paie au Mois changerait, ce qui est interdit.

**Les bibliothèques pour la tâche 8 ne sont pas là** : pas de lecteur
`.docx`, pas de lecteur PDF, pas d'O.C.R. Voir plus bas.

## Les décisions que je prends

- **Majoration à 0 %** par défaut, comme demandé : l'heure
  supplémentaire est payée au taux normal tant que personne n'a fixé
  le taux légal. C'est un réglage, visible, à décider par le
  propriétaire.
- **`RT` = 1 normale + 1 supplémentaire**, et non 0 + 1 : la journée
  compte déjà double aujourd'hui, et la ramener à une seule changerait
  la paie des agents au Mois.
- **L'interrupteur des explications ira dans Réglages**, par poste :
  c'est un confort de lecture, comme la taille du texte, et il vit
  déjà là. Il s'applique tout de suite.

## Ce que j'ai trouvé dans les pièces jointes

- **20** y sont déjà (celles du BLOC 89).
- **9 nouveaux modèles** à ajouter.
- **4 sont des copies REMPLIES** portant le nom d'une personne —
  حسن امين, فرحات كلثوم, احمد الوكيلي, et une « - Copie ». En faire des
  modèles mettrait leur nom sur tous les papiers du groupe. Je les
  laisse de côté et je les signale.
- **2 portent l'extension `.docx` mais sont encore au vieux format
  binaire** : converties ici, comme la dernière fois.

## La tâche 8, honnêtement

Lire un `.docx` en gardant sa mise en page, lire un PDF avec la
position de chaque mot, faire de l'O.C.R. en arabe ET en français sans
service externe, et bâtir un éditeur de documents avec tableaux,
images et sens de lecture : c'est un logiciel en soi, pas une tâche.
Aucune des bibliothèques nécessaires n'est installée.

Je livre donc ce qui tient debout et je dis ce qui ne tient pas, plutôt
que de poser une coquille qui aurait l'air de marcher.
