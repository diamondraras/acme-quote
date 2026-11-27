import { graphMermaid } from "@/src/graph/graph";
import { NODE_INFO } from "@/src/ui";
import MermaidGraph from "../components/MermaidGraph";
export const dynamic = "force-dynamic";

export default async function GraphPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Fonctionnement</h1>
          <p>Le chemin d&apos;une demande, de la lecture du message au devis validé. Une seule étape fait appel à l&apos;IA, et seulement en cas de doute</p>
        </div>
      </div>
      <div className="grid-2">
        <section className="card card-pad">
          <h2>Les étapes</h2>
          <ol className="path">
            {Object.entries(NODE_INFO).map(([k, v], i) => (
              <li key={k}>
                <span className="node ok"><span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>{i + 1}</span></span>
                <div><div className="step-title">{v.title}{k === "extract_llm" && <span className="tag-llm"> · IA</span>}</div><div className="step-note">{v.help}</div></div>
                <span className="step-meta mono">{k}</span>
              </li>
            ))}
          </ol>
        </section>
        <section className="card">
          <div className="card-pad" style={{ paddingBottom: 0 }}><h2>Graphe LangGraph</h2></div>
          <MermaidGraph code={await graphMermaid()} />
        </section>
      </div>
    </>
  );
}
