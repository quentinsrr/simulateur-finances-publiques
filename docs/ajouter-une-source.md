# Ajouter une source de données

L'architecture est faite pour que chaque nouvelle source soit **isolée** : son échec n'empêche ni
les autres de se mettre à jour, ni le site de s'afficher (son JSON précédent reste en place).

## Les cinq étapes

1. **Déclarer les identifiants** dans `config/sources.yml` (URL d'API, `dataset_id`, champs) et le
   modèle Pydantic correspondant dans `src/finsim/config.py` (`extra="forbid"` : une faute de frappe
   est signalée au chargement, avant tout appel réseau). Voir `docs/identifiants.md`.
2. **Écrire un module** `src/finsim/<source>.py` avec deux fonctions :
   - `ingerer_<source>(ctx) -> bool` : API -> lac Parquet, via `ctx.http` (retries, rate-limit,
     ETag) ou `OdsClient` pour les portails Opendatasoft ; valider les lignes (Pydantic) ;
     écrire avec `lake.write_partition` (idempotent : la partition est remplacée) ;
   - `exporter_<source>(con) -> dict | None` : lac -> JSON compact pour le navigateur. Mettre une
     clé `"source"` (texte lisible) : elle s'affiche sur la page « Méthode et sources ».
3. **Déclarer les tables** dans `lake.TABLES` (`src/finsim/storage/lake.py`).
4. **Ajouter une entrée `Jeu`** dans `src/finsim/registre.py` : producteur, accès, licence,
   fréquence, durée de validité (`peremption_jours`), pages qui l'utilisent. C'est tout : la CLI,
   l'export, le catalogue et les tests le prennent en compte.
5. **Tester** : un test `respx` qui simule l'API (voir `tests/test_impots.py`), puis
   `finsim all --sans-decp` en local.

## Ce qui est vérifié automatiquement

- `tests/test_registre.py` : tables déclarées, pages existantes, fichiers JSON appelés par les pages
  présents, **poids** de chaque JSON (1,5 Mo au plus) et du `bundle.js` (8 Mo au plus).
- `tests/test_pages.py` : chaque page s'ouvre sans erreur JavaScript dans Chrome sans affichage.
- La mise à jour hebdomadaire (`.github/workflows/refresh-data.yml`) commite ce qui a réussi et
  échoue ensuite en listant les sources en erreur (statut lu dans `web/data/catalogue.json`).

## Limites connues et pistes

- **Poids** : chaque page ne télécharge que ses fichiers ; seul `bundle.js` (ouverture depuis le
  disque) contient tout. Si un jeu dépasse 1,5 Mo, le découper par année ou par entité, comme
  `perimetres/<id>.json`.
- **Millésimes** : certains identifiants changent chaque année (jeu PLF de l'année, page Insee du
  tableau 3.217). Les mettre à jour dans `sources.yml` après chaque publication ; la colonne
  « État » de la page des sources signale un jeu plus vieux que sa durée de validité.
- **Sources sans API** (rapports PDF, classeurs sur des sites qui bloquent les robots) : les tenir
  à la main dans un YAML validé avec l'URL de chaque chiffre, comme `config/hors_po.yml`.
- **Le lac n'est pas conservé** entre deux mises à jour automatiques : chaque exécution repart des
  API. C'est simple et reproductible ; pour des sources lentes, mettre le téléchargement en cache
  (`actions/cache`, comme le fichier DECP).
