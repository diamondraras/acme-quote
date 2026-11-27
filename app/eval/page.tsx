import { readFile } from "node:fs/promises";
export const dynamic = "force-dynamic";

export default async function EvalPage() {
  let md = "Aucun rapport. Lancer pnpm eval";
  try { md = await readFile("docs/eval-report.md", "utf8"); } catch {}
  return (
    <>
      <div className="page-head"><div><h1>Mesure de fiabilité</h1><p>Résultat sur les 10 demandes du cas et sur deux jeux de contrôle inédits</p></div></div>
      <div className="card card-pad"><pre className="mono" style={{ whiteSpace: "pre-wrap", fontSize: 12, lineHeight: "18px", margin: 0 }}>{md}</pre></div>
    </>
  );
}
