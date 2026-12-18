"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CenterPanel, { type ExecutionState } from "@/components/CenterPanel";
import type { CustomInvoiceDraft } from "@/components/CustomInvoiceForm";
import LeftPanel, { type LeftTab } from "@/components/LeftPanel";
import MemoryBank from "@/components/MemoryBank";
import TopBar, { type AutonomyMode, type MemoryMode } from "@/components/TopBar";
import {
  AlertTriangle,
  Check,
  Info,
  Layers,
  Loader,
  Plus,
  RotateCcw,
  ShieldCheck,
  Wand2,
  X,
} from "@/components/icons";
import { api, ApiError } from "@/lib/api";
import { describeRule } from "@/lib/format";
import { FALLBACK_RULE_SUGGESTIONS, FALLBACK_SCENARIOS } from "@/lib/fallbacks";
import type {
  InvoiceInput,
  InvoiceResult,
  LlmInfo,
  MemoryEntry,
  MemoryInfo,
  Scenario,
} from "@/lib/types";

interface Toast {
  id: number;
  tone: "success" | "error" | "info";
  title: string;
  message?: string;
}

interface RunOptions {
  invoice: InvoiceInput;
  scenario: Scenario | null;
  key: string;
  mode: MemoryMode;
  autoPilot: boolean;
}

const WIDE_QUERY = "(min-width: 1360px)";

function invoiceFromScenario(scenario: Scenario, mode: MemoryMode, autoPilot: boolean): InvoiceInput {
  return {
    invoice_id: scenario.invoice_id,
    vendor: scenario.vendor,
    amount: scenario.amount,
    line_items: scenario.line_items,
    invoice_date: scenario.invoice_date,
    use_hindsight: mode === "hindsight",
    auto_pilot: autoPilot,
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

/** Tracks a CSS media query so the memory bank can switch between a persistent
 *  column (wide screens) and a slide-over drawer. */
function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, [query]);

  return matches;
}

export default function HomePage() {
  // Boot / global data
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [scenarios, setScenarios] = useState<Scenario[]>(FALLBACK_SCENARIOS);
  const [suggestions, setSuggestions] = useState<string[]>(FALLBACK_RULE_SUGGESTIONS);
  const [memories, setMemories] = useState<MemoryEntry[]>([]);
  const [memoryInfo, setMemoryInfo] = useState<MemoryInfo | null>(null);
  const [llmInfo, setLlmInfo] = useState<LlmInfo | null>(null);

  // Toggles
  const [mode, setMode] = useState<MemoryMode>("hindsight");
  const [autonomy, setAutonomy] = useState<AutonomyMode>("auto");
  const [leftTab, setLeftTab] = useState<LeftTab>("queue");

  // Active run
  const [result, setResult] = useState<InvoiceResult | null>(null);
  const [execution, setExecution] = useState<ExecutionState | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceInput | null>(null);
  const [activeScenario, setActiveScenario] = useState<Scenario | null>(null);
  const [resultsByScenario, setResultsByScenario] = useState<Record<string, InvoiceResult | null>>({});
  const [visibleSteps, setVisibleSteps] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [emailApproved, setEmailApproved] = useState(false);
  const [emailHeld, setEmailHeld] = useState(false);
  const [ruleLoading, setRuleLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Layout — memory bank as a drawer below 1360px, persistent column above
  const wide = useMediaQuery(WIDE_QUERY);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const railRef = useRef<HTMLDivElement | null>(null);

  // Toast
  const [toast, setToast] = useState<Toast | null>(null);

  const requestSeq = useRef(0);
  const toastSeq = useRef(0);
  const toastTimer = useRef<number | null>(null);
  const autoRan = useRef(false);

  const showToast = useCallback(
    (tone: Toast["tone"], title: string, message?: string) => {
      const id = ++toastSeq.current;
      setToast({ id, tone, title, message });
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => {
        setToast((current) => (current && current.id === id ? null : current));
      }, 7000);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  // Close the drawer whenever the layout becomes wide enough for the persistent column.
  useEffect(() => {
    if (wide) setMemoryOpen(false);
  }, [wide]);

  // Drawer niceties: Escape closes it and the page behind it does not scroll.
  useEffect(() => {
    if (wide || !memoryOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMemoryOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [wide, memoryOpen]);

  // ------------------------------------------------------------------
  // Boot: load the memory timeline + scenarios
  // ------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [timeline, scenarioPayload] = await Promise.all([api.timeline(), api.scenarios()]);
        if (cancelled) return;
        setMemories(timeline.memories || []);
        setMemoryInfo(timeline.memory || null);
        setLlmInfo(timeline.llm || null);
        if (scenarioPayload.scenarios?.length) setScenarios(scenarioPayload.scenarios);
        const nextSuggestions =
          scenarioPayload.rule_suggestions?.length
            ? scenarioPayload.rule_suggestions
            : timeline.rule_suggestions?.length
              ? timeline.rule_suggestions
              : FALLBACK_RULE_SUGGESTIONS;
        setSuggestions(nextSuggestions);
        setBootError(null);
      } catch (err) {
        if (cancelled) return;
        setBootError(errorMessage(err));
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // ------------------------------------------------------------------
  // Reveal tool calls one by one whenever a new verdict arrives
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!result) {
      setVisibleSteps(0);
      return;
    }
    const total = result.tool_execution_log?.length ?? 0;
    if (total === 0) {
      setVisibleSteps(0);
      return;
    }
    let shown = 1;
    setVisibleSteps(1);
    const timer = window.setInterval(() => {
      shown += 1;
      setVisibleSteps(Math.min(shown, total));
      if (shown >= total) window.clearInterval(timer);
    }, 340);
    return () => window.clearInterval(timer);
  }, [result]);

  // ------------------------------------------------------------------
  // Run an invoice through the agent
  // ------------------------------------------------------------------
  const runInvoice = useCallback(
    async ({ invoice, scenario, key, mode: runMode, autoPilot }: RunOptions) => {
      const seq = ++requestSeq.current;
      const payload: InvoiceInput = {
        ...invoice,
        use_hindsight: runMode === "hindsight",
        auto_pilot: autoPilot,
      };

      setError(null);
      setSelectedDate(null);
      setEmailApproved(false);
      setEmailHeld(false);
      setActiveInvoice(payload);
      setActiveScenario(scenario);
      setActiveKey(key);
      setExecution({ invoice: payload, scenario, mode: runMode });

      try {
        const response = await api.processInvoice(payload);
        if (seq !== requestSeq.current) return;

        setResult(response);
        setExecution(null);
        if (scenario) {
          setResultsByScenario((previous) => ({ ...previous, [scenario.id]: response }));
        }
        setMemoryInfo((previous) => {
          if (!previous) return previous;
          if (response.memory_provider === "fallback" && previous.provider !== "fallback") {
            return {
              ...previous,
              provider: "fallback",
              live: false,
              fallback_reason: previous.fallback_reason || "Hindsight was unavailable during the run",
            };
          }
          if (response.memory_provider === "hindsight" && previous.provider !== "hindsight") {
            return { ...previous, provider: "hindsight", live: true };
          }
          return previous;
        });

        if (response.mode === "stateless" && response.counterfactual?.decision === "hold") {
          showToast(
            "info",
            "Stateless run approved a bad invoice",
            `Without memory, ${response.invoice.invoice_id} cleared. ${response.counterfactual.summary}`,
          );
        }
      } catch (err) {
        if (seq !== requestSeq.current) return;
        const message = errorMessage(err);
        setExecution(null);
        setError(message);
        showToast("error", "Agent run failed", message);
      }
    },
    [showToast],
  );

  const runScenario = useCallback(
    (scenario: Scenario, overrides?: { mode?: MemoryMode; autoPilot?: boolean }) => {
      const runMode = overrides?.mode ?? mode;
      const autoPilot = overrides?.autoPilot ?? autonomy === "auto";
      if (runMode !== mode) setMode(runMode);
      if (autoPilot !== (autonomy === "auto")) setAutonomy(autoPilot ? "auto" : "review");
      setLeftTab("queue");
      void runInvoice({
        invoice: invoiceFromScenario(scenario, runMode, autoPilot),
        scenario,
        key: scenario.id,
        mode: runMode,
        autoPilot,
      });
    },
    [mode, autonomy, runInvoice],
  );

  // Auto-run Scenario A once the app has booted so the stage is never empty.
  useEffect(() => {
    if (booting || bootError || autoRan.current) return;
    const first = scenarios[0];
    if (!first) return;
    autoRan.current = true;
    runScenario(first);
  }, [booting, bootError, scenarios, runScenario]);

  // ------------------------------------------------------------------
  // Toggles re-run the active invoice so the contrast is immediate
  // ------------------------------------------------------------------
  const handleModeChange = useCallback(
    (next: MemoryMode) => {
      setMode(next);
      if (!activeInvoice) return;
      void runInvoice({
        invoice: activeInvoice,
        scenario: activeScenario,
        key: activeKey ?? "custom",
        mode: next,
        autoPilot: autonomy === "auto",
      });
    },
    [activeInvoice, activeScenario, activeKey, autonomy, runInvoice],
  );

  const handleAutonomyChange = useCallback(
    (next: AutonomyMode) => {
      setAutonomy(next);
      if (!activeInvoice) return;
      void runInvoice({
        invoice: activeInvoice,
        scenario: activeScenario,
        key: activeKey ?? "custom",
        mode,
        autoPilot: next === "auto",
      });
    },
    [activeInvoice, activeScenario, activeKey, mode, runInvoice],
  );

  const handleRunScenario = useCallback(
    (scenario: Scenario) => {
      if (execution || resetting) return;
      runScenario(scenario);
    },
    [execution, resetting, runScenario],
  );

  const handleRunCustom = useCallback(
    (draft: CustomInvoiceDraft) => {
      if (execution || resetting) return;
      const autoPilot = autonomy === "auto";
      setLeftTab("custom");
      void runInvoice({
        invoice: {
          ...draft,
          use_hindsight: mode === "hindsight",
          auto_pilot: autoPilot,
        },
        scenario: null,
        key: "custom",
        mode,
        autoPilot,
      });
    },
    [execution, resetting, autonomy, mode, runInvoice],
  );

  const handleRerunHindsight = useCallback(() => {
    setMode("hindsight");
    const autoPilot = autonomy === "auto";
    if (activeInvoice) {
      void runInvoice({
        invoice: activeInvoice,
        scenario: activeScenario,
        key: activeKey ?? "custom",
        mode: "hindsight",
        autoPilot,
      });
      return;
    }
    const first = scenarios[0];
    if (first) {
      runScenario(first, { mode: "hindsight", autoPilot });
    }
  }, [activeInvoice, activeScenario, activeKey, autonomy, scenarios, runInvoice, runScenario]);

  const handleRetry = useCallback(() => {
    if (!activeInvoice) {
      const first = scenarios[0];
      if (first) runScenario(first);
      return;
    }
    void runInvoice({
      invoice: activeInvoice,
      scenario: activeScenario,
      key: activeKey ?? "custom",
      mode,
      autoPilot: autonomy === "auto",
    });
  }, [activeInvoice, activeScenario, activeKey, autonomy, mode, scenarios, runInvoice, runScenario]);

  // ------------------------------------------------------------------
  // Live rule learning
  // ------------------------------------------------------------------
  const handleTeachRule = useCallback(
    async (ruleText: string, category: string): Promise<boolean> => {
      if (ruleLoading) return false;
      setRuleLoading(true);
      setError(null);
      try {
        const learned = await api.learnRule(ruleText, category);

        // Refresh the timeline (new rule + provider info).
        try {
          const timeline = await api.timeline();
          setMemories(timeline.memories || []);
          setMemoryInfo(timeline.memory || null);
          setLlmInfo(timeline.llm || null);
          if (timeline.rule_suggestions?.length) setSuggestions(timeline.rule_suggestions);
        } catch {
          // Timeline refresh is best-effort; the rule is already retained.
          setMemories((previous) => [...previous, learned.rule]);
        }

        const effectText = describeRule(learned.parsed);
        showToast(
          "success",
          "Rule retained in Hindsight",
          `${effectText} · timeline now holds ${learned.timeline_count} memories. Re-running the active invoice…`,
        );

        // Re-run the active invoice (or Scenario A) so the change is visible at once.
        let targetInvoice = activeInvoice;
        let targetScenario = activeScenario;
        let targetKey = activeKey ?? "custom";
        if (!targetInvoice) {
          const first = scenarios[0];
          if (first) {
            const autoPilot = autonomy === "auto";
            targetInvoice = invoiceFromScenario(first, mode, autoPilot);
            targetScenario = first;
            targetKey = first.id;
          }
        }
        if (targetInvoice) {
          await runInvoice({
            invoice: targetInvoice,
            scenario: targetScenario,
            key: targetKey,
            mode,
            autoPilot: autonomy === "auto",
          });
        }
        return true;
      } catch (err) {
        const message = errorMessage(err);
        setError(message);
        showToast("error", "Could not retain the rule", message);
        return false;
      } finally {
        setRuleLoading(false);
      }
    },
    [
      ruleLoading,
      activeInvoice,
      activeScenario,
      activeKey,
      autonomy,
      mode,
      scenarios,
      runInvoice,
      showToast,
    ],
  );

  // ------------------------------------------------------------------
  // Reset demo
  // ------------------------------------------------------------------
  const handleReset = useCallback(async () => {
    if (resetting) return;
    requestSeq.current += 1;
    setResetting(true);
    setError(null);
    try {
      const reset = await api.resetDemo();
      setMemories(reset.memories || []);
      setMemoryInfo(reset.memory || null);
      setResultsByScenario({});
      setResult(null);
      setExecution(null);
      setActiveInvoice(null);
      setActiveScenario(null);
      setActiveKey(null);
      setSelectedDate(null);
      setMemoryOpen(false);
      setEmailApproved(false);
      setEmailHeld(false);
      setLeftTab("queue");
      showToast(
        "success",
        "Demo reset",
        `${reset.count ?? 4} seed memories restored, learned rules cleared, bank re-seeded. Replaying Scenario A…`,
      );
      try {
        const timeline = await api.timeline();
        setMemories(timeline.memories || []);
        setMemoryInfo(timeline.memory || null);
        setLlmInfo(timeline.llm || null);
      } catch {
        // Best-effort refresh.
      }
      const first = scenarios[0];
      if (first) {
        runScenario(first);
      }
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      showToast("error", "Reset failed", message);
    } finally {
      setResetting(false);
    }
  }, [resetting, scenarios, runScenario, showToast]);

  // ------------------------------------------------------------------
  // Email approval (Approve Before Sending mode)
  // ------------------------------------------------------------------
  const handleApproveEmail = useCallback(() => {
    setEmailApproved(true);
    setEmailHeld(false);
    showToast(
      "success",
      "Dispute email approved",
      "Marked as dispatched with a 72h escalation timer (sending is simulated in this demo).",
    );
  }, [showToast]);

  const handleHoldEmail = useCallback(() => {
    setEmailHeld(true);
    showToast("info", "Kept as draft", "Nothing was sent to the vendor. The invoice stays on hold.");
  }, [showToast]);

  // ------------------------------------------------------------------
  // Memory bank spotlight
  // ------------------------------------------------------------------
  const handleSelectDate = useCallback(
    (date: string | null) => {
      if (date === null) {
        setSelectedDate(null);
        return;
      }
      if (selectedDate === date && (wide || memoryOpen)) {
        setSelectedDate(null);
        return;
      }
      setSelectedDate(date);
      if (!wide) setMemoryOpen(true);
    },
    [selectedDate, wide, memoryOpen],
  );

  const handleOpenRail = useCallback((tab: LeftTab) => {
    setLeftTab(tab);
    window.requestAnimationFrame(() => {
      railRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);

  // ------------------------------------------------------------------
  // Derived values
  // ------------------------------------------------------------------
  const busy = execution !== null || resetting;
  const runningKey = execution ? activeKey : null;
  const ruleCount = useMemo(
    () => memories.filter((memory) => memory.category === "rule").length,
    [memories],
  );
  const citedIds = useMemo(
    () => (result && result.mode === "hindsight" ? result.evidence_ids || [] : []),
    [result],
  );
  const defaultDate = "2026-12-17";

  // ------------------------------------------------------------------
  // Boot screens
  // ------------------------------------------------------------------
  if (booting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-6">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-700 text-white shadow-[0_18px_36px_-16px_rgba(4,120,87,0.8)]">
          <ShieldCheck className="h-7 w-7" />
        </div>
        <div className="mt-4 font-display text-[28px] font-semibold tracking-[-0.02em] text-ink">
          Vendor<span className="text-brand-700">Trace</span>
        </div>
        <div className="mt-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-stone-400">
          Accounts Payable · Vendor Disputes
        </div>
        <div className="mt-4 flex items-center gap-2 text-[12.5px] text-stone-500">
          <Loader className="h-4 w-4 text-brand-700" />
          Waking the memory bank…
        </div>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="card w-full max-w-lg p-7 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-700">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-[24px] font-semibold tracking-[-0.01em] text-ink">
            VendorTrace backend not reachable
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-stone-600">{bootError}</p>
          <pre className="mt-4 overflow-x-auto rounded-xl bg-stone-900 p-3.5 text-left font-mono text-[11.5px] leading-relaxed text-stone-100">
{`cd payguard-ai/backend
.venv\\Scripts\\python -m uvicorn main:app --port 8000

# then from payguard-ai/frontend
npm run dev -- -p 3001`}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-primary mt-5"
          >
            <RotateCcw className="h-4 w-4" />
            Retry connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <TopBar
        mode={mode}
        onModeChange={handleModeChange}
        autonomy={autonomy}
        onAutonomyChange={handleAutonomyChange}
        memoryInfo={memoryInfo}
        llmInfo={llmInfo}
        onReset={handleReset}
        resetting={resetting}
        busy={busy}
      />

      <main className="mx-auto max-w-[1520px] px-4 pb-12 pt-4 sm:px-6 lg:pt-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-5 min-[1360px]:grid-cols-[300px_minmax(0,1fr)_340px] min-[1500px]:grid-cols-[316px_minmax(0,1fr)_360px]">
          {/* Left — payables queue, custom invoice, rule learner */}
          <aside
            ref={railRef}
            className="scroll-slim order-2 min-w-0 scroll-mt-4 lg:order-1 lg:sticky lg:top-[108px] lg:max-h-[calc(100vh-124px)] lg:overflow-y-auto lg:scroll-mt-28 min-[1360px]:top-[68px] min-[1360px]:max-h-[calc(100vh-84px)]"
          >
            <LeftPanel
              scenarios={scenarios}
              tab={leftTab}
              onTabChange={setLeftTab}
              selectedKey={activeKey}
              runningKey={runningKey}
              busy={execution !== null}
              resultsByScenario={resultsByScenario}
              onRunScenario={handleRunScenario}
              onRunCustom={handleRunCustom}
              defaultDate={defaultDate}
              suggestions={suggestions}
              ruleCount={ruleCount}
              ruleLoading={ruleLoading}
              onTeachRule={handleTeachRule}
            />
          </aside>

          {/* Workspace — verdict, reasoning, evidence, math, email, tools */}
          <div className="order-1 min-w-0 lg:order-2">
            {/* Compact invoice switcher for small screens */}
            <div className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden">
              {scenarios.map((scenario) => {
                const active = activeKey === scenario.id;
                const running = runningKey === scenario.id;
                const scenarioResult = resultsByScenario[scenario.id] ?? null;
                let dotClass = "";
                if (scenarioResult) {
                  if (scenarioResult.mode === "stateless") dotClass = "bg-amber-400";
                  else if (scenarioResult.decision === "hold") dotClass = "bg-rose-400";
                  else dotClass = "bg-emerald-400";
                }
                return (
                  <button
                    key={scenario.id}
                    type="button"
                    onClick={() => handleRunScenario(scenario)}
                    disabled={busy || running}
                    aria-pressed={active}
                    title={`Run Scenario ${scenario.id} · #${scenario.invoice_id}`}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 disabled:cursor-not-allowed ${
                      active
                        ? "border-brand-700 bg-brand-700 text-white shadow-[0_8px_18px_-10px_rgba(4,120,87,0.8)]"
                        : "border-stone-200 bg-white text-stone-700"
                    } ${busy && !active ? "opacity-60" : ""}`}
                  >
                    {running ? (
                      <Loader className={`h-3.5 w-3.5 ${active ? "text-white" : "text-brand-700"}`} />
                    ) : (
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          active ? "text-brand-100" : "text-stone-400"
                        }`}
                      >
                        {scenario.id}
                      </span>
                    )}
                    <span className="font-mono text-[11.5px]">{scenario.invoice_id}</span>
                    {scenarioResult && !running && (
                      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
                    )}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => handleOpenRail("custom")}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-dashed border-stone-300 bg-white/70 px-3 py-1.5 text-[12px] font-medium text-stone-600 transition-colors hover:border-brand-300 hover:text-brand-800"
              >
                <Plus className="h-3.5 w-3.5" /> Custom
              </button>
              <button
                type="button"
                onClick={() => handleOpenRail("rule")}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-dashed border-stone-300 bg-white/70 px-3 py-1.5 text-[12px] font-medium text-stone-600 transition-colors hover:border-brand-300 hover:text-brand-800"
              >
                <Wand2 className="h-3.5 w-3.5" /> Teach rule
              </button>
            </div>

            {/* Workspace toolbar */}
            <div className="mb-2.5 flex min-h-[30px] items-center justify-between gap-2">
              <div className="hidden min-w-0 items-center gap-2 text-[12px] text-stone-500 lg:flex">
                <span className="eyebrow">
                  {activeScenario
                    ? `Scenario ${activeScenario.id}`
                    : activeInvoice
                      ? "Custom invoice"
                      : "Workspace"}
                </span>
                {activeInvoice && (
                  <>
                    <span className="text-stone-300">·</span>
                    <span className="truncate font-mono text-[12px] font-semibold text-stone-700">
                      #{activeInvoice.invoice_id}
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMemoryOpen(true)}
                className="ml-auto inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-[12px] font-medium text-stone-700 shadow-sm transition-colors hover:border-brand-300 hover:text-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/40 min-[1360px]:hidden"
              >
                <Layers className="h-3.5 w-3.5 text-brand-700" />
                Memory bank
                <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10.5px] font-semibold leading-none tnum text-stone-600">
                  {memories.length}
                </span>
                {citedIds.length > 0 && (
                  <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-brand-800 ring-1 ring-brand-200">
                    {citedIds.length} cited
                  </span>
                )}
              </button>
            </div>

            <CenterPanel
              key={activeKey ?? "workspace"}
              result={result}
              execution={execution}
              visibleSteps={visibleSteps}
              selectedDate={selectedDate}
              onSelectDate={handleSelectDate}
              emailApproved={emailApproved}
              emailHeld={emailHeld}
              onApproveEmail={handleApproveEmail}
              onHoldEmail={handleHoldEmail}
              onRerunHindsight={handleRerunHindsight}
              error={error}
              onRetry={handleRetry}
            />
          </div>

          {/* Right — chronological memory bank (persistent on wide screens) */}
          {wide && (
            <aside className="order-3 sticky top-[68px] h-[calc(100vh-84px)] min-w-0">
              <MemoryBank
                memories={memories}
                memoryInfo={memoryInfo}
                citedIds={citedIds}
                activeDate={selectedDate}
                hasResult={Boolean(result)}
                loading={execution !== null}
                onSelectDate={handleSelectDate}
              />
            </aside>
          )}
        </div>

        <footer className="mt-10 flex flex-col items-center gap-1 text-center text-[11px] leading-relaxed text-stone-400">
          <span>
            VendorTrace · autonomous accounts payable with Hindsight{" "}
            <span className="font-mono text-[10.5px]">recall → reflect → retain</span>
          </span>
          <span>
            Demo data is fictional · sending and escalation timers are simulated · built for
            HackwithHyderabad 4.0
          </span>
        </footer>
      </main>

      {/* Memory bank drawer (below 1360px) */}
      {!wide && memoryOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Memory bank"
        >
          <div
            className="absolute inset-0 animate-fade-in bg-ink/25 backdrop-blur-[2px]"
            onClick={() => setMemoryOpen(false)}
          />
          <div className="relative z-10 flex h-full w-[min(440px,100vw)] animate-drawer-in flex-col bg-cream/95 p-2.5 shadow-2xl backdrop-blur-xl sm:p-3">
            <MemoryBank
              memories={memories}
              memoryInfo={memoryInfo}
              citedIds={citedIds}
              activeDate={selectedDate}
              hasResult={Boolean(result)}
              loading={execution !== null}
              onSelectDate={handleSelectDate}
              onClose={() => setMemoryOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex justify-center px-4 sm:justify-end sm:px-6">
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex w-full max-w-md animate-toast-in items-start gap-3 rounded-2xl border border-stone-200 bg-white/95 px-4 py-3 shadow-lift backdrop-blur"
          >
            <span
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                toast.tone === "success"
                  ? "border-brand-200 bg-brand-50 text-brand-700"
                  : toast.tone === "error"
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-amber-200 bg-amber-50 text-amber-700"
              }`}
            >
              {toast.tone === "success" ? (
                <Check className="h-3.5 w-3.5" />
              ) : toast.tone === "error" ? (
                <AlertTriangle className="h-3.5 w-3.5" />
              ) : (
                <Info className="h-3.5 w-3.5" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold leading-snug text-ink">{toast.title}</div>
              {toast.message && (
                <p className="mt-0.5 text-[12px] leading-relaxed text-stone-600">{toast.message}</p>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
