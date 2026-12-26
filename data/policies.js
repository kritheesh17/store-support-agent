// Store policies for ShopNest (a fictional Indian online store).
// Each section is retrieved on its own, so keep one topic per section.
export const STORE = {
  name: "ShopNest",
  supportHours: "9 AM to 9 PM IST, every day",
  currency: "INR",
};

export const POLICIES = [
  {
    id: "returns",
    title: "Return policy",
    keywords: ["return", "returns", "send back", "return window", "returnable", "non-returnable"],
    text:
      "Most items can be returned within 7 days of delivery if they are unused and have their original tags and packaging. " +
      "Innerwear, perishable groceries, personalised items and opened beauty products cannot be returned. " +
      "Electronics can only be replaced within 7 days of delivery, and only if they are defective. " +
      "To start a return, open the order in My Orders and choose Return; a pickup is scheduled within 2 business days.",
  },
  {
    id: "refunds",
    title: "Refund policy",
    keywords: ["refund", "refunds", "money back", "reimburse", "refunded"],
    text:
      "Refunds are issued after the returned item is picked up and passes a quality check. " +
      "They reach the original payment method in 5 to 7 business days. " +
      "For Cash on Delivery orders, the refund goes to a bank account or UPI ID that you add in My Orders. " +
      "Refunds above Rs 10,000 are reviewed by a support specialist before they are issued.",
  },
  {
    id: "cancellation",
    title: "Cancellation policy",
    keywords: ["cancel", "cancellation", "cancelled", "canceled", "stop order"],
    text:
      "An order can be cancelled for free at any time before it is shipped, from My Orders. " +
      "Once an order has shipped it cannot be cancelled; you can refuse the delivery or return it after delivery under the return policy. " +
      "Prepaid cancellations are refunded to the original payment method in 5 to 7 business days.",
  },
  {
    id: "shipping",
    title: "Shipping and delivery",
    keywords: ["shipping", "delivery", "deliver", "ship", "dispatch", "courier", "how long", "delivery charge", "free delivery", "international", "express"],
    text:
      "Standard delivery takes 3 to 5 business days. Express delivery takes 1 to 2 business days and is available in metro cities only. " +
      "Delivery is free on orders of Rs 499 or more; below that a delivery fee of Rs 49 applies. " +
      "We ship only within India and do not ship internationally. Orders are dispatched within 24 hours on business days.",
  },
  {
    id: "exchange",
    title: "Exchange policy",
    keywords: ["exchange", "size", "swap", "different size", "wrong size", "colour", "color"],
    text:
      "Clothing and footwear can be exchanged once for a different size or colour within 7 days of delivery, if the item is unused with tags. " +
      "Exchanges depend on stock; if the new size is out of stock, we process a return and refund instead. " +
      "Electronics and personalised items cannot be exchanged.",
  },
  {
    id: "warranty",
    title: "Warranty",
    keywords: ["warranty", "guarantee", "repair", "service center", "service centre", "stopped working"],
    text:
      "Electronics come with the brand's manufacturer warranty, usually 1 year from the invoice date. " +
      "Warranty claims after the 7-day replacement window are handled by the brand's service centre; our support team can help you raise the claim.",
  },
  {
    id: "payments",
    title: "Payment methods",
    keywords: ["payment", "pay", "upi", "card", "credit card", "debit card", "net banking", "netbanking", "cod", "cash on delivery", "emi", "wallet"],
    text:
      "We accept UPI, credit and debit cards, net banking and popular wallets. " +
      "Cash on Delivery is available for orders up to Rs 5,000. " +
      "No-cost EMI is available on credit cards for orders above Rs 3,000.",
  },
  {
    id: "damaged",
    title: "Damaged, wrong or missing items",
    keywords: ["damaged", "broken", "wrong item", "missing", "defective", "cracked", "torn", "not working", "different item"],
    text:
      "If an item arrives damaged, defective, wrong or missing, report it within 48 hours of delivery with photos of the item and packaging. " +
      "A support specialist reviews every such report and arranges a replacement or refund.",
  },
  {
    id: "address_change",
    title: "Changing the delivery address",
    keywords: ["address", "change address", "delivery address", "pincode", "pin code", "location"],
    text:
      "The delivery address can be changed from My Orders only before the order is shipped. " +
      "After shipping, the address cannot be changed; you can refuse the delivery and place a new order.",
  },
  {
    id: "privacy",
    title: "Order privacy",
    keywords: ["privacy", "personal data", "my data", "phone number", "who ordered"],
    text:
      "We share order details such as the delivery address and payment information only with the customer who placed the order, after matching the email on the order. " +
      "Order status can be shared with anyone who has the order ID.",
  },
];
