"use client";

import type { InvoiceResult, Scenario } from "@/lib/types";
import { formatINR } from "@/lib/format";
import CustomInvoiceForm, { type CustomInvoiceDraft } from "./CustomInvoiceForm";
import RuleLearner from "./RuleLearner";
import ScenarioCard from "./ScenarioCard";
import { FileText, Layers, Plus, ShieldAlert, Wand2 } from "./icons";

export type LeftTab = "queue" | "custom" | "rule";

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

const TABS: Array<{ id: LeftTab; label: string; icon: typeof Layers }> = [
  { id: "queue", label: "Queue", icon: Layers },
  { id: "custom", label: "Custom", icon: Plus },
  { id: "rule", label: "Teach rule", icon: Wand2 },
];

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
    <section className="card overflow-hidden">
      {/* Header */}
      <div className="border-b border-stone-200/70 px-4 pb-3 pt-4">
        <div className="min-w-0">
          <div className="eyebrow">Apex + Nimbus · Dec 2026</div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <h2 className="truncate font-display text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">
              Payables queue
            </h2>
            <span
              className="chip shrink-0 border-rose-200 bg-rose-50 text-rose-800"
              title="Overcharges across the demo invoices that VendorTrace stops before payment"
            >
              <ShieldAlert className="h-3 w-3" />
              {formatINR(totalExposure)} at risk
            </span>
          </div>
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Invoice source"
          className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-stone-200/80 bg-stone-100/60 p-1"
        >
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={
                  item.id === "queue"
                    ? "One-click realistic AP demo invoices across two vendors"
                    : item.id === "custom"
                      ? "Run VendorTrace on your own invoice"
                      : "Teach VendorTrace a rule in plain English"
                }
                onClick={() => onTabChange(item.id)}
                className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-1.5 py-1.5 text-[12px] font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 ${
                  active
                    ? "bg-white text-ink shadow-sm ring-1 ring-stone-200/80"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? "text-brand-700" : "text-stone-400"}`} />
                {item.label}
                {item.id === "rule" && ruleCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-[10px] font-semibold leading-4 tnum ${
                      active ? "bg-rose-100 text-rose-800" : "bg-stone-200/80 text-stone-600"
                    }`}
                  >
                    {ruleCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      {tab === "queue" && (
        <div className="animate-fade-in space-y-2 p-2.5">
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
          <p className="px-1.5 pb-1 pt-1.5 text-center text-[11px] leading-relaxed text-stone-400">
            Pick an invoice — VendorTrace runs it immediately with the current toggles.
          </p>
        </div>
      )}

      {tab === "custom" && (
        <div className="animate-fade-in p-4">
          <div className="mb-3 flex items-center gap-2 text-[11.5px] leading-relaxed text-stone-500">
            <FileText className="h-3.5 w-3.5 shrink-0 text-stone-400" />
            Apex invoices are checked against MSA-2026-09; Nimbus Cloud against NIM-CLOUD-2026.
            Other vendors clear on arithmetic alone.
          </div>
          <CustomInvoiceForm
            onSubmit={onRunCustom}
            loading={runningKey === "custom"}
            disabled={busy && runningKey !== "custom"}
            defaultDate={defaultDate}
          />
        </div>
      )}

      {tab === "rule" && (
        <div className="animate-fade-in p-4">
          <RuleLearner
            suggestions={suggestions}
            ruleCount={ruleCount}
            loading={ruleLoading}
            disabled={busy}
            onSubmit={onTeachRule}
          />
        </div>
      )}
    </section>
  );
}
