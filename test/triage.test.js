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
