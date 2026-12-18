"use client";

import { useState, type FormEvent } from "react";
import { RULE_CATEGORIES } from "@/lib/fallbacks";
import { Loader, Sparkles, Wand2 } from "./icons";

interface RuleLearnerProps {
  suggestions: string[];
  ruleCount: number;
  loading: boolean;
  disabled?: boolean;
  onSubmit: (ruleText: string, category: string) => Promise<boolean>;
}

const MAX_RULE_LENGTH = 600;

export default function RuleLearner({
  suggestions,
  ruleCount,
  loading,
  disabled,
  onSubmit,
}: RuleLearnerProps) {
  const [text, setText] = useState("");
  const [category, setCategory] = useState(RULE_CATEGORIES[0]);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed.length < 3) {
      setError("Describe the rule in a few words first.");
      return;
    }
    setError(null);
    const ok = await onSubmit(trimmed, category);
    if (ok) {
      setText("");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3" noValidate>
      <p className="text-[12px] leading-relaxed text-stone-600">
        Override the agent in plain English. VendorTrace retains the rule as a new Hindsight
        memory, applies it to the very next run and cites it like any other evidence.
      </p>

      <div>
        <label htmlFor="rule-text" className="sr-only">
          Rule text
        </label>
        <textarea
          id="rule-text"
          className="field min-h-[92px] resize-y text-[13px] leading-relaxed"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            if (error) setError(null);
          }}
          placeholder="e.g. Apply the ₹4,250 November uptime SLA credit for Nimbus Cloud Services in December 2026"
          maxLength={MAX_RULE_LENGTH}
          rows={3}
        />
        <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] text-stone-400">
          <span>Plain English · amounts, %, months & SLA / duplicate overrides are detected</span>
          <span className="shrink-0 tnum">
            {text.length}/{MAX_RULE_LENGTH}
          </span>
        </div>
      </div>

      {suggestions.length > 0 && (
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-400">
            <Sparkles className="h-3 w-3 text-brand-700" />
            Try a rule
          </div>
          <div className="flex flex-col gap-1.5">
            {suggestions.map((suggestion, index) => {
              const selected = text === suggestion;
              return (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    setText(suggestion);
                    setError(null);
                  }}
                  disabled={loading || disabled}
                  className={`group flex items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-[11.5px] leading-snug transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected
                      ? "border-brand-300 bg-brand-50/60 text-stone-900"
                      : "border-dashed border-stone-200 bg-stone-50/60 text-stone-600 hover:border-brand-300 hover:bg-brand-50/50 hover:text-stone-900"
                  }`}
                >
                  <span className="mt-px font-mono text-[10px] font-semibold text-stone-400 group-hover:text-brand-700">
                    0{index + 1}
                  </span>
                  <span>{suggestion}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor="rule-category" className="label">
            Category
          </label>
          <select
            id="rule-category"
            className="field py-1.5 text-[12.5px]"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {RULE_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={loading || disabled || text.trim().length < 3}
          className="btn-primary h-[38px] shrink-0 px-3.5 text-[13px]"
          title="Retain this rule in memory and re-run the active invoice"
        >
          {loading ? <Loader className="h-4 w-4" /> : <Wand2 className="h-4 w-4" />}
          {loading ? "Learning…" : "Teach rule"}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[12px] text-rose-800"
        >
          {error}
        </p>
      )}

      <div className="flex items-start justify-between gap-2 rounded-lg bg-stone-50 px-2.5 py-2 text-[11px] leading-relaxed text-stone-500">
        <span>
          Stored as source <span className="font-medium text-stone-700">“Human override”</span> ·
          cited like any memory and wiped by Reset demo.
        </span>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-stone-600 ring-1 ring-stone-200">
          {ruleCount} in memory
        </span>
      </div>
    </form>
  );
}
