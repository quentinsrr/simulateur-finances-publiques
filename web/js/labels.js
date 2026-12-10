// Libellés courts (français) des postes Eurostat, pour les diagrammes.
// Les libellés officiels complets restent dans data/apu.json (champ libelles) et en infobulle.
(() => {
  const COFOG = {
    TOTAL: "Total",
    GF01: "Services généraux et dette", GF0101: "Organes exécutifs, finances, affaires étrangères",
    GF0102: "Aide économique extérieure", GF0103: "Services généraux", GF0104: "Recherche fondamentale",
    GF0105: "R&D services généraux", GF0106: "Autres services généraux", GF0107: "Intérêts de la dette",
    GF0108: "Transferts entre administrations",
    GF02: "Défense", GF0201: "Défense militaire", GF0202: "Défense civile", GF0203: "Aide militaire à l'étranger",
    GF0204: "R&D défense", GF0205: "Défense (autres)",
    GF03: "Ordre et sécurité publics", GF0301: "Police", GF0302: "Pompiers et protection civile",
    GF0303: "Justice (tribunaux)", GF0304: "Prisons", GF0305: "R&D sécurité", GF0306: "Sécurité (autres)",
    GF04: "Affaires économiques", GF0401: "Affaires générales, commerce, emploi", GF0402: "Agriculture, forêt, pêche",
    GF0403: "Énergie", GF0404: "Industrie, mines, construction", GF0405: "Transports",
    GF0406: "Communications", GF0407: "Autres branches", GF0408: "R&D économique", GF0409: "Affaires économiques (autres)",
    GF05: "Environnement", GF0501: "Déchets", GF0502: "Eaux usées", GF0503: "Lutte contre la pollution",
    GF0504: "Biodiversité et paysages", GF0505: "R&D environnement", GF0506: "Environnement (autres)",
    GF06: "Logement et équipements collectifs", GF0601: "Logement", GF0602: "Aménagement collectif",
    GF0603: "Alimentation en eau", GF0604: "Éclairage public", GF0605: "R&D logement", GF0606: "Logement (autres)",
    GF07: "Santé", GF0701: "Médicaments et appareils", GF0702: "Soins ambulatoires (médecine de ville)",
    GF0703: "Hôpitaux", GF0704: "Santé publique", GF0705: "R&D santé", GF0706: "Santé (autres)",
    GF08: "Loisirs, culture et culte", GF0801: "Sports et loisirs", GF0802: "Culture", GF0803: "Audiovisuel et édition",
    GF0804: "Culte et associations", GF0805: "R&D culture", GF0806: "Culture (autres)",
    GF09: "Enseignement", GF0901: "Préélémentaire et primaire", GF0902: "Secondaire",
    GF0903: "Post-secondaire non supérieur", GF0904: "Supérieur", GF0905: "Enseignement non défini par niveau",
    GF0906: "Services annexes (cantines, transport)", GF0907: "R&D enseignement", GF0908: "Enseignement (autres)",
    GF10: "Protection sociale", GF1001: "Maladie et invalidité", GF1002: "Vieillesse (retraites)",
    GF1003: "Survivants (pensions de réversion)", GF1004: "Famille et enfants", GF1005: "Chômage",
    GF1006: "Logement (aides)", GF1007: "Exclusion sociale (RSA…)", GF1008: "R&D protection sociale",
    GF1009: "Protection sociale (autres)",
  };
  const SECTEURS = { S13: "Ensemble des administrations", S1311: "État et organismes centraux", S1313: "Collectivités locales", S1314: "Sécurité sociale" };
  const RECETTES = {
    D211REC: "TVA", AUTRES_PROD: "Autres impôts sur la production", D51A_C1REC: "Impôt sur le revenu et CSG",
    D51B_C2REC: "Impôt sur les sociétés", AUTRES_D5: "Autres impôts courants", D61REC: "Cotisations sociales",
    P11_P12_P131: "Ventes et production", AUTRES_REC: "Autres recettes", DEFICIT: "Déficit (emprunt)",
  };
  const NATURES = {
    D1PAY: "Salaires des agents publics", P2: "Achats (consommations intermédiaires)",
    D62PAY: "Prestations sociales en espèces", D632PAY: "Prestations en nature (soins remboursés…)",
    D41PAY: "Intérêts de la dette", D3PAY: "Subventions aux entreprises", P5: "Investissement",
    D7PAY: "Autres transferts courants", D9PAY: "Transferts en capital", AUTRES_DEP: "Autres dépenses",
  };
  const DIVISIONS = ["GF10", "GF07", "GF09", "GF04", "GF01", "GF03", "GF02", "GF06", "GF08", "GF05"];
  const sousFonctions = (div) => Object.keys(COFOG).filter((c) => c.length === 6 && c.startsWith(div));
  globalThis.FinsimLabels = { COFOG, SECTEURS, RECETTES, NATURES, DIVISIONS, sousFonctions };
})();
