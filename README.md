# Simulateur de finances publiques

Application web qui part des **comptes exécutés** publiés en open data (État, régions,
départements, EPCI, communes) et projette recettes, dépenses, solde et dette selon des
**hypothèses explicites** : leviers par poste, hypothèses macroéconomiques et presets.
Chaque valeur affichée est marquée **réelle** (année de base, source publique) ou
**projection** (calcul du moteur).

## Pages

| Page | Contenu |
|---|---|
| `index.html` | **L'essentiel** (page d'accueil) : dépense, prélèvements, déficit, dette, intérêts, taux à 10 ans, prestations sociales, masse salariale publique ; sur 100 € de dépense ; France, zone euro et Allemagne côte à côte. Chaque chiffre renvoie à sa page. |
| `argent.html` | **D'où vient l'argent, où va-t-il** : rubans recettes (TVA, impôt sur le revenu et CSG, cotisations…) et déficit → administrations publiques → politiques publiques → sous-postes (clic pour déplier), ou → nature des dépenses (salaires, prestations, intérêts…) ; « sur 100 € de dépense » ; unités Md€, % du PIB, €/habitant. |
| `qui-depense.html` | Rubans État / collectivités / Sécurité sociale → politiques publiques, et tableau de répartition. |
| `fonction.html?f=GF10` | Une page par politique publique (`GF10` retraites et protection sociale, `GF07` santé, `GF09` enseignement, `GF02` défense…) : chiffres clés, rubans administrations → sous-postes, évolution depuis 2010 en % du PIB (un petit graphique par sous-poste), tableau. |
| `impots.html` | Impôts et cotisations : rubans de chaque prélèvement (TVA, impôt sur le revenu et CSG, cotisations…) vers l'administration qui le perçoit ; évolution en % du PIB. |
| `index-impots.html` | Index de plus de 700 impôts, taxes affectées, prélèvements hors prélèvements obligatoires (copie privée, CEE, éco-contributions, Cat Nat, péages, TURPE…, liste sourcée dans `config/hors_po.yml`) et niches fiscales : recherche, définition, montant. |
| `simplifier.html` | Note argumentée, du point de vue libertarien, au futur chef de l'État : micro-taxes, taxes affectées, niches, halo hors statistiques ; pour chaque piste, les pièges (droit européen, Constitution, LFSS, collectivités) et les objections. Chiffres calculés à partir de `impots.json`. |
| `cotisations.html` | Cotisations sociales et superbrut selon le statut (salarié cadre ou non, président de SAS, indépendant, micro-entrepreneur vente / services / libéral) : coût total → net, rubans par branche (retraite, maladie, famille…), détail ligne à ligne part employeur / salarié, comparaison des statuts à enveloppe égale ; vos prélèvements répartis comme la dépense publique (COFOG). Calcul par l'API publique de l'Urssaf (moteur officiel mon-entreprise, barèmes à jour) : nécessite une connexion. |
| `protection-sociale.html` | Retraites et prestations sociales (DREES, comptes de la protection sociale) : rubans risques → régimes, publics et privés ; séries par risque depuis 1959 ; encadré « les retraités en chiffres » (bénéficiaires, pension moyenne, ratio de dépendance, Eurostat). |
| `sante.html` | Santé : qui paie quoi (DREES, comptes de la santé SHA) : financeurs → fonctions de soins → détail ; part de chaque financeur depuis 2010. |
| `budget-etat.html` | Budget de l'État (PLF, data.economie.gouv.fr) : missions → nature des dépenses, clic pour les programmes ; voté contre exécuté (DGFiP) par titre et solde budgétaire cumulé mois par mois. |
| `dette.html` | Dette Maastricht et solde de chaque administration publique depuis 2010, charge d'intérêts, taux à 10 ans mois par mois (Eurostat) ; unités Md€, % du PIB, €/habitant ou euros constants. |
| `dette-simulateur.html` | Simulateur de trajectoire de la dette sur 10 ans : croissance, inflation, taux de marché (diffusion selon la maturité), effort budgétaire, multiplicateur, choc, fraude ; levier « une dépense accélère » (politique publique au choix), taux de marché de départ = dernier taux à 10 ans mensuel (Eurostat) ; 10 scénarios prêts à charger, lien partageable, seuils de Maastricht, tableau année par année. |
| `europe.html` | La France comparée à 12 pays et agrégats européens (dépenses par politique, recettes, solde, dette, en % du PIB ou en SPA par habitant ; taux à 10 ans, ratio de dépendance, bénéficiaires et pension moyenne). |
| `controles.html` | Contrôles croisés : les mêmes grandeurs (retraites, santé, protection sociale, dette, déficit, budget de l'État) mesurées par deux sources indépendantes, écart et explication ; alerte quand l'écart varie de plus de 5 points d'une année sur l'autre. |
| `carte.html` | Carte des départements et des régions (OFGL) : dépenses, RSA, APA, PCH, dette, DMTO… en euros par habitant ou en évolution (comparée à l'inflation), recherche, classement. |
| `lexique.html` | Lexique filtrable : APU, Maastricht, déficit primaire, effet boule de neige, COFOG, superbrut, CAS Pensions, SPA, DMTO… |
| `sources.html` | Méthode et sources : chaque jeu, sa source exacte, sa fréquence, les années couvertes, la date du dernier chargement et les limites. |
| `collectivites.html` | Simulateur : projections pour l'État, une collectivité ou un EPCI. |
| `mentions.html` | Mentions légales, hébergement, données personnelles, licences des données, signalement d'erreurs. |

Toutes les pages fonctionnent depuis GitHub Pages comme en ouvrant le fichier directement. Le menu est rangé en six rubriques (Vue d'ensemble, Recettes, Social et santé, État et dette, Territoires et Europe, À propos). Chaque graphique et tableau a un bouton **CSV** ; « Copier le lien » garde les réglages de la vue dans l'URL. Mode sombre automatique (préférence du système), mise en page adaptée à l'impression et au mobile ; les graphiques portent un résumé lisible par les lecteurs d'écran.

- Pipeline Python : connecteurs Eurostat (comptes des administrations publiques, dette), DREES
  (protection sociale, comptes de la santé), PLF (data.economie.gouv.fr), OFGL, data.economie.gouv.fr, API tabulaire data.gouv.fr
  (avec repli sur le téléchargement) et geo.api.gouv.fr ; stockage Parquet partitionné + DuckDB.
- Moteur de simulation : fonctions pures en Python, portées à l'identique en JavaScript ;
  la parité est vérifiée en CI.
- Frontend statique (HTML + JS natif, sans build ni dépendance) publié sur GitHub Pages ; il
  consomme des JSON pré-agrégés que GitHub Actions rafraîchit chaque semaine.

## Arborescence

```
.
├── config/
│   ├── sources.yml        # URLs, dataset_id / resource_id, réglages HTTP (retries, rate-limit)
│   ├── perimetres.yml     # entités et années pré-calculées
│   ├── mapping.yml        # agrégats sources -> lignes du modèle (+ règle d'indexation)
│   └── presets.yml        # profils de simulation
├── src/finsim/
│   ├── config.py          # chargement + validation Pydantic de config/*.yml
│   ├── registre.py        # registre des sources : ingestion, export, catalogue.json
│   ├── http.py            # client HTTP : retries exponentiels, Retry-After, rate-limit, ETag
│   ├── log.py             # logs JSON structurés
│   ├── models.py          # schémas Pydantic des enregistrements entrants
│   ├── connectors/
│   │   ├── ods.py         # Opendatasoft Explore v2.1 générique (pagination, repli /exports)
│   │   ├── ofgl.py        # comptes consolidés des collectivités (agrégation côté serveur)
│   │   ├── economie.py    # exécution budgétaire de l'État (format large -> long)
│   │   ├── tabular.py     # API tabulaire data.gouv.fr + repli téléchargement -> DuckDB
│   │   ├── eurostat.py    # Eurostat JSON-stat : dépenses par fonction (COFOG), recettes, population
│   │   └── geo.py         # référentiel communes / EPCI / départements / régions
│   ├── referentiel.py     # périmètre configuré -> entité résolue (SIREN, membres, population)
│   ├── transform/baseline.py  # agrégats réels -> situation de départ + contrôle de cohérence
│   ├── storage/lake.py    # Parquet partitionné (remplacement par partition) + vues DuckDB
│   ├── simulation/engine.py   # moteur pur et déterministe
│   ├── apu.py             # vue d'ensemble des administrations publiques (Eurostat -> apu.json)
│   ├── complements.py     # DREES et PLF -> protection_sociale.json, sante.json, budget_etat.json
│   ├── pipeline.py        # jobs ingest / export
│   └── cli.py             # commande `finsim`
├── tests/                 # pytest + respx (aucun appel réseau), fixtures, cas de référence
├── web/                   # site statique (GitHub Pages)
│   ├── index.html (accueil), collectivites.html, argent.html, qui-depense.html, fonction.html
│   ├── js/                # engine, charts, sankey (rubans), commun, labels, page-*.js
│   ├── data/              # JSON générés par `finsim export` (versionnés)
│   └── tests/engine.test.mjs  # parité JS / Python
├── docs/identifiants.md   # trouver un dataset_id / resource_id
└── .github/workflows/     # ci.yml, refresh-data.yml, pages.yml
```

## Choix techniques

| Sujet | Choix | Pourquoi |
|---|---|---|
| Ingestion | `httpx` synchrone + retries maison | Quelques dizaines de requêtes par run : l'asynchrone n'apporterait rien et le rate-limit est plus simple à respecter en séquentiel. |
| Volume | Agrégation **côté serveur** sur OFGL (`group_by=year(exer),agregat`) | ~300 lignes par entité au lieu de dizaines de milliers. |
| Gros fichiers | Repli téléchargement + filtrage DuckDB | `decp.parquet` (≈ 280 Mo) n'est pas indexé par l'API tabulaire ; DuckDB le filtre en une seconde. ETag : pas de re-téléchargement si le fichier n'a pas changé. |
| Stockage | Parquet partitionné par périmètre + vues DuckDB | Idempotence par remplacement de partition, requêtes SQL sans serveur. |
| Validation | Pydantic aux frontières (config, réponses API, hypothèses) | Une API qui change de schéma échoue tôt et explicitement. |
| Simulation | Fonctions pures, Python **et** JS | Le JS permet un site 100 % statique et des curseurs instantanés ; le Python sert aux tests, à la CLI et aux cas de référence. Un test croisé garantit que les deux donnent les mêmes résultats. |
| UI | HTML/JS natif, graphiques SVG maison | Pas de build, pas de CDN, compatible GitHub Pages. Streamlit écarté : il exige un serveur Python, incompatible avec Pages. Une migration vers React/Vite reste possible : `engine.js` est un module ES autonome. |

## Installation

Python ≥ 3.11 et Node ≥ 20 (Node ne sert qu'au test de parité).

```bash
# au choix : micromamba
micromamba create -n finpub -c conda-forge python=3.12 pip
micromamba activate finpub
# ou : uv venv && source .venv/bin/activate

pip install -e ".[dev]"
```

## Utilisation

```bash
finsim all                      # ingestion de tous les périmètres + export vers web/data
finsim all --sans-decp          # idem, sans la commande publique (évite ~280 Mo)
finsim ingest --perimetre epci-200011773 --sans-decp   # un seul périmètre
finsim export                   # lac -> web/data, sans réseau
finsim simuler epci-243300316 --preset relance_investissement --horizon 6

# servir le frontend en local
python -m http.server 8000 --directory web    # puis http://127.0.0.1:8000
# ou ouvrir directement web/index.html (les données viennent alors de web/data/bundle.js ;
# en ligne, chaque page ne télécharge que ses propres fichiers JSON)
```

Les logs sont en JSON sur stderr (`finsim all 2>&1 | jq .`). La base analytique est dans
`data/finsim.duckdb` (vues `faits`, `perimetres`, `commande_publique`) :

```bash
duckdb data/finsim.duckdb "SELECT perimetre, annee, agregat, montant FROM faits WHERE agregat ILIKE 'encours%' ORDER BY 1, 2"
```

## Configuration

- **Ajouter une entité** : une ligne dans `config/perimetres.yml`
  (`{ type: commune, code: "69123" }`), puis `finsim all`.
- **Changer ou ajouter une source** : identifiants dans `config/sources.yml`, puis une entrée dans
  le registre `src/finsim/registre.py` ; la procédure complète est dans
  [docs/ajouter-une-source.md](docs/ajouter-une-source.md), la méthode pour trouver les
  identifiants dans [docs/identifiants.md](docs/identifiants.md). Chaque source est isolée : un
  échec garde sa version précédente, signalé dans `web/data/catalogue.json` et sur la page
  « Méthode et sources ».
- **Changer la ventilation des postes** : `config/mapping.yml`. Une ligne additionne des agrégats
  sources (`agregats`) ou prend un reste (`residuel`), ce qui garantit que les lignes somment au
  total publié. L'export recalcule le solde et le compare au solde publié par la source
  (`controle.ecart`, visible dans l'interface).
- **Ajouter un preset** : `config/presets.yml`, puis `finsim export` (et `finsim golden` pour
  l'inclure dans les tests de parité).

## Règles du moteur

Pour l'année de base, ce sont les comptes réels. Pour chaque année projetée :

- niveau tendanciel d'une ligne : `N_t = N_{t-1} × (1 + indexation + croissance supplémentaire)` ;
  - `fiscal` : (1 + inflation) × (1 + croissance en volume × élasticité) − 1 ;
  - `personnel` : inflation + GVT ;
  - `inflation` : inflation ;
  - `dotations` : indexation des concours de l'État ;
  - `constant` : 0 ;
- montant projeté : `N_t × (1 + choc)`, le choc étant une variation de niveau permanente ;
- charges d'intérêts : montant réel × (1 + choc) + taux marginal × (dette − dette initiale) ;
- solde = recettes − dépenses (hors emprunts et remboursements) ;
- dette_t = dette_{t−1} − solde_t (fonds de roulement constant).

La « référence » utilise les hypothèses par défaut ; le « scénario » utilise les réglages de
l'utilisateur. Toutes les hypothèses sont rappelées sous les graphiques.

**Limites connues** : pas d'effet de comportement ni de bouclage macroéconomique ; un bloc
communal additionne l'EPCI et ses communes sans neutraliser les flux croisés ; l'encours de
dette de l'État n'est pas dans la source utilisée (il est saisissable dans l'interface, sinon la
dette affichée est la dette additionnelle) ; une année de base atypique (pic d'investissement)
est prolongée telle quelle ; les montants DECP sont déclaratifs (plafonds d'accords-cadres) ;
la commande publique n'est pas rattachée aux départements et aux régions (geo.api ne fournit
pas leur SIREN).

## Tests

```bash
pytest                                   # tests unitaires hors réseau (respx) + tests des pages
pytest tests/test_pages.py               # chaque page servie en HTTP, ouverte dans Chrome headless
ruff check src tests
node --test web/tests/engine.test.mjs web/tests/dette.test.mjs   # moteur JS (parité avec Python) et trajectoire de dette
finsim golden                            # régénère tests/fixtures/golden.json après un
                                         # changement volontaire des règles du moteur
```

Les tests couvrent les retries (503, 429 + Retry-After, timeouts), l'absence de retry sur
une erreur 4xx, le rate-limit, le téléchargement atomique avec revalidation ETag, la pagination
Opendatasoft et le repli sur `/exports`, la validation des réponses, le repli de l'API tabulaire
(ressource non indexée ou trop volumineuse), la résolution des périmètres, les résidus du
mapping, l'idempotence des partitions, les identités comptables du moteur et un parcours
ingestion + export de bout en bout. `tests/test_pages.py` ouvre chaque page dans Chrome
headless (servie en HTTP, comme sur GitHub Pages) et échoue sur toute erreur JavaScript, un
message d'erreur de données, un titre manquant ou un champ de formulaire sans libellé. Chrome est
cherché dans `CHROME`, `google-chrome`, `chromium` ou le cache Playwright ; sinon le test est ignoré.

## Déploiement sur GitHub

1. Créer le dépôt et pousser :
   ```bash
   git remote add origin git@github.com:<compte>/simulateur-finances-publiques.git
   git push -u origin main
   ```
2. **Settings → Pages → Build and deployment → Source : GitHub Actions.**
3. **Settings → Actions → General → Workflow permissions : Read and write** (nécessaire pour que
   `refresh-data.yml` commite les JSON rafraîchis).
4. Workflows :
   - `ci.yml` : lint, tests Python et parité JS à chaque push ou PR ;
   - `refresh-data.yml` : chaque lundi (ou à la main, onglet Actions) : tests, `finsim all`,
     puis commit de `web/data` si les données ont changé ;
   - `pages.yml` : publie `web/` à chaque modification, et après chaque rafraîchissement réussi.

Données : Licence Ouverte 2.0 (Etalab) et politique de réutilisation d'Eurostat. Sources : Eurostat
(gov_10a_exp, gov_10a_main, gov_10a_taxag, gov_10q_ggdebt, gov_10dd_edpt1, tps00001), DREES (comptes de la protection sociale,
comptes de la santé SHA), Insee (PIB et prix depuis 1949, BDM), OFGL, DGFiP / data.economie.gouv.fr (PLF, situations mensuelles budgétaires),
data.gouv.fr (DECP consolidées), API Découpage administratif.
