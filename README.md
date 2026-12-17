# VendorTrace

**The supplier risk assistant that never forgets — powered by Hindsight memory.**

VendorTrace is a Next.js App Router app that remembers what suppliers actually did. Before you place an order, it **retains** the pre-order check, **recalls** the supplier's history and **reflects** over it with a procurement-risk instruction, then shows side by side how the decision changes when memory is on versus when only the basic supplier record is visible.

Memory is the product. Risk scores, verdicts, conditions and alternatives are computed in code from the remembered events — the LLM never invents a score.

---

## Quick start

Requires Node.js 20+.

```bash
npm install
npm run dev
```

Open http://localhost:3000. The app opens on **Memory Check** with the demo supplier *Sri Lakshmi Steel Traders* pre-filled.

With no Hindsight credentials configured, the app runs in **Offline memory** mode (see below) so every feature is still usable.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Next.js dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run typecheck` | TypeScript check (`tsc --noEmit`) |

---

## Connecting Hindsight (live memory)

Copy `.env.example` to `.env.local` and add your credentials:

```bash
# Cloud — key from https://ui.hindsight.ai
HINDSIGHT_BASE_URL=https://api.hindsight.vectorize.io
HINDSIGHT_API_KEY=hsk_...

# Or a local Hindsight server (API key can be omitted)
# HINDSIGHT_BASE_URL=http://localhost:8888
```

- `.env.local` is gitignored and is the **only** place secrets live.
- No key is ever exposed to the browser. All Hindsight calls go through server-only code in `lib/hindsight.ts`, reached only via `app/api/*` route handlers.
- `HINDSIGHT_BASE_URL` defaults to `https://api.hindsight.vectorize.io` if only `HINDSIGHT_API_KEY` is set.
- If either variable is set, Hindsight is considered configured; if the server is unreachable or rejects a call, the app falls back to Offline memory and shows why.
- The upstream SDK is `@vectorize-io/hindsight-client`. Errors are sanitised (API key redacted, message truncated) before being returned.

### Hindsight configuration used

- **Memory bank:** `vendortrace-demo` for the initial demo. **Reset demo** generates a fresh bank ID (`vendortrace-demo-<stamp><rand>`) and reseeds it.
- **Tags:** every memory is tagged `supplier:<id>` (for example `supplier:s1`). Recall and reflect pass `tags` + `tagsMatch: 'any_strict'` when scoped to one supplier.
- **Stable document IDs:** each seeded memory uses `supplier-profile-<id>` or `event-<eventId>`, so re-seeding is idempotent. Logged events use `event-log-<...>-<type>` and pre-order checks use `check-<...>`.
- **Dates:** the demo "today" is fixed at **2026-12-17**. Event memories are retained with their event timestamp; recall uses `queryTimestamp` at the fixed today.
- **Reflect instruction (sent with every reflect):**

  > You are a procurement risk advisor. Use only remembered facts. Cite dates. Point out repeat patterns, seasonal behaviour and broken promises. If evidence is thin, say so. Answer in under 120 words.

  The bank is also created (best-effort) with this as its `reflectMission`.

---

## How Retain, Recall and Reflect are used

| Where | Retain | Recall | Reflect |
| --- | --- | --- | --- |
| **Seeding** (`POST /api/seed`) | Retains 7 supplier-profile memories + 28 event memories in one synchronous batch, tagged `supplier:<id>`, with stable document IDs | — | — |
| **Memory Check** (`/`) | Retains the pre-order check sentence (`check-<id>`) before asking | Recalls this supplier's late deliveries, quality rejections, price rises, compliance expiry, delays and promises | Asks what to remember before ordering; shows the summary and cited memories |
| **Ask VendorTrace** (`/ask`) | — | Recalls memories matching the question (scoped to the supplier by tag when one is named) | Answers the question with the procurement-risk instruction; "Memories used" shows what recall returned |
| **Supplier profile** (`/suppliers/[id]`) | — | — | Reflects a summary of patterns, seasonal behaviour and promises for that supplier |
| **Log to Memory** (modal) | Retains one exact sentence per logged event type immediately, then shows the stored sentence and the code-computed score change | — | — |

In Memory Check, the newly retained pre-order check itself is filtered out of the displayed memories so it does not masquerade as evidence.

### API routes

All routes are `POST`, return `Cache-Control: no-store`, validate input, and return `{ ok: false, offline: boolean, error }` on failure (`400` for validation, `503` with `offline: true` when Hindsight is unconfigured or unreachable).

| Route | Body | Success response |
| --- | --- | --- |
| `/api/seed` | `{ bankId? }` | `{ ok: true, bankId, count }` |
| `/api/retain` | `{ bankId?, items: [{ text, supplierId, date, documentId?, context?, metadata? }] }` | `{ ok: true, bankId, stored: [{ documentId, text }] }` |
| `/api/recall` | `{ bankId?, query, supplierId? }` | `{ ok: true, results: MemoryFact[] }` |
| `/api/reflect` | `{ bankId?, query, supplierId?, context? }` | `{ ok: true, text, basedOn: MemoryFact[] }` |

`/api/retain` rejects future dates (relative to 2026-12-17), empty text, invalid supplier IDs and batches over 20 items. `/api/seed` allows up to 180 seconds for the initial batch.

---

## Offline memory fallback

When Hindsight is not configured or cannot be reached, the app never pretends Hindsight answered:

- An amber **Offline memory** badge, banner and "Retry connection" button appear.
- Memory Check marks Retain / Recall / Reflect as offline and renders **"What local memory remembers"** plus a templated summary from local events. Labels say *Offline memory* / *Templated summary · not Hindsight output*.
- Ask VendorTrace answers with local keyword/supplier search and labelled **"Offline templated answer"** cards ("Matched from local events · Hindsight not called"). It still lists **Memories used** and says when nothing relevant is remembered.
- Supplier profiles show **"What local memory knows"** instead of "What Hindsight knows".
- Log to Memory saves to `localStorage` only and shows *"Offline memory — saved on this device"* instead of *"Hindsight remembered this"*.
- Events logged while offline are persisted in the browser. When a later seed or **Retry connection** succeeds, those local-only events are retained into the active bank so recall sees them.
- Nothing about offline results is ever labelled as Hindsight output.

The offline logic lives in `lib/localMemory.ts`; the Markdown-ish formatting is rendered by `components/RichText.tsx`.

---

## Risk scoring (computed in code)

Today is fixed at **17 Dec 2026** for the demo. Each event contributes base points, weighted by age:

| Event | Base points |
| --- | --- |
| Late delivery, 1–14 days | +8 |
| Late delivery, 15+ days | +12 |
| Quality rejection | +12 |
| Price rise greater than 5% | +8 |
| Compliance issue | +20 |
| Communication delay | +4 |
| On-time delivery | −3 |
| Promise / general note | 0 (stays in memory) |

| Age of event | Weight |
| --- | --- |
| 0–90 days | Full (×1) |
| 91–180 days | Half (×0.5) |
| Older than 180 days | Zero — but the memory is kept, shown in the profile timeline and still available to Hindsight recall/reflect |

Total = sum of weighted points, clamped to **0–100**.

| Score | Band | Colour | Code verdict |
| --- | --- | --- | --- |
| 0–29 | Low | Green `#16A34A` | Proceed |
| 30–59 | Watch | Amber `#D97706` | Proceed with conditions |
| 60–100 | High | Red `#DC2626` | Avoid |

Band names are always shown as words alongside colours.

Conditions (for Watch) are generated in code from the active scoring drivers (`lib/advice.ts`). For High, the code verdict is **Avoid** and still lists safeguards plus an alternative supplier: the lowest-scoring supplier in the same category, or — if none exists — the lowest-scoring supplier overall with an explicit "no other supplier in this category on file" note. Starting scores from the seed data:

| Supplier | Score | Band |
| --- | --- | --- |
| Sri Lakshmi Steel Traders (`s1`) | 36 | Watch |
| Deccan Polymers (`s2`) | 60 | High |
| Coastal Chem Industries (`s3`) | 32 | Watch |
| Godavari Agro Supplies (`s4`) | 0 | Low |
| Bharat Precision Components (`s5`) | 0 | Low |
| Nova Electricals (`s6`) | 16 | Low |
| Kakatiya Metals (`s7`) | 0 | Low |

---

## Demo walkthrough

1. **Memory Check** opens with Sri Lakshmi Steel Traders, *Steel rods*, ₹1,12,00,000, required by 10 Jan 2027. Click **Run Memory Check**.
   - Memory Off shows only the basic supplier record.
   - Memory On shows the dated memories and reflected reasoning.
   - Verdict: **Proceed with conditions** · **Watch** · score **36**, with the open promise from 21 Nov 2026 and the repeated October–November slips (the two older slips are outside the 180-day score window but still remembered).
2. **Log to Memory** → select Sri Lakshmi Steel Traders, tick **Late delivery** and **Quality rejection**, date 17 Dec 2026, 18 days late, PO-1187, ₹8,40,000, note "12% rods rejected". Save.
   - The confirmation shows the exact stored sentences and the score moving **36 → 60 (+24), Watch → High**.
3. **Re-run check** (stale-memory banner offers *Re-run check*). Now the reasoning flags the **broken promise** ("promised on-time dispatch from December") and the quality rejection. Verdict: **Avoid** · **High** · score **60**, alternative **Kakatiya Metals** (0, Low).
4. Refresh the page — the logged events persist and appear in recall/reflection again.
5. **Ask** → try the three suggested questions:
   - *Which suppliers usually slip in October and November?* (seasonal pattern across suppliers, including the old 2025 slips still remembered)
   - *What has Sri Lakshmi Steel promised us?* (cites 21 Nov 2026 and flags the broken promise)
   - *Who can replace Deccan Polymers?* (no other Packaging supplier on file; names the lowest-risk fallback supplier)
   - Ask about something not remembered — the answer explicitly says nothing relevant is remembered and lists 0 memories.
6. **Suppliers** → search by name, category or city → open a profile to see the reflect summary on top, the full memory timeline with points per event, and smaller score/contact cards underneath.
7. **Reset demo** (footer button, also available in the header on desktop) → new bank ID, fresh seed data, the old bank is left untouched.

With native Hindsight configured, every step calls the real API (seeding, Retain, Recall, Reflect). When Hindsight is unreachable, the same steps run through the clearly labelled offline fallback instead.

---

## Project structure

```
app/
  page.tsx                 Memory Check (hero, form, Retain→Recall→Reflect strip, result)
  ask/page.tsx             Ask VendorTrace (suggested questions, memories used, answers)
  suppliers/page.tsx       Searchable supplier list with scores
  suppliers/[id]/page.tsx  Supplier memory profile (reflect summary, timeline, score/contact)
  layout.tsx, globals.css  Inter font, theme tokens, providers
  icon.svg                 App icon
  api/seed|retain|recall|reflect/route.ts   Server route handlers
components/
  AppShell.tsx             Header, nav, status, offline/seeding banners, reset, footer, toasts
  LogMemoryModal.tsx       One-tap logging modal + confirmation with exact stored sentence & score change
  CheckResult.tsx          Memory On/Off comparison and decision panel
  MemoryStepStrip.tsx      Retain → Recall → Reflect step indicator
  MemoryFactList.tsx       Dated memory cards
  RiskBadge.tsx, RichText.tsx, EventTypeIcon.tsx, styles.ts
lib/
  hindsight.ts             Server-only Hindsight wrapper (retain/recall/reflect/seed)
  scoring.ts               Scoring rules, age weighting, bands, verdicts
  advice.ts                Conditions and alternative supplier logic
  memoryText.ts            Exact memory sentences, recall/reflect prompt builders, instruction
  localMemory.ts           Offline search, templated reflect/answers/check results
  seedData.ts              Seed cloning + Retain items with stable document IDs
  store.tsx                localStorage persistence, seeding lifecycle, reset, offline handling
  format.ts, types.ts, cn.ts
data/seed.json             7 fictional suppliers + 28 events (source of truth)
```

### Local persistence

The browser keeps `{ version, bankId, seededBankId, suppliers, events }` under `localStorage` key `vendortrace:v1:data`. On load, if `seededBankId !== bankId`, the app seeds `/api/seed`; when offline, `seededBankId` stays unset so the next reload or Retry retries seeding. The old "Memory Check" result is cleared on refresh and after a demo reset, while logged events survive refresh.

---

## Security & scope notes

- Hindsight credentials are read only in `lib/hindsight.ts` on the server. Do not prefix them with `NEXT_PUBLIC_`.
- `.env` / `.env*.local` are ignored by git; `.env.local` in this repository contains comments only.
- Client-side validation mirrors server-side checks (required fields, future dates rejected, note required for a promise/note).
- Demo "today" is fixed at 2026-12-17 everywhere (scoring, validation, recall timestamp, display) so results are reproducible.
- Out of scope by design: chart dashboards, adding suppliers, CSV export, dark mode, login, payments and integrations. All names, contacts and events are fictional.
