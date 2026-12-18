"use client";

import type { InvoiceResult, Scenario } from "@/lib/types";
import { formatINR, scenarioTone } from "@/lib/format";
import { ArrowRight, Check, Clock, Loader } from "./icons";

interface ScenarioCardProps {
  scenario: Scenario;
  active: boolean;
  running: boolean;
  disabled?: boolean;
  result: InvoiceResult | null;
  onRun: () => void;
}

export default function ScenarioCard({
  scenario,
  active,
  running,
  disabled,
  result,
  onRun,
}: ScenarioCardProps) {
  const tone = scenarioTone(scenario.tone);

  let resultLine: string | null = null;
  let resultTone = "border-stone-200 bg-stone-50 text-stone-600";
  if (result) {
    if (result.mode === "stateless") {
      const missed = result.counterfactual?.variance_inr ?? 0;
      resultLine =
        missed > 0
          ? `Stateless run: approved — missed ${formatINR(missed)}`
          : "Stateless run: approved";
      resultTone = "border-amber-200 bg-amber-50 text-amber-800";
    } else if (result.decision === "hold") {
      resultLine = `Held · ${formatINR(result.saved_inr)} saved`;
      resultTone = "border-rose-200 bg-rose-50 text-rose-800";
    } else {
      resultLine = "Approved · matches contract";
      resultTone = "border-brand-200 bg-brand-50 text-brand-800";
    }
  }

  return (
    <button
      type="button"
      onClick={onRun}
      disabled={disabled || running}
      aria-pressed={active}
      title={`Run invoice #${scenario.invoice_id} through VendorTrace`}
      className={`group relative w-full rounded-xl border p-3 text-left transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 disabled:cursor-not-allowed ${
        active
          ? "border-brand-600/45 bg-brand-50/40 shadow-[0_10px_26px_-18px_rgba(4,120,87,0.55)]"
          : "border-stone-200/80 bg-white hover:-translate-y-0.5 hover:border-stone-300 hover:shadow-lift"
      } ${disabled && !running ? "opacity-60" : ""}`}
    >
      <div className="flex items-start gap-2.5">
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-[12.5px] font-semibold ${tone.badge}`}
        >
          {scenario.id}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate font-display text-[15.5px] font-semibold leading-tight tracking-[-0.01em] text-ink">
              {scenario.label}
            </h3>
            {running ? (
              <Loader className="h-4 w-4 shrink-0 text-brand-700" />
            ) : (
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-all duration-200 ${
                  active
                    ? "border-brand-700 bg-brand-700 text-white"
                    : "border-stone-200 bg-white text-stone-400 group-hover:border-brand-300 group-hover:text-brand-700"
                }`}
              >
                {active && result ? <Check className="h-3 w-3" /> : <ArrowRight className="h-3 w-3" />}
              </span>
            )}
          </div>
          <div className="mt-0.5 truncate text-[11px] font-medium text-stone-500">
            {scenario.tag}
          </div>
        </div>
      </div>

      <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-stone-600">
        {scenario.blurb}
      </p>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-dashed border-stone-200/80 pt-2">
        <span className="font-mono text-[13px] font-semibold tnum text-ink">
          {formatINR(scenario.amount)}
        </span>
        <span className={`chip px-2 py-0.5 text-[10px] ${tone.badge}`}>{scenario.expected}</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] text-stone-500">
        <span className="truncate font-mono" title={scenario.vendor}>
          #{scenario.invoice_id} · {scenario.vendor.replace(/\s+(Pvt\.?|Private|Limited|Ltd\.?)\b.*$/i, "")}
        </span>
        {scenario.exposure_inr > 0 ? (
          <span>
            exposure{" "}
            <span className="font-medium tnum text-stone-700">{formatINR(scenario.exposure_inr)}</span>
          </span>
        ) : (
          <span>no variance</span>
        )}
      </div>

      {resultLine && (
        <div
          className={`mt-2.5 flex animate-fade-in items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${resultTone}`}
        >
          <Clock className="h-3 w-3 shrink-0" />
          <span>{resultLine}</span>
        </div>
      )}
    </button>
  );
}
