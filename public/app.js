const elements = {
  loadSample: document.querySelector("#loadSample"),
  fileInput: document.querySelector("#fileInput"),
  dropzone: document.querySelector("#dropzone"),
  loadedFile: document.querySelector("#loadedFile"),
  runTriage: document.querySelector("#runTriage"),
  runState: document.querySelector("#runState"),
  results: document.querySelector("#results"),
  metrics: document.querySelector("#metrics"),
  rows: document.querySelector("#messageRows"),
  detail: document.querySelector("#detailPanel"),
  empty: document.querySelector("#emptyState"),
  total: document.querySelector("#totalCount"),
  visible: document.querySelector("#visibleCount"),
  search: document.querySelector("#searchInput"),
  filters: document.querySelector("#filters"),
  download: document.querySelector("#downloadOutput"),
  toast: document.querySelector("#toast")
};

let inbox = null;
let output = null;
let activeFilter = "all";
let activeMessageId = null;

function toast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("show");
  setTimeout(() => elements.toast.classList.remove("show"), 2600);
}

function setInbox(data, label) {
  if (!data || !Array.isArray(data.inbox) || !Array.isArray(data.open_tickets_export?.tickets)) {
    throw new Error("This JSON must include an inbox and open_tickets_export.tickets.");
  }
  inbox = data;
  output = null;
  activeMessageId = null;
  elements.loadedFile.textContent = `${label} · ${data.inbox.length} messages`;
  elements.runTriage.disabled = false;
  elements.results.hidden = true;
  elements.runState.textContent = "Inbox ready to triage";
  elements.rows.replaceChildren();
  elements.detail.innerHTML = '<div class="detail-empty"><span>↖</span><b>Select a message</b><p>See its reason, ticket match and suggested reply.</p></div>';
}

async function parseFile(file) {
  if (file.size > 5 * 1024 * 1024) throw new Error("File is too large. Maximum size is 5 MB.");
  setInbox(JSON.parse(await file.text()), file.name);
}

elements.loadSample.addEventListener("click", async () => {
  elements.loadSample.disabled = true;
  try {
    if (!window.sampleInbox) throw new Error("Bundled sample is unavailable.");
    setInbox(window.sampleInbox, "client-inbox.json");
  } catch (error) {
    toast(error.message);
  } finally {
    elements.loadSample.disabled = false;
  }
});

elements.fileInput.addEventListener("change", async () => {
  const [file] = elements.fileInput.files ?? [];
  if (!file) return;
  try {
    await parseFile(file);
  } catch (error) {
    toast(error.message || "Could not read that JSON file.");
  }
  elements.fileInput.value = "";
});

elements.dropzone.addEventListener("click", () => elements.fileInput.click());
elements.dropzone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    elements.fileInput.click();
  }
});
for (const eventName of ["dragenter", "dragover"]) {
  elements.dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropzone.classList.add("dragging");
  });
}
for (const eventName of ["dragleave", "drop"]) {
  elements.dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropzone.classList.remove("dragging");
  });
}
elements.dropzone.addEventListener("drop", async (event) => {
  const [file] = event.dataTransfer?.files ?? [];
  if (!file) return;
  try {
    await parseFile(file);
  } catch (error) {
    toast(error.message || "Could not read that JSON file.");
  }
});

elements.runTriage.addEventListener("click", async () => {
  if (!inbox) return;
  elements.runTriage.disabled = true;
  elements.runState.textContent = "Running local triage";
  try {
    output = window.triageInbox(inbox);
    activeFilter = "all";
    activeMessageId = null;
    elements.search.value = "";
    elements.results.hidden = false;
    elements.runState.textContent = `Complete · ${output.messages_processed} messages`;
    document.querySelectorAll(".filter").forEach((button) => button.classList.toggle("selected", button.dataset.filter === "all"));
    renderResults();
    toast(`${output.messages_processed} messages processed. No email was sent.`);
    elements.results.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    elements.runState.textContent = "Triage needs attention";
    toast(error.message);
  } finally {
    elements.runTriage.disabled = false;
  }
});

function metric(icon, value, label, color) {
  return `<div class="metric"><div class="metric-icon ${color}">${icon}</div><div><div class="metric-number">${value}</div><div class="metric-label">${label}</div></div></div>`;
}

function counts() {
  const all = output.messages;
  const draft = all.filter((item) => item.draft !== null).length;
  const review = all.filter((item) => item.disposition === "human_review").length;
  const duplicates = all.filter((item) => item.duplicate_of).length;
  elements.metrics.innerHTML = [
    metric("▤", all.length, "Messages processed", "total"),
    metric("✎", draft, "Drafts to review", "draft"),
    metric("◷", review, "Human review", "review"),
    metric("↳", duplicates, "Linked follow-ups", "duplicate")
  ].join("");
  elements.total.textContent = all.length;
}

function visibleMessages() {
  const query = elements.search.value.trim().toLowerCase();
  const subjects = new Map(inbox.inbox.map((message) => [message.id, message.subject]));
  return output.messages.filter((item) => {
    if (activeFilter === "draft" && !item.draft) return false;
    if (activeFilter !== "all" && activeFilter !== "draft" && item.disposition !== activeFilter) return false;
    const haystack = `${item.message_id} ${subjects.get(item.message_id) ?? ""} ${item.category} ${item.ticket_id ?? ""} ${item.reason ?? ""}`.toLowerCase();
    return haystack.includes(query);
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function dispositionLabel(item) {
  if (item.action === "reply_once_link_to_earlier") return "Reply once";
  return ({ draft: "Draft", human_review: "Review", no_reply: "No reply" })[item.disposition] ?? item.disposition;
}

function renderResults() {
  if (!output || !inbox) return;
  counts();
  const subjects = new Map(inbox.inbox.map((message) => [message.id, message.subject]));
  const items = visibleMessages();
  elements.rows.innerHTML = items.map((item) => `
    <tr data-id="${escapeHtml(item.message_id)}" class="${activeMessageId === item.message_id ? "selected" : ""}">
      <td class="message-cell"><div class="message-id">${escapeHtml(item.message_id)}</div><div class="message-subject" title="${escapeHtml(subjects.get(item.message_id))}">${escapeHtml(subjects.get(item.message_id))}</div></td>
      <td class="type-cell">${escapeHtml(item.category.replaceAll("_", " "))}</td>
      <td><span class="risk ${escapeHtml(item.risk)}">${escapeHtml(item.risk)}</span></td>
      <td class="ticket">${escapeHtml(item.ticket_id ?? "—")}</td>
      <td><span class="decision ${item.action ? "reply_once" : escapeHtml(item.disposition)}">${escapeHtml(dispositionLabel(item))}</span></td>
    </tr>`).join("");
  elements.empty.hidden = items.length > 0;
  elements.visible.textContent = `Showing ${items.length} of ${output.messages_processed} messages`;
  elements.rows.querySelectorAll("tr").forEach((row) => row.addEventListener("click", () => showDetail(row.dataset.id)));
}

function showDetail(id) {
  const item = output.messages.find((candidate) => candidate.message_id === id);
  const source = inbox.inbox.find((message) => message.id === id);
  if (!item || !source) return;
  activeMessageId = id;
  renderResults();
  const ticket = inbox.open_tickets_export.tickets.find((record) => record.ticket === item.ticket_id);
  const reason = item.reason ?? (item.action ? `This follow-up links to ${item.duplicate_of}; respond once on the earlier message.` : "No escalation reason recorded.");
  const draft = item.draft
    ? `<div class="draft-label">SUGGESTED REPLY · REVIEW BEFORE USE</div><div class="draft-box">${escapeHtml(item.draft)}</div><button class="copy-button" data-copy="${escapeHtml(id)}">Copy draft</button>`
    : `<div class="no-draft">${escapeHtml(item.action === "reply_once_link_to_earlier" ? `Linked to ${item.duplicate_of}. No second reply draft is created.` : "No reply draft. Review this message and the complete ticket thread before responding.")}</div>`;
  elements.detail.innerHTML = `
    <div class="detail-head"><div><div class="message-id">${escapeHtml(item.message_id)}</div><h3>${escapeHtml(source.subject)}</h3></div><span class="risk ${escapeHtml(item.risk)}">${escapeHtml(item.risk)}</span></div>
    <div class="detail-fields">
      <div><div class="field-label">Category</div><div class="field-value">${escapeHtml(item.category.replaceAll("_", " "))}</div></div>
      <div><div class="field-label">Disposition</div><div class="field-value">${escapeHtml(dispositionLabel(item))}</div></div>
      <div><div class="field-label">Ticket match</div><div class="field-value">${escapeHtml(item.ticket_id ?? "No match")}</div></div>
      <div><div class="field-label">Ticket status</div><div class="field-value">${escapeHtml(ticket?.status ?? "Not available")}</div></div>
      <div><div class="field-label">Earlier message</div><div class="field-value">${escapeHtml(item.duplicate_of ?? "—")}</div></div>
      <div><div class="field-label">Sensitive data</div><div class="field-value">${item.contains_sensitive_data ? "Present · redacted" : "Not detected"}</div></div>
    </div>
    <p class="detail-reason">${escapeHtml(reason)}</p>${draft}`;
  elements.detail.querySelector("[data-copy]")?.addEventListener("click", async () => {
    await navigator.clipboard.writeText(item.draft);
    toast("Draft copied. Review it before sending.");
  });
}

elements.filters.addEventListener("click", (event) => {
  const button = event.target.closest(".filter");
  if (!button) return;
  activeFilter = button.dataset.filter;
  activeMessageId = null;
  elements.filters.querySelectorAll(".filter").forEach((item) => item.classList.toggle("selected", item === button));
  renderResults();
  elements.detail.innerHTML = '<div class="detail-empty"><span>↖</span><b>Select a message</b><p>See its reason, ticket match and suggested reply.</p></div>';
});
elements.search.addEventListener("input", () => {
  activeMessageId = null;
  renderResults();
  elements.detail.innerHTML = '<div class="detail-empty"><span>↖</span><b>Select a message</b><p>See its reason, ticket match and suggested reply.</p></div>';
});
elements.download.addEventListener("click", () => {
  if (!output) return;
  const blob = new Blob([`${JSON.stringify(output, null, 2)}\n`], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "triage-output.json";
  link.click();
  URL.revokeObjectURL(url);
  toast("Full result downloaded as triage-output.json.");
});
