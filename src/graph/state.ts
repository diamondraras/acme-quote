import { Annotation } from "@langchain/langgraph";
import type { Decision, Extraction, Flags, PricedLine, ResolvedLine } from "../types";
import type { ClientRow, RepRow } from "../data";

export interface RunInput {
  channel: string;          // email | whatsapp | sms | chat | webhook
  sender: string | null;
  text: string;
  attachment: string | null; // text of the attachment (OCR / transcription / excel rows) when available
  receivedAt: string;        // ISO
  externalId: string | null;
  repHint: string | null;    // e.g. "COM-01" or the rep mailbox / number the message was forwarded from
}

export interface CacheInfo { level: "L1" | "L2" | "L2-partial" | "none"; similarity: number; hash: string; normalized: string; cachedText?: string }
export interface HistoryHint { equivalenceKey: string; sapRef: string; quoteNo: string; date: string; supplier: string | null }
export interface Draft { subject: string; clientText: string; repSummary: string; validUntil: string; validityDays: number; questions: string[] }

const last = <T>(init: T) => Annotation<T>({ reducer: (_a, b) => b, default: () => init });

export const QuoteState = Annotation.Root({
  tenantId: last<string>(""),
  runId: last<string>(""),
  input: last<RunInput>({ channel: "", sender: null, text: "", attachment: null, receivedAt: "", externalId: null, repHint: null }),
  client: last<ClientRow | null>(null),
  clientMatch: last<{ score: number; why: string } | null>(null),
  rep: last<RepRow | null>(null),
  cache: last<CacheInfo | null>(null),
  extraction: last<Extraction | null>(null),
  extractionSource: last<string>(""),
  ruleConfidence: last<number>(0),
  llm: last<{ calls: number; model: string | null; inputTokens: number; outputTokens: number; costUsd: number }>({ calls: 0, model: null, inputTokens: 0, outputTokens: 0, costUsd: 0 }),
  historyHints: last<Record<number, HistoryHint>>({}),
  lines: last<ResolvedLine[]>([]),
  priced: last<{ lines: PricedLine[]; totalHt: number; totalPurchase: number; margin: number } | null>(null),
  flags: last<Flags | null>(null),
  draft: last<Draft | null>(null),
  decision: last<Decision | null>(null),
  managerDecision: last<Decision | null>(null),
  status: last<string>("running"),
  notes: Annotation<string[]>({ reducer: (a, b) => [...a, ...b.filter((x) => !a.includes(x))], default: () => [] }),
});

export type State = typeof QuoteState.State;
export type Update = typeof QuoteState.Update;
