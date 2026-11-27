# Mesure sur les 10 demandes — 2026-11-27 04:33

Mode : **règles + LLM (claude-haiku-5-5)**. Vérité terrain : `eval/gold.json` (écrite à la main depuis le catalogue). Script : `pnpm eval`.

> ⚠ Le parseur à règles a été mis au point sur ces 10 demandes : la passe 1 mesure la **couverture**, pas la généralisation. La généralisation est mesurée sur le **jeu de contrôle** (passe 4), écrit avant exécution et jamais utilisé pour ajuster le code.

## Passe 5 — 2e jeu de contrôle (6 demandes, écrit après les corrections du 1er, jamais utilisé pour ajuster)

| Indicateur | Résultat |
|---|---|
| Demandes entièrement correctes (tous critères) | 6/6 |
| Client identifié | 6/6 |
| Rappel lignes (lignes attendues retrouvées) | 10/10 (100 %) |
| Précision lignes (rapprochements proposés corrects) | 10/10 (100 %) |
| Quantité/unité correctement lues | 10/10 (100 %) |
| Lignes vagues correctement NON chiffrées (renvoyées en clarification) | 1/1 |
| Besoin de clarification correctement détecté | 6/6 |
| Demande d'alignement concurrent détectée | 6/6 |
| Validité (30 j / 60 j collectivités) | 6/6 |
| Appels LLM | 6 pour 6 demandes (5714 tokens) |
| Latence pipeline (médiane / max) | 2536 ms / 3490 ms |

| Demande | Source extraction | LLM | Lignes | Qté | Total HT | Marge | Écarts |
|---|---|---|---|---|---|---|---|
| H2-01 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 2056.05 | 28.0 % | ✓ |
| H2-02 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 309.20 | 31.2 % | ✓ |
| H2-03 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 51.63 | 32.0 % | ✓ |
| H2-04 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 7681.20 | 17.1 % | ✓ |
| H2-05 | LLM claude-haiku-5-5 | 1 | 0/0 (+1/1 vagues) | 0/0 | 0.00 | 0.0 % | ✓ |
| H2-06 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 49.61 | 26.6 % | ✓ |

## Passe 4 — 1er jeu de contrôle (10 demandes inédites ; ⚠ a servi à corriger le pipeline une fois, voir journal)

| Indicateur | Résultat |
|---|---|
| Demandes entièrement correctes (tous critères) | 10/10 |
| Client identifié | 10/10 |
| Rappel lignes (lignes attendues retrouvées) | 17/17 (100 %) |
| Précision lignes (rapprochements proposés corrects) | 17/17 (100 %) |
| Quantité/unité correctement lues | 17/17 (100 %) |
| Lignes vagues correctement NON chiffrées (renvoyées en clarification) | 1/1 |
| Besoin de clarification correctement détecté | 10/10 |
| Demande d'alignement concurrent détectée | 10/10 |
| Validité (30 j / 60 j collectivités) | 10/10 |
| Appels LLM | 9 pour 10 demandes (8407 tokens) |
| Latence pipeline (médiane / max) | 3453 ms / 5050 ms |

| Demande | Source extraction | LLM | Lignes | Qté | Total HT | Marge | Écarts |
|---|---|---|---|---|---|---|---|
| H-01 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 387.30 | 24.1 % | ✓ |
| H-02 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 21.41 | 39.4 % | ✓ |
| H-03 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 22.80 | 37.7 % | ✓ |
| H-04 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 213.80 | 24.4 % | ✓ |
| H-05 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 120.30 | 32.5 % | ✓ |
| H-06 | LLM claude-haiku-5-5 | 1 | 0/0 (+1/1 vagues) | 0/0 | 0.00 | 0.0 % | ✓ |
| H-07 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 329.37 | 34.7 % | ✓ |
| H-08 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 6691.56 | 22.2 % | ✓ |
| H-09 | règles | 0 | 1/1 | 1/1 | 15.56 | 30.1 % | ✓ |
| H-10 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 370.00 | 20.8 % | ✓ |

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
| Appels LLM | 4 pour 10 demandes (5230 tokens) |
| Latence pipeline (médiane / max) | 305 ms / 7067 ms |

## Passe 2 — mêmes demandes après validation humaine

Servies par le cache : 10/10 · appels LLM : 0 · latence médiane 134 ms · demandes correctes 10/10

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
| DEM-03 | LLM claude-haiku-5-5 | 1 | 2/2 | 2/2 | 714.72 | 20.0 % | ✓ |
| DEM-04 | LLM claude-haiku-5-5 | 1 | 0/0 (+2/2 vagues) | 0/0 | 0.00 | 0.0 % | ✓ |
| DEM-05 | règles | 0 | 1/1 | 1/1 | 1514.12 | 30.0 % | ✓ |
| DEM-06 | règles | 0 | 3/3 | 3/3 | 213.44 | 25.2 % | ✓ |
| DEM-07 | LLM claude-haiku-5-5 | 1 | 3/3 | 3/3 | 197.88 | 35.0 % | ✓ |
| DEM-08 | LLM claude-haiku-5-5 | 1 | 0/0 (+1/1 vagues) | 0/0 | 0.00 | 0.0 % | ✓ |
| DEM-09 | règles | 0 | 3/3 | 3/3 | 672.55 | 18.7 % | ✓ |
| DEM-10 | règles | 0 | 5/5 | 5/5 | 3063.75 | 25.4 % | ✓ |
