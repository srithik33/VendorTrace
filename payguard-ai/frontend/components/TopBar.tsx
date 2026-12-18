"use client";

import type { ReactNode } from "react";
import type { LlmInfo, MemoryInfo } from "@/lib/types";
import { Brain, Clock, Loader, RotateCcw, ShieldCheck, Sparkles } from "./icons";

export type MemoryMode = "hindsight" | "stateless";
export type AutonomyMode = "auto" | "review";

interface SegmentedProps<T extends string> {
  value: T;
  options: Array<{ value: T; label: string; shortLabel?: string; icon?: ReactNode; title?: string }>;
  onChange: (value: T) => void;
  ariaLabel: string;
}

function Segmented<T extends string>({ value, options, onChange, ariaLabel }: SegmentedProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex items-center gap-0.5 rounded-full border border-stone-200/80 bg-stone-100/70 p-0.5"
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
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 sm:px-3 ${
              active
                ? "bg-white text-ink shadow-sm ring-1 ring-stone-200/80"
                : "text-stone-500 hover:text-stone-800"
            }`}
          >
            <span className={active ? "text-brand-700" : "text-stone-400"}>{option.icon}</span>
            {option.shortLabel ? (
              <>
                <span className="sm:hidden">{option.shortLabel}</span>
                <span className="hidden sm:inline">{option.label}</span>
              </>
            ) : (
              option.label
            )}
          </button>
        );
      })}
    </div>
  );
}

function MemorySwitch({ enabled, onChange }: { enabled: boolean; onChange: (enabled: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label="Hindsight memory"
      title={
        enabled
          ? "Hindsight memory is ON — recall and reflect over contract, exception, invoice and delivery memories. Click to turn off (Stateless LLM)."
          : "Hindsight memory is OFF — Stateless LLM sees only the invoice. Click to turn on."
      }
      onClick={() => onChange(!enabled)}
      className={`group inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-[12px] font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 sm:px-3 ${
        enabled
          ? "border-brand-200 bg-brand-50/80 text-brand-800 shadow-sm"
          : "border-stone-200/80 bg-stone-100/70 text-stone-600 hover:border-stone-300 hover:bg-white"
      }`}
    >
      <Brain className={`h-3.5 w-3.5 shrink-0 ${enabled ? "text-brand-700" : "text-stone-400"}`} />
      <span className="flex flex-col items-start leading-none">
        <span className="hidden sm:inline">Hindsight memory</span>
        <span className="sm:hidden">Hindsight</span>
        <span
          className={`mt-1 text-[9px] font-semibold uppercase tracking-[0.12em] ${
            enabled ? "text-brand-700/80" : "text-stone-400"
          }`}
        >
          {enabled ? "On" : "Off · Stateless"}
        </span>
      </span>
      <span
        aria-hidden="true"
        className={`relative ml-0.5 inline-flex h-[18px] w-8 shrink-0 items-center rounded-full transition-colors duration-200 ${
          enabled ? "bg-brand-700" : "bg-stone-300"
        }`}
      >
        <span
          className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow-sm transition-all duration-200 ${
            enabled ? "left-[16px]" : "left-[2px]"
          }`}
        />
      </span>
    </button>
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
    <header className="relative z-40 border-b border-stone-200/70 bg-cream/90 backdrop-blur-xl lg:sticky lg:top-0">
      <div className="mx-auto flex max-w-[1520px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6 min-[1360px]:flex-nowrap min-[1360px]:gap-x-5">
        {/* Brand */}
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-white shadow-[0_10px_20px_-10px_rgba(4,120,87,0.8)]">
            <ShieldCheck className="h-[18px] w-[18px]" />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-cream bg-emerald-400" />
          </div>
          <div className="leading-none">
            <div className="font-display text-[21px] font-semibold tracking-[-0.02em] text-ink">
              Vendor<span className="text-brand-700">Trace</span>
            </div>
            <div className="mt-1 hidden text-[9.5px] font-semibold uppercase tracking-[0.17em] text-stone-500 sm:block">
              Accounts Payable · Vendor Disputes
            </div>
          </div>
        </div>

        {/* Mode toggles */}
        <div className="order-last flex w-full flex-wrap items-center justify-center gap-x-2.5 gap-y-2 min-[1360px]:order-none min-[1360px]:w-auto min-[1360px]:flex-1 min-[1360px]:flex-nowrap min-[1360px]:gap-x-3">
          <MemorySwitch
            enabled={mode === "hindsight"}
            onChange={(enabled) => onModeChange(enabled ? "hindsight" : "stateless")}
          />
          <Segmented<AutonomyMode>
            ariaLabel="Autonomy mode"
            value={autonomy}
            onChange={onAutonomyChange}
            options={[
              {
                value: "auto",
                label: "Auto-Pilot",
                icon: <Sparkles className="h-3.5 w-3.5" />,
                title: "VendorTrace holds the invoice, dispatches the dispute email and sets a 72h timer on its own",
              },
              {
                value: "review",
                label: "Approve Before Sending",
                shortLabel: "Approve first",
                icon: <Clock className="h-3.5 w-3.5" />,
                title: "VendorTrace drafts the dispute email and waits for a human to approve sending",
              },
            ]}
          />
        </div>

        {/* Live status + reset */}
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <div className="hidden items-center gap-1.5 md:flex">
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
              className="chip border-stone-200 bg-white text-stone-600"
            >
              {llmAvailable ? (
                <Sparkles className="h-3 w-3 text-brand-700" />
              ) : (
                <ShieldCheck className="h-3 w-3 text-brand-700" />
              )}
              <span className="max-w-[140px] truncate">
                {llmAvailable ? `Groq · ${llmInfo?.model || "gpt-oss-120b"}` : "Policy engine"}
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={onReset}
            disabled={resetting || busy}
            title="Delete the bank, re-seed the vendor memories and clear learned rules"
            className="btn-ghost h-9 gap-1.5 rounded-full px-2.5 text-[12.5px] sm:px-3.5"
          >
            {resetting ? (
              <Loader className="h-3.5 w-3.5 text-brand-700" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{resetting ? "Resetting…" : "Reset demo"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
