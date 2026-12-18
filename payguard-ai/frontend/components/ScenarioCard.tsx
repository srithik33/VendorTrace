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
      title={`Run invoice #${scenario.invoice_id} through PayGuard`}
      className={`group relative w-full overflow-hidden rounded-2xl border bg-white p-3.5 pl-4 text-left transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 disabled:cursor-not-allowed ${
        active
          ? "border-brand-700/35 shadow-glow"
          : `${tone.ring} hover:-translate-y-0.5 hover:shadow-lift`
      } ${disabled && !running ? "opacity-60" : ""}`}
    >
      <span className={`absolute inset-y-3 left-0 w-1 rounded-r-full ${tone.bar}`} />

      <div className="flex items-center justify-between gap-2">
        <span className={`chip ${tone.badge}`}>
          Scenario {scenario.id}
          <span className="opacity-50">·</span>
          <span className="font-normal">{scenario.tag}</span>
        </span>
        {running ? (
          <Loader className="h-4 w-4 shrink-0 text-brand-700" />
        ) : (
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-all ${
              active
                ? "border-brand-700 bg-brand-700 text-white"
                : "border-stone-200 bg-white text-stone-400 group-hover:border-brand-300 group-hover:text-brand-700"
            }`}
          >
            {active && result ? <Check className="h-3 w-3" /> : <ArrowRight className="h-3 w-3" />}
          </span>
        )}
      </div>

      <h3 className="mt-2 font-display text-[17px] font-semibold leading-snug tracking-[-0.01em] text-ink">
        {scenario.label}
      </h3>
      <p className="mt-1 text-[12.5px] leading-relaxed text-stone-600">{scenario.blurb}</p>

      <div className="mt-3 flex items-end justify-between gap-2 border-t border-dashed border-stone-200 pt-2.5">
        <div>
          <div className="font-mono text-[15px] font-semibold tnum text-ink">
            {formatINR(scenario.amount)}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-500">
            Invoice #{scenario.invoice_id}
          </div>
        </div>
        <div className="text-right">
          <div className={`chip ${tone.badge}`}>{scenario.expected}</div>
          {scenario.exposure_inr > 0 ? (
            <div className="mt-1 text-[11px] text-stone-500">
              exposure{" "}
              <span className="font-medium tnum text-stone-700">
                {formatINR(scenario.exposure_inr)}
              </span>
            </div>
          ) : (
            <div className="mt-1 text-[11px] text-stone-500">no variance</div>
          )}
        </div>
      </div>

      {resultLine && (
        <div
          className={`mt-2.5 flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium animate-fade-in ${resultTone}`}
        >
          <Clock className="h-3 w-3 shrink-0" />
          <span>{resultLine}</span>
        </div>
      )}
    </button>
  );
}
