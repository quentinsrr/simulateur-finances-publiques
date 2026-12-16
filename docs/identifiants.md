# Trouver un `dataset_id` ou un `resource_id`

Tous les identifiants se déclarent dans [`config/sources.yml`](../config/sources.yml) ; les
entités à pré-calculer dans [`config/perimetres.yml`](../config/perimetres.yml). Aucune
modification de code n'est nécessaire.

## Opendatasoft : OFGL et data.economie.gouv.fr (`dataset_id`)

Les deux portails tournent sous Opendatasoft (Explore API v2.1).

1. Ouvrir le jeu sur le portail, par exemple `https://data.ofgl.fr/explore/dataset/ofgl-base-gfp/`.
2. Le `dataset_id` est le segment après `/dataset/` : `ofgl-base-gfp`.
3. Ou via l'API de catalogue :

```bash
# Rechercher dans le catalogue
curl "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets?where=search(%22situation%20mensuelle%22)&select=dataset_id&limit=10"
# Voir les champs d'un jeu
curl "https://data.ofgl.fr/api/explore/v2.1/catalog/datasets/ofgl-base-gfp/records?limit=1"
# Lister les agrégats disponibles (utile pour config/mapping.yml)
curl "https://data.ofgl.fr/api/explore/v2.1/catalog/datasets/ofgl-base-gfp/records?select=agregat&group_by=agregat&limit=100"
```

Jeux OFGL utilisés : `ofgl-base-communes` (filtre `insee`), `ofgl-base-gfp` (filtre `siren`),
`ofgl-base-departements` (filtre `dep_code`), `ofgl-base-regions` (filtre `reg_code`).

## data.gouv.fr (`resource_id`)

Un **jeu** (dataset) contient plusieurs **ressources** (fichiers). L'API tabulaire et le
téléchargement direct se font par ressource.

1. Sur la page du jeu, onglet « Fichiers » : chaque fichier a un menu « Copier le lien » de la
   forme `https://www.data.gouv.fr/fr/datasets/r/<resource_id>`.
2. Ou via l'API :

```bash
curl "https://www.data.gouv.fr/api/1/datasets/608c055b35eb4e6ee20eb325/" \
  | python3 -c "import json,sys;[print(r['id'],r['format'],r['title']) for r in json.load(sys.stdin)['resources']]"
```

3. Vérifier si la ressource est indexée par l'API tabulaire :

```bash
curl "https://tabular-api.data.gouv.fr/api/resources/<resource_id>/data/?page_size=1"
# 404 ou erreur « Database error » => non indexée : le pipeline basculera seul sur le téléchargement
curl "https://tabular-api.data.gouv.fr/api/resources/<resource_id>/profile/"   # colonnes et types
```

Pour une ressource, renseigner aussi les noms de colonnes (`buyer_column`, `amount_column`,
`date_column`, `supplier_column`, `id_column`) tels qu'ils apparaissent dans le profil.

### Activer les subventions

L'entrée `subventions` de `sources.yml` est désactivée par défaut, car il n'existe pas de fichier
national consolidé. Pour l'activer, chercher un jeu au schéma SCDL « Subventions » publié par la
collectivité (recherche data.gouv.fr : `subventions schema scdl`), copier le `resource_id` du CSV,
puis passer `enabled: true`. Colonnes SCDL : `idAttribuant` (SIRET), `montant`, `dateConvention`,
`nomBeneficiaire`.

> Le pipeline n'exploite aujourd'hui que la ressource `decp`. Brancher `subventions` demande
> d'appeler `ingerer_commande_publique` avec cette ressource (même agrégation) et de l'afficher.

## geo.api.gouv.fr

Pas d'identifiant à configurer. Codes acceptés dans `perimetres.yml` :

| type | code | exemple |
|---|---|---|
| `commune` | code INSEE (pas le code postal) | `74012` |
| `epci`, `bloc_communal` | SIREN de l'EPCI | `200011773` |
| `departement` | code département | `33`, `2A` |
| `region` | code région | `75` |
| `etat` | `FR` | `FR` |

```bash
curl "https://geo.api.gouv.fr/communes?nom=Annemasse&fields=code,siren,codeEpci"
curl "https://geo.api.gouv.fr/epcis?nom=Bordeaux&fields=code,nom"
```

## Eurostat

Les jeux et postes sont listés dans `sources.yml` (bloc `eurostat`). Pour explorer un jeu :

```bash
curl "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/gov_10a_main?geo=FR&unit=MIO_EUR&sector=S13&time=2024&lang=FR"
```

Codes de secteurs : `S13` ensemble des administrations, `S1311` administrations centrales (État),
`S1313` administrations locales, `S1314` administrations de Sécurité sociale. Les codes `GF..`
suivent la nomenclature COFOG (fonctions des administrations publiques).

La dette par sous-secteur vient de `gov_10q_ggdebt` (4e trimestre = fin d'année) : `gov_10dd_edpt1`
et `gov_10dd_ggd` ne la ventilent par sous-secteur qu'à partir de 2020-2021.

## DREES (`data.drees.solidarites-sante.gouv.fr`)

Plateforme Opendatasoft (mêmes requêtes que l'OFGL). Jeux utilisés (bloc `drees` de `sources.yml`) :

- `305_les-comptes-de-la-protection-sociale` : prestations par risque (`ps_code`, E11-x) et régime
  (`si_code`), en M€. Détail par régime depuis 2020, totaux depuis 1959. `annee` est du texte :
  ODSQL refuse `>=` entre textes, il faut énumérer les années.
- `cns_sha` : comptes de la santé, fonction (`hc`) × financeur (`hf`) × prestataire (`hp`), en euros ;
  filtrer `hp="HP_0"` (tous prestataires).

## Budget de l'État (PLF)

Un jeu par loi de finances sur data.economie.gouv.fr (bloc `economie.budget_etat`, une entrée par
année avec le nom de ses champs, qui changent d'une année à l'autre). Chercher « PLF dépenses
selon nomenclatures destination et nature » dans le catalogue. La mission `RD` (remboursements et
dégrèvements) est exclue par défaut des totaux.

## Autres jeux Eurostat

- `gov_10a_taxag` : impôts et cotisations par administration bénéficiaire (`sector` S1311, S1313,
  S1314, S212 = institutions de l'UE). Le total des prélèvements obligatoires est le poste
  `D2_D5_D91_D61_M_D995`. Liste des postes : bloc `eurostat.postes_impots`.
- Comparaison européenne : la liste `eurostat.europe` donne les pays (codes Eurostat, dont
  `EA20` zone euro et `EU27_2020`) ; valeurs en % du PIB. Jeux complémentaires (bloc
  `eurostat.europe`) : `spr_pns_ben` (bénéficiaires de pensions, `OLD_SRV`), `spr_exp_pens`
  (pensions versées en M€ : `OLD`, `AOLD`, `PART`, `SRV`), `demo_pjanind` (`OLDDEP1`),
  `nama_10_pc` (`CP_PPS_EU27_2020_HAB`), `irt_lt_mcby_a` et `irt_lt_mcby_m` (taux à 10 ans,
  critère de convergence ; périodes mensuelles `AAAA-MM`). Un jeu sans observation n'est pas écrit.

## Exécution du budget de l'État

`situations-mensuelles-budgetaires-series-longues` (DGFiP) : 26 lignes, une colonne `JJ_MM_AAAA`
par mois, en cumul depuis le 1er janvier. La colonne du 31 décembre donne l'exécution de l'année.

## Insee (Banque de données macroéconomiques)

API SDMX sans clé : `https://bdm.insee.fr/series/sdmx/data/SERIES_BDM/<idBank>`. Les idBank se
trouvent sur insee.fr (page de la série) ou en listant un flux, par exemple
`/data/CNA-2020-PIB?startPeriod=2024`. Utilisés : `011779992` (PIB en valeur, M€) et `011779990`
(indice de prix du PIB, base 100 en 2020), depuis 1949.

## Carte des départements et des régions

- Contours : `https://etalab-datasets.geo.data.gouv.fr/contours-administratifs/latest/geojson/departements-1000m.geojson`
  (mis en cache, projeté en SVG par `finsim.carte.projeter` ; 975, 977, 978 et 98x écartés).
- Valeurs : OFGL `ofgl-base-departements-consolidee`. `exer` est une date : filtrer avec
  `year(exer) >= 2022`, pas `exer="2024"` (HTTP 400). Codes propres : `67A` (Collectivité
  européenne d'Alsace, affichée sur 67 et 68), `691` (métropole de Lyon) ; la Corse, la Martinique
  et la Guyane sont absentes.
- Régions : bloc `carte.regions` (`ofgl-base-regions-consolidee`, champs `reg_code` / `reg_name`,
  contours `regions-1000m.geojson`). Mayotte n'a pas de ligne région (collectivité unique).
- Recoupements (bloc `croisements`, module `finsim.croisements`) :
  - DREES `619_indicateurs-financiers` (enquête Aide sociale) : `value` est du texte ; codes
    `6AE` = Alsace (67A), `69M` = métropole (691), `69D` = Rhône hors métropole, `69` = les deux
    (écarté). Concordance 2024 avec l'OFGL : médiane DREES/OFGL 1,12 (RSA brut), 1,02 (APA), 1,01 (PCH).
  - CNAF `s_ben_dep` (data.caf.fr) : une ligne par mois et département, `indfoy_rsa`,
    `indmtt_rsa` (euros du mois) ; certains mois publiés en double (ancien et nouveau nom de
    région) : dédoublonner sur (département, mois). Montant annuel = somme des 12 mois ;
    concordance 2024 avec l'OFGL : médiane 0,98. Donne le RSA payé par l'État là où il est
    recentralisé (93, 66, 09, outre-mer), que l'OFGL affiche à zéro.

## Effectifs de la fonction publique

Non intégrés : la DGAFP et l'Insee (SIASP) publient ces séries sous forme de classeurs, sans API
stable. À reprendre si un jeu tabulaire apparaît sur data.gouv.fr.

## Index des impôts (`sources.impots`)

- **Insee, tableau 3.217** « Principaux impôts par catégorie » (comptes nationaux, base 2020) : un xlsx
  par édition, à l'adresse `https://www.insee.fr/fr/statistiques/fichier/<id>/t_3217_fr.xlsx`, où `<id>`
  est celui de la page « Dépenses et recettes des administrations publiques en AAAA ». Lu sans pandas
  (`finsim.impots.lire_xlsx`). Le libellé est dans la colonne qui précède la première année.
- **Taxes affectées** : `plf2024-v-and-m-t1-liste-des-taxes-affectees` (data.economie). Colonnes
  sans nom : `empty3` bénéficiaire, `empty4` taxe, `empty5`/`empty8`/`empty11` montants N-2/N-1/N,
  `empty12` plafond N. Ce jeu a perdu la colonne « Référence juridique » : elle est reprise du
  classeur 2023 (`references_xlsx`), par libellé. budget.gouv.fr bloque les téléchargements
  automatiques : les éditions plus récentes ne sont accessibles qu'à la main.
- **Dépenses fiscales** : `plf-2026-budget-vert`, lignes `type_depense = "Dépenses fiscales"`.
  Certaines niches y sont découpées en parts (« - part artificialisante 16 % ») : l'export les
  réunit par `code_depense`.
- Les trois listes ne s'additionnent pas (une taxe affectée est souvent une fraction d'un grand impôt).
