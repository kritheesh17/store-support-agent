// Runs every case in eval/cases.js and prints accuracy. `npm run eval`
import { handleMessage } from "../lib/agent.js";
import { createTools } from "../lib/tools.js";
import { CASES } from "./cases.js";

export async function runCase(c) {
  const tools = createTools();
  let context = {}, r;
  for (const turn of c.turns || [c.q]) {
    r = await handleMessage({ message: turn, context, tools });
    context = r.context;
  }
  const problems = [];
  if (r.decision !== c.decision) problems.push(`decision ${r.decision} != ${c.decision}`);
  if (c.intent && r.intent !== c.intent) problems.push(`intent ${r.intent} != ${c.intent}`);
  if (c.reason && r.reason !== c.reason) problems.push(`reason ${r.reason} != ${c.reason}`);
  for (const m of c.must || []) if (!r.reply.toLowerCase().includes(m.toLowerCase())) problems.push(`missing "${m}"`);
  return { ok: problems.length === 0, problems, r };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let pass = 0;
  const byDecision = {};
  for (const c of CASES) {
    const { ok, problems, r } = await runCase(c);
    const k = c.decision;
    byDecision[k] = byDecision[k] || { pass: 0, total: 0 };
    byDecision[k].total++;
    if (ok) { pass++; byDecision[k].pass++; }
    else console.log(`FAIL: ${(c.turns || [c.q]).join(" -> ")}\n  ${problems.join("; ")}\n  reply: ${r.reply}`);
  }
  console.log(`\n${pass}/${CASES.length} passed (${((pass / CASES.length) * 100).toFixed(1)}%)`);
  for (const [k, v] of Object.entries(byDecision)) console.log(`  ${k}: ${v.pass}/${v.total}`);
  process.exitCode = pass === CASES.length ? 0 : 1;
}
