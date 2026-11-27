# Journal agentique

**Agent utilisé.** Claude Code (Claude Opus 5.5), en tant qu'agent de code unique : lecture du sujet, conception, code, n8n via le serveur MCP, mesure. Claude Haiku 5.5 est le LLM *du produit*, pour l'extraction.

**Ce que j'ai confié à l'agent**
- Lire le sujet. Notion ne livrait que la moitié de la page, et c'est l'API publique Notion qui a récupéré la section « Ce qu'on te demande », avec la stack imposée. Je suis alors passé de Python à TypeScript.
- Écrire le schéma multi-clients, le seed SAP, le graphe LangGraph.js, l'UI Next.js, les tests et le script de mesure.
- Construire les 3 workflows n8n par MCP. Le workflow principal est décrit une seule fois (`n8n/main_spec.py`), ce qui génère à la fois le code SDK validé par n8n et les opérations de mise à jour.

**Ce que j'ai vérifié moi-même**
- La **convention de marge**, recalculée sur l'historique : DEV-26-0051 donne (18,63 − 15,36) / 18,63 = 17,55 %, ce qui contredit la formulation « sur le PA » des règles.
- Les **groupes d'équivalence**, vérifiés directement en base : au maximum 3 fournisseurs par groupe. C'est là qu'est apparue la différence de conditionnement (100 ou 200).
- L'**existence en catalogue de chaque clé attendue** dans les vérités terrain, avant toute exécution.
- Le **parcours HTTP complet** : création, correction de marge, validation du commercial, validation de Marc, puis JSON SAP.

**Ce que j'ai dû corriger, avec les erreurs trouvées par la mesure plutôt qu'à l'œil**
1. **Bug de cache L3.** La clé de ligne ne contenait que le texte. « M12x60 et M12x80 » produisait deux lignes avec la même clé, et au 2e passage DEM-10 perdait deux lignes. La clé inclut désormais les attributs.
2. **Arrondi sous le plancher.** Un test unitaire a montré une marge de 9,9991 % pour un objectif de 10 %. Le prix est maintenant arrondi au centime supérieur.
3. **Sur-apprentissage.** Le parseur obtenait 10/10 sur les 10 demandes… et 1/10 sur un jeu inédit que j'ai écrit *avant* de l'exécuter. Pire, la confiance restait haute sur des sorties fausses, et le LLM n'était jamais appelé. J'ai corrigé **le déclencheur** (contrôle de couverture) plutôt que les règles. J'ai ensuite écrit un **second jeu de contrôle avant** d'exécuter les corrections, pour garder une mesure non contaminée : 6/6.
4. **Erreurs du LLM.** Il classait « vis agglo » en vis de bardage, perdait la déduction des tiges (60 scellements de 20 cm donnent 12 tiges de 1 m) et posait des questions inutiles (« quelle matière ? » quand le catalogue n'a qu'une option). Le dictionnaire garde le dernier mot sur le vocabulaire, les règles métier s'appliquent après le LLM, et les questions ne bloquent que s'il reste une ligne non résolue.
5. **Mes propres erreurs de vérité terrain**, signalées dans les fichiers. Le Syndicat des Eaux est une collectivité (validité de 60 jours, pas 30). Pour DEM-03, une quantité de tiges déduite est acceptable. Le correcteur comptait comme une erreur une demande vague correctement non chiffrée.
6. **Environnement.** Les API de `postgres` v4 (`sql.json`) et d'exceljs ne correspondaient pas à la documentation et cassaient sur ce classeur : je suis passé à SheetJS. L'agent ngrok était trop ancien : j'ai utilisé un tunnel Cloudflare. Enfin, `pkill -f` a tué le shell de l'agent lui-même.

**Leçon principale.** Le chiffre flatteur (10/10) était le moins informatif. Ce qui a fait progresser le système, c'est le jeu de contrôle écrit à l'aveugle et la règle de ne pas ajuster le code dessus.
