"use client";

import { useState, type FormEvent } from "react";
import { RULE_CATEGORIES } from "@/lib/fallbacks";
import { BookOpen, Loader, Sparkles, Wand2 } from "./icons";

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
    <section className="card overflow-hidden">
      <div className="flex items-center gap-2.5 border-b border-stone-200/80 bg-gradient-to-r from-rose-50/70 via-white to-white px-4 py-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700">
          <BookOpen className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="eyebrow text-rose-700/80">Live learning</div>
          <h3 className="font-display text-[16px] font-semibold leading-tight text-ink">
            Teach PayGuard a rule
          </h3>
        </div>
        <span className="chip border-stone-200 bg-white text-stone-600">
          {ruleCount} {ruleCount === 1 ? "rule" : "rules"} learned
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5 p-4" noValidate>
        <p className="text-[12px] leading-relaxed text-stone-600">
          Override the agent in plain English. The rule is retained as a new Hindsight memory and
          applied to the very next invoice.
        </p>

        <div>
          <label htmlFor="rule-text" className="sr-only">
            Rule text
          </label>
          <textarea
            id="rule-text"
            className="field min-h-[74px] resize-y leading-relaxed"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. Approve 5% peak-season surcharge for Apex Logistics in December 2026"
            maxLength={MAX_RULE_LENGTH}
            rows={3}
          />
          <div className="mt-1 flex items-center justify-between text-[10.5px] text-stone-400">
            <span>Plain English · amounts, %, months and SLA / duplicate overrides are detected</span>
            <span className="tnum">
              {text.length}/{MAX_RULE_LENGTH}
            </span>
          </div>
        </div>

        {suggestions.length > 0 && (
          <div>
            <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-stone-400">
              Try a rule
            </div>
            <div className="flex flex-col gap-1.5">
              {suggestions.map((suggestion, index) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    setText(suggestion);
                    setError(null);
                  }}
                  disabled={loading || disabled}
                  className="group flex items-start gap-2 rounded-lg border border-dashed border-stone-200 bg-stone-50/60 px-2.5 py-1.5 text-left text-[11.5px] leading-snug text-stone-600 transition-all hover:border-brand-300 hover:bg-brand-50/50 hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span className="mt-0.5 font-mono text-[10px] font-semibold text-stone-400 group-hover:text-brand-700">
                    0{index + 1}
                  </span>
                  <span>{suggestion}</span>
                </button>
              ))}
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
            className="btn-primary shrink-0 px-3 py-2 text-[13px]"
            title="Retain this rule in memory and re-run the active invoice"
          >
            {loading ? <Loader className="h-4 w-4" /> : <Wand2 className="h-4 w-4" />}
            {loading ? "Learning…" : "Teach"}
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

        <div className="flex items-start gap-1.5 rounded-lg bg-stone-50 px-2.5 py-2 text-[11px] leading-relaxed text-stone-500">
          <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-brand-700" />
          <span>
            Stored with source <span className="font-medium text-stone-700">“Human override”</span>{" "}
            — rules are cited like any other memory and wiped by Reset demo.
          </span>
        </div>
      </form>
    </section>
  );
}
