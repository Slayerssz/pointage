# Rectifications : la ville, les heures plafonnées, les postes

## Ce que j'ai trouvé avant de toucher

- **Les 191 heures existent déjà** : `parametres_paie.heures_mensuelles`
  vaut 191 par défaut depuis le BLOC 49, avec le bon raisonnement
  (44 h par semaine, samedi en demi-journée). Je n'ai donc pas à
  inventer le mois légal : à le faire PLAFONNER.
- **Aucun agent n'est en mode Jour** : les 917 sont au Mois. Le retrait
  ne déplace donc personne — mais le contrôle reste écrit, pour le
  jour où ce serait faux.
- **Il n'y a aucune table de connexions.** Rien n'enregistre qui s'est
  connecté, d'où, ni depuis quel poste. La partie 3 se bâtit entière.
- **La ville** : j'avais posé une `<datalist>`. Elle ne montre rien
  tant qu'on ne tape pas, et sur plusieurs navigateurs elle n'ouvre
  pas du tout. C'est le défaut que ce prompt corrige : il faut une
  vraie liste, une ville par ligne, qu'on parcourt à l'œil.

## Ce que je décide, et pourquoi

- **La priorité des trois façons de compter les heures** :
  1. les heures SAISIES pour ce mois-là dans la Paie — une main qui
     corrige passe avant tout calcul ;
  2. sinon le POINTAGE : jours payés × heures par jour ;
  3. sinon la FICHE : heures/jour × jours/semaine × 52 ÷ 12.
  Dans les trois cas, plafonné. Le plafond vient des paramètres, pas
  du code : « 191 » est une loi, et les lois changent.
- **L'arrondi à l'heure entière** avant le plafond : 190,67 doit
  donner 191 et non 190. C'est l'exemple du prompt.
- **Le mode Jour part des listes, pas de l'énumération** : PostgreSQL
  ne retire pas une valeur d'un `enum` sans recréer le type. La valeur
  reste inerte, comme « agent » au BLOC 82.
- **La règle de masquage sera elle-même journalisée et visible** des
  autres administrateurs. Un journal qu'on peut aveugler en silence
  n'est plus un journal : la règle existe, mais elle se voit.

## Les blocs

- **92** — les heures plafonnées, le mode Jour retiré, les paramètres.
- **93** — les connexions, les postes, et la règle de visibilité.
