import { redirect } from "next/navigation";
import { startRun } from "@/src/graph/runner";
import { loadReps } from "@/src/data";
import { env } from "@/src/env";
export const dynamic = "force-dynamic";

async function submit(form: FormData) {
  "use server";
  const s = await startRun({ input: {
    channel: String(form.get("channel") || "Saisie manuelle"), sender: String(form.get("sender") || "") || null, text: String(form.get("text")),
    attachment: String(form.get("attachment") || "") || null, receivedAt: new Date().toISOString(), externalId: null, repHint: String(form.get("rep") || "") || null } });
  redirect(`/runs/${s.runId}`);
}

export default async function NewRun() {
  const reps = await loadReps(env.defaultTenant);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Saisir une demande</h1>
          <p>Pour une demande reçue par téléphone ou sur un canal qui n&apos;est pas encore branché</p>
        </div>
      </div>
      <form action={submit} className="card card-pad" style={{ display: "grid", gap: 16, maxWidth: 760 }}>
        <div className="grid-2" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <label className="field">Client ou expéditeur<input className="input" name="sender" placeholder="Bâtir Rhône SAS, 06 12 34 56 78…" /></label>
          <label className="field">Reçue par
            <select className="input" name="channel" defaultValue="Téléphone">
              <option>Téléphone</option><option>Email</option><option>WhatsApp</option><option>SMS</option><option>Comptoir</option>
            </select>
          </label>
        </div>
        <label className="field">Commercial
          <select className="input" name="rep" defaultValue="">
            <option value="">Commercial attitré du client</option>
            {reps.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
          </select>
        </label>
        <label className="field">Demande du client<textarea className="input" name="text" rows={6} required placeholder="20 boîtes de vis CHC M8x30 inox, livraison sous 5 jours" /></label>
        <label className="field">Texte d&apos;une pièce jointe (facultatif)<textarea className="input" name="attachment" rows={2} placeholder="Étiquette : DIN 933 M10x40 8.8 ZB – 50 pcs" /></label>
        <div className="actions"><button className="btn primary" type="submit">Préparer le devis</button></div>
      </form>
    </>
  );
}
