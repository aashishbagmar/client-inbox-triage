# Client inbox triage

A local, deterministic triage and reply-draft prototype for the supplied sample. It reads the inbox and ticket export, then writes one structured result per message. It does not call a model or send email.

## Requirements

Node.js 20 or newer. There are no third-party dependencies.

## Run

```sh
npm start
```

This reads `client-inbox.json` from the current directory and writes JSON to standard output. To save the output:

```sh
npm start -- client-inbox.json triage-output.json
```

Each message includes a category, risk, disposition, matched ticket status, duplicate reference, sensitive-data indicator, reason, and draft when one is appropriate. `human_review` means the supplied data is insufficient or the message warrants a person. Repeated follow-ups for a ticket have action `reply_once_link_to_earlier`, point to the first message, and have no second draft. If any message in a ticket thread requires human review, the tool suppresses drafts for the whole thread and marks the first message `review_thread_once`; review the complete thread before replying. Scheduled details are drawn from the provided export and should be checked against a live service system before use. Output files are created with owner-only permissions where supported.

Run the focused checks with `npm test`.

## Live demo

[Open the deployed inbox triage app](https://client-inbox-triage.vercel.app). The repository's `vercel.json` records the copy step, static output directory, and security headers; these settings take effect on the next deployment.

## Local review UI

Run `npm run ui` and open `http://127.0.0.1:4173`, or open `public/index.html` directly. Load the bundled sample or choose/drop an inbox JSON export, run triage, inspect the queue and individual reasons/drafts, then download the complete `triage-output.json`. The same `src/triage-core.js` rules run in the browser; customer content stays on the machine. The UI does not send email.

## UI demo

[Watch the MP4 demo](inbox-triage-demo.mp4) (25 seconds; shows loading the sample inbox, running triage, and reviewing a suggested reply).

![Preview from the inbox triage app recording](inbox-triage-demo.gif)

## Review, correction, and trust plan

1. Put every incoming message in a review queue with its category, risk, matched ticket and source timestamp, duplicate link, proposed draft, and reason for escalation. Keep safety, identity-data, refund, legal, cancellation, conduct, missing-ticket, stale-data, and low-confidence cases in a human-only queue.
2. The reviewer opens the original message and the authoritative live service record, approves, edits, or rejects the suggestion, and records a reason code. A second reviewer handles safety and sensitive-data incidents. Duplicate follow-ups are threaded to the first message so only one response is sent.
3. Log message ID, ticket ID, rule/model version, source record timestamp, queue and disposition, draft hash, reviewer decision and edits, escalation reason, and eventual send outcome. Minimize or redact message bodies and attachments in logs; restrict access and set a retention period.
4. Report exactly these three operational metrics weekly: **escalation recall** (share of independently labeled cases that should escalate and were escalated), **wrong-draft rate** (approved drafts later found factually wrong or materially misleading, divided by drafts sent), and **median review time** (minutes from queue open to recorded decision). Break the first two down by category and language.
5. **First auto-send gate (proposed):** only routine appointment-status replies, and only when a live ticket lookup returns one exact customer/ticket match with status `scheduled` and a future visit slot; the inbound message asks only for that status; it is not a duplicate, complaint, safety issue, sensitive-data message, or mixed-intent message. Before enabling, run at least **500 consecutive eligible messages** in shadow mode with independent labels; require **100% escalation recall**, **0 critical-risk misses**, and **wrong-draft rate at or below 0.5%**. If any gate fails, continue human review, fix the cause, and restart the 500-message window. Keep an immediate disable switch and audit every auto-send.

The thresholds and sample size above are proposed operating assumptions, not guarantees. A team owner should approve them against actual customer impact and service obligations.

## Scale and rough weekly cost

All figures below are assumptions for planning, not a quote. They exclude integration, hosting, taxes, support, evaluation, and the cost of the existing team.

| Option | Assumed usage and rate | Estimated weekly cost at 1,800 emails |
| --- | --- | ---: |
| Rules only | Assumed 1–3 minutes of reviewer time per email at an assumed $25/hour; no model charge | **$750–$2,250** reviewer labor; local rules compute cost assumed negligible |
| Model-assisted drafts | Assumed 800–2,000 input tokens and 150–400 output tokens per email, including prompt/context; GPT-4.1 mini at assumed current list rates of $0.40 per million input tokens and $1.60 per million output tokens; assumed 0.5–1 minute review per email at $25/hour | **$376–$753** total: about $1.01–$2.59 model usage plus $375–$750 reviewer labor |

Token arithmetic: the low model case is 1,800 × (800 × $0.40 + 150 × $1.60) / 1,000,000 = about **$1.01**; the high case is 1,800 × (2,000 × $0.40 + 400 × $1.60) / 1,000,000 = about **$2.59**. OpenAI's [GPT-4.1 mini model page and pricing](https://developers.openai.com/api/docs/models/gpt-4.1-mini) list those rates per million tokens. The page currently marks GPT-4.1 mini deprecated, so it is a transparent pricing example, not a recommendation to launch on that model. Prices and model availability can change; recheck the provider's live pricing and choose a supported model before implementation. Model-assisted estimates assume one model call per email and no retries, caching, tools, or batch discount. The assumed reviewer rates are illustrative; measured review time and the share eligible for review will change the labor estimate. Both paths still require human handling of escalations.

This prototype runs locally and uses no model, so its current usage-based inference cost is $0. The cost table compares hypothetical scale options, not this implementation.

## Production path

At roughly 1,800 messages a week, production needs authenticated inbox and service-system integrations, idempotent processing, secure handling and retention controls, monitoring, and the review queue above. Start in shadow mode, measure category and escalation accuracy, then allow only the narrow first category after the stated gate and operational approval.

## Client note

I built a local triage and draft tool for the 24 sample messages. It matches messages to the ticket export, flags risk and missing or stale data, recognizes duplicate ticket follow-ups, and drafts simple appointment confirmations from the supplied schedule. It does not send email or call an AI model. Sensitive identity numbers are not copied into the output. The keyword rules are a first pass and will misfire on some real emails; they need evaluation and correction against your actual traffic.

I would not turn on automatic replies to every message by Monday. The sample includes a product safety report, an identity document, refund requests without refund data, a technician conduct allegation, cancellation requests, and conflicting or missing ticket information. Those need a person or an authoritative system before a safe reply can be made. I recommend starting with reviewed drafts and measuring the results.

Next, I would connect the workflow to the live inbox and service system with access controls, data minimization, audit logs, and a review queue. We can estimate operating cost and decide which low-risk cases to automate after measuring real message volume, reply accuracy, and review time.

## Take-home checklist

- [x] One-command CLI and full 24-message output in `triage-output.json`
- [x] Client note under one page
- [x] Focused tests for sensitive-data handling, ticket matching, duplicate threads, and input validation
- [x] Weekly scale/cost estimate with labeled assumptions and pricing source
- [x] Concrete review, correction, and auto-send gate plan
- [x] Local input-to-output UI and embedded screen recording
- [x] Publish this folder to a public Git repository before submitting: https://github.com/aashishbagmar/client-inbox-triage

No model API is used, so no API key or `.env.example` is needed.
