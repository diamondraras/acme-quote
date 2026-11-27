"use client";
import { useEffect, useRef } from "react";

/** Renders the LangGraph topology (graph.getGraph().drawMermaid()) with node colours from the run's steps. */
export default function MermaidGraph({ code, statuses }: { code: string; statuses?: Record<string, string> }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mermaid = (await import("mermaid")).default;
      const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      mermaid.initialize({ startOnLoad: false, theme: dark ? "dark" : "neutral", securityLevel: "strict" });
      const colors: Record<string, string> = { ok: "#16a34a", cache: "#525252", llm: "#b45309", interrupted: "#d97706", error: "#dc2626" };
      let src = code.replace(/classDef[^\n]*\n/g, "");
      for (const [k, c] of Object.entries(colors)) src += `\n\tclassDef st_${k} fill:${c},color:#fff,stroke:${c};`;
      for (const [node, st] of Object.entries(statuses ?? {})) if (colors[st]) src += `\n\tclass ${node} st_${st};`;
      const { svg } = await mermaid.render(`g${Math.random().toString(36).slice(2)}`, src);
      if (!cancelled && ref.current) ref.current.innerHTML = svg;
    })().catch((e) => { if (ref.current) ref.current.textContent = String(e); });
    return () => { cancelled = true; };
  }, [code, statuses]);
  return <div className="mermaid-wrap" ref={ref}>Chargement du graphe</div>;
}
