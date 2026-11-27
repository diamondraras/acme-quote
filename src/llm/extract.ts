/**
 * LLM extraction step (Claude Haiku 5.5, structured output). Only called when the cache missed
 * AND the rule parser is not confident. The rule draft is passed in so the model corrects it
 * rather than starting from scratch (fewer output tokens, more stable results).
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { Extraction, SUBFAMILIES } from "../types";
import { env } from "../env";
import { costUsd } from "./pricing";

const SYSTEM = `Tu es l'assistant de chiffrage d'un négociant en quincaillerie et fixations pour professionnels (BTP, industrie, artisans, collectivités).
Tu reçois une demande de devis brute (email, WhatsApp, SMS, note vocale transcrite) et tu dois la transformer en lignes structurées.

Règles :
- Une ligne = un article distinct. "M12x60 et M12x80" = 2 lignes. "écrous et rondelles assortis" = 2 lignes qui héritent du diamètre.
- subfamily doit être l'une de : ${SUBFAMILIES.join(", ")}.
- Normes : CHC/BTR = DIN 912 ; tête hexa/TH = DIN 933 ; tête fraisée = DIN 7991 ; écrou = DIN 934 (frein/nylstop = DIN 985) ; rondelle plate = DIN 125 ; tige filetée = DIN 976 ; autoforeuse bardage = DIN 7504K.
- Matière : inox/A2 -> "Inox A2" ; zingué/ZB/8.8 -> "Acier". Résine pour béton fissuré -> "Vinylester" (ETA option 1), sinon "Polyester".
- qtyUnit : "pack" pour boîtes/bt/cartouches/conditionnements, "piece" pour pièces/unités, "unknown" si non précisé.
- Si la demande renvoie à un achat passé ("comme la dernière fois", "même tarif", "la même chose en inox"), renseigne historyRef et ne devine pas la référence : elle sera résolue dans l'historique.
- Une étiquette ou une pièce jointe décrit le produit de référence ; la quantité vient du message.
- N'invente jamais une dimension ou une quantité absente : laisse null, baisse confidence et ajoute une entrée dans missingInfo (en français, formulée comme une question à poser au client).
- deadlineHours : délai demandé en heures depuis la réception si mentionné (« sous 5 jours » = 120, « jeudi » = heures jusqu'à jeudi 8h).
- competitor : si le client cite un concurrent moins cher, renseigne nom, pourcentage et produits concernés (scope).`;

export interface LlmCall { model: string; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; costUsd: number; ms: number }
export interface LlmResult { extraction: Extraction; model: string; inputTokens: number; outputTokens: number; cacheReadTokens: number; costUsd: number; calls: LlmCall[] }

let client: Anthropic | null = null;
export const llmAvailable = () => (!!env.anthropicKey || !!env.anthropicAuthToken) && !env.llmDisabled;

export async function extractWithLlm(args: {
  text: string; attachment?: string | null; receivedAt: string; clientContext: string; ruleDraft: Extraction;
}): Promise<LlmResult> {
  client ??= env.anthropicKey ? new Anthropic({ apiKey: env.anthropicKey }) : new Anthropic();
  const user = [
    `Reçue le : ${args.receivedAt}`,
    `Contexte client : ${args.clientContext}`,
    args.attachment ? `Pièce jointe (texte) : ${args.attachment}` : null,
    `Message :\n"""${args.text}"""`,
    `Brouillon du parseur à règles (à corriger/compléter, peut contenir des erreurs) :\n${JSON.stringify(args.ruleDraft)}`,
  ].filter(Boolean).join("\n\n");

  const call = async (model: string) => client!.messages.parse({
    model,
    max_tokens: 8000,
    // System prompt is stable across requests -> cacheable prefix (effective once above the model's minimum cacheable size)
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    output_config: { effort: "low", format: zodOutputFormat(Extraction) },
    messages: [{ role: "user", content: user }],
  });

  const calls: LlmCall[] = [];
  const tracked = async (m: string) => {
    const t0 = Date.now();
    const r = await call(m);
    const u = { inputTokens: r.usage.input_tokens, outputTokens: r.usage.output_tokens,
      cacheReadTokens: r.usage.cache_read_input_tokens ?? 0, cacheWriteTokens: r.usage.cache_creation_input_tokens ?? 0 };
    calls.push({ model: m, ...u, costUsd: costUsd(m, u), ms: Date.now() - t0 });
    return r;
  };
  let model = env.modelFast;
  let res = await tracked(model);
  if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens" || !res.parsed_output) {
    model = env.modelStrong; // escalate once to Sonnet 5.5
    res = await tracked(model);
  }
  if (!res.parsed_output) throw Object.assign(new Error(`LLM extraction failed (stop_reason=${res.stop_reason})`), { calls });
  const sum = (k: keyof LlmCall) => calls.reduce((a, c) => a + (c[k] as number), 0);
  return {
    extraction: res.parsed_output, model, calls,
    inputTokens: sum("inputTokens"), outputTokens: sum("outputTokens"), cacheReadTokens: sum("cacheReadTokens"), costUsd: sum("costUsd"),
  };
}
