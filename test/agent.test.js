import { test } from "node:test";
import assert from "node:assert/strict";
import { handleMessage, extractEntities } from "../lib/agent.js";
import { createTools } from "../lib/tools.js";
import { isGrounded } from "../lib/llm.js";
import { CASES } from "../eval/cases.js";
import { runCase } from "../eval/run.js";

test("extracts order IDs in common formats", () => {
  for (const t of ["ORD-1002", "ord 1002", "order #1002", "order no. 1002", "1002", "what's up with 1002"]) {
    assert.equal(extractEntities(t).orderId, "ORD-1002", t);
  }
  assert.equal(extractEntities("it costs 1299 rs").orderId, null);
});

test("every eval case passes", async () => {
  for (const c of CASES) {
    const { ok, problems } = await runCase(c);
    assert.ok(ok, `${(c.turns || [c.q]).join(" -> ")}: ${problems.join("; ")}`);
  }
});

test("a tracking outage hands over and keeps known facts", async () => {
  const tools = createTools({ failTracking: true });
  const r = await handleMessage({ message: "Where is ORD-1002?", tools });
  assert.equal(r.decision, "handoff");
  assert.equal(r.reason, "live_tracking_unavailable");
  assert.match(r.reply, /From our records/);
  assert.ok(r.handoff.ticket_id.startsWith("HO-"));
});

test("an LLM rewrite that invents a number is rejected", async () => {
  assert.equal(isGrounded("Your refund of Rs 999 is on the way.", "Your refund of Rs 1,500 is on the way!"), false);
  assert.equal(isGrounded("Your refund of Rs 999 is on the way.", "Good news: your Rs 999 refund is on its way."), true);
  const fakeLLM = { complete: async () => "Order ORD-1002 will arrive tomorrow and you get a 20% discount." };
  const r = await handleMessage({ message: "Where is ORD-1002?", llm: fakeLLM });
  assert.ok(r.trace.includes("llm_rewrite:rejected_ungrounded"));
  assert.doesNotMatch(r.reply, /discount/);
});

test("a failing LLM never breaks the answer", async () => {
  const brokenLLM = { complete: async () => { throw new Error("llm_timeout"); } };
  const r = await handleMessage({ message: "What is your return policy?", llm: brokenLLM });
  assert.equal(r.decision, "answer");
  assert.match(r.reply, /7 days/);
});
