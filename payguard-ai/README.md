# VendorTrace

**Autonomous Accounts Payable & Vendor Dispute Agent** — built for HackwithHyderabad 4.0.

VendorTrace reviews vendor invoices against **longitudinal memory** of contracts, one-time exceptions, paid invoices, delivery credits and human-taught rules using **Hindsight** (retain / recall / reflect). When an invoice overcharges, the agent **holds payment**, explains the variance with dated evidence, drafts a dispute email citing those dates, and schedules a 72-hour escalation follow-up. When an invoice is clean, it approves it straight through.

A **Stateless LLM** toggle shows the contrast: without memory, the same model sees three line items that add up and blindly approves the bad invoice.

```
payguard-ai/
├── backend/                 Python 3.12 · FastAPI · Hindsight REST · Groq tool calling
│   ├── main.py              API, runtime, vendor-scoped recall, endpoints
│   ├── agent.py             Policy engine + contract math + GroqAgent + stateless mode
│   ├── memory.py            Hindsight adapter (retain/recall/reflect) + fallback store
│   ├── seed_data.py         4 Apex Logistics memories + 3 demo scenarios
│   ├── models.py            Pydantic request/response models
│   ├── config.py            .env-driven settings
│   ├── tests/test_api.py    13 offline tests (no network required)
│   ├── requirements.txt / requirements-dev.txt
│   └── .env.example
└── frontend/                Next.js 16 · React 19 · TypeScript · Tailwind CSS
    ├── app/page.tsx         Workspace orchestration, responsive layout, memory drawer, toasts
    ├── components/          TopBar, LeftPanel, ScenarioCard, CustomInvoiceForm,
    │                        RuleLearner, CenterPanel, ProcessingState, ToolTimeline,
    │                        EmailDraft, MemoryBank, icons
    ├── lib/                 API client, types, formatters, static fallbacks
    └── next.config.ts       /api/* proxy to BACKEND_URL (default 127.0.0.1:8000)
```

---

## The demo story (Apex Logistics Pvt. Ltd., December 2026)

Four memories are seeded into the memory bank on first start:

| Date | Category | Memory |
| --- | --- | --- |
| 2026-08-15 | Contract | **MSA-2026-09** — base freight ₹1,60,000/month, Net-30. Any fuel surcharge above 3% requires written CFO approval. |
| 2026-10-04 | Exception | CFO approved a **one-time ₹22,000 fuel surcharge for October 2026 ONLY** (highway strike). Explicitly NOT permanent. |
| 2026-11-10 | Invoice | Invoice **#APX-1102 paid at ₹1,60,000** — base freight only; the October surcharge was properly removed. |
| 2026-11-28 | Delivery | Shipment **#SH-449** arrived 4 days late with 2 damaged pallets. **₹8,000 SLA credit** agreed by Apex account manager Rohan Verma. |

### Three one-click scenarios

| Scenario | Invoice | What's inside | With Hindsight | Stateless LLM |
| --- | --- | --- | --- | --- |
| **A · Killer Demo** | `APX-1201` · ₹1,90,000 | Base ₹1,60,000 + expired ₹22,000 fuel surcharge + SLA credit added as +₹8,000 | **HOLD & DISPUTE** · ₹38,000 saved (expected ₹1,52,000) · cites 08-15, 10-04, 11-28 | **AUTO-APPROVED** · ₹38,000 exposure |
| **B · Duplicate Charge** | `APX-1202` · ₹1,72,500 | Duplicates the ₹12,500 Loading & Handling line already paid in #APX-1102 | **HOLD & DISPUTE** · ₹12,500 saved · cites 08-15, 11-10 | AUTO-APPROVED |
| **C · Clean Invoice** | `APX-1203` · ₹1,52,000 | Base ₹1,60,000 − ₹8,000 SLA credit, no surcharge, no duplicate | **AUTO-APPROVED** · ₹0 variance · cites 08-15, 11-28 | AUTO-APPROVED (correct) |

### Live rule learning

Type a rule in plain English (or click a suggestion) in **Teach VendorTrace a rule**. The rule is parsed into structured effects and **retained as a new Hindsight memory**, then applied on the very next invoice and cited like any other memory:

- `Approve 5% peak-season surcharge for Apex Logistics in December 2026` → allows **₹8,000** of the surcharge (5% of base). Scenario A variance drops from ₹38,000 to **₹30,000**; rule date `2026-12-17` joins the evidence.
- `Approve the ₹22,000 December fuel surcharge and apply the ₹8,000 SLA credit for Apex Logistics` → Scenario A flips to **AUTO-APPROVED**, correcting the credit direction (₹16,000 swing).
- `Waive duplicate-charge disputes for Apex Logistics for December 2026` → Scenario B flips to **AUTO-APPROVED** (₹0 variance).

**Reset demo** wipes every memory in the Hindsight bank, re-seeds the four Apex memories, clears learned rules and replays Scenario A.

Rules only count as *applied* (and are only cited as evidence) when they affect something actually on the invoice: a billed surcharge, an SLA credit in scope, or a detected duplicate line.

---

## How Hindsight is used

Environment: `HINDSIGHT_BASE_URL` (default `https://api.hindsight.vectorize.io`), `HINDSIGHT_API_KEY`, `HINDSIGHT_BANK_ID` (default `payguard_ap_001`).

The adapter (`backend/memory.py`) talks to the Hindsight REST API:

| Operation | Hindsight call | When |
| --- | --- | --- |
| **Bank setup** | `GET /v1/default/banks?q=<bank>` → `PUT /v1/default/banks/{bank_id}` if missing | Startup |
| **Retain** | `POST /v1/default/banks/{bank_id}/memories` with stringified metadata | Seeding, learning a rule |
| **Recall** | `POST /v1/default/banks/{bank_id}/memories/recall` | Every memory-backed invoice run (`memory.recall` tool step) |
| **Reflect** | `POST /v1/default/banks/{bank_id}/memories/reflect` | Every memory-backed invoice run (`memory.reflect` tool step) |
| **Reset** | `GET` list + `DELETE` each memory, then re-retain seeds | Reset demo |

How a run flows with `use_hindsight: true`:

1. **Recall** — semantically + temporally retrieves the Apex memory timeline (contract, exception, paid invoice, delivery credit, any learned rules).
2. **Reflect** — asks Hindsight for a vendor-level December 2026 governance summary across those memories.
3. **Act** — the agent matches contract terms, computes the contractual entitlement, holds or approves, drafts the dispute email citing memory dates, and schedules the follow-up timer. Every step is shown in the **Agent tool execution** timeline.

**Vendor scoping:** recalled memories are filtered to the invoiced vendor. An unknown vendor gets no Apex evidence — it is approved cautiously on arithmetic alone (confidence 72, variance 0).

**Automatic fallback:** if `HINDSIGHT_API_KEY` is blank or the Hindsight API is unreachable/times out, `SafeMemory` transparently falls back to an in-memory + JSON store (`backend/data/memories.json`) with the same recall/reflect interface. The UI shows a **Fallback** chip instead of **Live**; no feature breaks. When Hindsight comes back, the next run uses it.

### LLM layer (Groq)

- `GROQ_API_KEY` enables `GroqAgent` — primary model `openai/gpt-oss-120b`, fallback `qwen/qwen3-32b`, with retries and JSON validation.
- Tools exposed to the model: `approve_invoice`, `hold_invoice`, `draft_dispute_email`, `schedule_followup_timer`.
- With no `GROQ_API_KEY` (or if both models fail), the deterministic **policy engine** produces the verdict, reasoning, email and tool log (`agent_mode: "policy"`). The app is fully functional out of the box; the UI chip reads **Policy engine** or **Groq · model-id**.

**Stateless mode** (`use_hindsight: false`) skips recall and reflect entirely, labels the memory as bypassed, and returns the naive verdict plus a `counterfactual` computed with Hindsight so the UI can show exactly what was missed ("Re-run with Hindsight").

---

## API reference

Base URL: `http://127.0.0.1:8000` · interactive docs at `/docs`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | `{ ok, service, memory, memory_live, llm, bank_id }` |
| GET | `/api/status` | App info, memory + LLM provider info, memory stats |
| GET | `/api/timeline` | Chronological memories, memory info, LLM info, rule suggestions |
| GET | `/api/scenarios` | Three demo scenarios + rule suggestions + vendor email |
| POST | `/api/process-invoice` | Run the agent on an invoice |
| POST | `/api/learn-rule` | Retain a human rule and parse its effects |
| POST | `/api/reset-demo` | Wipe bank, re-seed 4 memories, clear rules |

### `POST /api/process-invoice`

```json
{
  "invoice_id": "APX-1201",
  "vendor": "Apex Logistics Pvt. Ltd.",
  "amount": 190000,
  "line_items": [
    { "description": "Base Freight", "amount": 160000 },
    { "description": "Fuel Surcharge", "amount": 22000 },
    { "description": "SLA Credit Adjustment", "amount": 8000 }
  ],
  "invoice_date": "2026-12-17",
  "use_hindsight": true,
  "auto_pilot": true
}
```

Response (abridged):

```json
{
  "decision": "hold",
  "verdict_label": "HOLD & DISPUTE",
  "confidence": 96,
  "variance_inr": 38000,
  "saved_inr": 38000,
  "reasoning": "MSA-2026-09 sets a ₹1,60,000 monthly base …",
  "evidence_dates": ["2026-08-15", "2026-10-04", "2026-11-28"],
  "tool_execution_log": [
    { "tool": "memory.recall", "label": "Recalled 4 Hindsight memories", "args": {}, "status": "ok" },
    { "tool": "hold_invoice", "label": "Invoice placed on HOLD", "args": {}, "status": "ok" }
  ],
  "email_draft": {
    "to": "accounts@apexlogistics.example",
    "subject": "Dispute — Invoice #APX-1201 · ₹38,000 variance (MSA-2026-09)",
    "body": "…",
    "dispatched": true,
    "cited_dates": ["2026-08-15", "2026-10-04", "2026-11-28"]
  },
  "followup": { "hours": 72, "due_at": "2026-12-20T…Z", "status": "scheduled" },
  "mode": "hindsight",
  "findings": [{ "tone": "danger", "label": "…", "amount_inr": 22000, "memory_id": "…" }],
  "breakdown": { "base_inr": 160000, "surcharge_inr": 22000, "allowed_surcharge_inr": 0, "sla_credit_inr": 8000, "expected_inr": 152000, "invoice_inr": 190000, "variance_inr": 38000 },
  "counterfactual": null
}
```

- `auto_pilot: false` (**Approve Before Sending**) holds the invoice, returns the email draft with `requires_approval: true` and `dispatched: false`, and queues the follow-up timer. Approving the draft in the UI marks it dispatched and schedules the timer (sending is simulated).
- `use_hindsight: false` returns `mode: "stateless"`, an approval-focused verdict with `findings`, and a `counterfactual` block holding the Hindsight verdict/variance/findings.

### `POST /api/learn-rule`

```json
{ "rule_text": "Approve 5% peak-season surcharge for Apex Logistics in December 2026", "category": "Human Override" }
```

Returns the retained `rule` memory, parsed `effects` (e.g. `surcharge_allowance` 5% for `2026-12`), and the new timeline count.

### `POST /api/reset-demo`

Body optional. Deletes all bank memories, retains the four seeds, returns `{ ok, reset, count: 4, memories, memory }`.

---

## Frontend

Cream `#FAF9F6` canvas, white cards, emerald `#047857` brand, Fraunces display + Inter UI + JetBrains Mono for numbers — an editorial B2B finance workspace designed verdict-first so the answer is visible in the first viewport at every screen size:

- **Compact sticky top bar** — VendorTrace brand, `Stateless LLM` / `Hindsight Memory` and `Auto-Pilot` / `Approve Before Sending` segmented controls (changing either re-runs the active invoice immediately), live provider chips and **Reset demo**. Wraps to a second row on narrow screens instead of pushing content down.
- **Left workspace rail** — an Apex Logistics payables queue with three scenario cards (each shows its latest result and the total "at risk"), a **Custom** invoice tab (editable line items with auto-synced total, vendor presets, invoice date) and a **Teach rule** tab with suggestion chips, category selector and live effect description. On mobile, a horizontal invoice switcher above the verdict keeps one-tap scenario access while the full rail sits below the workspace.
- **Verdict-first workspace** — the agent verdict hero is always at the top (rose hold, emerald approve, amber blind approval in stateless mode) with saved/exposure headline, confidence meter and three key figures. Below it: a stateless counterfactual card with **Re-run with Hindsight**, a "no dispute needed" notice for clean invoices, and a tabbed detail area for **Overview** (reasoning, clickable evidence date pills, collapsible Hindsight reflection, findings), **Contract math** (billed vs entitled ledger), **Dispute email** (copy, approve & dispatch / keep as draft, 72h escalation timer) and **Tool trace** (steps revealed one by one with expandable JSON arguments). Processing shows a staged recall → reflect → act animation.
- **Memory bank** — chronological Apex Logistics timeline with cited memories highlighted, evidence-pill clicks highlight and scroll the matching card, "Cited only" filter and category legend. It is a persistent sticky right column on wide screens (≥1360px) and a slide-over drawer opened from the workspace toolbar or automatically when an evidence date is clicked on smaller screens, so it never crowds the verdict.

### Run locally

**Prerequisites:** Python 3.11+ and Node.js 20+.

**1. Backend**

```powershell
cd payguard-ai\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env      # then edit .env
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --env-file .env
```

On macOS/Linux use `source .venv/bin/activate`, `pip install -r requirements.txt`, `cp .env.example .env`, `uvicorn main:app --port 8000 --env-file .env`.

`.env` keys:

| Variable | Default | Notes |
| --- | --- | --- |
| `HINDSIGHT_API_KEY` | empty | Blank → offline fallback store |
| `HINDSIGHT_BASE_URL` | `https://api.hindsight.vectorize.io` | Also verified against `https://api.hindsight.ai`; self-hosted `http://localhost:8888` |
| `HINDSIGHT_BANK_ID` | `payguard_ap_001` | Bank is auto-created on startup |
| `HINDSIGHT_TIMEOUT_SECONDS` | `35` | Live recall + reflect can take ~5–9 s |
| `GROQ_API_KEY` | empty | Blank → deterministic policy engine |
| `GROQ_MODEL` / `GROQ_FALLBACK_MODEL` | `openai/gpt-oss-120b` / `qwen/qwen3-32b` | Retried in order |
| `PAYGUARD_TODAY` | `2026-12-17` | "Today" for the demo |
| `SEED_ON_START` | `true` | Retains the 4 seeds when the bank is empty |
| `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated |
| `PAYGUARD_DATA_DIR` | `./data` | Fallback JSON ledger |

**2. Frontend** (second terminal)

```powershell
cd payguard-ai\frontend
npm install
npm run dev          # http://localhost:3000
```

`/api/*` is rewritten to `BACKEND_URL` (default `http://127.0.0.1:8000`). To run on another port or talk to a remote backend:

```powershell
$env:BACKEND_URL = "https://vendortrace-api.onrender.com"
npm run dev -- -p 3001
```

**3. Tests**

```powershell
cd payguard-ai\backend
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q       # 13 passed, fully offline
```

The test suite forces the fallback memory store (no keys needed) and covers health/timeline, all three scenarios, stateless blind approval, Approve Before Sending, rule learning (surcharge, SLA credit, duplicate waiver), reset, custom invoices/validation and ledger persistence across restarts.

Frontend checks: `npm run typecheck` and `npm run build`.

---

## Deploy

### Backend → Render (Web Service)

1. Push this folder to a Git repo and create a **New → Web Service** on Render.
2. **Root directory:** `payguard-ai/backend` · **Runtime:** Python.
3. **Build command:** `pip install -r requirements.txt`
4. **Start command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
5. **Environment variables:** `HINDSIGHT_API_KEY`, `HINDSIGHT_BASE_URL`, `HINDSIGHT_BANK_ID`, `GROQ_API_KEY` (optional), `PAYGUARD_TODAY=2026-12-17`, `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`.
6. Health check path: `/api/health`.
7. Optional: attach a persistent disk mounted at `/data` and set `PAYGUARD_DATA_DIR=/data` so the offline fallback ledger survives restarts. Hindsight memories themselves live in the Hindsight cloud bank. Note that a single shared demo bank means visitors share state; use a distinct `HINDSIGHT_BANK_ID` per environment.
8. Live runs make one recall + reflect round trip (~5–9 s). If your Render instance is cold, the first request can take a little longer; the UI shows a staged loading state and tolerates slow responses.

### Frontend → Vercel

1. Import the repo in Vercel; set **Root Directory** to `payguard-ai/frontend` (framework auto-detected as Next.js; build `npm run build`).
2. Add environment variable `BACKEND_URL=https://<your-render-service>.onrender.com` for Production (and Preview if desired). Rewrites read `BACKEND_URL` at build time, so **redeploy after changing it**.
3. Deploy, then put the Vercel URL into the backend's `CORS_ORIGINS` (only needed for direct browser calls; the UI normally goes through the same-origin `/api` rewrite).
4. Verify `https://<app>.vercel.app/api/timeline` returns the four memories.

### Demo tips

- Start on **Scenario A** with Hindsight + Auto-Pilot: hold ₹38,000 → tools → dispute email → 72h timer → memory cards cited.
- Flip **Stateless LLM**: same invoice is approved blind; the counterfactual card shows the ₹38,000 exposure and a one-click **Re-run with Hindsight**.
- Click **Scenario B** and **Scenario C** to show duplicate detection and straight-through approval.
- Teach the 5% rule and watch the variance drop to ₹30,000 with the new `2026-12-17 · Rule` evidence pill.
- Switch to **Approve Before Sending** and re-run Scenario B to show human-in-the-loop email approval, then **Reset demo** to restore the four seeds.
- Try **Custom invoice**: edit an Apex surcharge or add an unknown vendor (e.g. "Acme Industrial Supplies") to see vendor-scoped memory and arithmetic-only approval.

---

## Design notes & limitations

- **Demo data is fictional.** Sending emails and the 72-hour escalation timer are simulated; no SMTP or mail API leaves the app.
- **Policy math is deterministic and explainable** so numbers always reconcile (`breakdown` powers the contract-math ledger); the LLM layer, when configured, writes narrative and plans tool calls around the same guardrails.
- **Money is handled as INR floats rounded to 2 decimals** for demo clarity.
- **Hindsight metadata values are strings** (the API requires it); nested rule JSON is stored as a JSON string in `metadata.rule`.
- **Fallback persistence** (`backend/data/memories.json`) is gitignored runtime state; delete it or call Reset to re-seed.
