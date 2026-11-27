# Acme Quincaillerie — pipeline de devis (n8n + LangGraph.js)

Prototype du cas pratique Cadens. Une demande de devis arrive par n'importe quel canal. n8n la normalise et appelle ce service. Un graphe **LangGraph.js** extrait les lignes, retrouve les articles dans le catalogue SAP (RAG hybride) et dans l'historique, choisit le fournisseur et calcule un prix expliqué. Il s'arrête ensuite pour une **validation humaine** : le commercial, puis Marc si nécessaire.

- Dossier (6 pages) : [`docs/dossier.md`](docs/dossier.md)
- Mesure sur les 10 demandes + 2 jeux de contrôle : [`docs/eval-report.md`](docs/eval-report.md) (règles seules : [`docs/eval-report-rules-only.md`](docs/eval-report-rules-only.md))
- Journal agentique : [`docs/journal-agentique.md`](docs/journal-agentique.md)

## Stack

TypeScript · Next.js 15 (API + UI) · LangGraph.js (checkpointer Postgres, `interrupt()` pour le HITL) · Supabase auto-hébergé (Postgres + pgvector + pg_trgm, RLS par `tenant_id`) · Drizzle · Claude Haiku 5.5 en sortie structurée, avec repli sur Sonnet 5.5 · embeddings locaux `multilingual-e5-small` (transformers.js) · n8n pour l'orchestration multicanal et les nœuds HITL natifs.

## Production

En ligne sur **https://cadens.valanotech.com** (UI protégée par mot de passe, API par `x-api-key`). Les secrets sont dans `~/valanotech/cadens/.env` sur le serveur.

```bash
rsync -az --exclude node_modules --exclude .next --exclude .env ./ ubuntu@server.valanotech.com:~/valanotech/cadens/
ssh ubuntu@server.valanotech.com 'cd ~/valanotech/cadens && docker compose -f docker-compose.prod.yml -p cadens up -d --build \
  && docker compose -f docker-compose.prod.yml -p cadens exec -T app pnpm db:migrate'
# première installation seulement : pnpm seed data/Acme_cas_pratique_donnees.xlsx
```

Conteneurs `cadens-app-1` et `cadens-db-1` (Postgres 17 + pgvector). Ils passent derrière le Traefik du serveur (réseau `traefik_gateway`), avec un certificat Let's Encrypt automatique.

Pages : demandes (message brut, client reconnu, devis, chemin suivi dans LangGraph), clients, catalogue, coûts IA (coût de chaque appel et total), fonctionnement, mesure.

Le design de l'interface suit la méthode [unslop](https://github.com/heydamir/unslop) de Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), sous licence CC BY 4.0. La direction retenue est détaillée en tête de `app/globals.css`.

## Démarrer en local

```bash
pnpm install
npx supabase start -x realtime,storage-api,imgproxy,edge-runtime,logflare,vector,supavisor,studio,mailpit,postgres-meta
cp .env.example .env        # renseigner SERVICE_API_KEY, UI_PASSWORD, ANTHROPIC_API_KEY (optionnel)
pnpm db:migrate
pnpm seed ../Acme_cas_pratique_donnees.xlsx   # 426 articles, 224 groupes d'équivalence, 60 devis, 20 clients
pnpm build && pnpm start    # http://localhost:3000 (UI protégée par UI_PASSWORD)
cloudflared tunnel --url http://localhost:3000   # URL publique pour n8n (nœud « Config »)
```

- `pnpm test` : tests unitaires (prix, parseur, choix fournisseur).
- `pnpm eval` : mesure complète. `LLM_DISABLED=1 pnpm eval` donne la mesure sans LLM.

Sans `ANTHROPIC_API_KEY`, le service tourne en mode « règles seules ». Le nœud LLM est alors simplement sauté.

## Le graphe

```
ingest_normalize → cache_lookup ─(L1/L2)──────────────────────┐
                        └─(miss)→ parse_rules ─(confiant)──────┤
                                       └─(doute)→ extract_llm ─┤
                       ┌─ resolve_history ←─ « comme la dernière fois » / « même tarif »
                       └────────────→ catalog_rag → select_supplier → pricing → policy_route → draft_quote
                                                        ↑                                     │
                                                        └──── modify ── human_review ←────────┘
                                                                      │ approve (+ Marc si requis)
                                                                      ↓
                                                    manager_review → finalize (devis SAP-ready + caches)
```

Un seul nœud appelle un LLM. Tout le reste est déterministe et testé. Chaque nœud enregistre son entrée et sa sortie dans `run_steps`, et l'UI `/runs/[id]` les affiche à côté du graphe colorié.

## API (en-tête `x-api-key`)

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/api/runs` | Nouvelle demande. Corps : `{channel, sender, text, attachment, receivedAt, externalId, repHint, n8nResumeUrl}`. Exécute le graphe jusqu'à la validation humaine. |
| GET | `/api/runs/:id` | Run, avec l'entrée et la sortie de chaque nœud. |
| POST | `/api/runs/:id/decision` | Décision du commercial (`approve` / `modify` / `reject`, avec surcharges de marge, quantité ou référence). Reprend LangGraph puis réveille le Wait n8n. |
| POST | `/api/runs/:id/manager-decision` | Décision de Marc, postée par n8n après le Gmail « send and wait ». |
| GET | `/api/runs/:id/quote` | Devis final (texte pour le client + JSON pour SAP). |

## Workflow n8n

**`Acme — devis multicanal (LangGraph + validation humaine)`** ([ipZtLH4rHDpqELoE](https://n8n.valanotech.com/workflow/ipZtLH4rHDpqELoE)), publié.

Tout est dans le même workflow :
- **canaux d'entrée** : Gmail `valanotechadmn@gmail.com`, webhook `POST /webhook/acme-quote`, chat de saisie, WhatsApp (désactivé tant qu'aucune credential WhatsApp n'existe dans le projet) ;
- **circuit de validation** : appel au service, email au commercial, Wait, validation de Marc (Gmail send & wait), devis final ;
- **formulaire** `/form/acme-devis-validation`, avec journalisation dans la Data Table `acme_hitl_decisions` ;
- **alerte** par Error Trigger.

Les nœuds HTTP utilisent la credential Custom Auth « Acme devis – clé API service », qui envoie l'en-tête `x-api-key`.

Le spec source est `n8n/target_spec.py`, réutilisé par `n8n/gen.py` pour produire le code SDK validé et les opérations MCP.

## Test de bout en bout

```bash
N8N_WEBHOOK_URL=https://n8n.valanotech.com/webhook/acme-quote SERVICE_URL=https://cadens.valanotech.com SERVICE_API_KEY=... pnpm e2e
```

- **Scénario simple** : webhook n8n → devis → décision du commercial → reprise de l'exécution n8n → devis final au format SAP.
- **Scénario Marc** (> 5 000 € HT) : la demande doit s'arrêter sur la validation de Marc par email.

## Dossier PDF

`docs/latex/dossier.tex`, modifiable. Compilation : `xelatex dossier.tex` (deux passes) → `docs/latex/dossier.pdf`.

