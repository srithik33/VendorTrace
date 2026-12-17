'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BrainCircuit,
  CalendarDays,
  Database,
  IndianRupee,
  Lightbulb,
  ListChecks,
  Loader2,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import type {
  MemoryFact,
  RecallResponse,
  ReflectResponse,
  RetainResponse,
  SupplierEvent,
} from '@/lib/types';
import { computeScore } from '@/lib/scoring';
import { buildConditions, findAlternative } from '@/lib/advice';
import {
  buildCheckRecallQuery,
  buildCheckReflectPrompt,
  buildCheckRetainSentence,
} from '@/lib/memoryText';
import { localCheckResult } from '@/lib/localMemory';
import {
  clockTime,
  formatDate,
  formatINR,
  TODAY,
  TODAY_LABEL,
} from '@/lib/format';
import { MemoryStepStrip, type MemorySteps } from '@/components/MemoryStepStrip';
import {
  CheckResult,
  CheckResultSkeleton,
  type CheckOutcome,
} from '@/components/CheckResult';
import {
  btnPrimary,
  errorClass,
  helpClass,
  inputClass,
  labelClass,
} from '@/components/styles';
import { cx } from '@/lib/cn';

const DEFAULT_SUPPLIER_ID = 's1';
const DEFAULT_ITEM = 'Steel rods';
const DEFAULT_VALUE = '11200000';
const DEFAULT_REQUIRED_BY = '2027-01-10';

const IDLE_STEPS: MemorySteps = { retain: 'idle', recall: 'idle', reflect: 'idle' };

type CheckField = 'supplierId' | 'item' | 'orderValue' | 'requiredBy';
type CheckErrors = Partial<Record<CheckField, string>>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function validateCheck(input: {
  supplierId: string;
  item: string;
  orderValue: string;
  requiredBy: string;
  knownSupplierIds: Set<string>;
}): CheckErrors {
  const errors: CheckErrors = {};
  if (!input.supplierId) {
    errors.supplierId = 'Choose a supplier.';
  } else if (!input.knownSupplierIds.has(input.supplierId)) {
    errors.supplierId = 'Choose a supplier from the list.';
  }

  const item = input.item.trim();
  if (!item) {
    errors.item = 'Enter what you are ordering.';
  } else if (item.length > 100) {
    errors.item = 'Item description is too long (max 100 characters).';
  }

  if (!input.orderValue.trim()) {
    errors.orderValue = 'Enter the order value.';
  } else {
    const value = Number(input.orderValue);
    if (!Number.isFinite(value) || value <= 0) {
      errors.orderValue = 'Enter an order value greater than 0.';
    } else if (value > 1_000_000_000_000) {
      errors.orderValue = 'Order value looks too large.';
    }
  }

  if (!input.requiredBy) {
    errors.requiredBy = 'Choose the required-by date.';
  } else if (!isValidDate(input.requiredBy)) {
    errors.requiredBy = 'Enter a valid required-by date.';
  } else if (input.requiredBy < TODAY) {
    errors.requiredBy = `Required-by date must be today (${TODAY_LABEL}) or later.`;
  }

  return errors;
}

function isCheckFact(fact: MemoryFact, checkDocId: string, retainedSentence: string): boolean {
  if (checkDocId && fact.documentId === checkDocId) return true;
  if (fact.metadata?.kind === 'pre-order-check') return true;
  if (retainedSentence && fact.text.trim() === retainedSentence.trim()) return true;
  return false;
}

export default function MemoryCheckPage() {
  const {
    bankId,
    suppliers,
    events,
    getSupplier,
    memoryStatus,
    memoryError,
    memoryRequest,
    resetVersion,
    openLogModal,
  } = useStore();

  const [supplierId, setSupplierId] = useState(DEFAULT_SUPPLIER_ID);
  const [item, setItem] = useState(DEFAULT_ITEM);
  const [orderValue, setOrderValue] = useState(DEFAULT_VALUE);
  const [requiredBy, setRequiredBy] = useState(DEFAULT_REQUIRED_BY);
  const [errors, setErrors] = useState<CheckErrors>({});
  const [steps, setSteps] = useState<MemorySteps>(IDLE_STEPS);
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<CheckOutcome | null>(null);

  const runTokenRef = useRef(0);
  const lastResetRef = useRef(resetVersion);

  const knownSupplierIds = useMemo(
    () => new Set(suppliers.map((supplier) => supplier.id)),
    [suppliers],
  );

  useEffect(() => {
    if (lastResetRef.current === resetVersion) return;
    lastResetRef.current = resetVersion;
    runTokenRef.current += 1;
    setRunning(false);
    setOutcome(null);
    setSteps(IDLE_STEPS);
    setErrors({});
    setSupplierId(DEFAULT_SUPPLIER_ID);
    setItem(DEFAULT_ITEM);
    setOrderValue(DEFAULT_VALUE);
    setRequiredBy(DEFAULT_REQUIRED_BY);
  }, [resetVersion]);

  const seeding = memoryStatus === 'checking' || memoryStatus === 'seeding';
  const valueNumber = Number(orderValue);
  const valuePreview =
    orderValue.trim() && Number.isFinite(valueNumber) && valueNumber > 0
      ? formatINR(valueNumber)
      : null;

  const clearError = (field: CheckField) => {
    setErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  const runCheck = async () => {
    if (running) return;
    const validation = validateCheck({
      supplierId,
      item,
      orderValue,
      requiredBy,
      knownSupplierIds,
    });
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    const supplier = getSupplier(supplierId);
    if (!supplier) return;
    const cleanItem = item.trim();
    const value = Number(orderValue);
    const runToken = ++runTokenRef.current;

    const eventsAtCheck: SupplierEvent[] = events;
    const scoreResult = computeScore(eventsAtCheck, supplierId);
    const conditions = buildConditions(supplier, eventsAtCheck, scoreResult.band);
    const alternative = findAlternative(supplier, suppliers, eventsAtCheck);

    const base = {
      supplierId,
      item: cleanItem,
      orderValue: value,
      requiredBy,
      checkedAt: clockTime(new Date()),
      bankId,
      scoreResult,
      conditions,
      alternative,
      eventCountSnapshot: eventsAtCheck.length,
      resetVersion,
    };

    const finishOffline = (reason: string) => {
      if (runTokenRef.current !== runToken) return;
      const local = localCheckResult(supplier, eventsAtCheck);
      setSteps({ retain: 'offline', recall: 'offline', reflect: 'offline' });
      setRunning(false);
      setOutcome({
        ...base,
        source: 'offline',
        checkDocId: '',
        retainedSentence: null,
        memories: local.memories,
        reflectCited: [],
        learned: local.learned,
        offlineReason: reason,
      });
    };

    if (memoryStatus === 'offline') {
      finishOffline(memoryError ?? 'Hindsight is unreachable.');
      return;
    }
    if (memoryStatus !== 'online') return;

    setRunning(true);
    setOutcome(null);
    setSteps({ retain: 'active', recall: 'idle', reflect: 'idle' });

    const checkDocId = `check-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;
    const retainedSentence = buildCheckRetainSentence({
      supplier,
      item: cleanItem,
      orderValue: value,
      requiredBy,
    });

    // 1. Retain: store this pre-order check in the supplier's memory.
    const retainRes = await memoryRequest<RetainResponse>('/api/retain', {
      bankId,
      items: [
        {
          text: retainedSentence,
          supplierId,
          date: TODAY,
          documentId: checkDocId,
          context: 'pre-order check',
          metadata: {
            kind: 'pre-order-check',
            supplierId,
            item: cleanItem,
            orderValue: String(value),
            requiredBy,
          },
        },
      ],
    });
    if (runTokenRef.current !== runToken) return;
    if (!retainRes.ok) {
      finishOffline(retainRes.error);
      return;
    }
    await sleep(280);
    if (runTokenRef.current !== runToken) return;

    // 2. Recall: fetch dated evidence for this supplier.
    setSteps({ retain: 'done', recall: 'active', reflect: 'idle' });
    const recallRes = await memoryRequest<RecallResponse>('/api/recall', {
      bankId,
      query: buildCheckRecallQuery(supplier, cleanItem),
      supplierId,
    });
    if (runTokenRef.current !== runToken) return;
    if (!recallRes.ok) {
      finishOffline(recallRes.error);
      return;
    }
    await sleep(280);
    if (runTokenRef.current !== runToken) return;

    // 3. Reflect: reason over remembered facts with the risk-advisor instruction.
    setSteps({ retain: 'done', recall: 'done', reflect: 'active' });
    const reflectRes = await memoryRequest<ReflectResponse>('/api/reflect', {
      bankId,
      query: buildCheckReflectPrompt({
        supplier,
        item: cleanItem,
        orderValue: value,
        requiredBy,
      }),
      supplierId,
      context: 'Pre-order supplier check',
    });
    if (runTokenRef.current !== runToken) return;
    if (!reflectRes.ok) {
      finishOffline(reflectRes.error);
      return;
    }
    await sleep(220);
    if (runTokenRef.current !== runToken) return;

    const filterEvidence = (facts: MemoryFact[]) =>
      facts.filter((fact) => !isCheckFact(fact, checkDocId, retainedSentence));

    const cited = filterEvidence(reflectRes.data.basedOn ?? []);
    const recalled = filterEvidence(recallRes.data.results ?? []);
    const memories = recalled.length > 0 ? recalled : cited;
    const learnedText = (reflectRes.data.text ?? '').trim();

    setSteps({ retain: 'done', recall: 'done', reflect: 'done' });
    setRunning(false);
    setOutcome({
      ...base,
      source: 'hindsight',
      checkDocId,
      retainedSentence,
      memories,
      reflectCited: cited,
      learned:
        learnedText ||
        (memories.length > 0
          ? 'Hindsight returned no written reflection. See the recalled memories above for the evidence.'
          : 'Hindsight returned no reflection and recalled no memories. Evidence is thin.'),
      offlineReason: undefined,
    });
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runCheck();
  };

  const supplier = outcome ? getSupplier(outcome.supplierId) : undefined;

  const stripOffline =
    steps.retain === 'offline' ||
    outcome?.source === 'offline' ||
    (!outcome && !running && memoryStatus === 'offline');

  const stripCaption = running
    ? steps.retain === 'active'
      ? `Retain · storing this check in Hindsight bank ${bankId}…`
      : steps.recall === 'active'
        ? `Recall · fetching dated supplier memories from bank ${bankId}…`
        : `Reflect · reasoning over remembered facts in bank ${bankId}…`
    : outcome
      ? outcome.source === 'hindsight'
        ? `All three Hindsight calls completed on bank ${bankId} at ${outcome.checkedAt}: Retain stored the check, Recall fetched evidence, Reflect reasoned over it.`
        : 'Offline memory — Hindsight was not called. The result uses local events and templated answers, never labelled as Hindsight output.'
      : seeding
        ? `Seeding memory bank ${bankId} before checks can run.`
        : memoryStatus === 'offline'
          ? 'Offline memory — Hindsight is unreachable. Running a check uses local events and templates.'
          : 'Run a check to watch Retain → Recall → Reflect call Hindsight in order.';

  const skeletonLabel = seeding
    ? 'Preparing supplier memory…'
    : steps.retain === 'active'
      ? 'Retaining this check in Hindsight…'
      : steps.recall === 'active'
        ? 'Recalling supplier memories from Hindsight…'
        : steps.reflect === 'active'
          ? 'Reflecting on patterns, seasonal slips and promises…'
          : 'Checking supplier memory…';

  return (
    <div>
      {/* Hero */}
      <section className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-brand-soft px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-brand">
            <BrainCircuit className="h-3.5 w-3.5" aria-hidden />
            Memory Check
          </span>
          <h1 className="mt-4 text-3xl font-extrabold leading-[1.12] tracking-tight text-ink sm:text-4xl lg:text-[42px]">
            What should you remember before ordering?
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-600 sm:text-base">
            Check a supplier against everything VendorTrace remembers — late deliveries, quality
            rejections, price rises, compliance expiries and promises — before you raise the PO.
          </p>
        </div>
        <dl className="grid shrink-0 grid-cols-3 gap-2 sm:gap-3">
          <div className="rounded-card border border-slate-200/80 bg-white px-3.5 py-3 shadow-card">
            <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
              Suppliers
            </dt>
            <dd className="mt-1 text-xl font-extrabold tabular-nums text-ink">{suppliers.length}</dd>
          </div>
          <div className="rounded-card border border-slate-200/80 bg-white px-3.5 py-3 shadow-card">
            <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
              Events remembered
            </dt>
            <dd className="mt-1 text-xl font-extrabold tabular-nums text-ink">{events.length}</dd>
          </div>
          <div className="rounded-card border border-slate-200/80 bg-white px-3.5 py-3 shadow-card">
            <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
              Demo today
            </dt>
            <dd className="mt-1 text-[13px] font-extrabold leading-tight text-ink">
              17 Dec 2026
            </dd>
          </div>
        </dl>
      </section>

      {/* Check form */}
      <section className="mt-7 rounded-card border border-slate-200/80 bg-white p-5 shadow-card sm:p-6">
        <form onSubmit={handleSubmit} noValidate>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-ink">Run a pre-order check</h2>
              <p className="mt-0.5 text-sm text-slate-500">
                Tell VendorTrace what you are about to buy. It checks memory before you commit.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand">
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              Retain → Recall → Reflect
            </span>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="check-supplier" className={labelClass}>
                Supplier
              </label>
              <select
                id="check-supplier"
                value={supplierId}
                onChange={(event) => {
                  setSupplierId(event.target.value);
                  clearError('supplierId');
                }}
                className={inputClass}
                aria-invalid={Boolean(errors.supplierId)}
              >
                {suppliers.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name} · {option.category} · {option.city}
                  </option>
                ))}
              </select>
              {errors.supplierId ? <p className={errorClass}>{errors.supplierId}</p> : null}
            </div>

            <div>
              <label htmlFor="check-item" className={labelClass}>
                Item
              </label>
              <input
                id="check-item"
                type="text"
                value={item}
                onChange={(event) => {
                  setItem(event.target.value);
                  clearError('item');
                }}
                placeholder="e.g. Steel rods"
                className={inputClass}
                autoComplete="off"
                aria-invalid={Boolean(errors.item)}
              />
              {errors.item ? (
                <p className={errorClass}>{errors.item}</p>
              ) : (
                <p className={helpClass}>What you are buying from this supplier.</p>
              )}
            </div>

            <div>
              <label htmlFor="check-value" className={labelClass}>
                Order value
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-slate-400">
                  ₹
                </span>
                <input
                  id="check-value"
                  type="number"
                  inputMode="decimal"
                  min={1}
                  step="any"
                  value={orderValue}
                  onChange={(event) => {
                    setOrderValue(event.target.value);
                    clearError('orderValue');
                  }}
                  placeholder="e.g. 11200000"
                  className={cx(inputClass, 'pl-7')}
                  aria-invalid={Boolean(errors.orderValue)}
                />
              </div>
              {errors.orderValue ? (
                <p className={errorClass}>{errors.orderValue}</p>
              ) : valuePreview ? (
                <p className={helpClass}>
                  <IndianRupee className="mr-0.5 inline h-3 w-3" aria-hidden />
                  {valuePreview} in Indian format
                </p>
              ) : (
                <p className={helpClass}>Shown in Indian format, e.g. ₹8,40,000.</p>
              )}
            </div>

            <div>
              <label htmlFor="check-required" className={labelClass}>
                Required by
              </label>
              <input
                id="check-required"
                type="date"
                value={requiredBy}
                min={TODAY}
                onChange={(event) => {
                  setRequiredBy(event.target.value);
                  clearError('requiredBy');
                }}
                className={inputClass}
                aria-invalid={Boolean(errors.requiredBy)}
              />
              {errors.requiredBy ? (
                <p className={errorClass}>{errors.requiredBy}</p>
              ) : (
                <p className={helpClass}>
                  <CalendarDays className="mr-1 inline h-3 w-3" aria-hidden />
                  Needed {isValidDate(requiredBy) ? formatDate(requiredBy) : '—'} · demo today is{' '}
                  {TODAY_LABEL}.
                </p>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-lg text-xs leading-relaxed text-slate-500">
              The verdict follows the risk band in code, so it stays consistent. Memory evidence and
              reasoning come from{' '}
              {memoryStatus === 'online' ? (
                <>
                  Hindsight on bank <span className="font-mono font-semibold">{bankId}</span>.
                </>
              ) : memoryStatus === 'offline' ? (
                <>Offline memory — local events and templated answers, not Hindsight output.</>
              ) : (
                <>the memory bank as soon as seeding finishes.</>
              )}
            </p>
            <button
              type="submit"
              className={cx(btnPrimary, 'min-w-[200px] shrink-0')}
              disabled={running || seeding}
            >
              {seeding ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Preparing memory…
                </>
              ) : running ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Running check…
                </>
              ) : (
                <>
                  <BrainCircuit className="h-4 w-4" aria-hidden />
                  Run Memory Check
                </>
              )}
            </button>
          </div>
        </form>

        <div className="mt-5 border-t border-slate-100 pt-5">
          <MemoryStepStrip steps={steps} offline={stripOffline} caption={stripCaption} />
        </div>
      </section>

      {/* Result / loading / idle */}
      {running ? (
        <CheckResultSkeleton stepLabel={skeletonLabel} source="online" />
      ) : outcome && supplier ? (
        <CheckResult
          outcome={outcome}
          supplier={supplier}
          currentEventCount={events.length}
          onRerun={() => {
            void runCheck();
          }}
          onLog={() => openLogModal(outcome.supplierId)}
        />
      ) : (
        <section className="mt-8" aria-label="What a check returns">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-card border border-slate-200/80 bg-white p-4 shadow-card">
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
                <Database className="h-4 w-4" aria-hidden />
              </span>
              <h3 className="mt-3 text-sm font-bold text-ink">Remembered evidence</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Dated deliveries, rejections, price moves, compliance expiries, communication delays
                and promises — recalled for this supplier.
              </p>
            </div>
            <div className="rounded-card border border-slate-200/80 bg-white p-4 shadow-card">
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
                <Lightbulb className="h-4 w-4" aria-hidden />
              </span>
              <h3 className="mt-3 text-sm font-bold text-ink">Patterns and promises</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Repeat patterns, seasonal slips and broken promises — including older memories
                outside the 180-day score window that are still remembered.
              </p>
            </div>
            <div className="rounded-card border border-slate-200/80 bg-white p-4 shadow-card">
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
                <ListChecks className="h-4 w-4" aria-hidden />
              </span>
              <h3 className="mt-3 text-sm font-bold text-ink">Action in code</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Proceed, Proceed with conditions or Avoid, with safeguards and an alternative
                supplier. Memory Off is shown beside Memory On so the difference is clear.
              </p>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-card border border-dashed border-slate-300 bg-white/60 px-4 py-3 text-xs leading-relaxed text-slate-500">
            <PlusCircle className="h-4 w-4 shrink-0 text-brand" aria-hidden />
            Use <span className="font-semibold text-slate-700">Log to Memory</span> any time to
            record a delivery, rejection, price change, compliance expiry or promise. One submission
            can hold more than one type.
          </div>
        </section>
      )}
    </div>
  );
}
