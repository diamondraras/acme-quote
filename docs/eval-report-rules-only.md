# Mesure sur les 10 demandes — 2026-11-27 04:32

Mode : **règles seules (LLM désactivé / pas de clé)**. Vérité terrain : `eval/gold.json` (écrite à la main depuis le catalogue). Script : `pnpm eval`.

> ⚠ Le parseur à règles a été mis au point sur ces 10 demandes : la passe 1 mesure la **couverture**, pas la généralisation. La généralisation est mesurée sur le **jeu de contrôle** (passe 4), écrit avant exécution et jamais utilisé pour ajuster le code.

## Passe 5 — 2e jeu de contrôle (6 demandes, écrit après les corrections du 1er, jamais utilisé pour ajuster)

| Indicateur | Résultat |
|---|---|
| Demandes entièrement correctes (tous critères) | 1/6 |
| Client identifié | 6/6 |
| Rappel lignes (lignes attendues retrouvées) | 5/10 (50 %) |
| Précision lignes (rapprochements proposés corrects) | 5/5 (100 %) |
| Quantité/unité correctement lues | 3/5 (60 %) |
| Lignes vagues correctement NON chiffrées (renvoyées en clarification) | 1/1 |
| Besoin de clarification correctement détecté | 4/6 |
| Demande d'alignement concurrent détectée | 6/6 |
| Validité (30 j / 60 j collectivités) | 6/6 |
| Appels LLM | 0 pour 6 demandes (0 tokens) |
| Latence pipeline (médiane / max) | 81 ms / 97 ms |

| Demande | Source extraction | LLM | Lignes | Qté | Total HT | Marge | Écarts |
|---|---|---|---|---|---|---|---|
| H2-01 | règles | 0 | 1/2 | 1/1 | 187.95 | 31.0 % | ligne attendue vis-metaux|din-912|d6|l20|a2 non trouvée |
| H2-02 | règles | 0 | 1/2 | 1/1 | 41.60 | 31.3 % | ligne attendue tiges-filetees|din-976|d10|l2000|zb non trouvée |
| H2-03 | règles | 0 | 2/2 | 0/2 | 0.00 | 0.0 % | qté forets-beton|d6 : attendu 3 any, obtenu null unknown ; qté forets-beton|d8 : attendu 3 any, obtenu null unknown ; clarification attendue=false, obtenue=true (ligne 1 « karim il me faut 3 forets sds beton de 6 et 3 de 8 pour demain stp » : produit non identifié ; ligne 2 « karim il me faut 3 forets sds beton de 6 et 3 de 8 pour demain stp » : quantité manquante ; ligne 3 « karim il me faut 3 forets sds beton de 6 et 3 de 8 pour demain stp » : produit non identifié ; ligne 4 « karim il me faut 3 forets sds beton de 6 et 3 de 8 pour demain stp » : quantité manquante ; au moins une ligne a un rapprochement catalogue incertain : vérifier l'article proposé) |
| H2-04 | règles | 0 | 1/2 | 1/1 | 556.20 | 17.2 % | ligne attendue vis-metaux|din-933|d8|l40|zb non trouvée ; validation Marc attendue=true |
| H2-05 | règles | 0 | 0/0 (+1/1 vagues) | 0/0 | 0.00 | 0.0 % | ✓ |
| H2-06 | règles | 0 | 0/2 | 0/0 | 0.00 | 0.0 % | ligne attendue divers|collier-de-serrage-inox-20-32 non trouvée ; ligne attendue divers|cadenas-laiton-40-mm non trouvée ; clarification attendue=false, obtenue=true (ligne 1 « merci de nous adresser un devis pour 25 colliers de serrage inox 20-32 et 4 cadenas laiton 40 mm » : produit non identifié ; au moins une ligne a un rapprochement catalogue incertain : vérifier l'article proposé) |

## Passe 4 — 1er jeu de contrôle (10 demandes inédites ; ⚠ a servi à corriger le pipeline une fois, voir journal)

| Indicateur | Résultat |
|---|---|
| Demandes entièrement correctes (tous critères) | 2/10 |
| Client identifié | 10/10 |
| Rappel lignes (lignes attendues retrouvées) | 10/17 (59 %) |
| Précision lignes (rapprochements proposés corrects) | 10/10 (100 %) |
| Quantité/unité correctement lues | 5/10 (50 %) |
| Lignes vagues correctement NON chiffrées (renvoyées en clarification) | 1/1 |
| Besoin de clarification correctement détecté | 4/10 |
| Demande d'alignement concurrent détectée | 10/10 |
| Validité (30 j / 60 j collectivités) | 10/10 |
| Appels LLM | 0 pour 10 demandes (0 tokens) |
| Latence pipeline (médiane / max) | 74 ms / 82 ms |

| Demande | Source extraction | LLM | Lignes | Qté | Total HT | Marge | Écarts |
|---|---|---|---|---|---|---|---|
| H-01 | règles | 0 | 1/2 | 1/1 | 47.46 | 24.1 % | ligne attendue vis-metaux|din-933|d10|l50|zb non trouvée ; clarification attendue=true, obtenue=false (au moins une ligne a un rapprochement catalogue incertain : vérifier l'article proposé) |
| H-02 | règles | 0 | 1/2 | 1/1 | 11.28 | 39.4 % | ligne attendue mousses|mousse-pu-pistolable-750-ml non trouvée |
| H-03 | règles | 0 | 2/2 | 1/2 | 744.00 | 32.8 % | qté chevilles-nylon|d8|l40 : attendu 100 any, obtenu null unknown ; clarification attendue=false, obtenue=true (ligne 1 « devis svp : 100 chevilles 8x40 » : quantité manquante) |
| H-04 | règles | 0 | 1/2 | 0/1 | 0.00 | 0.0 % | ligne attendue divers|paumelle-140-mm-acier non trouvée ; qté divers|serrure-a-larder-axe-40 : attendu 10 any, obtenu null unknown ; clarification attendue=false, obtenue=true (ligne 1 « pour l entretien des batiments : 20 paumelles 140 mm et 10 serrures a larder axe 40 » : quantité manquante) |
| H-05 | règles | 0 | 2/2 | 0/2 | 0.00 | 0.0 % | qté forets-beton|d10 : attendu 5 any, obtenu null unknown ; qté forets-beton|d12 : attendu 5 any, obtenu null unknown ; clarification attendue=false, obtenue=true (ligne 1 « besoin de forets beton sds de 10 et 12 » : quantité manquante ; ligne 2 « besoin de forets beton sds de 10 et 12 » : quantité manquante) |
| H-06 | règles | 0 | 0/0 (+1/1 vagues) | 0/0 | 0.00 | 0.0 % | ✓ |
| H-07 | règles | 0 | 1/2 | 0/1 | 0.00 | 0.0 % | ligne attendue rondelles|din-125|d16|l|a2 non trouvée ; qté ecrous|din-985|d16|l|a2 : attendu 40 any, obtenu null unknown ; clarification attendue=false, obtenue=true (ligne 1 « pouvez-vous chiffrer 40 rondelles m16 inox et 40 ecrous frein m16 inox » : quantité manquante) |
| H-08 | règles | 0 | 1/2 | 1/1 | 3180.00 | 22.2 % | ligne attendue vis-metaux|din-7991|d8|l60|a2 non trouvée |
| H-09 | règles | 0 | 1/1 | 1/1 | 15.56 | 30.1 % | ✓ |
| H-10 | règles | 0 | 0/2 | 0/0 | 0.00 | 0.0 % | ligne attendue divers|equerre-de-fixation-60x60x40 non trouvée ; ligne attendue divers|charniere-acier-80x80-zinguee non trouvée ; clarification attendue=false, obtenue=true (ligne 1 « nous souhaitons un devis pour des equerres de fixation 60x60x40, et 50 charnieres 80x80 » : produit non identifié ; au moins une ligne a un rapprochement catalogue incertain : vérifier l'article proposé) |

## Passe 1 — les 10 demandes du sujet, cache vide

| Indicateur | Résultat |
|---|---|
| Demandes entièrement correctes (tous critères) | 10/10 |
| Client identifié | 10/10 |
| Rappel lignes (lignes attendues retrouvées) | 21/21 (100 %) |
| Précision lignes (rapprochements proposés corrects) | 21/21 (100 %) |
| Quantité/unité correctement lues | 21/21 (100 %) |
| Lignes vagues correctement NON chiffrées (renvoyées en clarification) | 3/3 |
| Besoin de clarification correctement détecté | 10/10 |
| Demande d'alignement concurrent détectée | 10/10 |
| Validité (30 j / 60 j collectivités) | 10/10 |
| Appels LLM | 0 pour 10 demandes (0 tokens) |
| Latence pipeline (médiane / max) | 103 ms / 116 ms |

## Passe 2 — mêmes demandes après validation humaine

Servies par le cache : 10/10 · appels LLM : 0 · latence médiane 75 ms · demandes correctes 10/10

## Passe 3 — reformulations (cache sémantique L2)

Servies par le cache : 3/3 · appels LLM : 0 · demandes correctes 3/3
- DEM-01-bis : cache **L2**, source « cache L2 » — ✓
- DEM-09-bis : cache **L2**, source « cache L2 » — ✓
- DEM-02-ter : cache **L2-partial**, source « cache L2-partiel + règles » — ✓

## Détail passe 1

| Demande | Source extraction | LLM | Lignes | Qté | Total HT | Marge | Écarts |
|---|---|---|---|---|---|---|---|
| DEM-01 | règles | 0 | 3/3 | 3/3 | 7790.60 | 25.2 % | ✓ |
| DEM-02 | règles | 0 | 1/1 | 1/1 | 62.16 | 27.3 % | ✓ |
| DEM-03 | règles | 0 | 2/2 | 2/2 | 714.72 | 20.0 % | ✓ |
| DEM-04 | règles | 0 | 0/0 (+2/2 vagues) | 0/0 | 0.00 | 0.0 % | ✓ |
| DEM-05 | règles | 0 | 1/1 | 1/1 | 1514.12 | 30.0 % | ✓ |
| DEM-06 | règles | 0 | 3/3 | 3/3 | 213.44 | 25.2 % | ✓ |
| DEM-07 | règles | 0 | 3/3 | 3/3 | 197.88 | 35.0 % | ✓ |
| DEM-08 | règles | 0 | 0/0 (+1/1 vagues) | 0/0 | 0.00 | 0.0 % | ✓ |
| DEM-09 | règles | 0 | 3/3 | 3/3 | 672.55 | 18.7 % | ✓ |
| DEM-10 | règles | 0 | 5/5 | 5/5 | 3063.75 | 25.4 % | ✓ |
