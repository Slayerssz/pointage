# Heure, Jour, Mois — et le reste du prompt

## Ce que j'ai lu avant de toucher à quoi que ce soit

**La paie d'aujourd'hui.** `generer_lignes_paie` calcule
`salaire_brut = salaire_base × jours_payés / jours_base`, puis
`net = salaire_brut + transport + panier + prime − dettes − retenues`.
La table `lignes_paie` porte DÉJÀ `salaire_brut`, `heures_effectuees`
et `heures_par_jour` : le mode Heure a de quoi s'écrire sans nouvelle
colonne de calcul.

**Un piège de vocabulaire, à dire tout de suite.** Le prompt demande de
renommer « Salaire de base » en « Salaire Brut ». Or `salaire_brut`
existe déjà et désigne autre chose : le prorata du mois. Deux sens
pour un mot dans un écran de paie, c'est une erreur de saisie qui
attend. Je renomme donc l'ÉTIQUETTE visible et je garde les deux
colonnes distinctes, en les nommant sans ambiguïté à l'écran :
« Salaire Brut » (ce qui est au contrat) et « Brut du mois » (ce que
le mois donne). Si vous préférez un autre mot, c'est une ligne à
changer.

**Jour travaillé.** La paie compte déjà `X05, X, X15, XX, RT, F, XF`
via `garde_valeur()`, plus congé et maladie s'ils sont payés. Je garde
exactement cette définition pour les modes Heure et Jour : changer la
règle ici changerait aussi la paie des agents au Mois.

## L'ordre dans lequel je prends les choses

Pas celui du prompt : celui du RISQUE. Ce qui touche à l'argent et ce
qui bloque des gens d'abord, le confort ensuite.

1. **La paie Heure / Jour / Mois** (partie 4). C'est de l'argent, c'est
   irréversible si c'est faux, et c'est la seule partie dont le prompt
   donne un résultat chiffré à vérifier : 191 h → 3 422,72 brut,
   3 192,03 net.
2. **Les deux bogues** : les sites qu'on ne peut pas confier dans
   certaines sociétés (1.3b), et « Agents automatisés » (3.5).
3. **L'interface superviseur** : retirer demi/double garde, annuler une
   saisie, retirer la proposition de salaire (1.1, 1.3).
4. **Les jours fériés** (2.3), la fiche employé et la fusion des
   Paramètres (3.2, 3.3, 3.4).
5. **Les vues du Pointage et la carte** (2.1), **l'arabe** (1.2), **les
   24 documents** (3.1), **les logos** (2.2).

## Ce que je sais déjà des parties lourdes

- **Les 24 documents** : 22 se lisent (`.docx`, 200 à 1 500 caractères
  chacun) ; **deux sont au vieux format `.doc` binaire** —
  « نموذج توبيخ أول » et « وكالة » — et ne se lisent pas de la même
  façon. Je les traiterai à part.
- **L'arabe** : ce n'est pas une traduction de quelques boutons, c'est
  tout l'espace superviseur, sens de lecture compris. Gros morceau.
- **La carte** : la clé Google Maps viendra de la configuration, jamais
  du code.

## La règle que je ne romps pas

Aucun mois validé ne change. Les taux utilisés sont enregistrés AVEC le
mois : changer un taux demain ne doit pas réécrire un mois signé hier.
