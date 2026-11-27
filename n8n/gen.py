import json, re, sys
sys.path.insert(0, ".")
from main_spec import NODES, CONNS, STICKIES

def js(v):
    if isinstance(v, str):
        return f"expr({json.dumps(v[1:], ensure_ascii=False)})" if v.startswith("=") else json.dumps(v, ensure_ascii=False)
    if isinstance(v, bool): return "true" if v else "false"
    if v is None: return "null"
    if isinstance(v, (int, float)): return json.dumps(v)
    if isinstance(v, list): return "[" + ", ".join(js(x) for x in v) + "]"
    return "{ " + ", ".join(f"{json.dumps(k, ensure_ascii=False)}: {js(x)}" for k, x in v.items()) + " }"

TRIG = {"n8n-nodes-base.gmailTrigger", "n8n-nodes-base.whatsAppTrigger", "n8n-nodes-base.webhook", "@n8n/n8n-nodes-langchain.chatTrigger"}
var = {n["name"]: f"n{i}" for i, n in enumerate(NODES)}

def sdk():
    out = ["import { workflow, node, trigger, sticky, newCredential, expr } from '@n8n/workflow-sdk';", ""]
    for n in NODES:
        creds = n.get("creds")
        cj = ""
        if creds:
            parts = []
            for k, c in creds.items():
                parts.append(f"{json.dumps(k)}: " + (js(c) if "id" in c else f"newCredential({json.dumps(c['name'], ensure_ascii=False)})"))
            cj = ", credentials: { " + ", ".join(parts) + " }"
        st = n.get("settings", {})
        sj = "".join(f", {k}: {js(v)}" for k, v in st.items())
        fn = "trigger" if n["type"] in TRIG else "node"
        out.append(f"const {var[n['name']]} = {fn}({{ type: {json.dumps(n['type'])}, version: {n['v']}, config: {{ name: {json.dumps(n['name'], ensure_ascii=False)}, position: {js(n['pos'])}, parameters: {js(n['params'])}{cj}{sj} }}, output: [{{}}] }});")
    out.append("")
    chain = ["export default workflow('2ifLPTaFv1wVQnAg', 'Cadens test par Diamondra')"]
    for s, i, t in CONNS:
        if i == 0: chain.append(f"  .add({var[s]}).to({var[t]})")
        else: chain.append(f"  .add({var[s]}.output({i}).to({var[t]}))")
    for j, (name, content, pos, w, h, color) in enumerate(STICKIES):
        out.append(f"const s{j} = sticky({json.dumps(content, ensure_ascii=False)}, [], {{ name: {json.dumps(name, ensure_ascii=False)}, position: {js(pos)}, height: {h}, width: {w}, color: {color} }});")
        chain.append(f"  .add(s{j})")
    return "\n".join(out + ["", "\n".join(chain) + ";"])

def ops():
    o = []
    for n in NODES:
        if n.get("existing"):
            o.append({"type": "updateNodeParameters", "nodeName": n["name"], "parameters": n["params"], "replace": True})
            o.append({"type": "setNodePosition", "nodeName": n["name"], "position": n["pos"]})
            continue
        node = {"name": n["name"], "type": n["type"], "typeVersion": n["v"], "position": n["pos"], "parameters": n["params"]}
        if n.get("creds"): node["credentials"] = {k: ({"id": c["id"], "name": c["name"]} if "id" in c else {"name": c["name"]}) for k, c in n["creds"].items()}
        o.append({"type": "addNode", "node": node})
        if n.get("settings"): o.append({"type": "setNodeSettings", "nodeName": n["name"], "settings": n["settings"]})
    for s, i, t in CONNS:
        o.append({"type": "addConnection", "source": s, "sourceIndex": i, "target": t})
    for name, content, pos, w, h, color in STICKIES:
        o.append({"type": "addNode", "node": {"name": name, "type": "n8n-nodes-base.stickyNote", "typeVersion": 1, "position": pos,
                  "parameters": {"content": content, "height": h, "width": w, "color": color}}})
    return o

if __name__ == "__main__" and sys.argv[1] == "sdk": print(sdk())
elif __name__ == "__main__": print(json.dumps(ops(), ensure_ascii=False))
