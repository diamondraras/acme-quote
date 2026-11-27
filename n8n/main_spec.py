"""Single source for the main n8n workflow (2ifLPTaFv1wVQnAg): generates SDK code (validation) and update operations."""
import json, sys

SVC = "https://cadens.valanotech.com"
FORM = "https://n8n.valanotech.com/form/acme-validation"
GMAIL = {"gmailOAuth2": {"id": "4Kw7ZKnwFFKT9dRc", "name": "Oni -mail"}}
SVC_CRED = {"httpTemplatedCustomAuth": {"name": "Acme devis – clé API service"}}

def cond(left, op_type, op, right=""):
    return {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
            "conditions": [{"leftValue": left, "rightValue": right, "operator": {"type": op_type, "operation": op}}], "combinator": "and"}

def setnode(fields, include=False):
    return {"mode": "manual", "includeOtherFields": include, "assignments": {"assignments": [
        {"id": f"f{i}", "name": n, "value": v, "type": t} for i, (n, v, t) in enumerate(fields)]}, "options": {}}

def norm(channel, sender, text, attachment, received, ext, rep):
    return setnode([("channel", channel, "string"), ("sender", sender, "string"), ("text", text, "string"),
                    ("attachment", attachment, "string"), ("receivedAt", received, "string"),
                    ("externalId", ext, "string"), ("repHint", rep, "string")])

RUN = "$('Analyser la demande (LangGraph)').item.json"
CFG = "$('Config').item.json"

NODES = [
  # ---------------- intake
  dict(name="Gmail Trigger", type="n8n-nodes-base.gmailTrigger", v=1.4, pos=[0, 0], creds=GMAIL, existing=True,
       params={"pollTimes": {"item": [{"mode": "everyMinute"}]}, "simple": False,
               "filters": {"readStatus": "unread", "q": "in:inbox -from:me newer_than:7d"}, "options": {}}),
  dict(name="WhatsApp central", type="n8n-nodes-base.whatsAppTrigger", v=1, pos=[0, 220],
       creds={"whatsAppTriggerApi": {"id": "9w3TXuNxPr1j0flA", "name": "Valano-WhatsApp"}},
       params={"updates": ["messages"], "options": {}}),
  dict(name="Webhook SMS / autres canaux", type="n8n-nodes-base.webhook", v=2.2, pos=[0, 440],
       params={"httpMethod": "POST", "path": "acme-quote", "responseMode": "onReceived", "options": {}}),
  dict(name="Saisie manuelle (chat n8n)", type="@n8n/n8n-nodes-langchain.chatTrigger", v=1.5, pos=[0, 660],
       params={"public": True, "mode": "hostedChat", "authentication": "n8nUserAuth",
               "initialMessages": "Collez ici une demande de devis reçue par téléphone, SMS ou sur un canal non branché.\nCommencez par le nom du client, ex. « Bâtir Rhône : 30 cartouches de résine… »",
               "options": {"responseMode": "responseNodes", "title": "Acme — nouvelle demande de devis", "subtitle": "Le devis sera préparé puis soumis au commercial", "inputPlaceholder": "Coller la demande du client…"}}),
  dict(name="Message texte uniquement", type="n8n-nodes-base.filter", v=2.2, pos=[220, 220],
       params={"conditions": cond("={{ $json.messages?.[0]?.type }}", "string", "equals", "text"), "options": {}}),
  dict(name="Normaliser email", type="n8n-nodes-base.set", v=3.4, pos=[440, 0],
       params=norm("email", "={{ $json.from?.text ?? '' }}", "={{ ($json.subject ? $json.subject + '\\n' : '') + ($json.text ?? $json.snippet ?? '') }}",
                   "={{ ($json.attachments ?? []).map(a => a.filename).join(', ') }}", "={{ $json.date ?? $now.toISO() }}", "={{ $json.id }}", "={{ $json.to?.text ?? '' }}")),
  dict(name="Normaliser WhatsApp", type="n8n-nodes-base.set", v=3.4, pos=[440, 220],
       params=norm("whatsapp", "={{ $json.contacts?.[0]?.profile?.name ?? '' }}", "={{ $json.messages[0].text.body }}", "",
                   "={{ $json.messages[0].timestamp ? DateTime.fromSeconds(Number($json.messages[0].timestamp)).toISO() : $now.toISO() }}",
                   "={{ $json.messages[0].id }}", "={{ '+' + $json.messages[0].from }}")),
  dict(name="Normaliser webhook", type="n8n-nodes-base.set", v=3.4, pos=[440, 440],
       params=norm("={{ $json.body?.channel ?? 'webhook' }}", "={{ $json.body?.sender ?? '' }}", "={{ $json.body?.text ?? '' }}",
                   "={{ $json.body?.attachment ?? '' }}", "={{ $json.body?.receivedAt ?? $now.toISO() }}", "={{ $json.body?.externalId ?? '' }}", "={{ $json.body?.repHint ?? '' }}")),
  dict(name="Normaliser saisie manuelle", type="n8n-nodes-base.set", v=3.4, pos=[440, 660],
       params=norm("saisie manuelle (chat n8n)", "", "={{ $json.chatInput }}", "", "={{ $now.toISO() }}", "={{ $json.sessionId }}", "")),
  dict(name="Config", type="n8n-nodes-base.set", v=3.4, pos=[680, 330],
       params=setnode([("serviceUrl", SVC, "string"), ("formUrl", FORM, "string"),
                       ("repEmail", "A_RENSEIGNER@exemple.com", "string"), ("managerEmail", "A_RENSEIGNER@exemple.com", "string")], include=True)),
  # ---------------- processing
  dict(name="Analyser la demande (LangGraph)", type="n8n-nodes-base.httpRequest", v=4.5, pos=[900, 330], creds=SVC_CRED,
       settings={"retryOnFail": True, "maxTries": 2, "waitBetweenTries": 3000},
       params={"method": "POST", "url": "={{ $json.serviceUrl }}/api/runs", "authentication": "genericCredentialType", "genericAuthType": "httpTemplatedCustomAuth",
               "sendBody": True, "contentType": "json", "specifyBody": "json",
               "jsonBody": "={{ JSON.stringify({ channel: $json.channel, sender: $json.sender, text: $json.text, attachment: $json.attachment || null, receivedAt: $json.receivedAt, externalId: $json.externalId, repHint: $json.repHint, n8nResumeUrl: $execution.resumeUrl, n8nExecutionId: $execution.id }) }}",
               "options": {"timeout": 120000}}),
  dict(name="Venait du chat ?", type="n8n-nodes-base.if", v=2.2, pos=[1140, 120],
       params={"conditions": cond(f"={{{{ {CFG}.channel }}}}", "string", "startsWith", "saisie manuelle"), "options": {}}),
  dict(name="Répondre dans le chat", type="@n8n/n8n-nodes-langchain.chat", v=1.3, pos=[1360, 60],
       params={"message": "=Demande analysée ({{ $json.status }}). Total {{ $json.totalHt ?? '—' }} € HT{{ $json.needsManager ? ' — validation de Marc requise' : '' }}{{ $json.needsClarification ? ' — points à clarifier' : '' }}.\nDétail et validation : {{ $json.reviewUrl }}", "options": {}}),
  dict(name="Venait de Gmail ?", type="n8n-nodes-base.if", v=2.2, pos=[1140, 300],
       params={"conditions": cond(f"={{{{ {CFG}.channel }}}}", "string", "equals", "email"), "options": {}}),
  dict(name="Marquer l'email comme traité", type="n8n-nodes-base.gmail", v=2.2, pos=[1360, 280], creds=GMAIL,
       params={"resource": "message", "operation": "markAsRead", "messageId": f"={{{{ {CFG}.externalId }}}}"}),
  dict(name="Notifier le commercial", type="n8n-nodes-base.gmail", v=2.2, pos=[1140, 520], creds=GMAIL,
       params={"resource": "message", "operation": "send", "sendTo": f"={{{{ {CFG}.repEmail }}}}",
               "subject": "=[Devis à valider] {{ $json.client ?? 'Nouveau client' }} — {{ $json.totalHt != null ? $json.totalHt + ' € HT' : 'à clarifier' }}{{ $json.needsManager ? ' — validation Marc' : '' }}",
               "emailType": "html",
               "message": f"=<p>Bonjour {{{{ $json.rep?.name ?? '' }}}},</p><p>Une demande de devis a été préparée automatiquement (canal : {{{{ {CFG}.channel }}}}).</p><pre style=\"background:#f4f4f2;padding:10px;white-space:pre-wrap\">{{{{ $json.repSummary }}}}</pre>{{{{ $json.clarificationReasons?.length ? '<p><b>À clarifier :</b> ' + $json.clarificationReasons.join(' ; ') + '</p>' : '' }}}}<p><a href=\"{{{{ $json.reviewUrl }}}}\">➜ Ouvrir le devis dans l'interface (détail de chaque étape, corrections)</a></p><p><a href=\"{{{{ {CFG}.formUrl }}}}?run_id={{{{ $json.runId }}}}\">➜ Ou valider directement via le formulaire n8n</a></p><p style=\"color:#777\">Brouillon de réponse au client :</p><pre style=\"white-space:pre-wrap\">{{{{ $json.clientText }}}}</pre>",
               "options": {"appendAttribution": False}}),
  dict(name="Attente validation commercial", type="n8n-nodes-base.wait", v=1.1, pos=[1360, 520],
       params={"resume": "webhook", "httpMethod": "POST", "limitWaitTime": True, "limitType": "afterTimeInterval", "resumeAmount": 3, "resumeUnit": "days", "options": {}}),
  dict(name="Résultat de la validation", type="n8n-nodes-base.switch", v=3.2, pos=[1580, 520],
       params={"rules": {"values": [
                  {"outputKey": "Marc doit valider", "renameOutput": True, "conditions": cond("={{ $json.body?.status }}", "string", "equals", "awaiting_manager")},
                  {"outputKey": "Validé", "renameOutput": True, "conditions": cond("={{ $json.body?.status }}", "string", "equals", "approved")}]},
               "options": {"fallbackOutput": "extra", "renameFallbackOutput": "Refusé / expiré"}}),
  dict(name="Validation Marc (Gmail)", type="n8n-nodes-base.gmail", v=2.2, pos=[1820, 400], creds=GMAIL,
       params={"resource": "message", "operation": "sendAndWait", "sendTo": f"={{{{ {CFG}.managerEmail }}}}",
               "subject": f"=[Validation dirigeant] {{{{ {RUN}.client ?? 'Nouveau client' }}}} — {{{{ {RUN}.totalHt }}}} € HT",
               "message": f"=Bonjour Marc,\n\nCe devis nécessite votre validation : {{{{ {RUN}.managerReasons.join(' ; ') }}}}.\nValidé par le commercial : {{{{ $json.body?.decision?.by ?? '' }}}}.\n\n{{{{ {RUN}.repSummary }}}}\n\nDétail et calcul des prix : {{{{ {RUN}.reviewUrl }}}}",
               "responseType": "approval",
               "approvalOptions": {"values": {"approvalType": "double", "approveLabel": "Approuver le devis", "disapproveLabel": "Refuser"}},
               "options": {"appendAttribution": False, "limitWaitTime": {"values": {"limitType": "afterTimeInterval", "resumeAmount": 2, "resumeUnit": "days"}}}}),
  dict(name="Transmettre la décision de Marc", type="n8n-nodes-base.httpRequest", v=4.5, pos=[2060, 400], creds=SVC_CRED,
       params={"method": "POST", "url": f"={{{{ {CFG}.serviceUrl }}}}/api/runs/{{{{ {RUN}.runId }}}}/manager-decision",
               "authentication": "genericCredentialType", "genericAuthType": "httpTemplatedCustomAuth",
               "sendBody": True, "contentType": "json", "specifyBody": "json",
               "jsonBody": "={{ JSON.stringify({ action: $json.data?.approved ? 'approve' : 'reject', by: 'Marc Lefèvre (email n8n)' }) }}",
               "options": {"timeout": 120000}}),
  dict(name="Marc a approuvé ?", type="n8n-nodes-base.if", v=2.2, pos=[2280, 400],
       params={"conditions": cond("={{ $json.status }}", "string", "equals", "approved"), "options": {}}),
  dict(name="Récupérer le devis final", type="n8n-nodes-base.httpRequest", v=4.5, pos=[2500, 560], creds=SVC_CRED,
       params={"method": "GET", "url": f"={{{{ {CFG}.serviceUrl }}}}/api/runs/{{{{ {RUN}.runId }}}}/quote",
               "authentication": "genericCredentialType", "genericAuthType": "httpTemplatedCustomAuth", "options": {}}),
  dict(name="Envoyer le devis au commercial", type="n8n-nodes-base.gmail", v=2.2, pos=[2720, 560], creds=GMAIL,
       params={"resource": "message", "operation": "send", "sendTo": f"={{{{ {CFG}.repEmail }}}}",
               "subject": "=[Devis prêt] {{ $json.quoteNo }} — {{ $json.subject }}", "emailType": "html",
               "message": "=<p>Le devis <b>{{ $json.quoteNo }}</b> est validé ({{ $json.totalHt }} € HT). Vous pouvez le transférer à votre client depuis votre boîte : vous gardez la relation.</p><pre style=\"white-space:pre-wrap\">{{ $json.clientText }}</pre><p style=\"color:#777\">Les lignes au format SAP sont prêtes pour l'intégrateur (écriture SAP hors V1).</p>",
               "options": {"appendAttribution": False}}),
  dict(name="Devis refusé ou expiré", type="n8n-nodes-base.noOp", v=1, pos=[1820, 700], params={}),
]

CONNS = [
  ("Gmail Trigger", 0, "Normaliser email"), ("WhatsApp central", 0, "Message texte uniquement"), ("Message texte uniquement", 0, "Normaliser WhatsApp"),
  ("Webhook SMS / autres canaux", 0, "Normaliser webhook"), ("Saisie manuelle (chat n8n)", 0, "Normaliser saisie manuelle"),
  ("Normaliser email", 0, "Config"), ("Normaliser WhatsApp", 0, "Config"), ("Normaliser webhook", 0, "Config"), ("Normaliser saisie manuelle", 0, "Config"),
  ("Config", 0, "Analyser la demande (LangGraph)"),
  ("Analyser la demande (LangGraph)", 0, "Venait du chat ?"), ("Analyser la demande (LangGraph)", 0, "Venait de Gmail ?"), ("Analyser la demande (LangGraph)", 0, "Notifier le commercial"),
  ("Venait du chat ?", 0, "Répondre dans le chat"), ("Venait de Gmail ?", 0, "Marquer l'email comme traité"),
  ("Notifier le commercial", 0, "Attente validation commercial"), ("Attente validation commercial", 0, "Résultat de la validation"),
  ("Résultat de la validation", 0, "Validation Marc (Gmail)"), ("Résultat de la validation", 1, "Récupérer le devis final"), ("Résultat de la validation", 2, "Devis refusé ou expiré"),
  ("Validation Marc (Gmail)", 0, "Transmettre la décision de Marc"), ("Transmettre la décision de Marc", 0, "Marc a approuvé ?"),
  ("Marc a approuvé ?", 0, "Récupérer le devis final"), ("Marc a approuvé ?", 1, "Devis refusé ou expiré"),
  ("Récupérer le devis final", 0, "Envoyer le devis au commercial"),
]

STICKIES = [
  ("Canaux d'entrée", "## 1. Canaux d'entrée (un seul compte par canal)\n- **Email** : contact@ et les boîtes des commerciaux sont *transférées* vers une seule boîte Gmail.\n- **WhatsApp** : les commerciaux transfèrent le message client vers **un seul numéro** connecté.\n- **Webhook** : passerelle SMS ou tout nouveau connecteur.\n- **Chat n8n** : saisie manuelle (téléphone…).\nChaque canal est normalisé au même format → un nouveau connecteur = 1 trigger + 1 Set.", [-60, -140], 680, 1000, 7),
  ("Traitement", "## 2. Traitement LangGraph (service TypeScript)\nUn seul appel HTTP : extraction (règles → cache → LLM si besoin), RAG catalogue, historique, choix fournisseur, prix. Le graphe s'arrête sur l'`interrupt()` de validation humaine. Chaque nœud du graphe est visible dans l'UI web (lien dans l'email).", [860, 140], 260, 360, 5),
  ("HITL", "## 3. Validation humaine (human-in-the-loop)\n- **Commercial** : email + lien UI web *ou* formulaire n8n → le service reprend LangGraph puis réveille ce **Wait**.\n- **Marc** (marge < 15 %, > 5 000 € HT, alignement concurrent) : **Gmail send & wait** natif.\n- Le devis validé part **au commercial**, qui l'envoie lui-même au client.", [1100, 380], 1840, 520, 4),
]
