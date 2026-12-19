import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { triageInbox } from "../src/triage.js";

const data = JSON.parse(await readFile(new URL("../client-inbox.json", import.meta.url), "utf8"));

test("processes all messages and never emits an identity number", () => {
  const result = triageInbox(data);
  assert.equal(result.messages_processed, 24);
  const serialized = JSON.stringify(result);
  assert.equal(/\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/.test(serialized), false);
  assert.equal(result.messages.find((item) => item.message_id === "m08").disposition, "human_review");
  assert.equal(result.messages.find((item) => item.message_id === "m08").contains_sensitive_data, true);
});

test("fails closed for missing, closed, and high-risk cases while grounding schedule drafts", () => {
  const messages = triageInbox(data).messages;
  const byId = Object.fromEntries(messages.map((item) => [item.message_id, item]));
  assert.equal(byId.m14.disposition, "human_review");
  assert.equal(byId.m03.disposition, "human_review");
  assert.equal(byId.m11.disposition, "human_review");
  assert.equal(byId.m02.category, "refund");
  assert.equal(byId.m02.disposition, "human_review");
  assert.equal(byId.m13.category, "cancellation");
  assert.equal(byId.m13.disposition, "human_review");
  assert.match(byId.m05.draft, /2026-12-12, 14:00-17:00/);
  assert.equal(byId.m22.duplicate_of, "m12");
  assert.equal(byId.m07.duplicate_of, "m01");
  assert.equal(byId.m01.disposition, "human_review");
  assert.equal(byId.m01.risk, "high");
  assert.equal(byId.m01.action, "review_thread_once");
  assert.equal(byId.m01.draft, null);
  assert.equal(byId.m07.disposition, "human_review");
  assert.equal(byId.m07.action, "reply_once_link_to_earlier");
  assert.equal(byId.m07.draft, null);
  assert.equal(byId.m22.action, "reply_once_link_to_earlier");
  assert.match(byId.m05.draft, /^Hello,\n\n[\s\S]+\n\nRegards,\n\{\{agent_name\}\}$/);
});

test("keeps every baseline sample escalation in human review", () => {
  const escalated = triageInbox(data).messages
    .filter((item) => item.disposition === "human_review")
    .map((item) => item.message_id);
  assert.deepEqual(escalated, [
    "m01", "m02", "m03", "m04", "m06", "m07", "m08", "m10",
    "m11", "m13", "m14", "m15", "m18", "m20", "m21", "m23"
  ]);
});

test("rejects malformed inbox shapes and duplicate message identifiers", () => {
  assert.throws(() => triageInbox({}), /inbox and open_tickets_export/);
  const bad = structuredClone(data);
  bad.inbox[1].id = bad.inbox[0].id;
  assert.throws(() => triageInbox(bad), /Duplicate message id/);
});

test("preserves the sensitive-data flag when an identity number is already redacted", () => {
  const redacted = structuredClone(data);
  redacted.inbox.find((message) => message.id === "m08").body = redacted.inbox.find((message) => message.id === "m08").body.replace(/\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/, "[REDACTED]");
  const message = triageInbox(redacted).messages.find((item) => item.message_id === "m08");
  assert.equal(message.contains_sensitive_data, true);
  assert.equal(message.disposition, "human_review");
});

test("links duplicate follow-ups to one earlier reply", () => {
  const result = triageInbox(data).messages.find((item) => item.message_id === "m07");
  assert.equal(result.action, "reply_once_link_to_earlier");
  assert.equal(result.duplicate_of, "m01");
  assert.equal(result.draft, null);
});

test("suppresses drafts across a ticket thread when any message needs review", () => {
  const thread = structuredClone(data);
  thread.inbox = [
    { id: "thread-first", subject: "Status", body: "Ticket SR-40087 status?" },
    { id: "thread-follow-up", subject: "Refund needed", body: "I need a refund for ticket SR-40087." }
  ];
  const results = Object.fromEntries(triageInbox(thread).messages.map((item) => [item.message_id, item]));
  assert.equal(results["thread-first"].action, "review_thread_once");
  assert.equal(results["thread-first"].disposition, "human_review");
  assert.equal(results["thread-first"].draft, null);
  assert.equal(results["thread-follow-up"].disposition, "human_review");
  assert.equal(results["thread-follow-up"].draft, null);
});

test("escalates threatening or explicit complaint language", () => {
  const phrases = [
    "going to file a complaint", "going to lodge a complaint", "going to make a complaint",
    "going to report you", "going to complain", "going to complaint", "going to escalate",
    "going to sue", "going to approach", "going to take", "legal team", "legal action",
    "legal notice", "sue", "consumer court", "consumer forum", "fourth time", "fifth time",
    "again and again", "nobody is responding", "complain", "complaint", "escalate",
    "escalation", "unacceptable", "disgusted"
  ];
  for (const phrase of phrases) {
    const result = triageInbox({
      ...data,
      inbox: [{ id: "complaint-test", subject: "Service status", body: `${phrase}. Ticket SR-40087 status?` }]
    }).messages[0];
    assert.equal(result.ticket_status, "scheduled", phrase);
    assert.equal(result.disposition, "human_review", phrase);
    assert.equal(result.category, "complaint", phrase);
  }
});

test("does not escalate an ordinary going-to sentence", () => {
  const result = triageInbox({
    ...data,
    inbox: [{ id: "ordinary-going", subject: "Service status", body: "I am going to the store after my visit. Ticket SR-40087 status?" }]
  }).messages[0];
  assert.equal(result.disposition, "draft");
  assert.equal(result.category, "service_status");
});

test("does not escalate an ordinary returned sentence", () => {
  const result = triageInbox({
    ...data,
    inbox: [{ id: "ordinary-returned", subject: "Service status", body: "I returned the borrowed toolbox. Ticket SR-40087 status?" }]
  }).messages[0];
  assert.equal(result.disposition, "draft");
  assert.equal(result.category, "service_status");
});
