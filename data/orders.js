// Order table and the courier's live status feed.
// Dates are kept relative to "now" so the demo data always looks current.
const DAY = 24 * 60 * 60 * 1000;
const at = (now, days, hours = 0) => new Date(now.getTime() + days * DAY + hours * 3600 * 1000).toISOString();

export function buildOrders(now = new Date()) {
  return [
    { order_id: "ORD-1001", email: "priya.k@example.com", customer: "Priya K", items: [{ sku: "SN-EB-01", qty: 1 }], total: 1299, payment: "UPI", placed_at: at(now, -6), shipping: "standard", city: "Chennai", status: "delivered", delivered_at: at(now, -2) },
    { order_id: "ORD-1002", email: "arjun.m@example.com", customer: "Arjun M", items: [{ sku: "SN-PH-02", qty: 1 }], total: 17999, payment: "Credit card", placed_at: at(now, -3), shipping: "express", city: "Bengaluru", status: "shipped" },
    { order_id: "ORD-1003", email: "meena.r@example.com", customer: "Meena R", items: [{ sku: "SN-TS-04", qty: 2 }], total: 947, payment: "COD", placed_at: at(now, 0, -5), shipping: "standard", city: "Coimbatore", status: "processing" },
    { order_id: "ORD-1004", email: "rahul.s@example.com", customer: "Rahul S", items: [{ sku: "SN-SH-05", qty: 1 }], total: 2199, payment: "Debit card", placed_at: at(now, -12), shipping: "standard", city: "Pune", status: "delivered", delivered_at: at(now, -9) },
    { order_id: "ORD-1005", email: "fatima.z@example.com", customer: "Fatima Z", items: [{ sku: "SN-KB-06", qty: 1 }, { sku: "SN-BP-07", qty: 1 }], total: 2148, payment: "UPI", placed_at: at(now, -4), shipping: "standard", city: "Hyderabad", status: "out_for_delivery" },
    { order_id: "ORD-1006", email: "vikram.p@example.com", customer: "Vikram P", items: [{ sku: "SN-MX-08", qty: 1 }], total: 3299, payment: "Net banking", placed_at: at(now, -9), shipping: "standard", city: "Jaipur", status: "shipped" },
    { order_id: "ORD-1007", email: "anita.d@example.com", customer: "Anita D", items: [{ sku: "SN-SW-03", qty: 1 }], total: 3499, payment: "Credit card", placed_at: at(now, -10), shipping: "standard", city: "Kolkata", status: "cancelled", cancelled_at: at(now, -10, 2), refund: { amount: 3499, status: "refunded", issued_at: at(now, -6) } },
    { order_id: "ORD-1008", email: "suresh.n@example.com", customer: "Suresh N", items: [{ sku: "SN-PH-02", qty: 1 }], total: 17999, payment: "UPI", placed_at: at(now, -15), shipping: "express", city: "Mumbai", status: "returned", delivered_at: at(now, -13), refund: { amount: 17999, status: "pending_review", requested_at: at(now, -8) } },
    { order_id: "ORD-1009", email: "kavya.t@example.com", customer: "Kavya T", items: [{ sku: "SN-TS-04", qty: 1 }], total: 498, payment: "COD", placed_at: at(now, -2), shipping: "standard", city: "Madurai", status: "shipped" },
    { order_id: "ORD-1010", email: "deepak.j@example.com", customer: "Deepak J", items: [{ sku: "SN-BP-07", qty: 1 }], total: 999, payment: "UPI", placed_at: at(now, -7), shipping: "standard", city: "Lucknow", status: "returned", delivered_at: at(now, -5), refund: { amount: 999, status: "processing", requested_at: at(now, -3) } },
    { order_id: "ORD-1011", email: "nisha.g@example.com", customer: "Nisha G", items: [{ sku: "SN-EB-01", qty: 2 }], total: 2598, payment: "Credit card", placed_at: at(now, -1), shipping: "express", city: "Delhi", status: "shipped" },
    { order_id: "ORD-1012", email: "karthik.v@example.com", customer: "Karthik V", items: [{ sku: "SN-KB-06", qty: 1 }], total: 1149, payment: "UPI", placed_at: at(now, -5), shipping: "standard", city: "Tiruppur", status: "shipped" },
  ];
}

// Courier tracking events, newest last. ORD-1011's courier feed is down on purpose,
// to show how the agent handles a live-data failure.
export function buildTrackingFeed(now = new Date()) {
  return {
    "ORD-1002": { courier: "BlueDart", awb: "BD7781203", eta: at(now, 1), events: [
      { at: at(now, -2, -20), status: "shipped", location: "Delhi hub" },
      { at: at(now, -1, -6), status: "in_transit", location: "Bengaluru hub" } ] },
    "ORD-1005": { courier: "Delhivery", awb: "DL5521904", eta: at(now, 0, 6), events: [
      { at: at(now, -3), status: "shipped", location: "Mumbai hub" },
      { at: at(now, -1), status: "in_transit", location: "Hyderabad hub" },
      { at: at(now, 0, -3), status: "out_for_delivery", location: "Hyderabad, Madhapur" } ] },
    "ORD-1006": { courier: "Ecom Express", awb: "EE9934411", eta: at(now, -2), events: [
      { at: at(now, -8), status: "shipped", location: "Ahmedabad hub" },
      { at: at(now, -6), status: "in_transit", location: "Jaipur hub" },
      { at: at(now, -3), status: "delivery_attempt_failed", location: "Jaipur", note: "Customer not reachable" } ] },
    "ORD-1009": { courier: "Delhivery", awb: "DL5523318", eta: at(now, 2), events: [
      { at: at(now, -1), status: "shipped", location: "Chennai hub" } ] },
    "ORD-1011": { courier: "XpressBees", awb: "XB1209876", feed_error: "Courier tracking service did not respond" },
    "ORD-1012": { courier: "Delhivery", awb: "DL5524477", eta: at(now, 1), events: [
      { at: at(now, -4), status: "shipped", location: "Coimbatore hub" },
      { at: at(now, -1), status: "in_transit", location: "Tiruppur" } ] },
  };
}
