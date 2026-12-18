"use client";

import type { ReactNode } from "react";
import type { LlmInfo, MemoryInfo } from "@/lib/types";
import { Brain, Clock, Loader, RotateCcw, ShieldCheck, Sparkles, Zap } from "./icons";

export type MemoryMode = "hindsight" | "stateless";
export type AutonomyMode = "auto" | "review";

interface SegmentedProps<T extends string> {
  value: T;
  options: Array<{ value: T; label: string; icon?: ReactNode; title?: string }>;
  onChange: (value: T) => void;
  ariaLabel: string;
}

function Segmented<T extends string>({ value, options, onChange, ariaLabel }: SegmentedProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex items-center gap-0.5 rounded-xl border border-stone-200/80 bg-stone-100/70 p-1"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            title={option.title}
            onClick={() => onChange(option.value)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 sm:px-3 ${
              active
                ? "bg-white text-ink shadow-sm ring-1 ring-stone-200/80"
                : "text-stone-500 hover:text-stone-800"
            }`}
          >
            <span className={active ? "text-brand-700" : "text-stone-400"}>{option.icon}</span>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

interface TopBarProps {
  mode: MemoryMode;
  onModeChange: (mode: MemoryMode) => void;
  autonomy: AutonomyMode;
  onAutonomyChange: (mode: AutonomyMode) => void;
  memoryInfo: MemoryInfo | null;
  llmInfo: LlmInfo | null;
  onReset: () => void;
  resetting: boolean;
  busy: boolean;
}

export default function TopBar({
  mode,
  onModeChange,
  autonomy,
  onAutonomyChange,
  memoryInfo,
  llmInfo,
  onReset,
  resetting,
  busy,
}: TopBarProps) {
  const memoryLive = Boolean(memoryInfo?.live);
  const provider = memoryInfo?.provider || "…";
  const llmAvailable = Boolean(llmInfo?.available);

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-cream/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 lg:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-brand-700 text-white shadow-[0_10px_22px_-10px_rgba(4,120,87,0.75)]">
            <ShieldCheck className="h-5 w-5" />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-cream bg-emerald-400" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-[22px] font-semibold tracking-[-0.01em] text-ink">
              PayGuard <span className="font-medium italic text-brand-700">AI</span>
            </div>
            <div className="hidden text-[10.5px] font-semibold uppercase tracking-[0.17em] text-stone-500 sm:block">
              Accounts Payable · Vendor Disputes
            </div>
          </div>
        </div>

        {/* Mode toggles */}
        <div className="order-3 flex w-full flex-wrap items-center gap-2 sm:order-none sm:w-auto sm:flex-1 sm:justify-center lg:gap-3">
          <div className="flex items-center gap-1.5">
            <span className="hidden text-[10.5px] font-semibold uppercase tracking-[0.14em] text-stone-400 xl:inline">
              Memory
            </span>
            <Segmented<MemoryMode>
              ariaLabel="Memory mode"
              value={mode}
              onChange={onModeChange}
              options={[
                {
                  value: "stateless",
                  label: "Stateless LLM",
                  icon: <Zap className="h-3.5 w-3.5" />,
                  title: "No vendor memory consulted — a plain LLM sees only the invoice",
                },
                {
                  value: "hindsight",
                  label: "Hindsight Memory",
                  icon: <Brain className="h-3.5 w-3.5" />,
                  title: "Recall → reflect over contract, exception, invoice and delivery memories",
                },
              ]}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="hidden text-[10.5px] font-semibold uppercase tracking-[0.14em] text-stone-400 xl:inline">
              Autonomy
            </span>
            <Segmented<AutonomyMode>
              ariaLabel="Autonomy mode"
              value={autonomy}
              onChange={onAutonomyChange}
              options={[
                {
                  value: "auto",
                  label: "Auto-Pilot",
                  icon: <Sparkles className="h-3.5 w-3.5" />,
                  title: "PayGuard holds the invoice, dispatches the dispute email and sets a 72h timer on its own",
                },
                {
                  value: "review",
                  label: "Approve Before Sending",
                  icon: <Clock className="h-3.5 w-3.5" />,
                  title: "PayGuard drafts the dispute email and waits for a human to approve sending",
                },
              ]}
            />
          </div>
        </div>

        {/* Live status + reset */}
        <div className="ml-auto flex items-center gap-2">
          <div className="hidden items-center gap-2 md:flex">
            <span
              title={
                memoryLive
                  ? `Connected to ${memoryInfo?.label || "Hindsight"} · bank ${memoryInfo?.bank_id || ""}`
                  : `Fallback store${memoryInfo?.fallback_reason ? ` · ${memoryInfo.fallback_reason}` : ""}`
              }
              className={`chip ${
                memoryLive
                  ? "border-brand-200 bg-brand-50 text-brand-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  memoryLive ? "animate-pulse-soft bg-brand-600" : "bg-amber-500"
                }`}
              />
              {memoryLive ? "Hindsight live" : provider === "…" ? "Connecting" : "Local fallback"}
            </span>
            <span
              title={
                llmAvailable
                  ? `Groq tool calling · ${llmInfo?.model} (fallback ${llmInfo?.fallback_model})`
                  : "GROQ_API_KEY not configured — deterministic policy engine narrates and executes tools"
              }
              className={`chip ${
                llmAvailable
                  ? "border-stone-200 bg-white text-stone-700"
                  : "border-stone-200 bg-white/80 text-stone-600"
              }`}
            >
              {llmAvailable ? (
                <Sparkles className="h-3 w-3 text-brand-700" />
              ) : (
                <ShieldCheck className="h-3 w-3 text-brand-700" />
              )}
              <span className="max-w-[150px] truncate">
                {llmAvailable ? `Groq · ${llmInfo?.model || "gpt-oss-120b"}` : "Policy engine"}
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={onReset}
            disabled={resetting || busy}
            title="Delete the bank, re-seed the 4 Apex Logistics memories and clear learned rules"
            className="btn-ghost px-2.5 py-2 sm:px-3"
          >
            {resetting ? (
              <Loader className="h-4 w-4 text-brand-700" />
            ) : (
              <RotateCcw className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">{resetting ? "Resetting…" : "Reset demo"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
