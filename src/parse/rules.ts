/**
 * Rule-based extractor (zero LLM cost). Handles the regular vocabulary of fasteners
 * (M8x30, DIN 933, CHC, inox A2, bt, cartouches…) and returns a confidence per line.
 * The graph only calls the LLM when this confidence is too low.
 */
import type { Extraction, ExtractedLine } from "../types";
import { norm } from "../lib/normalize";

type Sub = NonNullable<ExtractedLine["subfamily"]>;
type Qty = { qty: number; unit: ExtractedLine["qtyUnit"] };

const SUBFAMILY_PATTERNS: [RegExp, Sub][] = [
  [/\b(resine|scellement chimique)\b/, "Scellement chimique"],
  [/\b(autoforeuses?|autoperceuses?|vis (de )?bardage|bardage)\b/, "Vis bardage autoforeuses"],
  [/\b(vis (a |pour (du )?)?bois|vis agglo|chipboard|terrasse)\b/, "Vis bois"],
  [/\bchevilles?\b/, "Chevilles nylon"],
  [/\btiges?( filetees?)?\b/, "Tiges filetées"],
  [/\b(ecrous?|nylstop)\b/, "Écrous"],
  [/\brondelles?\b/, "Rondelles"],
  [/\bforets?\b.*\b(beton|sds)\b/, "Forets béton"],
  [/\bforets?\b/, "Forets métal"],
  [/\bdisques?\b/, "Disques"],
  [/\b(mastic|ms polymere|silicone)\b/, "Mastics"],
  [/\bmousse\b/, "Mousses"],
  [/\b(cylindres?|cadenas|colliers?|charnieres?|paumelles?|serrures?|equerres?)\b/, "Divers"],
  [/\bvis\b|\bdin (933|912|7991)\b|\bchc\b|\bbtr\b/, "Vis métaux"],
];

export function detectSubfamily(s: string): Sub | null {
  for (const [re, sf] of SUBFAMILY_PATTERNS) if (re.test(s)) return sf;
  return null;
}

export function detectNorm(s: string, sf: Sub | null): string | null {
  const m = s.match(/\bdin\s?(\d{3,4}k?)\b/);
  if (m) return `DIN ${m[1].toUpperCase()}`;
  if (sf === "Vis métaux") {
    if (/\bfraisee?\b|\bfhc\b/.test(s)) return "DIN 7991";
    if (/\b(chc|btr|cylindrique|six pans creux|6 pans creux)\b/.test(s)) return "DIN 912";
    if (/\b(tete hexa\w*|th|hexagonale?)\b/.test(s)) return "DIN 933";
  }
  if (sf === "Écrous") return /frein|nylstop/.test(s) ? "DIN 985" : "DIN 934";
  if (sf === "Rondelles") return "DIN 125";
  if (sf === "Tiges filetées") return "DIN 976";
  if (sf === "Vis bardage autoforeuses") return "DIN 7504K";
  return null;
}

export function detectMaterial(s: string, sf: Sub | null): ExtractedLine["material"] {
  if (sf === "Scellement chimique") {
    if (/vinyl|fissure|option 1/.test(s)) return "Vinylester";
    if (/polyester/.test(s)) return "Polyester";
    return null;
  }
  if (/\b(inox|a2|a4)\b/.test(s)) return "Inox A2";
  if (/\b(zingue|zb|8\.8|acier)\b/.test(s)) return "Acier";
  return null;
}

const NUM_WORDS: Record<string, number> = { douzaine: 12, vingtaine: 20, trentaine: 30, quarantaine: 40, cinquantaine: 50, centaine: 100 };
const PIECE_UNITS = /^(pieces?|pcs?|unites?|u)$/;

export function detectQty(s: string): Qty | null {
  let m = s.match(/(?:^|[\s(:+])(\d+)\s*(boites?|bt|btes?|cartons?|cartouches?|cond\w*|paquets?|pieces?|pcs?|unites?)\b/);
  if (m) return { qty: Number(m[1]), unit: PIECE_UNITS.test(m[2]) ? "piece" : "pack" };
  m = s.match(/\b(douzaine|vingtaine|trentaine|quarantaine|cinquantaine|centaine)\s+(?:de\s+)?(\w+)?/);
  if (m) return { qty: NUM_WORDS[m[1]], unit: /cartouche|boite|bt/.test(m[2] ?? "") ? "pack" : "unknown" };
  // leading bare number followed by a word: "12 cylindres", "40 colliers", "10 tiges"
  m = s.match(/^(?:\+\s*)?(\d+)\s+(?!x\b|mm\b|m\b|cm\b|%)([a-z]{3,})/);
  if (m) return { qty: Number(m[1]), unit: "unknown" };
  return null;
}

export function detectDims(s: string, sf: Sub | null): { diameters: number[]; length: number | null; pairs?: [number, number][] } {
  const sizes = [...s.matchAll(/\bm?(\d{1,2}(?:[.,]\d)?)\s*[x×]\s*(\d{2,4})\b/g)];
  if (sizes.length && sf !== "Divers") {
    const pairs = sizes.map((x) => [Number(x[1].replace(",", ".")), Number(x[2])] as [number, number]);
    return { diameters: [...new Set(pairs.map((p) => p[0]))], length: pairs[0][1], pairs };
  }
  let length: number | null = null;
  const lm = s.match(/\bde\s+(\d+(?:[.,]\d)?)\s*m\b/);
  if (lm) length = Number(lm[1].replace(",", ".")) * 1000;
  const lcm = s.match(/longueur\s+(\d+)\s*cm/);
  if (lcm) length = Number(lcm[1]) * 10;
  if (sf === "Divers" || sf === "Disques" || sf === "Mastics" || sf === "Mousses" || sf === "Scellement chimique") return { diameters: [], length };
  const ds = [...s.matchAll(/\b(?:m|ø|d)\s?(\d{1,2})\b/g)].map((x) => Number(x[1]));
  if (ds.length) return { diameters: [...new Set(ds)], length };
  const en = s.match(/\ben (\d{1,2})\b/);
  if (en) return { diameters: [Number(en[1])], length };
  if (sf === "Forets métal" || sf === "Forets béton") {
    const nums = [...s.replace(/\(.*?\)/g, "").matchAll(/\b(\d{1,2})\b/g)].map((x) => Number(x[1]));
    if (nums.length) return { diameters: nums, length };
  }
  return { diameters: [], length };
}

const NEEDS_DIA = ["Vis métaux", "Écrous", "Rondelles", "Tiges filetées", "Vis bardage autoforeuses", "Vis bois", "Chevilles nylon", "Forets métal", "Forets béton"];
const NEEDS_LEN = ["Vis métaux", "Vis bardage autoforeuses", "Vis bois", "Chevilles nylon", "Tiges filetées"];

export function lineConfidence(l: ExtractedLine): number {
  if (!l.subfamily) return 0.1;
  let c = 0.35;
  if (!NEEDS_DIA.includes(l.subfamily) || l.diameter) c += 0.2;
  if (!NEEDS_LEN.includes(l.subfamily) || l.length) c += 0.15;
  const needsSpec = ["Vis métaux", "Écrous", "Rondelles"].includes(l.subfamily);
  if (!needsSpec || (l.material && l.norm)) c += 0.15;
  else if (l.norm || l.material) c += 0.08;
  if (l.qty) c += 0.15;
  return Math.round(c * 100) / 100;
}

const WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

function deadlineHours(t: string, receivedAt?: Date): number | null {
  const now = receivedAt ?? new Date();
  let m = t.match(/sous (\d+) (jours?|j)\b/);
  if (m) return Number(m[1]) * 24;
  m = t.match(/sous (\d+) ?h\b/);
  if (m) return Number(m[1]);
  if (/\bdemain\b/.test(t)) return 24;
  if (/\b(aujourd hui|ce soir|dans la journee)\b/.test(t)) return 8;
  m = t.match(/\bpour (lundi|mardi|mercredi|jeudi|vendredi|samedi)\b/);
  if (m) {
    const target = WEEKDAYS.indexOf(m[1]);
    const days = (target - now.getDay() + 7) % 7 || 7;
    const end = new Date(now); end.setDate(end.getDate() + days); end.setHours(8, 0, 0, 0);
    return Math.round((end.getTime() - now.getTime()) / 3600_000);
  }
  return null;
}

export interface RuleParse { extraction: Extraction; confidence: number; notes: string[]; coverageIssues: string[] }

const PRODUCT_NOUNS = /\b(vis|ecrous?|rondelles?|chevilles?|tiges?|forets?|disques?|mastics?|silicone|mousses?|resines?|cylindres?|cadenas|colliers?|charnieres?|paumelles?|serrures?|equerres?|autoforeuses?|autoperceuses?)\b/g;
const nounStem = (w: string) => (w === "vis" ? w : w.replace(/s$/, "")).replace(/^(autoforeuse|autoperceuse)$/, "vis").replace(/^silicone$/, "mastic");
const NUM = /\d+(?:[.,]\d+)?/g;

/**
 * Coverage self-check: did the rules account for everything in the message? Generic signals of a miss
 * (not tied to specific phrasings): a number nobody consumed, or one line whose text names two products.
 */
function coverage(t: string, lines: ExtractedLine[], consumed: string[]): string[] {
  const issues: string[] = [];
  const explained = [lines.map((l) => norm(l.raw)).join(" "), ...consumed].join(" ");
  const expl = new Set(explained.match(NUM) ?? []);
  const orphan = (t.match(NUM) ?? []).filter((n) => !expl.has(n));
  if (orphan.length) issues.push(`nombre(s) non exploité(s) par les règles : ${[...new Set(orphan)].join(", ")}`);
  const byRaw = new Map<string, number>();
  for (const l of lines) byRaw.set(l.raw, (byRaw.get(l.raw) ?? 0) + 1);
  for (const [raw, count] of byRaw) {
    const nouns = new Set((norm(raw).match(PRODUCT_NOUNS) ?? []).map(nounStem));
    if (nouns.size > count) issues.push(`« ${raw} » cite ${nouns.size} produits (${[...nouns].join(", ")}) pour ${count} ligne(s)`);
  }
  return issues;
}

export function parseRules(text: string, attachment?: string | null, receivedAt?: Date): RuleParse {
  const t = norm(text);
  const notes: string[] = [];

  // ---- request-level signals
  let historyRef: Extraction["historyRef"] = "none";
  let variant: Extraction["variant"] = null;
  if (/comme (la |les )?dernieres? fois|comme d habitude|comme d hab\b/.test(t)) historyRef = "same_as_last";
  if (/meme (tarif|prix)/.test(t)) historyRef = "same_price";
  const vm = t.match(/meme chose[^.]*?en (inox|acier|zingue)|en (inox|acier) cette fois/);
  if (vm) { historyRef = "same_but_variant"; variant = { material: /inox/.test(vm[0]) ? "Inox A2" : "Acier" }; }

  const comp = t.match(/(?:chez|que) ([a-z0-9-]+)[^.?]*?(\d{1,2}) ?% moins cher/);
  const competitor = comp ? { name: comp[1], discountPct: Number(comp[2]), scope: t.match(/font (les \w+)/)?.[1] ?? null } : null;
  const validity = t.match(/valable (\d+) jours/);
  const ref = text.match(/bon de (?:demande|commande)\s*n?°?\s*([\w-]*\d)/i) ?? text.match(/chantier\s+([A-ZÉ][\w-]+)/);
  const dl = deadlineHours(t, receivedAt);
  const urgent = /\b(urgent|urgence|express|asap|au plus vite)\b/.test(t) || (dl != null && dl <= 48);

  // ---- line segmentation
  let body = t;
  const colon = body.search(/(pour|chiffrer|offre pour|devis de|besoin)\s*:/);
  if (colon >= 0) body = body.slice(body.indexOf(":", colon) + 1);
  const segs = body
    .split(/,\s+|\s\+\s?|;|\.\s+|\.$|\?|\n|\s-\s/)
    .map((s) => s.trim())
    .filter(Boolean);

  const lines: ExtractedLine[] = [];
  let qtyForAll: Qty | null = null;
  let lastSub: Sub | null = null;
  let lastDia: number | null = null;
  let lastMaterial: ExtractedLine["material"] = null;
  let countHint: number | null = null;
  const consumed: string[] = [];

  for (const seg of segs) {
    const sf = detectSubfamily(seg);
    const q = detectQty(seg);
    const dims = detectDims(seg, sf ?? lastSub);
    const material = detectMaterial(seg, sf ?? lastSub);

    if (/moins cher|t aligner|vous aligner|s aligner/.test(seg)) { consumed.push(seg); continue; } // competitor sentence, handled globally
    const sc = seg.match(/(\d+) (scellements|fixations|points de fixation)/);
    if (sc && !sf) { countHint = Number(sc[1]); consumed.push(seg); continue; }
    if (/\bde chaque\b/.test(seg) && q && !sf) { qtyForAll = q; consumed.push(seg); continue; }

    if (!sf) {
      const prev = lines[lines.length - 1];
      // "15 bt 6,3x25" -> inherit the product of the previous line
      if (dims.pairs && lastSub && q) {
        for (const [d, len] of dims.pairs) lines.push(mkLine(seg, lastSub, d, len, lastMaterial, q, seg));
        continue;
      }
      if (prev && q && !prev.qty) {
        prev.qty = q.qty; if (q.unit !== "unknown") prev.qtyUnit = q.unit; prev.raw += `, ${seg}`; continue;
      }
      if (prev && dims.length && (!prev.length || prev.subfamily === "Tiges filetées")) {
        prev.length = dims.length; prev.raw += `, ${seg}`; continue;
      }
      if (prev && q) {
        notes.push(`quantité « ${seg} » : à répartir entre les lignes (ambigu)`);
        for (const l of lines) if (!l.qty || l.qtyUnit === "unknown") { l.qty = q.qty; l.qtyUnit = q.unit; l.raw += ` (${seg} ?)`; }
        continue;
      }
      continue;
    }

    // "écrous et rondelles assortis" -> two lines inheriting the diameter
    if (/\becrous?\s+et\s+rondelles?\b/.test(seg)) {
      for (const s of ["Écrous", "Rondelles"] as Sub[]) lines.push(mkLine(seg, s, dims.diameters[0] ?? lastDia, null, material ?? lastMaterial, q, seg));
      lastSub = "Rondelles";
      continue;
    }

    // same product mentioned again without new attributes ("vis pour du bois, ..., pour une terrasse") -> merge
    const prevLine = lines[lines.length - 1];
    if (prevLine && sf === lastSub && !dims.diameters.length && !q && !prevLine.diameter) { prevLine.raw += `, ${seg}`; continue; }
    const diameters: (number | null)[] = dims.diameters.length ? dims.diameters : [null];
    if (dims.pairs && dims.pairs.length > 1) for (const [d, len] of dims.pairs) lines.push(mkLine(seg, sf, d, len, material, q, seg));
    else for (const d of diameters) lines.push(mkLine(seg, sf, d, dims.length, material, q, seg));
    lastSub = sf;
    lastDia = diameters[diameters.length - 1] ?? lastDia;
    if (material) lastMaterial = material;
  }

  if (qtyForAll) for (const l of lines) if (!l.qty) { l.qty = qtyForAll.qty; l.qtyUnit = qtyForAll.unit; }

  // ---- attachment: label photo "DIN 933 M10x40 8.8 ZB – 50 pcs" is the reference product of « la même chose »
  if (attachment && historyRef === "same_but_variant") {
    const a = norm(attachment.replace(/^.*?[«"]/, "").replace(/[»"].*$/, ""));
    const sf = detectSubfamily(a) ?? "Vis métaux";
    const dims = detectDims(a, sf);
    const msgQty = detectQty(t);
    const base = mkLine(`réf. pièce jointe « ${a} » en ${variant?.material}`, sf, dims.diameters[0] ?? null, dims.length,
      variant?.material ?? detectMaterial(a, sf), msgQty, a);
    base.fromHistory = true;
    consumed.push(t); // the message quantity is used by the attachment line
    notes.push(`produit de référence lu dans la pièce jointe, variante appliquée : ${variant?.material}`);
    lines.splice(0, lines.length, base);
  }

  // ---- domain rules
  for (const l of lines) {
    if (l.subfamily === "Tiges filetées" && l.length && l.length < 1000 && countHint) {
      const perRod = Math.floor(1000 / l.length);
      const n = Math.ceil(countHint / perRod);
      notes.push(`tiges : ${countHint} scellements × ${l.length} mm → ${n} tiges de 1 m à recouper (${perRod} morceaux/tige)`);
      l.qty = n; l.qtyUnit = "piece"; l.length = 1000;
    }
    if (variant?.material && !l.material) l.material = variant.material;
    l.confidence = lineConfidence(l);
  }

  const missingInfo: string[] = [];
  if (/\b(beaucoup|plein|un max)\b/.test(t) && lines.some((l) => !l.qty)) missingInfo.push("quantité non chiffrée (« beaucoup »)");
  if (/\bdes grandes?\b/.test(t) && lines.some((l) => !l.diameter)) missingInfo.push("dimensions non précisées (« des grandes »)");
  if (/je (ne )?sais pas combien/.test(t)) notes.push("le client ne connaît pas la quantité : calcul proposé à partir de l'usage décrit");
  if (/terrasse/.test(t)) notes.push("usage extérieur (terrasse) : vis inox recommandées — le catalogue ne contient que des vis bois zinguées");

  const extraction: Extraction = {
    lines, historyRef, variant, deadlineHours: dl, urgent, competitor,
    asksLeadTime: /\bdelai\b/.test(t), asksValidityDays: validity ? Number(validity[1]) : null,
    customerReference: ref ? ref[1] : null, newClient: /nouveau client|nouvelle cliente|premiere commande/.test(t),
    missingInfo,
    questionsFromClient: text.split(/(?<=\?)/).map((s) => s.trim()).filter((s) => s.endsWith("?")).map((s) => s.split(/[.!]\s+/).pop()!.trim()),
    wantsCallback: /\b(rappeler|rappelles?|rappelez)\b/.test(t),
  };
  // global signals consume their numbers too (deadline, validity, competitor %, customer reference)
  for (const re of [/sous \d+ ?(jours?|j|h)\b/, /valable \d+ jours/, /\d{1,2} ?% moins cher/, /n?°?\s*[\w-]*\d[\w-]*\s*$/]) { const m = t.match(re); if (m) consumed.push(m[0]); }
  if (ref) consumed.push(norm(ref[1]));
  const coverageIssues = coverage(t, lines, consumed);
  let confidence = lines.length ? Math.min(...lines.map((l) => l.confidence)) : 0;
  if (coverageIssues.length) confidence = Math.min(confidence, 0.5);
  return { extraction, confidence, notes, coverageIssues };
}

/**
 * Post-processing applied to ANY extraction (rules or LLM): the deterministic dictionary owns the
 * vocabulary (product family / norm), the LLM owns structure (segmentation, quantities); and
 * domain rules (threaded-rod cutting) are applied whatever produced the line.
 */
export function postProcess(lines: ExtractedLine[]): { lines: ExtractedLine[]; notes: string[] } {
  const notes: string[] = [];
  const out = lines.map((l0) => {
    const l = { ...l0 };
    const n = norm(l.raw);
    const sf = detectSubfamily(n);
    if (sf && l.subfamily && sf !== l.subfamily && !(sf === "Tiges filetées" && l.subfamily === "Scellement chimique")) {
      notes.push(`« ${l.raw} » : famille corrigée par le dictionnaire (${l.subfamily} → ${sf})`);
      l.subfamily = sf; l.norm = detectNorm(n, sf) ?? null;
    }
    if (l.subfamily && !l.norm) l.norm = detectNorm(n, l.subfamily);
    if (l.subfamily === "Tiges filetées" && l.length && l.length < 1000 && l.qty) {
      const perRod = Math.floor(1000 / l.length);
      const rods = Math.ceil(l.qty / perRod);
      notes.push(`tiges : ${l.qty} morceaux de ${l.length} mm → ${rods} tiges de 1 m à recouper (${perRod} par tige)`);
      l.qty = rods; l.qtyUnit = "piece"; l.length = 1000;
    }
    if (["Divers", "Mastics", "Mousses", "Disques", "Scellement chimique"].includes(l.subfamily ?? "")) { l.diameter = null; l.length = null; }
    return l;
  });
  return { lines: out, notes };
}

function mkLine(raw: string, sf: Sub, d: number | null, len: number | null, material: ExtractedLine["material"], q: Qty | null, ctx: string): ExtractedLine {
  const l: ExtractedLine = {
    raw: raw.trim(), subfamily: sf, norm: detectNorm(ctx, sf), diameter: d, length: len, material,
    keywords: ctx.split(/\s+/).filter((w) => w.length > 2 && !/^\d+$/.test(w)).slice(0, 8),
    qty: q?.qty ?? null, qtyUnit: q?.unit ?? "unknown", confidence: 0, fromHistory: false,
  };
  if (sf === "Scellement chimique" && /cartouche/.test(ctx) && l.qtyUnit === "unknown") l.qtyUnit = "pack";
  return l;
}
