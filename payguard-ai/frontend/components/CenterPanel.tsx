"use client";

import { useEffect, useState, type ReactNode } from "react";
import type {
  Finding,
  InvoiceInput,
  InvoiceResult,
  Scenario,
  ToolStep,
} from "@/lib/types";
import {
  categoryStyle,
  formatDate,
  formatINR,
  toneStyle,
} from "@/lib/format";
import EmailDraft from "./EmailDraft";
import ProcessingState from "./ProcessingState";
import ToolTimeline from "./ToolTimeline";
import type { MemoryMode } from "./TopBar";
import {
  AlertTriangle,
  Brain,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Gavel,
  Mail,
  Quote,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from "./icons";

export interface ExecutionState {
  invoice: InvoiceInput;
  scenario: Scenario | null;
  mode: MemoryMode;
}

interface CenterPanelProps {
  result: InvoiceResult | null;
  execution: ExecutionState | null;
  visibleSteps: number;
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
  emailApproved: boolean;
  emailHeld: boolean;
  onApproveEmail: () => void;
  onHoldEmail: () => void;
  onRerunHindsight: () => void;
  error: string | null;
  onRetry: () => void;
}

type WorkspaceTab = "overview" | "math" | "email" | "trace";

// ---------------------------------------------------------------------------
// Welcome state
// ---------------------------------------------------------------------------

const HOW_IT_WORKS = [
  {
    title: "Pick an invoice",
    detail:
      "Seven realistic AP cases across two vendors. A re-bills an expired surcharge and flips an ₹8,000 credit into an add-on. B duplicates a paid line. D over-bills the base rate. E–F are Nimbus Cloud renewals. G sneaks in unapproved fees.",
  },
  {
    title: "Watch recall → reflect → act",
    detail:
      "Hindsight recalls dated memories for that vendor only, reflects on what governs December, then the agent holds or approves and writes the email.",
  },
  {
    title: "Teach it a rule",
    detail:
      "Type an override in plain English. It is retained in memory, applied to that vendor's next run, and shows up in the evidence.",
  },
];

function WelcomeState() {
  return (
    <section className="card relative overflow-hidden p-6 sm:p-8">
      <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-brand-100/60 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-amber-100/50 blur-3xl" />
      <div className="relative">
        <div className="eyebrow">Apex Logistics + Nimbus Cloud · December 2026 payables</div>
        <h1 className="mt-2 max-w-2xl text-balance font-display text-[30px] font-semibold leading-[1.08] tracking-[-0.02em] text-ink sm:text-[38px]">
          Seven invoices. Two vendors. One memory bank.{" "}
          <span className="italic text-brand-700">Watch the difference.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-stone-600">
          VendorTrace is an autonomous accounts-payable agent. It remembers contracts, one-time
          exceptions, paid invoices and delivery credits with Hindsight — then holds bad invoices
          before payment and drafts the dispute email on its own.
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {HOW_IT_WORKS.map((step, index) => (
            <div
              key={step.title}
              className="rounded-xl border border-stone-200/80 bg-white/80 p-3.5 shadow-[0_1px_0_rgba(28,25,23,0.03)]"
            >
              <span className="font-mono text-[10.5px] font-semibold tracking-[0.1em] text-brand-700">
                0{index + 1}
              </span>
              <h3 className="mt-1 font-display text-[15.5px] font-semibold leading-snug text-ink">
                {step.title}
              </h3>
              <p className="mt-1 text-[12px] leading-relaxed text-stone-500">{step.detail}</p>
            </div>
          ))}
        </div>
        <p className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-stone-500">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-brand-700" />
            Tip:
          </span>
          run Scenario A under <span className="font-medium text-stone-700">Hindsight Memory</span> to see the
          held ₹38,000 dispute, then flip <span className="font-medium text-stone-700">Stateless LLM</span> to
          watch a model with no memory blindly approve it.
        </p>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Verdict hero
// ---------------------------------------------------------------------------

function VerdictHero({ result }: { result: InvoiceResult }) {
  const hold = result.decision === "hold";
  const stateless = result.mode === "stateless";
  const tone = stateless ? "amber" : hold ? "rose" : "emerald";
  const shell =
    tone === "amber"
      ? "border-amber-300/70 bg-gradient-to-br from-amber-50 via-white to-white"
      : tone === "rose"
        ? "border-rose-200 bg-gradient-to-br from-rose-50 via-white to-white"
        : "border-brand-200 bg-gradient-to-br from-brand-50 via-white to-white";
  const iconWrap =
    tone === "amber"
      ? "border-amber-200 bg-amber-100/70 text-amber-700"
      : tone === "rose"
        ? "border-rose-200 bg-rose-100/70 text-rose-700"
        : "border-brand-700 bg-brand-700 text-white shadow-[0_14px_28px_-14px_rgba(4,120,87,0.8)]";
  const titleColor =
    tone === "amber"
      ? "text-amber-900"
      : tone === "rose"
        ? "text-rose-900"
        : "text-brand-900";
  const confidence = Math.max(0, Math.min(100, Math.round(result.confidence || 0)));
  const barColor =
    tone === "amber" ? "bg-amber-500" : tone === "rose" ? "bg-rose-500" : "bg-brand-600";
  const counter = result.counterfactual;
  const termsLabel = result.payment_terms || "Net-30";
  const subtitle = stateless
    ? "Approved on arithmetic alone — no contract, exception, paid-invoice or delivery history was consulted."
    : hold
      ? "Payment stopped before release. A dated vendor dispute is being raised against this invoice."
      : `Every line matches the contract and the account history. Cleared for payment on ${termsLabel} terms.`;

  const b = result.breakdown || {};
  const n = (key: string, fallback = 0): number => {
    const value = Number(b[key]);
    return Number.isFinite(value) ? value : fallback;
  };
  const invoiceAmount = Number(result.invoice.amount || 0);
  const expected = b.expected_inr !== undefined ? n("expected_inr") : Math.abs(invoiceAmount - n("variance_inr", result.variance_inr));
  const variance = Number(result.variance_inr || 0);
  const blindExposure = Number(counter?.variance_inr ?? 0);
  const statelessBlind = stateless && counter?.decision === "hold";

  let headlineLabel: string;
  let headlineValue: string;
  let headlineNote: ReactNode;
  let headlineClass: string;
  if (stateless) {
    headlineLabel = statelessBlind ? "Approved blind" : "Approved with no checks";
    headlineValue = formatINR(blindExposure);
    headlineNote = statelessBlind
      ? "exposure cleared without consulting memory"
      : "no exposure — this invoice is genuinely clean";
    headlineClass = "text-amber-700";
  } else if (hold) {
    headlineLabel = "Saved this run";
    headlineValue = formatINR(result.saved_inr);
    headlineNote = (
      <>
        held pending a corrected invoice of{" "}
        <span className="font-medium tnum text-stone-700">{formatINR(expected)}</span>
      </>
    );
    headlineClass = "text-rose-700";
  } else {
    headlineLabel = "Cleared for payment";
    headlineValue = formatINR(invoiceAmount);
    headlineNote = (
      <>
        matches {result.contract_label ? result.contract_label : "history"} ·{" "}
        <span className="font-medium text-stone-700">₹0 variance</span>
      </>
    );
    headlineClass = "text-brand-800";
  }

  const cells: Array<{ label: string; short: string; value: string; className?: string }> = stateless
    ? [
        { label: "Invoice billed", short: "Billed", value: formatINR(invoiceAmount) },
        {
          label: "Hindsight variance",
          short: "Exposure",
          value: formatINR(blindExposure),
          className: blindExposure > 0 ? "text-amber-700" : "text-brand-700",
        },
        { label: "Memory consulted", short: "Memory", value: "None", className: "text-amber-700" },
      ]
    : [
        { label: "Invoice billed", short: "Billed", value: formatINR(invoiceAmount) },
        { label: "Contract payable", short: "Payable", value: formatINR(expected) },
        {
          label: hold ? "Over contract" : "Variance",
          short: hold ? "Over" : "Variance",
          value: Math.abs(variance) <= 1 ? "₹0" : formatINR(variance),
          className:
            Math.abs(variance) <= 1
              ? "text-brand-700"
              : hold
                ? "text-rose-700"
                : "text-stone-800",
        },
      ];

  const statusChip = stateless ? (
    <span className="chip border-amber-200 bg-white/80 text-amber-800">
      <AlertTriangle className="h-3 w-3" /> No memory consulted
    </span>
  ) : hold ? (
    result.email_draft?.dispatched ? (
      <span className="chip border-rose-200 bg-white/80 text-rose-800">
        <Send className="h-3 w-3" /> Dispute email dispatched
      </span>
    ) : result.email_draft ? (
      <span className="chip border-amber-200 bg-white/80 text-amber-800">
        <Clock className="h-3 w-3" /> Email awaiting approval
      </span>
    ) : null
  ) : (
    <span className="chip border-brand-200 bg-white/80 text-brand-800">
      <Check className="h-3 w-3" /> Straight-through approval
    </span>
  );

  return (
    <section className={`card relative overflow-hidden border ${shell}`}>
      <div className="relative p-5 sm:p-6">
        {/* Invoice identity + run metadata */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-stone-600">
            <span className="rounded-md border border-white/80 bg-white/80 px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-stone-800">
              #{result.invoice.invoice_id}
            </span>
            <span className="font-medium text-stone-700">{result.invoice.vendor}</span>
            <span className="text-stone-300">·</span>
            <span>{formatDate(result.invoice.invoice_date)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`chip ${
                stateless
                  ? "border-amber-200 bg-amber-50/80 text-amber-800"
                  : "border-brand-200 bg-brand-50/80 text-brand-800"
              }`}
            >
              {stateless ? <Zap className="h-3 w-3" /> : <Brain className="h-3 w-3" />}
              {stateless ? "Stateless LLM" : "Hindsight Memory"}
            </span>
            <span
              className="chip border-stone-200/80 bg-white/80 text-stone-600"
              title={
                result.agent_mode === "groq"
                  ? "Groq planned the tool calls and wrote the narrative"
                  : "Deterministic policy engine executed the tools (no GROQ_API_KEY configured)"
              }
            >
              {result.agent_mode === "groq" ? (
                <Sparkles className="h-3 w-3 text-brand-700" />
              ) : (
                <ShieldCheck className="h-3 w-3 text-brand-700" />
              )}
              {result.agent_mode === "groq"
                ? `Groq · ${result.llm_model || "gpt-oss-120b"}`
                : "Policy engine"}
            </span>
            <span className="chip border-stone-200/80 bg-white/80 text-stone-500 tnum">
              {result.duration_ms >= 1000
                ? `${(result.duration_ms / 1000).toFixed(1)} s`
                : `${result.duration_ms} ms`}
            </span>
          </div>
        </div>

        {/* Verdict + headline number */}
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${iconWrap}`}
            >
              {stateless ? (
                <AlertTriangle className="h-6 w-6" />
              ) : hold ? (
                <ShieldAlert className="h-6 w-6" />
              ) : (
                <ShieldCheck className="h-6 w-6" />
              )}
            </div>
            <div className="min-w-0">
              <div className="eyebrow">Agent verdict</div>
              <h2
                className={`mt-0.5 animate-pop-in font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.02em] sm:text-[36px] ${titleColor}`}
              >
                {result.verdict_label}
              </h2>
              <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-stone-600">{subtitle}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="inline-flex items-center gap-2 text-[12px] text-stone-600">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-400">
                    Confidence
                  </span>
                  <span className="relative h-1.5 w-24 overflow-hidden rounded-full bg-stone-200/80">
                    <span
                      className={`absolute inset-y-0 left-0 rounded-full transition-all duration-700 ${barColor}`}
                      style={{ width: `${confidence}%` }}
                    />
                  </span>
                  <span className="font-mono text-[11.5px] font-semibold tnum text-stone-800">
                    {confidence}%
                  </span>
                </span>
                {statusChip}
              </div>
            </div>
          </div>

          <div className="shrink-0 rounded-2xl border border-white/80 bg-white/85 px-4 py-3 shadow-sm backdrop-blur sm:min-w-[190px] sm:text-right">
            <div className="eyebrow">{headlineLabel}</div>
            <div
              className={`mt-1 font-mono text-[28px] font-semibold leading-none tnum sm:text-[32px] ${headlineClass}`}
            >
              {headlineValue}
            </div>
            <div className="mt-1.5 text-[11.5px] leading-snug text-stone-500">{headlineNote}</div>
          </div>
        </div>

        {/* Key numbers */}
        <div className="mt-4 grid grid-cols-3 divide-x divide-stone-200/70 overflow-hidden rounded-xl border border-white/80 bg-white/70 backdrop-blur">
          {cells.map((cell) => (
            <div key={cell.label} className="min-w-0 px-3 py-2.5">
              <div className="truncate text-[9.5px] font-semibold uppercase tracking-[0.11em] text-stone-400 sm:tracking-[0.13em]">
                <span className="sm:hidden">{cell.short}</span>
                <span className="hidden sm:inline">{cell.label}</span>
              </div>
              <div
                className={`mt-0.5 truncate font-mono text-[13px] font-semibold leading-snug tnum ${
                  cell.className || "text-stone-800"
                }`}
              >
                {cell.value}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Reasoning + evidence
// ---------------------------------------------------------------------------

function ReasoningCard({
  result,
  selectedDate,
  onSelectDate,
}: {
  result: InvoiceResult;
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
}) {
  const stateless = result.mode === "stateless";
  const evidenceDates = result.evidence_dates || [];
  const cited = result.cited_memories || [];

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="icon-tile">
          <Quote className="h-4 w-4" />
        </span>
        <div>
          <div className="eyebrow">Why</div>
          <h2 className="font-display text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink">
            Why this verdict
          </h2>
        </div>
        <span
          className={`chip ml-auto ${
            stateless
              ? "border-amber-200 bg-amber-50 text-amber-800"
              : result.memory_provider === "hindsight"
                ? "border-brand-200 bg-brand-50 text-brand-800"
                : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
          title={
            stateless
              ? "Stateless mode bypassed the memory bank entirely"
              : result.memory_provider === "hindsight"
                ? "Memories recalled from the live Hindsight bank"
                : "Hindsight unavailable — memories recalled from the local fallback store"
          }
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              stateless
                ? "bg-amber-500"
                : result.memory_provider === "hindsight"
                  ? "bg-brand-600"
                  : "bg-amber-500"
            }`}
          />
          {stateless
            ? "Memory bypassed"
            : result.memory_provider === "hindsight"
              ? "Recalled from Hindsight"
              : "Recalled from fallback"}
        </span>
      </div>

      <p className="mt-3.5 font-display text-[16.5px] leading-[1.62] tracking-[-0.003em] text-stone-800 sm:text-[18px]">
        {result.reasoning}
      </p>

      {/* Evidence date pills */}
      <div className="mt-4 border-t border-dashed border-stone-200 pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-stone-400">
            <Calendar className="h-3.5 w-3.5" /> Evidence cited
            {evidenceDates.length > 0 && (
              <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold tnum text-stone-600">
                {evidenceDates.length}
              </span>
            )}
          </div>
          {evidenceDates.length > 0 && (
            <span className="text-[11px] text-stone-400">
              click a date to inspect the memory card →
            </span>
          )}
        </div>

        {evidenceDates.length > 0 ? (
          <div className="stagger mt-2.5 flex flex-wrap gap-1.5">
            {evidenceDates.map((date) => {
              const active = selectedDate === date;
              const memory = cited.find((item) => item.date === date);
              const style = memory ? categoryStyle(memory.category) : null;
              return (
                <button
                  key={date}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectDate(date)}
                  title={memory ? `${memory.title} — ${memory.source}` : date}
                  className={`group inline-flex items-center gap-2 rounded-full border px-2.5 py-1.5 text-[12px] font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 ${
                    active
                      ? "border-brand-700 bg-brand-700 text-white shadow-[0_8px_18px_-10px_rgba(4,120,87,0.7)]"
                      : "border-stone-200 bg-white text-stone-700 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-sm"
                  }`}
                >
                  {style && (
                    <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-white" : style.dot}`} />
                  )}
                  <span className="font-mono tnum">{date}</span>
                  {memory && style && (
                    <span
                      className={`text-[10.5px] font-normal ${
                        active ? "text-brand-100" : "text-stone-400"
                      }`}
                    >
                      {style.label}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-dashed border-amber-300/80 bg-amber-50/50 px-3 py-2.5 text-[12px] leading-relaxed text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span>
              <span className="font-medium">No memory cited.</span>{" "}
              {stateless
                ? "Stateless mode never consulted the memory bank — there is no contract, exception or delivery history behind this verdict."
                : "No matching vendor memories were recalled, so this verdict rests on invoice arithmetic alone."}
            </span>
          </div>
        )}
      </div>

      {/* Reflection */}
      {result.reflection && (
        <details className="group mt-3.5 rounded-xl border border-stone-200 bg-stone-50/60 px-3.5 py-2.5">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-[12px] font-medium text-stone-700 [&::-webkit-details-marker]:hidden">
            <Sparkles className="h-3.5 w-3.5 text-brand-700" />
            Hindsight reflection on this vendor
            <ChevronDown className="ml-auto h-3.5 w-3.5 text-stone-400 transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="scroll-slim mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap pr-1 text-[12.5px] leading-relaxed text-stone-600">
            {result.reflection}
          </div>
        </details>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Stateless counterfactual
// ---------------------------------------------------------------------------

function CounterfactualCard({
  result,
  onRerunHindsight,
}: {
  result: InvoiceResult;
  onRerunHindsight: () => void;
}) {
  const counter = result.counterfactual;
  if (!counter) return null;
  const blindSpot = counter.decision === "hold";
  return (
    <section className={`card overflow-hidden ${blindSpot ? "border-amber-300/80" : "border-brand-200"}`}>
      <div
        className={`flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between ${
          blindSpot
            ? "bg-gradient-to-r from-amber-50 via-white to-white"
            : "bg-gradient-to-r from-brand-50 via-white to-white"
        }`}
      >
        <div className="flex items-start gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
              blindSpot
                ? "border-amber-200 bg-amber-50 text-amber-700"
                : "border-brand-200 bg-brand-50 text-brand-700"
            }`}
          >
            {blindSpot ? <AlertTriangle className="h-5 w-5" /> : <Check className="h-5 w-5" />}
          </span>
          <div className="min-w-0">
            <div className={`eyebrow ${blindSpot ? "text-amber-800/80" : "text-brand-800/80"}`}>
              {blindSpot ? "What the LLM missed without memory" : "Hindsight memory agrees"}
            </div>
            <h3 className="mt-0.5 font-display text-[18px] font-semibold leading-snug tracking-[-0.01em] text-ink">
              {blindSpot ? (
                <>
                  With Hindsight: {counter.verdict_label} ·{" "}
                  <span className="font-mono text-[0.9em] font-semibold tnum text-amber-800">
                    {formatINR(counter.variance_inr)}
                  </span>{" "}
                  exposure
                </>
              ) : (
                <>With Hindsight: {counter.verdict_label} — clean invoice</>
              )}
            </h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-stone-600">{counter.summary}</p>
            {counter.findings.length > 0 && (
              <ul className="mt-2.5 space-y-1.5">
                {counter.findings.slice(0, 4).map((finding, index) => (
                  <li
                    key={`${finding}-${index}`}
                    className="flex items-start gap-2 text-[12px] leading-relaxed text-stone-700"
                  >
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                        blindSpot ? "bg-amber-500" : "bg-brand-600"
                      }`}
                    />
                    <span>{finding}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onRerunHindsight}
          className="btn-primary shrink-0 self-start sm:self-center"
        >
          <Brain className="h-4 w-4" />
          Re-run with Hindsight
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Findings
// ---------------------------------------------------------------------------

function FindingsCard({ findings }: { findings: Finding[] }) {
  const counts = findings.reduce<Record<string, number>>((acc, finding) => {
    acc[finding.tone] = (acc[finding.tone] || 0) + 1;
    return acc;
  }, {});
  const dangerCount = counts.danger || 0;
  const warningCount = counts.warning || 0;

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="icon-tile">
          <Gavel className="h-4 w-4" />
        </span>
        <div>
          <div className="eyebrow">Findings</div>
          <h2 className="font-display text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink">
            What the review found
          </h2>
        </div>
        <span className="ml-auto flex items-center gap-1.5">
          {dangerCount > 0 && (
            <span className="chip border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] text-rose-800">
              {dangerCount} issue{dangerCount > 1 ? "s" : ""}
            </span>
          )}
          {warningCount > 0 && (
            <span className="chip border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] text-amber-800">
              {warningCount} warning{warningCount > 1 ? "s" : ""}
            </span>
          )}
        </span>
      </div>

      <ul className="mt-3.5 space-y-2">
        {findings.length === 0 && (
          <li className="rounded-xl border border-dashed border-stone-200 px-3 py-4 text-center text-[12.5px] text-stone-500">
            No findings recorded.
          </li>
        )}
        {findings.map((finding, index) => {
          const tone = toneStyle(finding.tone);
          const amount = Number(finding.amount_inr || 0);
          return (
            <li
              key={`${finding.label}-${index}`}
              className="flex items-start gap-2.5 rounded-xl border border-stone-200/70 bg-stone-50/40 px-3 py-2.5 transition-colors hover:bg-stone-50"
            >
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${tone.dot}`} />
              <div className="min-w-0 flex-1">
                <p className={`text-[12.5px] font-medium leading-relaxed ${tone.text}`}>
                  {finding.label}
                </p>
                {finding.memory_id && (
                  <div className="mt-0.5 truncate font-mono text-[10px] text-stone-400">
                    {finding.memory_id}
                  </div>
                )}
              </div>
              {amount > 0 && (
                <span
                  className={`shrink-0 font-mono text-[12px] font-semibold tnum ${
                    finding.tone === "danger"
                      ? "text-rose-700"
                      : finding.tone === "success"
                        ? "text-brand-700"
                        : finding.tone === "warning"
                          ? "text-amber-700"
                          : "text-stone-500"
                  }`}
                >
                  {formatINR(amount)}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {result_note(findings)}
    </section>
  );
}

function result_note(findings: Finding[]): ReactNode {
  const hasInfo = findings.some((finding) => finding.tone === "info" && /learned/i.test(finding.label));
  if (!hasInfo) return null;
  return (
    <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-stone-500">
      <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-rose-500" />
      A human override learned during this session changed the outcome. Reset demo removes it and
      restores the original seed memories.
    </p>
  );
}

// ---------------------------------------------------------------------------
// Contract math
// ---------------------------------------------------------------------------

function ContractMathCard({ result }: { result: InvoiceResult }) {
  const stateless = result.mode === "stateless";
  const b = result.breakdown || {};
  const n = (key: string): number => {
    const value = Number(b[key]);
    return Number.isFinite(value) ? value : 0;
  };
  const isApex = /apex/i.test(result.invoice.vendor || "");
  const hasContract = Boolean(result.has_contract ?? result.contract_label);
  const contractLabel = result.contract_label || (isApex ? "MSA-2026-09" : "No contract");
  const baseLabel = result.base_label || (isApex ? "Base freight" : "Base charges");
  const slaLabel = result.sla_short || "SLA credit";
  const base = n("base_inr");
  const billedBase = b.billed_base_inr !== undefined ? n("billed_base_inr") : base;
  const surcharge = n("surcharge_inr");
  const allowed = n("allowed_surcharge_inr");
  const credit = n("sla_credit_inr");
  const creditLine = n("credit_line_inr");
  const creditCorrection = n("credit_correction_inr");
  const duplicate = n("duplicate_inr");
  const unapproved = n("unapproved_inr");
  const expected = n("expected_inr");
  const invoice = n("invoice_inr") || Number(result.invoice.amount || 0);
  const adjusted = b.adjusted_invoice_inr !== undefined ? n("adjusted_invoice_inr") : invoice;
  const variance = n("variance_inr");
  const hold = result.decision === "hold";

  const dupAllowed = Math.max(0, Math.round((expected - (base + allowed - credit)) * 100) / 100);
  const otherInv = Math.round(
    (adjusted - (billedBase + surcharge + creditLine + duplicate + unapproved - creditCorrection)) * 100,
  ) / 100;
  const slaSub = result.sla_date
    ? `agreed ${formatDate(result.sla_date)} · must reduce the invoice`
    : "agreed SLA breach · must reduce the invoice";

  type Row = {
    key: string;
    label: string;
    sub?: string;
    invoice: number | null;
    contract: number | null;
  };
  const rows: Row[] = [];
  rows.push({
    key: "base",
    label: baseLabel,
    sub: hasContract
      ? `${contractLabel} · monthly base rate`
      : "Sum of non-surcharge line items",
    invoice: billedBase,
    contract: base,
  });
  if (surcharge > 0 || allowed > 0) {
    rows.push({
      key: "surcharge",
      label: "Fuel surcharge",
      sub:
        allowed <= 0 && surcharge > 0
          ? hasContract
            ? "no valid approval for this billing month"
            : "not approved on file"
          : allowed < surcharge
            ? "only the approved portion is covered"
            : "covered by approval for this month",
      invoice: surcharge,
      contract: allowed,
    });
  }
  if (credit > 0 || Math.abs(creditLine) > 0 || creditCorrection > 0) {
    rows.push({
      key: "credit",
      label: `SLA credit · ${slaLabel}`,
      sub:
        credit > 0
          ? slaSub
          : creditLine < 0
            ? "already deducted on the invoice"
            : undefined,
      invoice: creditLine,
      contract: -credit,
    });
  }
  if (duplicate > 0 || dupAllowed > 0) {
    rows.push({
      key: "dup",
      label: result.duplicate_label || "Duplicate charge",
      sub:
        dupAllowed > 0
          ? "allowed by learned override"
          : result.duplicate_ref
            ? `already paid in #${result.duplicate_ref}`
            : undefined,
      invoice: duplicate,
      contract: dupAllowed,
    });
  }
  if (unapproved > 0) {
    rows.push({
      key: "unapproved",
      label: "Unapproved add-ons",
      sub: hasContract ? `charges outside ${contractLabel}` : undefined,
      invoice: unapproved,
      contract: 0,
    });
  }
  if (creditCorrection > 0) {
    rows.push({
      key: "correction",
      label: "Credit-direction correction",
      sub: "learned override applied to the SLA line",
      invoice: -creditCorrection,
      contract: null,
    });
  }
  if (Math.abs(otherInv) > 1) {
    rows.push({
      key: "other",
      label: "Other / total adjustment",
      sub: Math.abs(n("arithmetic_gap_inr")) > 1 ? "invoice total differs from its line items" : undefined,
      invoice: otherInv,
      contract: 0,
    });
  }

  const cellClass = (value: number | null): string => {
    if (value === null) return "text-stone-300";
    if (value < 0) return "text-brand-700";
    if (value === 0) return "text-stone-400";
    return "text-stone-800";
  };

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="icon-tile">
          <Scale className="h-4 w-4" />
        </span>
        <div>
          <div className="eyebrow">Contract math</div>
          <h2 className="font-display text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink">
            Billed vs entitled
          </h2>
        </div>
        <span className="chip ml-auto border-stone-200 bg-stone-50 font-mono text-[10px] text-stone-500">
          {hasContract ? contractLabel : "No contract"}
        </span>
      </div>

      {stateless ? (
        <div className="mt-3.5 flex flex-col items-start justify-center rounded-xl border border-dashed border-amber-300/80 bg-amber-50/40 px-4 py-6">
          <div className="flex items-center gap-2 text-[12.5px] font-semibold text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Contract math skipped
          </div>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-stone-600">
            Without memory there is no base rate, no surcharge approval scope, no SLA credit and no
            paid-invoice baseline. The invoice is checked only against itself:{" "}
            <span className="font-mono text-[12px] font-medium tnum text-stone-800">
              {formatINR(invoice)}
            </span>{" "}
            in, {formatINR(invoice)} out.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-3.5 overflow-x-auto rounded-xl border border-stone-200">
            <table className="w-full min-w-[420px] text-left text-[12.5px]">
              <thead className="bg-stone-50/80 text-[10px] uppercase tracking-[0.12em] text-stone-400">
                <tr>
                  <th className="px-3 py-2 font-semibold">Component</th>
                  <th className="px-3 py-2 text-right font-semibold">Invoice</th>
                  <th className="px-3 py-2 text-right font-semibold">Entitled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td className="px-3 py-2.5 align-top">
                      <div className="font-medium leading-snug text-stone-800">{row.label}</div>
                      {row.sub && (
                        <div className="mt-0.5 text-[11px] leading-snug text-stone-500">{row.sub}</div>
                      )}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2.5 text-right align-top font-mono tnum ${cellClass(
                        row.invoice,
                      )}`}
                    >
                      {row.invoice === null ? "—" : formatINR(row.invoice)}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2.5 text-right align-top font-mono tnum ${cellClass(
                        row.contract,
                      )}`}
                    >
                      {row.contract === null ? "—" : formatINR(row.contract)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-stone-200 bg-stone-50/70">
                  <td className="px-3 py-2.5 font-semibold text-stone-900">Total payable</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold tnum text-stone-900">
                    {formatINR(adjusted)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold tnum text-stone-900">
                    {formatINR(expected)}
                  </td>
                </tr>
                <tr className="border-t border-stone-100 bg-white">
                  <td className="px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-stone-500">
                    Variance
                  </td>
                  <td
                    colSpan={2}
                    className={`px-3 py-2 text-right font-mono text-[13px] font-semibold tnum ${
                      Math.abs(variance) <= 1
                        ? "text-brand-700"
                        : hold
                          ? "text-rose-700"
                          : variance > 0
                            ? "text-amber-700"
                            : "text-brand-700"
                    }`}
                  >
                    {Math.abs(variance) <= 1
                      ? "₹0 · matches contract"
                      : `${formatINR(variance)} ${variance > 0 ? "over contract" : "under contract"}`}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          {Math.abs(otherInv) > 1 && Math.abs(n("arithmetic_gap_inr")) <= 1 && (
            <p className="mt-2 text-[11px] leading-relaxed text-stone-500">
              “Other / total adjustment” reconciles line items outside the base, surcharge, credit,
              duplicate and unapproved-charge components.
            </p>
          )}
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Workspace tabs
// ---------------------------------------------------------------------------

const WORKSPACE_TABS: Array<{
  id: WorkspaceTab;
  label: string;
  short: string;
  icon: typeof Quote;
}> = [
  { id: "overview", label: "Overview", short: "Overview", icon: Quote },
  { id: "math", label: "Contract math", short: "Math", icon: Scale },
  { id: "email", label: "Dispute email", short: "Email", icon: Mail },
  { id: "trace", label: "Tool trace", short: "Tools", icon: Terminal },
];

// ---------------------------------------------------------------------------
// Center panel
// ---------------------------------------------------------------------------

export default function CenterPanel({
  result,
  execution,
  visibleSteps,
  selectedDate,
  onSelectDate,
  emailApproved,
  emailHeld,
  onApproveEmail,
  onHoldEmail,
  onRerunHindsight,
  error,
  onRetry,
}: CenterPanelProps) {
  const [tab, setTab] = useState<WorkspaceTab>("overview");

  const hasEmail = Boolean(result?.email_draft);
  const effectiveTab: WorkspaceTab = tab === "email" && !hasEmail ? "overview" : tab;

  useEffect(() => {
    if (tab === "email" && !hasEmail) setTab("overview");
  }, [tab, hasEmail]);

  if (execution) {
    return (
      <ProcessingState
        invoice={execution.invoice}
        scenario={execution.scenario}
        mode={execution.mode}
      />
    );
  }

  if (!result) {
    return (
      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] leading-relaxed text-rose-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div className="flex-1">
              <span className="font-semibold">That run didn’t complete.</span> {error}
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="btn-ghost shrink-0 border-rose-200 px-2.5 py-1 text-[12px] text-rose-800 hover:bg-white"
            >
              Retry
            </button>
          </div>
        )}
        <WelcomeState />
      </div>
    );
  }

  const steps: ToolStep[] = result.tool_execution_log || [];
  const blindSpot = result.mode === "stateless" && result.counterfactual?.decision === "hold";
  const emailPending = Boolean(
    result.email_draft && result.requires_approval && !emailApproved && !emailHeld,
  );
  const availableTabs = WORKSPACE_TABS.filter((item) => item.id !== "email" || hasEmail);
  const lineCount = result.invoice.line_items?.length ?? 0;

  const errorBanner = error ? (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] leading-relaxed text-rose-900"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
      <div className="flex-1">
        <span className="font-semibold">The last action didn’t complete.</span> {error}
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="btn-ghost shrink-0 border-rose-200 px-2.5 py-1 text-[12px] text-rose-800 hover:bg-white"
      >
        Retry
      </button>
    </div>
  ) : null;

  return (
    <div className="space-y-4">
      {errorBanner}

      <VerdictHero result={result} />

      {result.mode === "stateless" && (
        <CounterfactualCard result={result} onRerunHindsight={onRerunHindsight} />
      )}

      {blindSpot && result.counterfactual && (
        <section className="flex items-start gap-2.5 rounded-2xl border border-dashed border-amber-300/80 bg-amber-50/40 px-4 py-3 text-[12px] leading-relaxed text-stone-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            <span className="font-semibold text-stone-900">Why this happened:</span> the stateless
            run only saw{" "}
            {lineCount > 0
              ? `${lineCount} line item${lineCount === 1 ? "" : "s"} adding up to `
              : "an invoice for "}
            <span className="font-mono font-medium tnum">{formatINR(result.invoice.amount)}</span> —
            no contract, no exception history, no prior invoices. {result.counterfactual.summary}{" "}
            Flip the memory toggle or hit “Re-run with Hindsight”.
          </span>
        </section>
      )}

      {!result.email_draft && result.decision === "approve" && result.mode === "hindsight" && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-200/80 bg-gradient-to-r from-brand-50 via-white to-white px-5 py-3.5">
          <div className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand-200 bg-white text-brand-700">
              <Check className="h-4 w-4" />
            </span>
            <div>
              <div className="text-[13px] font-semibold text-ink">
                No dispute needed — payment released
              </div>
              <p className="mt-0.5 text-[12px] leading-relaxed text-stone-600">
                {formatINR(result.invoice.amount)} scheduled for payment on{" "}
                {result.payment_terms || "Net-30"} terms. Nothing was drafted or sent to the vendor.
              </p>
            </div>
          </div>
          <span className="chip shrink-0 border-brand-200 bg-brand-50 text-brand-800">
            <ShieldCheck className="h-3 w-3" /> Straight-through processing
          </span>
        </section>
      )}

      {/* Detail tabs */}
      <div
        role="tablist"
        aria-label="Verdict details"
        className="scroll-slim flex items-center gap-1 overflow-x-auto rounded-2xl border border-stone-200/80 bg-white p-1.5 shadow-card"
      >
        {availableTabs.map((item) => {
          const Icon = item.icon;
          const active = effectiveTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`inline-flex flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-[12.5px] font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 sm:flex-1 ${
                active
                  ? "bg-brand-700 text-white shadow-[0_10px_22px_-14px_rgba(4,120,87,0.8)]"
                  : "text-stone-600 hover:bg-stone-100 hover:text-ink"
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? "text-brand-100" : "text-stone-400"}`} />
              <span className="sm:hidden">{item.short}</span>
              <span className="hidden sm:inline">{item.label}</span>
              {item.id === "email" && emailPending && (
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    active ? "bg-amber-200" : "animate-pulse-soft bg-amber-500"
                  }`}
                  title="Email awaits your approval"
                />
              )}
              {item.id === "trace" && (
                <span
                  className={`rounded-full px-1.5 text-[10px] font-semibold leading-4 tnum ${
                    active ? "bg-white/20 text-white" : "bg-stone-100 text-stone-600"
                  }`}
                >
                  {steps.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      <div key={effectiveTab} role="tabpanel" className="animate-fade-up">
        {effectiveTab === "overview" && (
          <div className="space-y-4">
            <ReasoningCard result={result} selectedDate={selectedDate} onSelectDate={onSelectDate} />
            <FindingsCard findings={result.findings || []} />
          </div>
        )}
        {effectiveTab === "math" && <ContractMathCard result={result} />}
        {effectiveTab === "email" && result.email_draft && (
          <EmailDraft
            key={`${result.invoice.invoice_id}-${result.mode}-${result.email_draft.created_at || ""}`}
            email={result.email_draft}
            followup={result.followup}
            requiresApproval={Boolean(result.requires_approval)}
            approved={emailApproved}
            held={emailHeld}
            autoPilot={!result.requires_approval}
            onApprove={onApproveEmail}
            onHold={onHoldEmail}
          />
        )}
        {effectiveTab === "trace" && (
          <ToolTimeline steps={steps} visibleCount={visibleSteps} durationMs={result.duration_ms} />
        )}
      </div>
    </div>
  );
}
