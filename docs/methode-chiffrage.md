# Méthode de chiffrage des programmes 2027

Ce document décrit comment le simulateur chiffre lui-même l'effet des programmes présidentiels
sur le solde public. Les paramètres sont dans `config/chiffrage.yml`, le calcul dans
`src/finsim/chiffrage.py`, le résultat dans `web/data/programmes_chiffrage.json`.

## Principe : un seul calcul, des règles communes et sourcées

- **Inventaire** : la liste des mesures et les montants que les candidats annoncent (relevé
  chiffrage2027.fr, CC BY 4.0, cité comme source). Aucune valeur ni appréciation calculée par
  ce relevé n'est reprise : ni ses montants retenus, ni ses catégories, ni ses fragilités.
- **Même calcul pour chaque ligne de chaque candidat**, en trois étages :
  1. *effet statique* : fiche de calcul sur une assiette officielle, ou montant annoncé corrigé
     par la règle d'incertitude commune ;
  2. *réactions des comportements* : part conservée selon la famille de la mesure ;
  3. *effet sur l'activité* : net = X × (1 − s × m), multiplicateur m de la famille,
     semi-élasticité du solde s (0,55 à 0,65 pour la France, Commission européenne).
- **Règles économiques communes** dans `config/regles_economiques.yml` : familles (impôts sur
  le capital, sur les entreprises, sur les ménages, cotisations, TVA et accises, transferts,
  masse salariale, investissement, fonctionnement, sans mesure précise), avec pour chacune une
  fourchette de comportement et de multiplicateur et ses sources ; classement des mesures par
  motifs ; obstacles juridiques établis (Conseil constitutionnel, traités, directive TVA).
  Les mêmes règles s'appliquent aux prélèvements et dépenses du site (page `regles.html`).
- **Toujours une fourchette**, et la part du programme recalculée sur assiette.

Le chiffre principal affiché (simulation, encarts) est l'effet après comportements : l'effet
sur l'activité est traité dans l'éventail des trajectoires de dette, et publié à part.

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

## Lignes sans fiche : règle d'incertitude commune

Elles partent du montant annoncé, multiplié par (bas, centre, haut) :

| Ligne | Facteurs |
|---|---|
| Économie ou recette sans mesure précise (famille « non affecté ») | 0 / 0 / 1 |
| Économie ou recette d'une mesure précise | 0,5 / 0,75 / 1 |
| Coût | 1 / 1,15 / 1,5 |

Une économie sans levier n'est pas comptée au centre ; un coût annoncé est au moins ce coût, et
les dépassements sont plus fréquents que les bonnes surprises. Une mesure qui se heurte à un
obstacle juridique établi compte 0 au centre, entre 0 et sa valeur aux bouts.

## Ce qui n'est pas compté

- Les effets d'offre de long terme (au-delà de cinq ans) : emploi des seniors après un recul de
  l'âge, offre de travail après une baisse de prélèvements.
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
