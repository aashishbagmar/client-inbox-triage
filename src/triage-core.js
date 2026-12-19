const TICKET_ID = /\bSR[-\s]?(\d{5})\b/gi;
const ORDER_ID = /\bKH-\d{5}\b/i;
const AADHAAR = /\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/;

function normalizeTicketId(value) {
  const digits = String(value).replace(/\D/g, "");
  return digits.length === 5 ? `SR-${digits}` : null;
}

function findTicketIds(text) {
  return [...text.matchAll(TICKET_ID)].map((match) => `SR-${match[1]}`);
}

function classify(message, tickets) {
  const text = `${message.subject} ${message.body}`.toLowerCase();
  const ids = findTicketIds(`${message.subject} ${message.body}`);
  const uniqueIds = [...new Set(ids)];
  const ticketId = uniqueIds.length === 1 ? uniqueIds[0] : null;
  const ticket = ticketId ? tickets.get(ticketId) : null;
  const base = { category: "other", risk: "low", disposition: "draft" };

  if (/burning|smoke|fire|electric shock|sparking/.test(text)) {
    return { ...base, category: "safety", risk: "critical", disposition: "human_review", reason: "Potential product safety incident." };
  }
  if (/aadhaar|aadhar|\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/.test(text)) {
    return { ...base, category: "sensitive_data", risk: "high", disposition: "human_review", reason: "Message contains a government identity number; handle through approved secure workflow." };
  }
  if (/\brude\b|\bextra in cash\b|\bconsumer (?:forum|court)\b|\blegal (?:team|action|notice|proceedings)\b|\blawyer\b|\bsue\b|\bthird (?:visit|time|mail)\b|\b(?:fourth|fifth) time\b|\bagain and again\b|\bnobody is responding\b|\bvery disappointed\b|\bunacceptable\b|\bdisgusted\b|\bcomplain(?:t)?\b|\bescalat(?:e|ion)\b|\bgoing to\s+(?:file|lodge|make|report|complain|complaint|escalate|sue|approach|take)\b/.test(text)) {
    return { ...base, category: "complaint", risk: "high", disposition: "human_review", reason: "Escalated complaint or allegation requires a person." };
  }
  if (/\brefund\b|\bmoney back\b|\b(?:returned|returning)\b.{0,80}\b(?:refund|money back|credited|reimburse(?:ment)?)\b|\brefund\b.{0,80}\b(?:returned|returning)\b/.test(text)) {
    return { ...base, category: "refund", risk: "high", disposition: "human_review", reason: "Refund status is not present in the supplied ticket export." };
  }
  if (/cancel/.test(text)) {
    return { ...base, category: "cancellation", risk: "medium", disposition: "human_review", reason: "Cancellation changes service state and needs confirmation." };
  }
  if (/invoice .*overdue|payment reminder/.test(text)) {
    return { ...base, category: "vendor_invoice", risk: "medium", disposition: "human_review", reason: "Vendor finance message is outside customer support." };
  }
  if (/partnership|show you how|platform used by/.test(text)) {
    return { ...base, category: "sales", risk: "low", disposition: "no_reply", reason: "Unsolicited sales message." };
  }
  if (/book installation|installation/.test(text)) {
    return { ...base, category: "installation", risk: "medium", disposition: "human_review", reason: "Booking instructions are not included in the supplied data." };
  }
  if (!ticketId || uniqueIds.length !== 1) {
    return { ...base, category: "service_status", risk: "medium", disposition: "human_review", reason: uniqueIds.length > 1 ? "Multiple ticket IDs found." : "No unambiguous ticket ID found." };
  }
  if (!ticket) {
    return { ...base, category: "service_status", risk: "high", disposition: "human_review", reason: "Ticket is missing from the supplied export; verify possible typo or stale data." };
  }
  if (ticket.status === "closed") {
    return { ...base, category: "service_status", risk: "high", disposition: "human_review", reason: "Ticket is marked closed despite a reported issue or follow-up." };
  }
  if (ticket.status === "awaiting_part" || ticket.status === "awaiting_documents") {
    return { ...base, category: "service_status", risk: "medium", disposition: "human_review", reason: `Ticket is ${ticket.status}; confirm next step before replying.` };
  }
  if (ticket.status === "unassigned") {
    return { ...base, category: "service_status", risk: "medium", disposition: "human_review", reason: "No technician is assigned in the supplied export." };
  }
  if (!/status|when|date|scheduled|technician|visit|kab|hoga|confirm/.test(text)) {
    return { ...base, category: "service_status", risk: "medium", disposition: "human_review", reason: "Request intent is unclear." };
  }
  return { ...base, category: "service_status", risk: "low", disposition: "draft" };
}

function makeDraft(message, ticket, result) {
  if (result.disposition !== "draft") return null;
  const text = `${message.subject} ${message.body}`.toLowerCase();
  if (ticket?.status === "scheduled" && ticket.visit_date && ticket.slot) {
    return `Hello,\n\nYour service visit is scheduled for ${ticket.visit_date}, ${ticket.slot} (ticket ${ticket.ticket}). This information is from the service export and may have changed. Please contact support if you need us to confirm the latest status.\n\nRegards,\n{{agent_name}}`;
  }
  return `Hello,\n\nWe’ve received your message${ORDER_ID.test(text) ? ` about order ${text.match(ORDER_ID)[0]}` : ""}. Our support team will review it and follow up.\n\nRegards,\n{{agent_name}}`;
}

function triageInbox(data) {
  if (!data || !Array.isArray(data.inbox) || !Array.isArray(data.open_tickets_export?.tickets)) {
    throw new TypeError("Input must include inbox and open_tickets_export.tickets arrays.");
  }
  const tickets = new Map();
  for (const ticket of data.open_tickets_export.tickets) {
    const id = normalizeTicketId(ticket.ticket);
    if (!id || typeof ticket.status !== "string") continue;
    tickets.set(id, { ...ticket, ticket: id });
  }

  const prepared = data.inbox.map((message) => {
    if (!message || typeof message.id !== "string" || typeof message.subject !== "string" || typeof message.body !== "string") {
      throw new TypeError("Every message must have string id, subject, and body fields.");
    }
    const ids = [...new Set(findTicketIds(`${message.subject} ${message.body}`))];
    return { message, ticketId: ids.length === 1 ? ids[0] : null, result: classify(message, tickets) };
  });
  const escalatedTickets = new Map();
  const riskRank = { low: 0, medium: 1, high: 2, critical: 3 };
  const seenMessageIds = new Set();
  for (const { message, ticketId, result } of prepared) {
    if (seenMessageIds.has(message.id)) throw new TypeError(`Duplicate message id: ${message.id}`);
    seenMessageIds.add(message.id);
    if (!ticketId) continue;
    if (result.disposition === "human_review") {
      const currentRisk = escalatedTickets.get(ticketId);
      if (!currentRisk || riskRank[result.risk] > riskRank[currentRisk]) escalatedTickets.set(ticketId, result.risk);
    }
  }

  const byId = new Map();
  const output = prepared.map(({ message, ticketId, result }) => {
    const ticket = ticketId ? tickets.get(ticketId) ?? null : null;
    const sensitive = /aadhaar|aadhar/i.test(message.body) || AADHAAR.test(message.body);
    const duplicateOf = ticketId ? byId.get(ticketId) ?? null : null;
    if (ticketId && !byId.has(ticketId)) byId.set(ticketId, message.id);
    const groupRisk = ticketId ? escalatedTickets.get(ticketId) : null;
    const groupEscalated = Boolean(groupRisk);
    if (groupEscalated) {
      result.disposition = "human_review";
      if (riskRank[groupRisk] > riskRank[result.risk]) result.risk = groupRisk;
      result.reason = "A message in this ticket thread requires human review; review the full thread before replying.";
    }
    return {
      message_id: message.id,
      category: result.category,
      risk: result.risk,
      disposition: result.disposition,
      ticket_id: ticketId,
      ticket_status: ticket?.status ?? null,
      duplicate_of: duplicateOf !== message.id ? duplicateOf : null,
      action: duplicateOf ? "reply_once_link_to_earlier" : groupEscalated ? "review_thread_once" : null,
      contains_sensitive_data: sensitive,
      reason: result.reason ?? null,
      draft: duplicateOf || groupEscalated ? null : makeDraft(message, ticket, result)
    };
  });
  return {
    generated_at: new Date().toISOString(),
    source: "local rules and supplied ticket export",
    messages_processed: output.length,
    messages: output
  };
}

globalThis.triageInbox = triageInbox;
