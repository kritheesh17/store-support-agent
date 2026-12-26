// Optional LLM layer. The agent works without it (rule-based routing and
// templated answers); with a key set, the LLM classifies unclear messages and
// rewrites drafts in a friendlier tone. Every LLM output is checked before use.
const TIMEOUT_MS = 8000;

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error("llm_timeout")), ms))]);
}

export function createLLM(env = {}) {
  const geminiKey = env.GEMINI_API_KEY;
  const openaiKey = env.OPENAI_API_KEY || env.GROQ_API_KEY;
  if (!geminiKey && !openaiKey) return null;

  const provider = geminiKey ? "gemini" : "openai-compatible";
  const model = env.LLM_MODEL || (geminiKey ? "gemini-2.5-flash" : env.GROQ_API_KEY ? "llama-3.3-70b-versatile" : "gpt-4o-mini");
  const baseUrl = env.OPENAI_BASE_URL || (env.GROQ_API_KEY && !env.OPENAI_API_KEY ? "https://api.groq.com/openai/v1" : "https://api.openai.com/v1");

  async function complete(system, user) {
    if (provider === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
      const res = await withTimeout(fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 400 },
        }),
      }), TIMEOUT_MS);
      if (!res.ok) throw new Error(`llm_http_${res.status}`);
      const data = await res.json();
      return data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("").trim() || "";
    }
    const res = await withTimeout(fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiKey}` },
      body: JSON.stringify({ model, temperature: 0.2, max_tokens: 400, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    }), TIMEOUT_MS);
    if (!res.ok) throw new Error(`llm_http_${res.status}`);
    const data = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || "";
  }

  return { provider, model, complete };
}

// Pull out every "fact-shaped" token: numbers, amounts, order IDs, emails.
export function factTokens(text) {
  const out = new Set();
  for (const m of text.matchAll(/ORD-\d{4}|[\w.+-]+@[\w-]+\.[\w.]+|\d[\d,]*(?:\.\d+)?/gi)) out.add(m[0].replace(/,/g, "").toUpperCase());
  return out;
}

// The rewrite is accepted only if it adds no number, ID or email that the
// grounded draft did not already contain, and keeps the draft's key facts.
export function isGrounded(draft, rewrite) {
  if (!rewrite || rewrite.length > draft.length * 2 + 200) return false;
  const allowed = factTokens(draft);
  const used = factTokens(rewrite);
  for (const t of used) if (!allowed.has(t)) return false;
  for (const t of allowed) if (!used.has(t)) return false;
  return true;
}
