"use client";
import { useState, useTransition } from "react";
import { Check, PencilLine, RotateCcw } from "lucide-react";
import { decide } from "../runs/[id]/actions";
import type { PricedLine } from "@/src/types";

const eur = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const pct = (n: number) => `${(n * 100).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;

interface Props {
  runId: string; lines: PricedLine[]; role: "rep" | "manager" | null; status: string; managerViaN8n: boolean;
  totalHt: number; margin: number; validUntil: string | null; validityDays: number | null; reference: string | null; clientName: string;
}

export default function ReviewForm(p: Props) {
  const [editing, setEditing] = useState(false);
  const [margins, setMargins] = useState<Record<number, string>>({});
  const [qtys, setQtys] = useState<Record<number, string>>({});
  const [saps, setSaps] = useState<Record<number, string>>({});
  const [by, setBy] = useState(p.role === "manager" ? "Marc Lefèvre" : "");
  const [comment, setComment] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const changed = Object.values({ ...margins, ...qtys, ...saps }).some((v) => v !== "");

  const send = (action: "approve" | "modify" | "reject") => start(async () => {
    const num = (m: Record<number, string>) => Object.fromEntries(Object.entries(m).filter(([, v]) => v !== "").map(([k, v]) => [Number(k), Number(v.replace(",", "."))]));
    const r = await decide(p.runId, {
      action, role: p.role ?? "rep", by: by || "Équipe Acme", comment: comment || undefined,
      marginOverrides: Object.fromEntries(Object.entries(num(margins)).map(([k, v]) => [k, v / 100])),
      qtyOverrides: num(qtys), sapRefOverrides: Object.fromEntries(Object.entries(saps).filter(([, v]) => v)) as Record<number, string>,
    });
    if (r.ok) { setMargins({}); setQtys({}); setSaps({}); setEditing(false); setMsg(action === "modify" ? "Prix recalculé avec vos corrections" : "Décision enregistrée"); }
    else setMsg(`Impossible d'enregistrer : ${r.error}`);
  });

  const stamp = p.status === "approved" ? "Validé" : p.status === "rejected" ? "Refusé" : null;
  const priced = p.lines.filter((l) => l.amount > 0).length;

  return (
    <div className="ticket">
      {stamp && <span className={`stamp ${p.status === "rejected" ? "rejected" : ""}`}>{stamp}</span>}
      <div className="ticket-head">
        <div>
          <div className="t">Devis pour</div>
          <div className="v">{p.clientName}</div>
          <div className="t" style={{ marginTop: 8 }}>
            {priced} ligne(s) chiffrée(s) sur {p.lines.length}
            {p.validityDays ? ` · valable ${p.validityDays} jours${p.validUntil ? `, jusqu'au ${new Date(p.validUntil).toLocaleDateString("fr-FR")}` : ""}` : ""}
            {p.reference ? ` · réf. client ${p.reference}` : ""}
          </div>
        </div>
        <div className="ticket-total">
          <div className="t">Total HT</div>
          <div className="v">{eur(p.totalHt)}</div>
          <div className="t">marge {pct(p.margin)}</div>
        </div>
      </div>

      <div className="ticket-scroll">
        <table>
          <thead><tr><th>Article</th><th className="r">Quantité</th><th className="r">Prix unitaire</th><th className="r">Montant</th>{editing && <th className="r">Corriger</th>}</tr></thead>
          <tbody>
            {p.lines.map((l) => (
              <tr key={l.index}>
                <td style={{ minWidth: 260 }}>
                  {l.chosen ? (
                    <>
                      <div className="label">{l.chosen.label}</div>
                      <div className="sub"><span className="sap">{l.chosen.sapRef}</span><span>{l.chosen.supplier}</span><span>·</span><span>{l.availability?.note}</span></div>
                    </>
                  ) : <div className="label missing">Article à préciser</div>}
                  <div className="ask">Demandé : « {l.request.raw} »</div>
                  {l.qtyNote && <div className="ask">{l.qtyNote}</div>}
                  {(l.amount > 0 || l.alternatives.length > 0) && (
                    <details>
                      <summary>{l.amount > 0 ? "Pourquoi ce prix et ce fournisseur" : "Articles possibles"}</summary>
                      <ul>
                        {l.amount > 0 && l.explanation.map((e, i) => <li key={`e${i}`}>{e}</li>)}
                        {l.chosen?.choiceWhy.map((w, i) => <li key={`w${i}`}>{w}</li>)}
                        {!l.chosen && l.alternatives.map((a) => <li key={a.sapRef}>{a.sapRef} · {a.label} ({a.supplier})</li>)}
                      </ul>
                    </details>
                  )}
                </td>
                <td className="r">{l.qtyPacks ? <>{l.qtyPacks}<div className="ask">{l.chosen?.saleUnit}{l.chosen && l.chosen.packSize > 1 ? ` de ${l.chosen.packSize}` : ""}</div></> : <span className="missing">à préciser</span>}</td>
                <td className="r">{l.amount > 0 ? <>{eur(l.unitSale)}<div className="ask">marge {pct(l.margin)}</div></> : "—"}</td>
                <td className="r">{l.amount > 0 ? eur(l.amount) : "—"}</td>
                {editing && (
                  <td className="r" style={{ minWidth: 180 }}>
                    <div className="actions" style={{ justifyContent: "flex-end" }}>
                      <label className="field">Marge %<input className="input num-in" inputMode="decimal" value={margins[l.index] ?? ""} placeholder={l.amount ? (l.margin * 100).toFixed(1) : ""} onChange={(e) => setMargins({ ...margins, [l.index]: e.target.value })} /></label>
                      <label className="field">Qté<input className="input num-in" inputMode="numeric" value={qtys[l.index] ?? ""} placeholder={String(l.qtyPacks ?? "")} onChange={(e) => setQtys({ ...qtys, [l.index]: e.target.value })} /></label>
                    </div>
                    {(l.alternatives.length > 0 || !l.chosen) && (
                      <select className="input" style={{ marginTop: 8, maxWidth: 220 }} value={saps[l.index] ?? ""} onChange={(e) => setSaps({ ...saps, [l.index]: e.target.value })}>
                        <option value="">Garder l&apos;article</option>
                        {l.alternatives.map((a) => <option key={a.sapRef} value={a.sapRef}>{a.sapRef} · {a.label.slice(0, 36)}</option>)}
                      </select>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {p.role === "rep" || (p.role === "manager" && !p.managerViaN8n) ? (
        <div className="ticket-foot">
          <div className="actions">
            <input className="input" placeholder={p.role === "manager" ? "Validé par" : "Votre nom"} value={by} onChange={(e) => setBy(e.target.value)} style={{ width: 180 }} />
            <input className="input" placeholder="Commentaire (facultatif)" value={comment} onChange={(e) => setComment(e.target.value)} style={{ width: 260 }} />
          </div>
          <div className="actions">
            <button className="btn ghost" disabled={pending} onClick={() => send("reject")}>Refuser</button>
            {p.role === "rep" && (editing
              ? <><button className="btn" disabled={pending} onClick={() => { setEditing(false); setMargins({}); setQtys({}); setSaps({}); }}><RotateCcw aria-hidden /> Annuler</button>
                  <button className="btn" disabled={pending || !changed} onClick={() => send("modify")}>Recalculer</button></>
              : <button className="btn" disabled={pending} onClick={() => setEditing(true)}><PencilLine aria-hidden /> Corriger</button>)}
            <button className="btn primary" disabled={pending || editing} onClick={() => send("approve")}><Check aria-hidden /> {p.role === "manager" ? "Approuver" : "Valider le devis"}</button>
          </div>
        </div>
      ) : p.role === "manager" ? (
        <div className="ticket-foot"><span className="t" style={{ color: "var(--paper-2)" }}>Demande de validation envoyée à Marc par email. Sa réponse s&apos;affichera ici</span></div>
      ) : null}
      {msg && <div className="ticket-foot" style={{ borderTop: 0, paddingTop: 0 }}><span style={{ color: "var(--paper-2)" }}>{msg}</span></div>}
    </div>
  );
}
