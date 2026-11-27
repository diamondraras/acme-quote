import { StateGraph, START, END } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { QuoteState } from "./state";
import * as n from "./nodes";
import { traced } from "./trace";
import { env } from "../env";

export function buildGraph() {
  return new StateGraph(QuoteState)
    .addNode("ingest_normalize", traced("ingest_normalize", n.ingestNormalize))
    .addNode("cache_lookup", traced("cache_lookup", n.cacheLookup))
    .addNode("parse_rules", traced("parse_rules", n.parseRulesNode))
    .addNode("extract_llm", traced("extract_llm", n.extractLlm))
    .addNode("resolve_history", traced("resolve_history", n.resolveHistory))
    .addNode("catalog_rag", traced("catalog_rag", n.catalogRag))
    .addNode("select_supplier", traced("select_supplier", n.selectSupplier))
    .addNode("pricing", traced("pricing", n.pricing))
    .addNode("policy_route", traced("policy_route", n.policyRoute))
    .addNode("draft_quote", traced("draft_quote", n.draftQuote))
    .addNode("human_review", traced("human_review", n.humanReview))
    .addNode("manager_review", traced("manager_review", n.managerReview))
    .addNode("finalize", traced("finalize", n.finalize))
    .addEdge(START, "ingest_normalize")
    .addEdge("ingest_normalize", "cache_lookup")
    .addConditionalEdges("cache_lookup", (s) => (s.cache?.level === "L1" || s.cache?.level === "L2" ? n.routeHistory(s) : "parse_rules"),
      ["parse_rules", "resolve_history", "catalog_rag"])
    .addConditionalEdges("parse_rules", (s) => (n.afterParse(s) === "extract_llm" ? "extract_llm" : n.routeHistory(s)),
      ["extract_llm", "resolve_history", "catalog_rag"])
    .addConditionalEdges("extract_llm", n.routeHistory, ["resolve_history", "catalog_rag"])
    .addEdge("resolve_history", "catalog_rag")
    .addEdge("catalog_rag", "select_supplier")
    .addEdge("select_supplier", "pricing")
    .addEdge("pricing", "policy_route")
    .addEdge("policy_route", "draft_quote")
    .addEdge("draft_quote", "human_review")
    .addConditionalEdges("human_review", n.afterHumanReview, ["pricing", "manager_review", "finalize"])
    .addEdge("manager_review", "finalize")
    .addEdge("finalize", END);
}

const g = globalThis as unknown as { __graph?: Promise<ReturnType<ReturnType<typeof buildGraph>["compile"]>> };

export function getGraph() {
  if (!g.__graph) {
    g.__graph = (async () => {
      const checkpointer = PostgresSaver.fromConnString(env.databaseUrl);
      await checkpointer.setup();
      return buildGraph().compile({ checkpointer });
    })();
  }
  return g.__graph;
}

export async function graphMermaid(): Promise<string> {
  const graph = await getGraph();
  return (await graph.getGraphAsync()).drawMermaid();
}
