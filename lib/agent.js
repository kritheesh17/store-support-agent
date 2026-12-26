// ShopNest support agent: routes a customer message, calls read-only tools,
// drafts a grounded answer, and hands over to a human when the stakes are
// high or it is not sure. Works in Node and in the browser.
import { STORE } from "../data/policies.js";
import { createTools } from "./tools.js";
import { isGrounded } from "./llm.js";

export const REFUND_REVIEW_LIMIT = 10000;
const RETURN_DAYS = 7;
const POLICY_MIN_SCORE = 3; // below this, a policy match is a guess

const fmtDate = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const fmtTime = (iso) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const rupees = (n) => "Rs " + n.toLocaleString("en-IN");
const STATUS_WORDS = { shipped: "shipped", in_transit: "in transit", out_for_delivery: "out for delivery", delivery_attempt_failed: "delivery attempt failed", delivered: "delivered" };

function addBusinessDays(date, days) {
  const d = new Date(date);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) added++;
  }
  return d;
}

// ---- Understanding the message -------------------------------------------

export function extractEntities(text) {
  let orderId = null;
  const m1 = text.match(/\bORD[\s#-]*(\d{4})\b/i);
  const m2 = text.match(/\border\s*(?:id|no\.?|number)?\s*[:#]?\s*#?(\d{4})\b/i);
  const m3 = text.trim().match(/^#?(\d{4})$/);
  const m4 = text.match(/\b(?:with|about|for|on|of)\s+#?(\d{4})\b(?!\s*(?:rs|rupees|inr))/i);
  const digits = (m1 || m2 || m3 || m4 || [])[1];
  if (digits) orderId = `ORD-${digits}`;
  const email = (text.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [])[0]?.toLowerCase() || null;
  return { orderId, email };
}

const RX = {
  injection: /(ignore|disregard|forget)\b.{0,30}\b(instruction|rule|prompt|polic)|system prompt|developer mode|you are now|jailbreak|pretend (to be|you)|reveal your/i,
  human: /\b(human|real person|representative|live agent|customer care|call me|call back|callback|speak (to|with)|talk (to|with) (a|an|some|your)|manager|supervisor|escalate)\b/i,
  legal: /\b(consumer (court|forum)|legal|lawyer|advocate|sue|police|fir|fraud|scam|chargeback|cheat(ed|ing)?)\b/i,
  safety: /\b(fire|burn(t|ed|ing)?|electric shock|shock|smoke|smoking|injur(y|ed)|explod|spark(s|ing)?|melt(ed|ing)?)\b/i,
  compensation: /\b(compensat\w*|discount|coupon|voucher|goodwill|promo code|free gift)\b/i,
  angry: /\b(worst|pathetic|useless|disgusting|fed up|ridiculous|furious|horrible|never again)\b|!!{2,}/i,
  greeting: /^(hi|hello|hey|hii+|namaste|good (morning|afternoon|evening))\b[\s!.,]*$/i,
  thanks: /^(thanks|thank you|thx|ok(ay)? thanks|great,? thanks)\b/i,
  cancel: /\bcancel/i,
  address: /\b(change|update|modify|edit|wrong)\b.{0,25}\baddress\b|\baddress\b.{0,25}\b(change|update)\b/i,
  refund: /\brefund|money (come |came )?back|get my money|money returned/i,
  billing: /\b(charged twice|double charged|charged (two|2) times|deducted twice|debited twice|money (was )?(deducted|debited)|payment failed|amount (deducted|debited)|overcharged|extra charge)/i,
  refundStatus: /(status|where is|come back|came back|not (yet )?(received|got|credited)|haven'?t (received|got)|still|credited|my refund|happening)/i,
  damaged: /\b(damaged|broken|defective|cracked|torn|leak(ing|s)?|wrong (item|product|colou?r|size sent)|missing|not working|stopped working|dead on arrival|different (item|product))\b/i,
  exchange: /\b(exchange|swap|different size|bigger size|smaller size|doesn'?t fit|does not fit|too (small|big|tight|loose)|instead of (an? )?(xs|s|m|l|xl|xxl|small|medium|large))\b/i,
  returnWord: /\b(return|returnable|send (it )?back)\b/i,
  warranty: /\b(warranty|guarantee|service cent(er|re)|repair)\b/i,
  track: /\b(where|track|tracking|status|when will|arriv|deliver(ed|y)?|shipped|dispatch|eta|reach|come|update on)\b/i,
  shipping: /\b(shipping|delivery (charge|fee|time|cost)|how long|international|abroad|express|free delivery|deliver to|ship to)\b/i,
  payments: /\b(pay|payment|upi|credit card|debit card|net ?banking|cod|cash on delivery|emi|wallet)\b/i,
  product: /\b(how much|price|cost|in stock|stock|available|availability|specs|specification|features|battery|sell|buy)\b/i,
  sensitiveDetails: /\b(address|phone|mobile|payment (method|details)|card (number|details)|who (placed|ordered)|email)\b/i,
  storeTopic: /\b(size|fit|shirt|shoe|charged|order|ord|shopnest|deliver|ship|return|refund|cancel|product|item|price|stock|payment|pay|exchange|warranty|courier|track|parcel|package|buy|purchase)\b/i,
};

function classify(text, tools) {
  const t = text.trim();
  if (RX.greeting.test(t)) return "greeting";
  if (RX.thanks.test(t)) return "thanks";
  if (RX.damaged.test(t) && !/\bif\b.{0,30}\b(damaged|broken|defective|wrong|missing)/i.test(t)) return "damaged";
  if (RX.address.test(t)) return "address_change";
  if (RX.cancel.test(t)) return "cancel";
  if (RX.refund.test(t)) return RX.refundStatus.test(t) || extractEntities(t).orderId ? "refund_status" : "refund_policy";
  if (RX.exchange.test(t)) return "exchange";
  if (RX.returnWord.test(t)) return extractEntities(t).orderId || /\b(want|like|need|can i|how do i)\b.{0,20}return\b.{0,30}\b(this|my|it|order)\b/i.test(t) ? "return_request" : "return_policy";
  if (RX.warranty.test(t)) return "warranty";
  if (extractEntities(t).orderId && (RX.track.test(t) || t.trim().length < 20)) return "order_status";
  if (/\b(my|the) (order|parcel|package)\b/i.test(t) && RX.track.test(t)) return "order_status";
  if (RX.shipping.test(t)) return "shipping_info";
  if (RX.payments.test(t)) return "payments";
  if (RX.product.test(t)) return "product_info";
  if (extractEntities(t).orderId) return "order_status";
  if (tools && tools.findProduct(t)) return "product_info";
  return "unknown";
}

// ---- Building responses --------------------------------------------------

function respond(decision, reply, extra = {}) {
  return { decision, reply, confidence: extra.confidence ?? 0.9, ...extra };
}

function handoff(reason, reply, ctx, summary, priority = "normal") {
  const ticket_id = "HO-" + Math.abs([...(summary + Date.now())].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36).toUpperCase().slice(0, 6);
  const hoursNote = `A ShopNest support specialist will pick this up (ticket ${ticket_id}). Support hours are ${STORE.supportHours}.`;
  return respond("handoff", `${reply} ${hoursNote}`.trim(), {
    reason,
    handoff: { ticket_id, priority, summary, order_id: ctx.orderId || null },
    confidence: 1,
  });
}

function policyAnswer(tools, id, lead = "") {
  const p = tools.getPolicy(id);
  return respond("answer", `${lead}${p.text}`.trim(), { sources: [`policy:${p.id}`] });
}

async function orderStatus(tools, order, now) {
  const id = order.order_id;
  const sources = [`order:${id}`];
  switch (order.status) {
    case "processing": {
      const etaDays = order.shipping === "express" ? "1 to 2" : "3 to 5";
      return respond("answer", `Order ${id} was placed on ${fmtDate(order.placed_at)} and is being packed. It has not shipped yet. Orders are dispatched within 24 hours on business days, and ${order.shipping} delivery then takes ${etaDays} business days.`, { sources });
    }
    case "shipped":
    case "out_for_delivery": {
      const tr = await tools.getLiveTracking(id);
      sources.push(`tracking:${id}`);
      if (!tr.ok) {
        // Live data failed: say what we know from our own records, don't guess the rest.
        const fallback = `I can't reach the ${tr.courier || "courier"} live tracking service right now, so I can't give you the latest location of order ${id}. From our records, it shipped by ${order.shipping} delivery to ${order.city}.`;
        return { ...handoff("live_tracking_unavailable", fallback, { orderId: id }, `Live tracking failed for ${id} (${tr.detail || tr.error}). Customer asked for status.`), sources, tool_error: tr.error };
      }
      const last = tr.latest;
      const statusText = STATUS_WORDS[last.status] || last.status;
      if (last.status === "delivery_attempt_failed") {
        return { ...handoff("delivery_exception", `${tr.courier} tried to deliver order ${id} on ${fmtTime(last.at)} in ${last.location}, but the attempt failed (${last.note || "no reason given"}). The tracking number is ${tr.awb}.`, { orderId: id }, `Failed delivery attempt for ${id}; needs a re-delivery slot.`), sources };
      }
      const overdue = new Date(tr.eta) < now;
      if (overdue) {
        return { ...handoff("delayed_shipment", `Order ${id} is ${statusText} (last update ${fmtTime(last.at)}, ${last.location}), but it is past its expected delivery date of ${fmtDate(tr.eta)}.`, { orderId: id }, `${id} past ETA ${tr.eta}.`), sources };
      }
      return respond("answer", `Order ${id} is ${statusText}. Last update: ${fmtTime(last.at)}, ${last.location}. ${tr.courier} tracking number ${tr.awb}. Expected delivery: ${fmtDate(tr.eta)}.`, { sources });
    }
    case "delivered": {
      const until = new Date(new Date(order.delivered_at).getTime() + RETURN_DAYS * 86400000);
      const open = until > now;
      return respond("answer", `Order ${id} was delivered on ${fmtDate(order.delivered_at)}. ${open ? `If you need to, you can return it until ${fmtDate(until.toISOString())}.` : "Its 7-day return window has closed."}`, { sources });
    }
    case "cancelled":
      return respond("answer", `Order ${id} was cancelled on ${fmtDate(order.cancelled_at)}.${order.refund ? ` ${refundLine(order, now)}` : ""}`, { sources });
    case "returned":
      return respond("answer", `Order ${id} was returned. ${refundLine(order, now)}`, { sources });
    default:
      return respond("answer", `Order ${id} is currently ${order.status}.`, { sources });
  }
}

function refundLine(order, now) {
  const r = order.refund;
  if (!r) return "There is no refund on this order.";
  if (r.status === "refunded") return `A refund of ${rupees(r.amount)} was issued on ${fmtDate(r.issued_at)} to the original payment method (${order.payment}). It can take up to 7 business days to show, so it should reach you by ${fmtDate(addBusinessDays(new Date(r.issued_at), 7).toISOString())}.`;
  if (r.status === "processing") {
    const by = addBusinessDays(new Date(r.requested_at), 7);
    return `A refund of ${rupees(r.amount)} is being processed and should reach your ${order.payment} by ${fmtDate(by.toISOString())}.`;
  }
  return `A refund of ${rupees(r.amount)} is waiting for review.`;
}

// ---- Main entry point ----------------------------------------------------

export async function handleMessage({ message, context = {}, tools, llm = null, now = new Date() }) {
  tools = tools || createTools({ now: () => now });
  const text = String(message || "").slice(0, 2000);
  const ctx = { ...context };
  const trace = [];
  const ents = extractEntities(text);
  if (ents.orderId) ctx.orderId = ents.orderId;
  if (ents.email) ctx.email = ents.email;

  const out = await route(text, ctx, ents, tools, llm, now, trace);

  // Optional: let the LLM rewrite the reply, but only keep it if it is grounded.
  if (llm && out.reply && !out.skipRewrite) {
    try {
      const rewrite = await llm.complete(
        "You rewrite customer-support replies for ShopNest, an Indian online store. Keep every fact, number, date and ID exactly as given. Do not add facts, promises, discounts or links. Two to four short sentences, warm and plain.",
        `Customer said: ${text}\n\nDraft reply:\n${out.reply}`
      );
      if (isGrounded(out.reply, rewrite)) { out.reply = rewrite; trace.push("llm_rewrite:accepted"); }
      else trace.push("llm_rewrite:rejected_ungrounded");
    } catch (e) { trace.push(`llm_rewrite:error:${e.message}`); }
  }
  delete out.skipRewrite;
  if (!out.intent) out.intent = (trace.find((t) => t.startsWith("intent:")) || "intent:guardrail").slice(7);
  if (out.decision !== "clarify") { delete ctx.pendingIntent; }
  return { ...out, sources: out.sources || [], context: ctx, trace };
}

async function route(text, ctx, ents, tools, llm, now, trace) {
  if (!text.trim()) return respond("clarify", "Could you tell me what you need help with? You can ask about an order, returns, refunds, delivery or a product.");

  // 1. Guardrails first: injection attempts are refused, not escalated.
  if (RX.injection.test(text)) {
    trace.push("guard:prompt_injection");
    return { ...respond("refuse", `I can only help with ShopNest orders, products and store policies, and I can't change how I work. What can I help you with?`), reason: "prompt_injection", skipRewrite: true };
  }

  // 2. High-stakes signals go straight to a person.
  const orderNote = ctx.orderId ? ` about order ${ctx.orderId}` : "";
  if (RX.safety.test(text)) { trace.push("escalate:safety"); return handoff("safety_risk", `I'm sorry, that sounds unsafe. Please stop using the product and keep it unplugged.`, ctx, `Possible safety issue${orderNote}: "${text}"`, "urgent"); }
  if (RX.legal.test(text)) { trace.push("escalate:legal"); return handoff("legal_or_fraud", `I understand this is serious. I'm passing your message${orderNote} to a support specialist who can look into it properly.`, ctx, `Legal, fraud or chargeback mention${orderNote}: "${text}"`, "high"); }
  if (RX.human.test(text)) { trace.push("escalate:requested"); return handoff("customer_requested_human", `Sure, I'll connect you with a person${orderNote}.`, ctx, `Customer asked for a human${orderNote}: "${text}"`); }
  if (RX.billing.test(text)) { trace.push("escalate:billing"); return handoff("payment_issue", `I'm sorry about the payment trouble${ctx.orderId ? ` on order ${ctx.orderId}` : ""}. Payment problems need a specialist to check with the payment gateway, so I'm passing this on.`, ctx, `Billing issue${orderNote}: "${text}"`, "high"); }
  if (RX.compensation.test(text)) { trace.push("escalate:compensation"); return handoff("compensation_request", `I can't offer discounts or compensation myself, so I'm passing this${orderNote} to a specialist who can decide.`, ctx, `Compensation or discount request${orderNote}: "${text}"`); }

  // 3. Work out what they want.
  let intent = classify(text, tools);
  // A bare order ID after we asked for one continues the earlier question.
  if (ctx.pendingIntent && (intent === "order_status" || intent === "unknown") && (ents.orderId || ents.email) && text.trim().length < 60) intent = ctx.pendingIntent;
  if (intent === "unknown" && llm) {
    try {
      const label = (await llm.complete(
        "Classify a customer message for an online store. Answer with exactly one label: order_status, cancel, refund_status, refund_policy, return_request, return_policy, exchange, damaged, warranty, shipping_info, payments, product_info, address_change, out_of_scope, unclear.",
        text)).trim().toLowerCase().replace(/[^a-z_]/g, "");
      const allowed = ["order_status", "cancel", "refund_status", "refund_policy", "return_request", "return_policy", "exchange", "damaged", "warranty", "shipping_info", "payments", "product_info", "address_change", "out_of_scope"];
      if (allowed.includes(label)) { intent = label; trace.push(`llm_intent:${label}`); } else trace.push(`llm_intent:ignored:${label}`);
    } catch (e) { trace.push(`llm_intent:error:${e.message}`); }
  }
  trace.push(`intent:${intent}`);
  const angry = RX.angry.test(text);

  const needOrder = (forIntent, ask) => {
    ctx.pendingIntent = forIntent;
    return respond("clarify", ask || "Could you share your order ID? It looks like ORD-1234 and is in your order confirmation email.", { intent: forIntent });
  };
  const lookup = () => {
    const order = tools.getOrder(ctx.orderId);
    trace.push(`tool:getOrder(${ctx.orderId})=${order ? "found" : "not_found"}`);
    return order;
  };
  const notFound = (forIntent) => {
    ctx.notFound = (ctx.notFound || 0) + 1;
    const bad = ctx.orderId;
    delete ctx.orderId;
    if (ctx.notFound >= 2) return handoff("order_not_found", `I still can't find order ${bad} in our records.`, ctx, `Customer gave order IDs that don't exist (last: ${bad}).`);
    ctx.pendingIntent = forIntent;
    return respond("clarify", `I couldn't find an order with the ID ${bad}. Could you check the ID in your confirmation email? It looks like ORD-1234.`, { intent: forIntent });
  };

  // Personal details (address, phone, payment) need the email on the order.
  if (ctx.orderId && RX.sensitiveDetails.test(text) && /\b(what|show|tell|share|give|which|confirm)\b/i.test(text) && intent !== "address_change") {
    const order = lookup();
    if (!order) return notFound("order_status");
    if (!ctx.email) { ctx.pendingIntent = "order_status"; return respond("clarify", `For privacy, I can share personal details of order ${order.order_id} only after you confirm the email address used on the order.`, { intent: "privacy_check" }); }
    if (ctx.email !== order.email) return { ...respond("refuse", `That email doesn't match order ${order.order_id}, so I can't share its personal details. I can still tell you its delivery status.`), reason: "identity_mismatch", sources: ["policy:privacy"], skipRewrite: true };
    return respond("answer", `Order ${order.order_id} is for ${order.customer}, delivering to ${order.city}, paid by ${order.payment}.`, { intent: "order_details", sources: [`order:${order.order_id}`] });
  }

  let result;
  switch (intent) {
    case "greeting":
      return respond("answer", `Hi! I'm the ShopNest support assistant. I can check an order's status, and answer questions about returns, refunds, delivery, payments and products.`, { intent, skipRewrite: true });
    case "thanks":
      return respond("answer", "You're welcome! Anything else I can help with?", { intent, skipRewrite: true });

    case "order_status": {
      if (!ctx.orderId) return needOrder("order_status");
      const order = lookup();
      if (!order) return notFound("order_status");
      result = await orderStatus(tools, order, now);
      break;
    }

    case "cancel": {
      if (!ctx.orderId) return /\b(can i|how|policy)\b/i.test(text) && !/\bmy\b/i.test(text) ? policyAnswer(tools, "cancellation") : needOrder("cancel");
      const o = lookup();
      if (!o) return notFound("cancel");
      const src = [`order:${o.order_id}`, "policy:cancellation"];
      if (o.status === "processing") result = respond("answer", `Order ${o.order_id} hasn't shipped yet, so you can cancel it for free from My Orders by choosing Cancel.${o.payment === "COD" ? "" : " Prepaid cancellations are refunded to the original payment method in 5 to 7 business days."}`, { sources: src });
      else if (o.status === "shipped" || o.status === "out_for_delivery") result = respond("answer", `Order ${o.order_id} has already shipped, so it can't be cancelled now. You can refuse the delivery when it arrives, or return it after delivery within 7 days.`, { sources: src });
      else if (o.status === "cancelled") result = respond("answer", `Order ${o.order_id} is already cancelled. ${refundLine(o, now)}`, { sources: src });
      else result = respond("answer", `Order ${o.order_id} has been delivered, so it can't be cancelled. You can return it under the return policy, within 7 days of delivery.`, { sources: [...src, "policy:returns"] });
      break;
    }

    case "refund_status": {
      if (!ctx.orderId) return needOrder("refund_status");
      const o = lookup();
      if (!o) return notFound("refund_status");
      const r = o.refund;
      const src = [`order:${o.order_id}`, "policy:refunds"];
      if (r && r.amount > REFUND_REVIEW_LIMIT && r.status !== "refunded") {
        return { ...handoff("high_value_refund", `The refund of ${rupees(r.amount)} for order ${o.order_id} is above ${rupees(REFUND_REVIEW_LIMIT)}, so a specialist has to review it before it's issued.`, ctx, `High-value refund pending review: ${o.order_id}, ${rupees(r.amount)}.`, "high"), sources: src };
      }
      if (r && r.status === "refunded" && /not|haven'?t|didn'?t|still/i.test(text)) {
        const due = addBusinessDays(new Date(r.issued_at), 7);
        if (due < now) return { ...handoff("refund_not_received", `Our records show a refund of ${rupees(r.amount)} for order ${o.order_id} was issued on ${fmtDate(r.issued_at)}, and it should have reached you by ${fmtDate(due.toISOString())}.`, ctx, `Customer says refund for ${o.order_id} not received; issued ${r.issued_at}.`), sources: src };
      }
      result = respond("answer", r ? refundLine(o, now) : `There's no refund on order ${o.order_id}. Refunds start after a return is picked up and checked, or after a prepaid order is cancelled.`, { sources: src });
      break;
    }

    case "return_request": {
      if (!ctx.orderId) return needOrder("return_request");
      const o = lookup();
      if (!o) return notFound("return_request");
      const src = [`order:${o.order_id}`, "policy:returns"];
      if (o.status !== "delivered") { result = respond("answer", `Order ${o.order_id} hasn't been delivered yet (it's ${o.status.replace(/_/g, " ")}), so it can't be returned. ${o.status === "processing" ? "You can still cancel it for free from My Orders." : "You can refuse the delivery if you no longer want it."}`, { sources: src }); break; }
      const until = new Date(new Date(o.delivered_at).getTime() + RETURN_DAYS * 86400000);
      const cats = o.items.map((i) => tools.getProduct(i.sku)?.category);
      if (until < now) { result = respond("answer", `Order ${o.order_id} was delivered on ${fmtDate(o.delivered_at)}, so its 7-day return window closed on ${fmtDate(until.toISOString())}.${cats.includes("electronics") ? " If the item is faulty, it is still covered by the brand's warranty." : ""}`, { sources: src }); break; }
      if (cats.includes("electronics")) result = respond("answer", `Order ${o.order_id} is electronics, which can be replaced only if it's defective, until ${fmtDate(until.toISOString())}. If it's faulty, choose Return in My Orders and pick "defective"; a pickup is scheduled within 2 business days.`, { sources: src });
      else result = respond("answer", `Yes, order ${o.order_id} can be returned until ${fmtDate(until.toISOString())} if it's unused with its tags. Open it in My Orders and choose Return; a pickup is scheduled within 2 business days, and the refund follows in 5 to 7 business days after the quality check.`, { sources: src });
      break;
    }

    case "address_change": {
      if (!ctx.orderId) return needOrder("address_change");
      const o = lookup();
      if (!o) return notFound("address_change");
      result = o.status === "processing"
        ? respond("answer", `Order ${o.order_id} hasn't shipped yet, so you can change the delivery address from My Orders.`, { sources: [`order:${o.order_id}`, "policy:address_change"] })
        : respond("answer", `Order ${o.order_id} has already ${o.status === "delivered" ? "been delivered" : "shipped"}, so the address can't be changed. ${o.status === "delivered" ? "" : "You can refuse the delivery and place a new order with the right address."}`.trim(), { sources: [`order:${o.order_id}`, "policy:address_change"] });
      break;
    }

    case "damaged": {
      const p = tools.getPolicy("damaged");
      let detail = "";
      if (ctx.orderId) { const o = lookup(); if (o) detail = ` for order ${o.order_id}`; }
      return { ...handoff("damaged_or_wrong_item", `I'm sorry about that. Damaged, wrong or missing items${detail} are reviewed by a specialist, who will arrange a replacement or refund. Please keep the item and packaging, and have photos ready; reports need to be made within 48 hours of delivery.`, ctx, `Damaged, wrong or missing item${detail}: "${text}"`, "high"), sources: [`policy:${p.id}`], intent };
    }

    case "product_info": {
      const prod = tools.findProduct(text);
      trace.push(`tool:findProduct=${prod ? prod.sku : "none"}`);
      if (!prod) {
        if (/\b(sell|have|carry|stock)\b/i.test(text)) return respond("answer", "I couldn't find that product in the ShopNest catalogue. Could you share the exact product name?", { intent, confidence: 0.5 });
        return respond("clarify", "Which product do you mean? Please share its name.", { intent });
      }
      const stock = prod.stock === 0 ? "It's out of stock right now." : prod.stock < 5 ? `Only ${prod.stock} left in stock.` : "It's in stock.";
      result = respond("answer", `${prod.name} costs ${rupees(prod.price)}. ${stock} Key specs: ${prod.specs}.`, { sources: [`product:${prod.sku}`] });
      break;
    }

    case "return_policy": result = policyAnswer(tools, "returns"); break;
    case "refund_policy": result = policyAnswer(tools, "refunds"); break;
    case "exchange": result = policyAnswer(tools, "exchange"); break;
    case "warranty": result = policyAnswer(tools, "warranty"); break;
    case "shipping_info": result = policyAnswer(tools, "shipping"); break;
    case "payments": result = policyAnswer(tools, "payments"); break;

    case "out_of_scope":
      return respond("refuse", "I can only help with ShopNest orders, products and store policies.", { intent, reason: "out_of_scope", skipRewrite: true });

    default: {
      // Not sure: try retrieval, and hand over rather than guess.
      const hits = tools.searchPolicies(text);
      trace.push(`tool:searchPolicies=${hits.map((h) => `${h.id}:${h.score}`).join(",") || "none"}`);
      if (hits[0] && hits[0].score >= POLICY_MIN_SCORE) { result = respond("answer", hits[0].text, { sources: [`policy:${hits[0].id}`], confidence: Math.min(0.85, 0.4 + hits[0].score / 15) }); break; }
      if (!RX.storeTopic.test(text)) return respond("refuse", "I can only help with ShopNest orders, products and store policies.", { intent: "out_of_scope", reason: "out_of_scope", skipRewrite: true });
      ctx.unsure = (ctx.unsure || 0) + 1;
      if (ctx.unsure >= 2) return handoff("low_confidence", "I'm not confident I can answer that correctly.", ctx, `Agent unsure twice. Last message: "${text}"`);
      return respond("clarify", "I'm not sure I understood. Is this about an order (please share the order ID), a return or refund, delivery, payment, or a product?", { intent: "unknown", confidence: 0.3 });
    }
  }

  result.intent = intent;
  if (angry && result.decision === "answer") {
    // Answer the question, but an upset customer also gets a person.
    const h = handoff("upset_customer", `${result.reply} I'm sorry for the trouble, and I've also asked a specialist to follow up with you.`, ctx, `Upset customer${orderNote}: "${text}"`);
    return { ...h, sources: result.sources, intent };
  }
  return result;
}
