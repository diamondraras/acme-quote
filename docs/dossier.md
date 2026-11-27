# Acme Quincaillerie — Devis en moins d'une heure, sans perdre la main

*Dossier de réponse, cas pratique Cadens. Pour Marc et son équipe ; l'annexe technique s'adresse à Cadens.*

## 0. Ce que disent déjà les données d'Acme

Ces chiffres viennent des 60 devis récents. L'échantillon est petit : ils orientent, ils ne prouvent rien.

- **Les demandes WhatsApp se perdent.** On compte 1 devis gagné sur 14 arrivés par WhatsApp (7 %). C'est 57 % par SMS et 62 % par téléphone. Ce canal est celui qui coûte le plus aujourd'hui.
- **Le délai pèse.** Au-delà de 24 h de réponse, le taux de gain tombe à 38 %, contre environ 50 % en dessous.
- **Ce n'est pas le prix qui fait perdre.** La marge médiane est de 28,6 % sur les devis gagnés et de 26,5 % sur les perdus. Baisser les prix par réflexe ne servirait à rien : il faut répondre vite et de façon cohérente.
- **Une « boîte » n'est pas une unité stable.** Pour 24 produits sur 224, les 3 fournisseurs ne vendent pas le même conditionnement (boîte de 100 ou de 200). « 20 boîtes » ne désigne donc pas toujours la même quantité.

## 1. Parcours utilisateur

**Le client final** ne change rien à ses habitudes. Il écrit comme avant, à son commercial ou à contact@, par email, WhatsApp ou SMS. Il reçoit sa réponse **de son commercial**, depuis la boîte de celui-ci, en général en moins d'une heure ouvrée. Quand sa demande est trop floue, il reçoit au lieu d'un silence une question précise, par exemple « vis bois 6x80 ou 6x100 ? quelle quantité ? ».

**Le commercial** fait un seul geste nouveau : il **transfère** la demande, en un appui (« Transférer » sur WhatsApp vers le numéro Acme, ou une règle de transfert automatique sur sa boîte mail). Deux minutes plus tard, il reçoit un email qui contient :
- le brouillon de réponse au client ;
- les lignes du devis, avec la référence SAP, le fournisseur choisi et pourquoi, la disponibilité, et un prix **expliqué ligne par ligne** (par exemple « ancre 24 % = médiane des devis gagnés de ce client, −3 pts volume, +5 pts urgence ») ;
- ce qui reste à clarifier.

Il valide en un clic, depuis l'interface ou depuis le formulaire n8n. Il peut aussi corriger une marge, une quantité ou une référence : le prix est alors recalculé immédiatement. Il envoie ensuite lui-même le devis à son client et **garde la relation**.

**Marc** n'est sollicité que lorsque la règle l'exige : marge inférieure à 15 %, montant supérieur à 5 000 € HT, ou demande d'alignement sur un concurrent. Il reçoit un email avec deux boutons, Approuver ou Refuser, et un lien vers le calcul complet. **Aucun devis ne peut descendre sous 10 % de marge** sans sa décision explicite : le moteur de prix bloque, ce n'est pas une simple consigne.

## 2. Périmètre de la V1

**Ce que je livre en premier :**
- La **captation de tous les canaux écrits** dans un seul flux : email, WhatsApp, SMS par passerelle, et saisie manuelle pour le téléphone.
- L'**extraction des lignes** : produit, dimensions, matière, quantité en boîtes ou en pièces, urgence, références à l'historique, concurrent cité.
- Le **rapprochement avec le catalogue** sur les 3 fournisseurs, avec choix du fournisseur selon la règle d'Acme : le moins cher en stock, sinon le délai le plus court, et la marque imposée pour les clients qui y tiennent.
- Un **prix proposé et expliqué**, avec les garde-fous de Marc.
- Une **validation humaine systématique** avant tout envoi, plus un circuit Marc.
- Un **devis structuré prêt pour SAP**, au format JSON, à transmettre à l'intégrateur.

**Ce que je ne fais pas en V1, et pourquoi :**

| Exclu de la V1 | Pourquoi |
|---|---|
| Envoi automatique au client | Les commerciaux tiennent à leur relation, et la confiance se construit. On mesure d'abord le taux de devis validés sans retouche ; on n'automatise que lorsqu'il dépasse 90 % sur une famille de produits. |
| Écriture dans SAP | Le sujet la renvoie à l'intégrateur, plus tard. Je livre le format d'échange, pas l'écriture. |
| OCR des photos d'étiquette et lecture des pièces jointes Excel ou PDF | Utile mais coûteux à fiabiliser. En V1, le texte de la pièce jointe est saisi ou transmis tel quel ; l'OCR (Claude vision) vient en V2. |
| Téléphone (transcription d'appels) | La saisie manuelle couvre le besoin. La note vocale WhatsApp transcrite (DEM-03) est déjà traitée comme du texte. |
| Prix « optimisé » par apprentissage | 60 devis ne suffisent pas pour entraîner un modèle de prix honnête. La V1 applique une politique explicite, ancrée sur l'historique, et **journalise chaque décision** pour qu'une V2 apprenne sur des données propres. |

## 3. Architecture sur la plateforme Cadens

```mermaid
flowchart LR
  subgraph Connecteurs["Connector factory (n8n dans le prototype)"]
    G[Gmail central] --> N[Normalisation]
    W[WhatsApp central] --> N
    S[Webhook SMS / autres] --> N
    C[Saisie manuelle] --> N
  end
  N -->|POST /api/runs| A
  subgraph Agent["Agent « devis » (LangGraph.js ; Mastra workflow sur Cadens)"]
    A[ingest] --> K{cache L1/L2}
    K -- miss --> R[règles] -- doute --> L[LLM Haiku]
    K -- hit --> H
    R --> H[historique] --> Q[RAG catalogue] --> F[fournisseur] --> P[prix] --> V[politique] --> D[brouillon] --> I((validation humaine))
  end
  I -->|réveil du Wait| WF
  subgraph Moteur["Moteur de workflows (n8n ici ; Inngest sur Cadens)"]
    WF[Wait commercial] --> M{Marc ?} --> GM[Gmail send & wait] --> FIN[devis au commercial]
  end
  subgraph Data["Supabase multi-clients (RLS tenant_id)"]
    CAT[(catalogue + pgvector)]
    HIS[(historique devis)]
    RUN[(runs + étapes + caches)]
  end
  Q --- CAT
  H --- HIS
  I --- RUN
  SAP[(SAP Acme, lecture)] -. synchro nocturne + stock à la demande .-> CAT
```

**Ce qui correspond à chaque brique Cadens :**
- **Moteur de workflows (Inngest)** : n8n tient ce rôle dans le prototype, avec les déclencheurs par canal, l'attente HITL et les reprises sur erreur. Sur Cadens, chaque étape devient une étape Inngest, et l'attente un `step.waitForEvent("quote.decision")`. J'attends du moteur des étapes rejouables, une attente longue (jusqu'à 3 jours) et la visibilité de chaque exécution.
- **Agent factory (Mastra)** : le graphe LangGraph.js a été pensé pour se porter en workflow Mastra. Ses 13 nœuds sont des fonctions pures sur un état typé, et la suspension (`interrupt`) correspond à `suspend()/resume()`. Un seul nœud est « agentique », l'extraction. Le reste est du code déterministe, et c'est volontaire.
- **Connector factory** : un compte par canal, pas un par commercial. Il faut un connecteur Gmail ou Outlook (boîte centrale qui reçoit les transferts), WhatsApp Business Cloud (un numéro), une passerelle SMS, et un connecteur **SAP en lecture** : catalogue, prix d'achat et historique en synchronisation nocturne, **stock interrogé à la demande** au moment du devis.
- **Données** : la base Supabase est partagée. Toutes les tables portent un `tenant_id`, protégé par des politiques RLS (déjà écrites dans la migration). Les règles de prix sont stockées en JSON par client de la plateforme : chaque négociant a sa politique, et le code reste le même.

**Coût, sécurité, multi-clients :**
- **Coût** : 0 appel LLM quand le cache ou les règles suffisent, 1 appel Haiku sinon. Au tarif de Haiku 5.5 (0,10 $ par million de tokens en entrée, 0,50 $ en sortie), cela fait environ 0,0005 $ par demande. Les embeddings tournent en local, gratuitement, et les données ne sortent pas.
- **Sécurité** : l'API est protégée par une clé et l'UI par une authentification. Le LLM ne voit que le texte de la demande, sans aucun prix d'achat. Aucune action n'est irréversible sans humain.
- **Multi-clients** : rien n'est spécifique à Acme dans le code. Le catalogue, les règles et les canaux sont des données propres à chaque client de la plateforme.

## 4. Les 5 plus gros challenges, classés

1. **Capter toutes les demandes sans déposséder les commerciaux** *(humain)*. Si les demandes WhatsApp restent dans les téléphones personnels, tout le reste est inutile. C'est le premier risque d'échec.
2. **Relier une demande floue au bon article parmi 3 catalogues** *(technique)*. Il faut gérer les libellés différents, les conditionnements différents, et les « comme la dernière fois » ou « la même en inox ».
3. **Passer du prix « au feeling » à une politique explicable, sans braquer personne** *(produit et humain)*. Marc veut du contrôle, les commerciaux leur latitude.
4. **Une validation plus rapide que de faire soi-même** *(produit)*. Si valider prend 5 minutes et demande de tout revérifier, l'outil sera contourné. L'explication de chaque choix et le signalement des doutes sont la clé.
5. **SAP et la fraîcheur des données** *(technique)*. Le stock et les prix d'achat évoluent, la lecture SAP se fait au début par export, et l'écriture viendra plus tard. Un devis faux sur la disponibilité coûte plus cher qu'un devis lent.

## 5. Zoom sur 3 challenges

### 5.1 Relier la demande au catalogue (challenge 2) : c'est le prototype

**Solution.** La chaîne a trois étages, du moins coûteux au plus coûteux.
1. Un **parseur à règles** connaît le vocabulaire du métier : M8x30, CHC = DIN 912, A2 = inox, « bt », « une trentaine », « de chaque », « pour jeudi ». Il s'auto-évalue avec une confiance par ligne et un **contrôle de couverture** : un nombre du message que les règles n'ont pas utilisé, ou deux produits sur une même ligne, signalent qu'elles ont manqué quelque chose.
2. **Claude Haiku seulement en cas de doute.** Il corrige le brouillon des règles en sortie structurée. Le dictionnaire garde le dernier mot sur le vocabulaire, et le LLM traite la structure.
3. Une **recherche hybride** dans le catalogue combine des filtres exacts sur les attributs, un relâchement progressif et un classement vectoriel, trigram et lexical. Elle regroupe les 3 fournisseurs en un « produit équivalent » et compare les prix **à la pièce**.

L'historique résout « comme la dernière fois » : DEM-02 retrouve SAP-101845 chez QUINCAPRO, la marque imposée par le client. Un cache à trois niveaux réutilise ce qui a déjà été validé par un humain.

**Mesure honnête** (`docs/eval-report.md` ; la vérité terrain est écrite à la main) :

| Jeu | Règles seules | Règles + LLM |
|---|---|---|
| Les 10 demandes du sujet (le parseur a été mis au point dessus) | 10/10 | 10/10, 4 appels LLM |
| Contrôle n° 1 (10 demandes inédites, ⚠ a servi à corriger une fois) | 2/10 | 10/10, 9 appels |
| Contrôle n° 2 (6 demandes inédites, jamais utilisé pour ajuster) | 1/6 | 6/6, 6 appels |
| Mêmes demandes après validation, puis reformulations | — | 13/13 servies par le cache, 0 appel LLM |

La précision des rapprochements est de 100 % partout : le système préfère **ne rien proposer plutôt que de se tromper**. Les demandes vagues (DEM-04, DEM-08, « même commande que la dernière fois ») partent en clarification au lieu d'être chiffrées.

**Limites.** Les jeux sont petits, et c'est moi qui ai écrit les vérités terrain : il y a un biais d'auteur. Les règles seules généralisent mal, d'où l'appel au LLM sur la plupart des demandes nouvelles, pour environ 3 s et 0,0005 $ chacune. Le prix calculé n'a pas de vérité terrain : je vérifie le respect des règles, pas que ce soit le « bon » prix. Enfin, un produit absent du catalogue (vis de terrasse en inox) ne peut pas être inventé. Le système le signale et le commercial complète.

### 5.2 Le prix : de la politique, pas de la magie (challenge 3)

**Solution.** Le calcul est déterministe et chaque point est traçable.
1. **Ancre** : la médiane des marges des devis *gagnés* du client. Sans historique client, la médiane du segment ; sans segment exploitable, 30 %.
2. **Ajustements selon les règles d'Acme** : −3 ou −5 pts de remise volume, +3 à +5 pts d'urgence, −2 pts pour un client « très sensible au prix ».
3. **Alignement concurrent** calculé, mais jamais sous 10 %, et toujours soumis à Marc.
4. **Prix arrondi au centime supérieur.** Un test a montré qu'un arrondi classique faisait passer une marge de 10,00 % à 9,9991 %, donc sous le plancher.

« Même tarif que d'habitude » reprend la marge du dernier devis du même produit. S'il n'y a aucun précédent (DEM-09), le système **le dit** au lieu d'inventer.

**Hypothèses à valider avec Marc.** Les règles parlent de marge « sur le prix d'achat », mais l'historique la calcule sur le prix de vente : (PV−PA)/PV. J'ai suivi l'historique. Les seuils sont paramétrables par client.

**Limites.** La politique reproduit le passé, y compris ses biais. La V2 devra mesurer le taux de gain par niveau de marge et par segment, sur les décisions journalisées.

### 5.3 Capter sans déposséder (challenge 1)

**Solution.**
- Un compte par canal (boîte centrale, numéro WhatsApp central) au lieu de connecter 6 téléphones personnels : moins de risques RGPD et un seul point de maintenance.
- Le commercial **transfère**, puis il **valide et envoie lui-même**. Son nom reste sur la réponse, et il voit ses demandes, plus vite.
- n8n rend chaque exécution visible. Si un module tombe, on voit lequel, et un workflow d'alerte prévient avec le lien direct. Brancher un nouveau canal revient à ajouter un trigger et un nœud de normalisation.

**Limites.** Le transfert reste un geste humain : un commercial pressé peut l'oublier. Je proposerais d'en suivre le taux (demandes captées et devis saisis dans SAP hors outil), et d'en faire un rituel d'équipe avec Marc pendant le premier mois. La politique WhatsApp Business et les données personnelles des clients sont à cadrer, par exemple avec un message d'information. Le téléphone reste en saisie manuelle.

## Hypothèses retenues

- Une demande arrive en heures ouvrées, et « moins d'une heure ouvrée » se mesure de la réception à la validation par le commercial.
- Le stock et les délais fournisseurs s'expriment en conditionnements et en jours ouvrés.
- Une « boîte » demandée sans précision est le conditionnement habituel du client, sinon le plus petit. C'est toujours signalé.
- Le devis est valable 30 jours, et 60 jours pour les collectivités.
- La lecture SAP se fait par export nocturne en V1, avec le stock en temps réel dès que l'intégrateur l'expose.
