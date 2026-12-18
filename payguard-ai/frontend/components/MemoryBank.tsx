"use client";

import { useEffect, useMemo, useState } from "react";
import type { MemoryEntry, MemoryInfo } from "@/lib/types";
import { categoryStyle, formatDay } from "@/lib/format";
import { Brain, Database as DatabaseIcon, Filter, Layers, Quote, X } from "./icons";

interface MemoryBankProps {
  memories: MemoryEntry[];
  memoryInfo: MemoryInfo | null;
  citedIds: string[];
  activeDate: string | null;
  hasResult: boolean;
  loading: boolean;
  onSelectDate: (date: string | null) => void;
  onClose?: () => void;
}

const LEGEND = ["contract", "exception", "invoice", "delivery", "rule"];

export default function MemoryBank({
  memories,
  memoryInfo,
  citedIds,
  activeDate,
  hasResult,
  loading,
  onSelectDate,
  onClose,
}: MemoryBankProps) {
  const [onlyCited, setOnlyCited] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  const citedSet = useMemo(() => new Set(citedIds), [citedIds]);

  useEffect(() => {
    if (citedIds.length === 0) setOnlyCited(false);
  }, [citedIds.length]);

  // When a date pill in the verdict panel is clicked, highlight the matching
  // memory card and scroll it into view.
  useEffect(() => {
    if (!activeDate) {
      setActiveId(null);
      return;
    }
    const match = memories.find((memory) => memory.date === activeDate);
    if (!match) return;
    setActiveId(match.id);
    setOnlyCited(false);
    const timer = window.setTimeout(() => {
      const element = document.getElementById(`memory-card-${match.id}`);
      element?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [activeDate, memories]);

  const visible = useMemo(() => {
    const sorted = [...memories].sort((a, b) =>
      a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date),
    );
    return onlyCited ? sorted.filter((memory) => citedSet.has(memory.id)) : sorted;
  }, [memories, onlyCited, citedSet]);

  const live = Boolean(memoryInfo?.live);
  const providerLabel = live ? memoryInfo?.label || "Hindsight Cloud" : "local fallback store";

  return (
    <section className="card flex h-full min-h-0 flex-col overflow-hidden">
      {/* Header */}
      <div className="relative shrink-0 border-b border-stone-200/70 bg-gradient-to-br from-brand-50/70 via-white to-white px-4 pb-3 pt-4">
        {loading && (
          <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-brand-100">
            <div className="h-full w-1/3 animate-shimmer bg-gradient-to-r from-transparent via-brand-600 to-transparent" />
          </div>
        )}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-700 text-white shadow-[0_8px_18px_-10px_rgba(4,120,87,0.8)]">
              <Layers className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="eyebrow text-brand-800/70">Memory bank</div>
              <h2 className="truncate font-display text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink">
                Apex Logistics · timeline
              </h2>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span
              title={
                live
                  ? `Connected to ${memoryInfo?.label || "Hindsight"} · bank ${memoryInfo?.bank_id || ""}`
                  : memoryInfo?.fallback_reason || "No HINDSIGHT_API_KEY configured"
              }
              className={`chip ${
                live
                  ? "border-brand-200 bg-white text-brand-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  live ? "animate-pulse-soft bg-brand-600" : "bg-amber-500"
                }`}
              />
              {live ? "Live" : "Fallback"}
            </span>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close memory bank"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-500 transition-colors hover:bg-stone-50 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <p className="mt-2 text-[12px] leading-relaxed text-stone-600">
          {memories.length} memories in the{" "}
          <span className="font-medium text-stone-800">{providerLabel}</span>. Highlighted cards
          were cited in the current verdict.
        </p>

        {hasResult && citedIds.length > 0 && (
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setOnlyCited((value) => !value)}
              aria-pressed={onlyCited}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 ${
                onlyCited
                  ? "border-brand-700 bg-brand-700 text-white"
                  : "border-stone-200 bg-white text-stone-600 hover:border-brand-300 hover:text-brand-800"
              }`}
            >
              <Filter className="h-3 w-3" />
              {onlyCited ? "Showing cited only" : "Cited only"}
              <span
                className={`rounded-full px-1.5 text-[10px] leading-4 tnum ${
                  onlyCited ? "bg-white/20" : "bg-stone-100"
                }`}
              >
                {citedIds.length}
              </span>
            </button>
            <span className="text-[10.5px] text-stone-400">click a card to inspect</span>
          </div>
        )}
      </div>

      {/* Timeline */}
      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto px-2.5 py-3">
        {visible.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-dashed border-stone-300 text-stone-400">
              <DatabaseIcon className="h-4 w-4" />
            </div>
            <p className="mt-2 text-[13px] font-medium text-stone-700">
              {memories.length === 0 ? "Memory bank is empty" : "No cited memories"}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-stone-500">
              {memories.length === 0
                ? "Add a rule or reset the demo to re-seed the four Apex Logistics memories."
                : "Run with Hindsight Memory to see which memories back the verdict."}
            </p>
          </div>
        ) : (
          <div className="relative">
            <div className="absolute bottom-6 left-[26px] top-4 w-px bg-gradient-to-b from-stone-200 via-stone-200 to-transparent" />
            <div className="space-y-1.5">
              {visible.map((memory) => {
                const style = categoryStyle(memory.category);
                const cited = citedSet.has(memory.id);
                const active = activeId === memory.id;
                const date = formatDay(memory.date);
                return (
                  <article
                    key={memory.id}
                    id={`memory-card-${memory.id}`}
                    onClick={() => {
                      setActiveId(memory.id);
                      onSelectDate(activeDate === memory.date ? null : memory.date);
                    }}
                    title={`Click to highlight ${memory.date} as evidence`}
                    className={`group relative flex cursor-pointer gap-2.5 rounded-xl border p-2 transition-all duration-500 ${
                      active
                        ? "border-brand-400 bg-brand-50/70 shadow-glow ring-2 ring-brand-600/20"
                        : cited
                          ? "border-brand-200 bg-gradient-to-br from-brand-50/80 via-white to-white shadow-card"
                          : "border-transparent hover:border-stone-200 hover:bg-stone-50/70"
                    }`}
                  >
                    <div
                      className={`relative z-10 flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl border bg-white transition-colors ${
                        cited || active ? "border-brand-300" : "border-stone-200"
                      }`}
                    >
                      <span
                        className={`text-[15px] font-semibold leading-none tnum ${
                          cited || active ? "text-brand-800" : "text-ink"
                        }`}
                      >
                        {date.day}
                      </span>
                      <span className="mt-0.5 text-[8.5px] font-semibold uppercase tracking-[0.12em] text-stone-500">
                        {date.month} {date.year.slice(2)}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 py-0.5 pr-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`chip px-2 py-0.5 text-[10px] ${style.badge}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                          {style.label}
                        </span>
                        {cited && (
                          <span className="chip animate-pop-in border-brand-700 bg-brand-700 px-2 py-0.5 text-[10px] text-white">
                            <Quote className="h-2.5 w-2.5" />
                            Cited
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 font-display text-[14.5px] font-semibold leading-snug tracking-[-0.005em] text-ink">
                        {memory.title}
                      </h3>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-stone-600">
                        {memory.content}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-stone-400">
                        <span className="truncate">{memory.source}</span>
                        <span>·</span>
                        <span className="font-mono">{memory.id}</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-stone-200/70 bg-stone-50/50 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {LEGEND.map((category) => {
            const style = categoryStyle(category);
            return (
              <span key={category} className="inline-flex items-center gap-1.5 text-[10.5px] text-stone-500">
                <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                {style.label}
              </span>
            );
          })}
        </div>
        <span className="inline-flex items-center gap-1.5 text-[10.5px] text-stone-400">
          <Brain className="h-3 w-3 text-brand-700" />
          recall → reflect → learn
        </span>
      </div>
    </section>
  );
}
