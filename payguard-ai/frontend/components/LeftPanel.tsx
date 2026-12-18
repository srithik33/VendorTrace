"use client";

import type { InvoiceResult, Scenario } from "@/lib/types";
import { formatINR } from "@/lib/format";
import CustomInvoiceForm, { type CustomInvoiceDraft } from "./CustomInvoiceForm";
import RuleLearner from "./RuleLearner";
import ScenarioCard from "./ScenarioCard";
import { FileText, Layers, Plus, ShieldAlert } from "./icons";

export type LeftTab = "queue" | "custom";

interface LeftPanelProps {
  scenarios: Scenario[];
  tab: LeftTab;
  onTabChange: (tab: LeftTab) => void;
  selectedKey: string | null;
  runningKey: string | null;
  busy: boolean;
  resultsByScenario: Record<string, InvoiceResult | null>;
  onRunScenario: (scenario: Scenario) => void;
  onRunCustom: (draft: CustomInvoiceDraft) => void;
  defaultDate: string;
  suggestions: string[];
  ruleCount: number;
  ruleLoading: boolean;
  onTeachRule: (text: string, category: string) => Promise<boolean>;
}

export default function LeftPanel({
  scenarios,
  tab,
  onTabChange,
  selectedKey,
  runningKey,
  busy,
  resultsByScenario,
  onRunScenario,
  onRunCustom,
  defaultDate,
  suggestions,
  ruleCount,
  ruleLoading,
  onTeachRule,
}: LeftPanelProps) {
  const totalExposure = scenarios.reduce(
    (total, scenario) => total + (Number(scenario.exposure_inr) || 0),
    0,
  );

  return (
    <div className="space-y-4">
      <section className="card overflow-hidden">
        {/* Header */}
        <div className="border-b border-stone-200/80 px-4 pb-3 pt-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-700">
                <FileText className="h-4 w-4" />
              </span>
              <div>
                <div className="eyebrow">Inbox · December 2026</div>
                <h2 className="font-display text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink">
                  Payables queue
                </h2>
              </div>
            </div>
            <span
              className="chip shrink-0 border-rose-200 bg-rose-50 text-rose-800"
              title="Overcharges across the demo invoices that PayGuard stops before payment"
            >
              <ShieldAlert className="h-3 w-3" />
              {formatINR(totalExposure)} at risk
            </span>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-stone-600">
            Apex Logistics Pvt. Ltd. · MSA-2026-09 · Net-30. Pick an invoice — PayGuard runs
            immediately with the current toggles.
          </p>

          {/* Tabs */}
          <div
            role="tablist"
            aria-label="Invoice source"
            className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-stone-200/80 bg-stone-100/70 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "queue"}
              onClick={() => onTabChange("queue")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 ${
                tab === "queue"
                  ? "bg-white text-ink shadow-sm ring-1 ring-stone-200/80"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              <Layers className={`h-3.5 w-3.5 ${tab === "queue" ? "text-brand-700" : "text-stone-400"}`} />
              One-click demos
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "custom"}
              onClick={() => onTabChange("custom")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 ${
                tab === "custom"
                  ? "bg-white text-ink shadow-sm ring-1 ring-stone-200/80"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              <Plus className={`h-3.5 w-3.5 ${tab === "custom" ? "text-brand-700" : "text-stone-400"}`} />
              Custom invoice
            </button>
          </div>
        </div>

        {/* Body */}
        {tab === "queue" ? (
          <div className="space-y-2.5 p-3">
            {scenarios.map((scenario) => (
              <ScenarioCard
                key={scenario.id}
                scenario={scenario}
                active={selectedKey === scenario.id}
                running={runningKey === scenario.id}
                disabled={busy}
                result={resultsByScenario[scenario.id] ?? null}
                onRun={() => onRunScenario(scenario)}
              />
            ))}
            <p className="px-1 pt-1 text-center text-[11px] leading-relaxed text-stone-400">
              Each card is a full agent run: recall → reflect → tools → verdict.
            </p>
          </div>
        ) : (
          <div className="p-4">
            <CustomInvoiceForm
              onSubmit={onRunCustom}
              loading={runningKey === "custom"}
              disabled={busy && runningKey !== "custom"}
              defaultDate={defaultDate}
            />
          </div>
        )}
      </section>

      <RuleLearner
        suggestions={suggestions}
        ruleCount={ruleCount}
        loading={ruleLoading}
        disabled={busy}
        onSubmit={onTeachRule}
      />
    </div>
  );
}
