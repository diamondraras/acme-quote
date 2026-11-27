"""Migration of the main workflow onto ipZtLH4rHDpqELoE (project « Valano Tech »).
Same graph as main_spec, plus: the HITL form and the error alert live in the SAME workflow (Form Trigger + Error Trigger),
Gmail = valanotechadmn@gmail.com, WhatsApp trigger kept but disabled (no WhatsApp credential in this project)."""
import copy, json, sys
sys.path.insert(0, ".")
import main_spec as M

WF_ID = "ipZtLH4rHDpqELoE"
GMAIL = {"gmailOAuth2": {"id": "FdBQceULX3XLTvyd", "name": "valanotechadmn@gmail.com"}}
TEST_EMAIL = "valanotechadmn@gmail.com"
FORM_PATH = "acme-devis-validation"
FORM_URL = f"https://n8n.valanotech.com/form/{FORM_PATH}"
SVC = "https://cadens.valanotech.com"
DT_ID = "glxCYG4GwGprP0Kt"

NODES = copy.deepcopy(M.NODES)
for n in NODES:
    if n.get("creds") and "gmailOAuth2" in n["creds"]:
        n["creds"] = GMAIL
    if n["name"] == "WhatsApp central":
        n.pop("creds", None); n["disabled"] = True
    if n["name"] == "Config":
        a = n["params"]["assignments"]["assignments"]
        for x in a:
            if x["name"] == "serviceUrl": x["value"] = SVC
            if x["name"] == "formUrl": x["value"] = FORM_URL
            if x["name"] in ("repEmail", "managerEmail"): x["value"] = TEST_EMAIL

SVC_CRED = M.SVC_CRED
NODES += [
  # ---------------- HITL form (same workflow, separate executions)
  dict(name="Formulaire de validation du devis", type="n8n-nodes-base.formTrigger", v=2.6, pos=[0, 1100],
       params={"formTitle": "Validation du devis Acme",
               "formDescription": "Le détail complet (lignes, calcul du prix, chemin suivi) est sur https://cadens.valanotech.com. Ce formulaire transmet votre décision au service de chiffrage.",
               "formFields": {"values": [
                   {"fieldType": "hiddenField", "fieldName": "run_id"},
                   {"fieldLabel": "Décision", "fieldName": "decision", "fieldType": "dropdown", "requiredField": True,
                    "fieldOptions": {"values": [{"option": "Valider"}, {"option": "Recalculer avec mes corrections"}, {"option": "Refuser"}]}},
                   {"fieldLabel": "Votre nom", "fieldName": "by", "fieldType": "text", "requiredField": True},
                   {"fieldLabel": "Marges forcées (optionnel)", "fieldName": "margins", "fieldType": "text", "placeholder": "ligne=marge %, ex. 1=28 ; 3=25"},
                   {"fieldLabel": "Quantités corrigées (optionnel)", "fieldName": "qtys", "fieldType": "text", "placeholder": "ligne=nb de conditionnements, ex. 2=15"},
                   {"fieldLabel": "Commentaire", "fieldName": "comment", "fieldType": "textarea"}]},
               "responseMode": "onReceived",
               "options": {"appendAttribution": False, "path": FORM_PATH, "buttonLabel": "Envoyer ma décision",
                           "respondWithOptions": {"values": {"respondWith": "text", "formSubmittedText": "Décision transmise. Le devis reprend automatiquement."}}}}),
  dict(name="Journaliser la décision brute", type="n8n-nodes-base.dataTable", v=1.1, pos=[300, 1000], settings={"onError": "continueRegularOutput"},
       params={"resource": "row", "operation": "insert",
               "dataTableId": {"__rl": True, "mode": "id", "value": DT_ID, "cachedResultName": "acme_hitl_decisions"},
               "columns": {"mappingMode": "defineBelow",
                           "value": {"run_id": "={{ $json.run_id }}", "decision": "={{ $json.decision }}", "decided_by": "={{ $json.by }}",
                                     "margins": "={{ [$json.margins, $json.qtys].filter(Boolean).join(' | ') }}", "comment": "={{ $json.comment }}",
                                     "submitted_at": "={{ $json.submittedAt }}", "service_status": "form"},
                           "schema": [{"id": c, "displayName": c, "required": False, "defaultMatch": False, "display": True, "type": "string", "canBeUsedToMatch": True}
                                      for c in ["run_id", "decision", "decided_by", "margins", "comment", "submitted_at", "service_status"]]}}),
  dict(name="Préparer la décision", type="n8n-nodes-base.code", v=2, pos=[300, 1200],
       params={"mode": "runOnceForEachItem", "language": "javaScript",
               "jsCode": "const f = $json;\nconst parse = (txt, scale) => {\n  const out = {};\n  String(txt || '').split(/[;,]/).forEach((part) => {\n    const m = part.match(/(\\d+)\\s*=\\s*([\\d.,]+)/);\n    if (m) out[String(Number(m[1]) - 1)] = Number(m[2].replace(',', '.')) / scale;\n  });\n  return out;\n};\nconst marginOverrides = parse(f.margins, 100);\nconst qtyOverrides = parse(f.qtys, 1);\nconst corrected = Object.keys(marginOverrides).length + Object.keys(qtyOverrides).length > 0;\nconst action = f.decision === 'Refuser' ? 'reject' : (f.decision === 'Valider' && !corrected ? 'approve' : 'modify');\nif (!f.run_id) throw new Error('run_id manquant dans le lien du formulaire');\nreturn { json: { runId: f.run_id, body: { action, by: f.by, comment: f.comment || undefined, marginOverrides, qtyOverrides } } };"}),
  dict(name="Transmettre la décision du commercial", type="n8n-nodes-base.httpRequest", v=4.5, pos=[560, 1200], creds=SVC_CRED,
       params={"method": "POST", "url": f"={SVC}/api/runs/{{{{ $json.runId }}}}/decision", "authentication": "genericCredentialType", "genericAuthType": "httpTemplatedCustomAuth",
               "sendBody": True, "contentType": "json", "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.body) }}", "options": {"timeout": 120000}}),
  # ---------------- error alert (same workflow)
  dict(name="Erreur dans le workflow devis", type="n8n-nodes-base.errorTrigger", v=1, pos=[0, 1420], params={}),
  dict(name="Alerter l'équipe technique", type="n8n-nodes-base.gmail", v=2.2, pos=[300, 1420], creds=GMAIL,
       params={"resource": "message", "operation": "send", "sendTo": TEST_EMAIL,
               "subject": "=[Acme devis] Échec du nœud « {{ $json.execution.lastNodeExecuted }} »", "emailType": "html",
               "message": "=<p>Le workflow <b>{{ $json.workflow.name }}</b> a échoué.</p><ul><li>Nœud en échec : <b>{{ $json.execution.lastNodeExecuted }}</b></li><li>Erreur : <code>{{ $json.execution.error.message }}</code></li></ul><p><a href=\"{{ $json.execution.url }}\">Ouvrir l'exécution dans n8n</a></p>",
               "options": {"appendAttribution": False}}),
]

CONNS = list(M.CONNS) + [
  ("Formulaire de validation du devis", 0, "Journaliser la décision brute"),
  ("Formulaire de validation du devis", 0, "Préparer la décision"),
  ("Préparer la décision", 0, "Transmettre la décision du commercial"),
  ("Erreur dans le workflow devis", 0, "Alerter l'équipe technique"),
]

STICKIES = [
  ("Canaux d'entrée", M.STICKIES[0][1].replace("- **WhatsApp** :", "- **WhatsApp** (désactivé : aucune credential WhatsApp dans ce projet) :"), [-60, -140], 680, 1000, 7),
  M.STICKIES[1], M.STICKIES[2],
  ("Formulaire et alertes", "## 4. Formulaire du commercial et alerte\n- Le lien du formulaire est envoyé dans l'email avec `?run_id=…` ; la décision est journalisée (Data Table) puis transmise au service, qui reprend LangGraph et réveille le **Wait** ci-dessus.\n- **Error Trigger** : tout échec envoie le nœud en cause et le lien de l'exécution.", [-60, 920], 900, 620, 3),
]
