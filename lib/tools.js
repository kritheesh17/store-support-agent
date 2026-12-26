// Read-only tools the agent can call. Each returns plain data, never prose,
// so every fact in a reply can be traced back to a tool result.
import { POLICIES } from "../data/policies.js";
import { PRODUCTS } from "../data/products.js";
import { buildOrders, buildTrackingFeed } from "../data/orders.js";

const STOP = new Set("a an the is are was were i my me you your to of for on in at it this that and or do does did can could will would should how what when where why which with be have has had am please there their they from by about any".split(" "));

export function tokenize(text) {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter((t) => !STOP.has(t));
}

export function createTools({ now = () => new Date(), failTracking = false } = {}) {
  const orders = () => buildOrders(now());
  const feed = () => buildTrackingFeed(now());

  // Inverse document frequency over policy sections, for retrieval scoring.
  const docs = POLICIES.map((p) => ({ ...p, tokens: tokenize(p.title + " " + p.text + " " + p.keywords.join(" ")) }));
  const df = new Map();
  for (const d of docs) for (const t of new Set(d.tokens)) df.set(t, (df.get(t) || 0) + 1);
  const idf = (t) => Math.log(1 + docs.length / (df.get(t) || 0.5));

  return {
    getOrder(orderId) {
      return orders().find((o) => o.order_id === orderId) || null;
    },

    // Simulates the courier's real-time tracking API, including outages.
    async getLiveTracking(orderId) {
      const entry = feed()[orderId];
      if (!entry) return { ok: false, error: "no_tracking" };
      if (failTracking || entry.feed_error) {
        return { ok: false, error: "tracking_unavailable", courier: entry.courier, detail: entry.feed_error || "forced failure" };
      }
      const latest = entry.events[entry.events.length - 1];
      return { ok: true, courier: entry.courier, awb: entry.awb, eta: entry.eta, latest, events: entry.events };
    },

    searchPolicies(query, k = 2) {
      const q = query.toLowerCase();
      const qTokens = tokenize(query);
      const scored = docs.map((d) => {
        let score = 0;
        for (const kw of d.keywords) if (q.includes(kw)) score += kw.includes(" ") ? 4 : 3;
        for (const t of new Set(qTokens)) if (d.tokens.includes(t)) score += idf(t);
        return { id: d.id, title: d.title, text: d.text, score: Number(score.toFixed(2)) };
      });
      return scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, k);
    },

    getPolicy(id) {
      return POLICIES.find((p) => p.id === id) || null;
    },

    findProduct(query) {
      const qTokens = new Set(tokenize(query));
      let best = null;
      for (const p of PRODUCTS) {
        const nameTokens = tokenize(p.name + " " + p.category);
        const hits = nameTokens.filter((t) => qTokens.has(t)).length;
        const score = hits / Math.max(3, nameTokens.length);
        if (hits > 0 && (!best || score > best.score)) best = { product: p, score, hits };
      }
      return best && (best.hits >= 2 || best.score >= 0.2) ? best.product : null;
    },

    getProduct(sku) {
      return PRODUCTS.find((p) => p.sku === sku) || null;
    },
  };
}
