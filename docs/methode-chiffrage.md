# Méthode de chiffrage des programmes 2027

Ce document décrit comment le simulateur chiffre lui-même l'effet des programmes présidentiels
sur le solde public. Les paramètres sont dans `config/chiffrage.yml`, le calcul dans
`src/finsim/chiffrage.py`, le résultat dans `web/data/programmes_chiffrage.json`.

## Principe : ne rien prendre pour argent comptant

- **chiffrage2027.fr sert d'inventaire, pas de source de montants.** On reprend la liste des
  lignes de chaque programme, leur sens (améliore ou dégrade le solde), la catégorie qui décrit
  la ligne et le montant que *le candidat* annonce. La valeur que chiffrage2027 retient n'entre
  dans aucun de nos calculs ; elle n'est affichée qu'à titre de comparaison.
- **Le montant du candidat n'est pas une preuve.** Il sert de point de départ pour les lignes
  que nous n'avons pas encore rechiffrées. Il est alors corrigé par une règle écrite à l'avance,
  la même pour tous, sans considération du candidat.
- **Chaque grosse ligne est recalculée** sur une assiette officielle (Insee, DGFiP, DREES,
  Eurostat, Commission européenne, OCDE), le plus souvent tirée des données déjà publiées sur
  le site. Chaque paramètre a une valeur basse et une valeur haute, et sa source ; une hypothèse
  de méthode est dite telle (`verifie: false`).
- **Toujours une fourchette.** Un chiffre unique masque l'incertitude. On publie le bas, le
  centre et le haut, et la part du programme que nous avons réellement rechiffrée.

Unité : milliards d'euros par an, au niveau atteint en 2032. Signe : positif quand le solde
public s'améliore (économie, recette), négatif quand il se dégrade (dépense, baisse d'impôt).

## Lignes rechiffrées : les fiches

Une fiche est une somme de termes ; chaque terme est un produit de facteurs positifs, par
exemple « postes supprimés × coût moyen d'un agent × part restant économisée × part atteinte
en 2032 ». Pour chaque facteur on donne un minimum et un maximum :

- bas = produit des minimums, haut = produit des maximums ;
- centre = produit des milieux.

Les facteurs reviennent toujours aux mêmes questions :

1. **Assiette** : combien pèse aujourd'hui ce que la mesure touche (masse salariale publique,
   CSG sur les revenus d'activité, allocation chômage versée, solde net avec l'UE…) ?
2. **Changement** : quelle part de cette assiette la mesure modifie, et de combien ?
   Quand le texte du candidat se lit de deux façons, les deux lectures font les deux bouts.
3. **Réactions** : quelle part du gain mécanique reste une fois que les gens, les entreprises
   ou l'administration se sont adaptés (heures supplémentaires et sous-traitance après une
   suppression de postes, report vers le RSA après une baisse de l'indemnisation chômage,
   départs et optimisation après une hausse d'impôt sur le patrimoine) ?
4. **Calendrier** : quelle part est atteinte en 2032 (départs à la retraite pour les postes,
   engagements déjà signés pour l'aide au développement) ?

Une fiche peut être plafonnée au montant annoncé (`plafond_annonce`) quand la mesure ne peut
pas rapporter plus que ce que le candidat vise.

Les lignes que **le candidat ne chiffre pas** ont aussi besoin d'une fiche : sinon elles
seraient hors du total, ce qui avantagerait les programmes les moins chiffrés. Celles qui n'en
ont pas encore sont listées à part, avec leur sens, et le total est déclaré incomplet.

## Lignes non encore rechiffrées : les règles

Elles partent du montant annoncé, multiplié par trois facteurs (bas, centre, haut) selon la
catégorie de la ligne :

| Catégorie | Économie ou recette | Dépense ou baisse d'impôt |
|---|---|---|
| Non documentée (aucun levier décrit, « économies à trouver », effet de croissance) | 0 / 0 / 1 | 1 / 1 / 1 |
| Choix de dépense (enveloppe fixée par le candidat) | 0,5 / 0,75 / 1 | 1 / 1 / 1 |
| Décrite mais non vérifiée par nous | 0,5 / 0,75 / 1 | 1 / 1,15 / 1,5 |
| Nulle en 2032 (ponctuelle, neutre, hors programme) | 0 | 0 |

L'asymétrie est voulue. Une économie sans levier n'est pas comptée au centre. Un coût annoncé
par le candidat est au moins ce coût, et les dépassements sont plus fréquents que les bonnes
surprises. Les facteurs sont dans `config/chiffrage.yml` (`regles`) et s'appliquent à tous.

**Mesures juridiquement fragiles** (contraires à la Constitution ou au droit de l'UE selon
l'analyse disponible) : 0 au centre, entre 0 et la valeur calculée aux bouts.

## Ce qui n'est pas compté

- Les effets macroéconomiques (croissance, multiplicateurs) : ils sont traités à part dans
  l'éventail des trajectoires de dette, avec des hypothèses communes à tous.
- L'inflation : tout est en euros constants. Une indexation sur les prix coûte zéro.
- Les effets de second tour d'une mesure sur une autre (une hausse du SMIC sur les
  allègements de cotisations par exemple), sauf quand une fiche le dit.

## Vérifier et faire évoluer

- `tests/test_chiffrage.py` contrôle les fiches (bornes ordonnées, une ligne par fiche au plus),
  les règles, et le résultat sur un petit programme fictif.
- Pour rechiffrer une ligne : ajouter une fiche dans `config/chiffrage.yml` avec l'identifiant
  de la ligne (`mesure_id` de l'inventaire), puis `finsim export`.
- Priorité : les lignes listées « non chiffrées », puis les plus grosses lignes passées par
  une règle, puis les hypothèses `verifie: false` à remplacer par une source primaire.
