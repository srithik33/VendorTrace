"use client";

import { useEffect, useState } from "react";
import type { InvoiceInput, LineItem, Scenario } from "@/lib/types";
import { formatDate, formatINR } from "@/lib/format";
import { Brain, Clock, Loader, ShieldAlert, Sparkles, Zap } from "./icons";

interface ProcessingStateProps {
  invoice: InvoiceInput | null;
  scenario: Scenario | null;
  mode: "hindsight" | "stateless";
}

const HINDSIGHT_STAGES = [
  {
    title: "Recalling vendor memory",
    detail: "Hindsight recall · semantic, keyword and temporal search across this vendor's timeline",
  },
  {
    title: "Reflecting across the timeline",
    detail: "Hindsight reflect · contract terms, approval expiry, SLA credits, paid invoices and learned rules",
  },
  {
    title: "Executing contract math",
    detail: "Base rate · surcharge approval scope · credit direction · duplicate & add-on check",
  },
  {
    title: "Running agent tools",
    detail: "hold_invoice / approve_invoice → dispute email → 72h follow-up timer",
  },
];

const STATELESS_STAGES = [
  {
    title: "Bypassing vendor memory",
    detail: "No recall, no reflect — the model sees only this invoice",
  },
  {
    title: "Reading the invoice",
    detail: "Line items are arithmetically consistent",
  },
  {
    title: "Approving invoice",
    detail: "No history consulted → no red flags → cleared for payment",
  },
];

export default function ProcessingState({ invoice, scenario, mode }: ProcessingStateProps) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const started = performance.now();
    const timer = window.setInterval(() => {
      setElapsed(performance.now() - started);
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  const stages = mode === "hindsight" ? HINDSIGHT_STAGES : STATELESS_STAGES;
  const hindsight = mode === "hindsight";
  const items: LineItem[] =
    invoice?.line_items && Array.isArray(invoice.line_items)
      ? invoice.line_items
      : (scenario?.line_items ?? []);
  const amount = Number(invoice?.amount ?? scenario?.amount ?? 0);
  const invoiceId = invoice?.invoice_id || scenario?.invoice_id || "invoice";
  const vendor = invoice?.vendor || scenario?.vendor || "this vendor";
  const date = invoice?.invoice_date || scenario?.invoice_date || "2026-12-17";

  return (
    <div className="space-y-4">
      <section className="card relative overflow-hidden">
        <div className="absolute inset-x-0 top-0 h-1 overflow-hidden bg-stone-100">
          <div className="h-full w-1/3 animate-shimmer bg-gradient-to-r from-transparent via-brand-600 to-transparent" />
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-4 pt-5 sm:px-6">
          <div>
            <div className="eyebrow flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-500 opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-600" />
              </span>
              Agent at work
            </div>
            <h2 className="mt-1.5 font-display text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[30px]">
              Reviewing invoice{" "}
              <span className="font-mono text-[0.72em] font-semibold tracking-tight text-stone-700">
                #{invoiceId}
              </span>
            </h2>
            <p className="mt-1 text-[13px] text-stone-600">
              {vendor} · {formatDate(date)} ·{" "}
              <span className="font-mono text-[12.5px] font-semibold tnum text-ink">
                {formatINR(amount)}
              </span>
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span
              className={`chip ${
                hindsight
                  ? "border-brand-200 bg-brand-50 text-brand-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              {hindsight ? <Brain className="h-3.5 w-3.5" /> : <Zap className="h-3.5 w-3.5" />}
              {hindsight ? "Hindsight Memory" : "Stateless LLM"}
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-stone-500 tnum">
              <Loader className="h-3 w-3 text-brand-700" />
              {(elapsed / 1000).toFixed(1)}s
            </span>
          </div>
        </div>

        {/* Invoice preview */}
        <div className="mx-5 mb-4 overflow-hidden rounded-xl border border-stone-200 bg-stone-50/60 sm:mx-6">
          <div className="flex items-center justify-between border-b border-stone-200/80 px-3.5 py-2">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-stone-400">
              Invoice under review
            </span>
            <span className="font-mono text-[10.5px] text-stone-400">#{invoiceId}</span>
          </div>
          <ul className="divide-y divide-stone-200/60">
            {items.length === 0 ? (
              <li className="flex items-center justify-between px-3.5 py-2 text-[12.5px] text-stone-600">
                <span>Invoice total</span>
                <span className="font-mono tnum">{formatINR(amount)}</span>
              </li>
            ) : (
              items.map((item, index) => (
                <li
                  key={`${item.description}-${index}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2 text-[12.5px]"
                >
                  <span className="min-w-0 truncate text-stone-600">{item.description}</span>
                  <span
                    className={`shrink-0 font-mono tnum ${
                      Number(item.amount) < 0 ? "text-brand-700" : "text-stone-800"
                    }`}
                  >
                    {Number(item.amount) < 0 ? "−" : ""}
                    {formatINR(Math.abs(Number(item.amount)))}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>

        {/* Stages */}
        <div className="px-5 pb-5 sm:px-6">
          <div className="grid gap-2 sm:grid-cols-2">
            {stages.map((stage, index) => (
              <div
                key={stage.title}
                className="flex items-start gap-2.5 rounded-xl border border-stone-200/80 bg-white px-3.5 py-3"
                style={{ animation: "fade-up 500ms cubic-bezier(0.22, 1, 0.36, 1) both", animationDelay: `${index * 140}ms` }}
              >
                <span
                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-brand-200 bg-brand-50 text-brand-800"
                  style={{ animation: "pulse-soft 1.3s ease-in-out infinite", animationDelay: `${index * 140}ms` }}
                >
                  {hindsight && index === 0 ? (
                    <Brain className="h-3.5 w-3.5" />
                  ) : hindsight && index === 1 ? (
                    <Sparkles className="h-3.5 w-3.5" />
                  ) : hindsight && index === 2 ? (
                    <ShieldAlert className="h-3.5 w-3.5" />
                  ) : hindsight ? (
                    <Loader className="h-3.5 w-3.5" />
                  ) : (
                    <Zap className="h-3.5 w-3.5" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-ink">{stage.title}</div>
                  <div className="mt-0.5 text-[11.5px] leading-relaxed text-stone-500">
                    {stage.detail}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-stone-500">
            <Clock className="h-3.5 w-3.5" />
            {hindsight
              ? "Hindsight recall + reflect usually take 5–9 seconds on the live cloud bank. Verdict, evidence and tool calls will appear here."
              : "Stateless mode skips Hindsight entirely — watch how fast it approves without checking a single memory."}
          </p>
        </div>
      </section>
    </div>
  );
}
