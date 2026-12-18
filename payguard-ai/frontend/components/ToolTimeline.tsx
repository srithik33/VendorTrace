"use client";

import { useState, type ReactNode } from "react";
import type { ToolStep } from "@/lib/types";
import { formatTime } from "@/lib/format";
import {
  Brain,
  Check,
  ChevronDown,
  CircleDot,
  Clock,
  Loader,
  Mail,
  Scale,
  ShieldAlert,
  Sparkles,
  Terminal,
  Zap,
} from "./icons";

interface ToolTimelineProps {
  steps: ToolStep[];
  visibleCount: number;
  durationMs?: number;
}

function iconStyle(tool: string, status: string): string {
  if (status === "pending_approval") return "border-amber-300 bg-amber-50 text-amber-700";
  if (tool === "approve_invoice") return "border-brand-700 bg-brand-700 text-white";
  if (tool === "hold_invoice") return "border-rose-300 bg-rose-50 text-rose-700";
  if (tool.startsWith("memory.")) return "border-brand-200 bg-brand-50 text-brand-800";
  if (tool.startsWith("policy.")) return "border-sky-200 bg-sky-50 text-sky-800";
  if (tool === "groq.plan") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-stone-200 bg-white text-stone-600";
}

function toolIcon(tool: string, status: string): ReactNode {
  if (status === "pending_approval") return <Clock className="h-3.5 w-3.5" />;
  if (tool.startsWith("memory.recall")) return <Brain className="h-3.5 w-3.5" />;
  if (tool.startsWith("memory.reflect")) return <Sparkles className="h-3.5 w-3.5" />;
  if (tool.startsWith("memory.not_used")) return <Zap className="h-3.5 w-3.5" />;
  if (tool === "hold_invoice") return <ShieldAlert className="h-3.5 w-3.5" />;
  if (tool === "approve_invoice") return <Check className="h-3.5 w-3.5" />;
  if (tool === "draft_dispute_email") return <Mail className="h-3.5 w-3.5" />;
  if (tool === "schedule_followup_timer") return <Clock className="h-3.5 w-3.5" />;
  if (tool === "groq.plan") return <Sparkles className="h-3.5 w-3.5" />;
  if (tool.startsWith("policy.")) return <Scale className="h-3.5 w-3.5" />;
  return <CircleDot className="h-3.5 w-3.5" />;
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export default function ToolTimeline({ steps, visibleCount, durationMs }: ToolTimelineProps) {
  const [openArgs, setOpenArgs] = useState<number | null>(null);
  const total = steps.length;
  const shown = Math.min(visibleCount, total);
  const revealing = shown < total;
  const progress = total === 0 ? 0 : Math.round((shown / total) * 100);

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-700">
            <Terminal className="h-4 w-4" />
          </span>
          <div>
            <div className="eyebrow">Agent tool execution</div>
            <h2 className="font-display text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink">
              What PayGuard did
            </h2>
          </div>
        </div>
        {revealing ? (
          <span className="chip border-amber-200 bg-amber-50 text-amber-800">
            <Loader className="h-3 w-3" />
            Executing · {shown}/{total}
          </span>
        ) : (
          <span className="chip border-stone-200 bg-stone-50 text-stone-600">
            <Check className="h-3 w-3 text-brand-700" />
            {total} steps
            {durationMs ? (
              <>
                <span className="text-stone-300">·</span>
                <span className="tnum">{formatDuration(durationMs)}</span>
              </>
            ) : null}
          </span>
        )}
      </div>

      <div className="h-0.5 w-full bg-stone-100">
        <div
          className="h-full bg-gradient-to-r from-brand-600 to-brand-400 transition-all duration-500 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="px-4 py-4 sm:px-5">
        {total === 0 ? (
          <p className="py-4 text-center text-[12.5px] text-stone-500">
            No tool calls recorded for this run.
          </p>
        ) : (
          <ol className="relative">
            {steps.map((step, index) => {
              const visible = index < visibleCount;
              if (!visible) return null;
              const isLast = index === total - 1;
              const pending = step.status === "pending_approval";
              const hasArgs = Boolean(step.args && Object.keys(step.args).length > 0);
              const argsOpen = openArgs === index;
              return (
                <li key={`${step.tool}-${index}`} className="relative flex animate-step-in gap-3">
                  <div className="flex flex-col items-center">
                    <span
                      className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${iconStyle(
                        step.tool,
                        step.status,
                      )}`}
                    >
                      {toolIcon(step.tool, step.status)}
                      {pending && (
                        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-white bg-amber-500" />
                      )}
                    </span>
                    {!isLast && <span className="mt-1 w-px flex-1 bg-stone-200" />}
                  </div>

                  <div className={`min-w-0 flex-1 ${isLast ? "pb-0.5" : "pb-4"}`}>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="rounded-md border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-stone-600">
                        {step.tool}
                      </span>
                      <span className="text-[13px] font-medium leading-snug text-ink">
                        {step.label}
                      </span>
                      {pending && (
                        <span className="chip border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] text-amber-800">
                          awaiting approval
                        </span>
                      )}
                      <span className="ml-auto shrink-0 font-mono text-[10px] text-stone-400">
                        {formatTime(step.at)}
                      </span>
                    </div>

                    {step.detail && (
                      <p className="mt-1 text-[12px] leading-relaxed text-stone-500">
                        {step.detail}
                      </p>
                    )}

                    {hasArgs && (
                      <div className="mt-1.5">
                        <button
                          type="button"
                          onClick={() => setOpenArgs(argsOpen ? null : index)}
                          aria-expanded={argsOpen}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-800"
                        >
                          <ChevronDown
                            className={`h-3 w-3 transition-transform duration-200 ${
                              argsOpen ? "rotate-180" : ""
                            }`}
                          />
                          {argsOpen ? "Hide arguments" : "View arguments"}
                        </button>
                        {argsOpen && (
                          <pre className="scroll-slim mt-1.5 max-h-56 animate-fade-in overflow-auto rounded-lg bg-stone-900 p-3 font-mono text-[10.5px] leading-relaxed text-stone-100 shadow-inner">
                            {JSON.stringify(step.args, null, 2)}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
