# ShopNest Support Agent

A customer-support agent for an online store. It answers questions from the store's policies, its order table and live courier tracking, and it hands the conversation to a human when the stakes are high or it isn't sure.

Built for India AI Open, Round 2 (AI Engineer track, Build level).

## What it does

| The customer asks about | What the agent does |
|---|---|
| Where an order is | Looks up the order, then calls the courier's live tracking feed and reports the latest scan, location, tracking number and expected date |
| Cancelling, returning, changing the address | Checks the order's status and dates against the policy and says what's possible right now |
| A refund | Reads the refund record and gives the amount, status and expected date |
| Policies, payments, delivery, products | Answers from the policy text or the product catalogue |
| Something it can't answer safely | Hands over to a person with a ticket and a summary |

Every reply comes back with a **decision**: `answer`, `clarify` (asks for one missing detail), `handoff` (a person takes over) or `refuse` (off-topic, prompt injection, someone else's personal data).

## When it hands over to a human

The agent never guesses when guessing could cost the customer money, safety or trust:

- **Safety risk**: sparking, smoke, burns, shocks (urgent priority)
- **Legal or fraud**: consumer court, chargeback, police, scam
- **Damaged, wrong or missing items**: a specialist must review photos
- **Payment problems**: charged twice, money deducted but order failed
- **High-value refunds**: over Rs 10,000 need a specialist's review
- **Refund overdue**: issued but past the 7-business-day window
- **Delivery exceptions**: failed delivery attempt, or past the expected date
- **Discounts or compensation**: the agent can't make money decisions
- **Customer asks for a person**, or is clearly upset (it still answers, and also hands over)
- **Live data is down**: see below
- **Unsure twice in a row**, or an order ID that doesn't exist twice

## The failure it handles: courier tracking goes down

Order status depends on a third-party courier API, which can fail. When it does, the agent:

1. does not invent a location or date,
2. tells the customer what it *does* know from the store's own records (shipped, delivery type, city),
3. hands over to a specialist with a ticket that records the failure.

Try it: ask about `ORD-1011` (its courier feed is down in the demo data), or tick **Simulate a courier tracking outage** in the UI and ask about any shipped order. The API takes `"simulate_tracking_outage": true` for the same test.

A second failure path is covered too: if the optional LLM times out, errors or rewrites a reply with a number, date or ID that wasn't in the grounded draft, the agent keeps the grounded draft.

## How it works

```
message ─► guardrails ─► escalation checks ─► intent + entities ─► tools ─► grounded draft ─► (optional) LLM rewrite + grounding check ─► reply
```

- `lib/agent.js`: routing, escalation rules, answer drafting, multi-turn context (remembers the order ID and the question it asked for)
- `lib/tools.js`: read-only tools: `getOrder`, `getLiveTracking`, `searchPolicies` (keyword + IDF retrieval), `findProduct`
- `lib/llm.js`: optional LLM (Gemini or any OpenAI-compatible API such as Groq). Used to classify unclear messages into a fixed label set and to rewrite drafts more naturally. `isGrounded()` rejects any rewrite that adds or drops a fact.
- `data/`: policies, products, orders and the courier feed. Order dates are relative to today, so the demo always looks current.
- `api/chat.js`: Vercel serverless endpoint. `server.js`: the same thing locally, with no dependencies.
- `index.html`: chat UI showing each decision, its sources, ticket and trace. If the API isn't reachable (for example on static hosting), it runs the same agent in the browser.

Facts in replies come only from tool results, never from the LLM. Each reply lists its `sources` (for example `order:ORD-1002`, `tracking:ORD-1002`, `policy:returns`).

## Accuracy

`npm run eval` runs 55 test conversations (`eval/cases.js`) covering status, cancellations, refunds, returns, policies, products, every handoff rule, refusals and privacy checks. Each case checks the decision, the intent or handoff reason, and that the key facts appear in the reply.

Current result: **55/55**. These cases were written while building, so they show the rules work as designed, not how it does on unseen questions.

`npm test` runs unit tests, including the tracking outage, an LLM that invents a discount (rejected), and an LLM that times out (answer still returned).

## API

`POST /api/chat`

```json
{ "message": "Where is ORD-1002?", "context": {} }
```

Response (shortened):

```json
{
  "decision": "answer",
  "reply": "Order ORD-1002 is in transit. Last update: ...",
  "intent": "order_status",
  "sources": ["order:ORD-1002", "tracking:ORD-1002"],
  "context": { "orderId": "ORD-1002" },
  "trace": ["intent:order_status", "tool:getOrder(ORD-1002)=found"]
}
```

Send back the returned `context` with the next message to keep the conversation going. A handoff adds `reason` and `handoff: { ticket_id, priority, summary, order_id }`.

`GET /api/health` reports whether the LLM is on.

## Run it

```bash
npm start          # http://localhost:3000, no install needed (Node 18+)
npm test
npm run eval
```

Optional LLM, set one of:

```bash
GEMINI_API_KEY=...            # uses gemini-2.5-flash
GROQ_API_KEY=...              # uses llama-3.3-70b-versatile
OPENAI_API_KEY=... OPENAI_BASE_URL=... LLM_MODEL=...
```

## Deploy

Vercel: import the repo, no build settings needed. Add an LLM key under Environment Variables if you want the LLM layer.

## Demo data

Orders `ORD-1001` to `ORD-1012` cover every state: processing, shipped, out for delivery, failed delivery attempt, delivered (inside and outside the return window), cancelled with refund, returned with a refund in progress, and a high-value refund waiting for review. Customer details are made up.

## Where AI was used

- An AI coding assistant helped write the code, data and tests. The routing rules and handoff thresholds were checked case by case with the eval set, and several were changed after failures (for example "how long do refunds take" was first routed to refund status, and "did my money come back" was missed).
- The LLM is deliberately not trusted with facts: it only picks a label from a fixed list or rephrases a grounded draft, and its output is checked before use.
- AI is not used for decisions that cost money or affect safety. Those are fixed rules that always hand over.

## Limits

- Intent routing is rule-based first; with no LLM key, unusual phrasings fall back to policy retrieval, then a clarifying question, then a handoff.
- Data is in memory; tickets are returned in the response, not stored.
- The agent is read-only. It explains how to cancel or return; it doesn't change orders.
