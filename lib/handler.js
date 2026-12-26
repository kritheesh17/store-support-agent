// Shared HTTP handling for the local server and the Vercel function.
import { handleMessage } from "./agent.js";
import { createTools } from "./tools.js";
import { createLLM } from "./llm.js";

const llm = createLLM(typeof process !== "undefined" ? process.env : {});

export async function chat(body) {
  const message = typeof body?.message === "string" ? body.message : "";
  if (!message.trim()) return { status: 400, json: { error: "Send JSON like {\"message\": \"Where is ORD-1002?\"}" } };
  const context = body.context && typeof body.context === "object" ? body.context : {};
  const tools = createTools({ failTracking: body.simulate_tracking_outage === true });
  const result = await handleMessage({ message, context, tools, llm });
  return { status: 200, json: { ...result, llm: llm ? `${llm.provider}:${llm.model}` : "off" } };
}

export function health() {
  return { status: 200, json: { ok: true, llm: llm ? `${llm.provider}:${llm.model}` : "off" } };
}
