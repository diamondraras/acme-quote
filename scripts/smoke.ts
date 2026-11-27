import reqs from "../eval/requests.json";
import { startRun } from "../src/graph/runner";
import { sql } from "../src/db/client";
const ids = process.argv.slice(2);
for (const r of (reqs as any[]).filter((x) => !ids.length || ids.includes(x.id))) {
  const t0 = Date.now();
  const s = await startRun({ input: { channel: r.channel, sender: r.sender, text: r.text, attachment: r.attachment, receivedAt: new Date(r.receivedAt.replace(" ", "T")).toISOString(), externalId: r.id, repHint: r.channel } });
  console.log(`\n===== ${r.id} ${s.status} ${Date.now() - t0}ms cache=${s.cacheLevel} llm=${s.llmCalls} src=${s.extractionSource}`);
  console.log(s.repSummary);
  if (s.error) console.log("ERROR", s.error);
}
await sql.end(); process.exit(0);
