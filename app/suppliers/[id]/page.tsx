'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  ChevronDown,
  CloudOff,
  Database,
  Lightbulb,
  Loader2,
  MapPin,
  PlusCircle,
  ReceiptText,
  RefreshCw,
  Sparkles,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import type {
  MemoryFact,
  ReflectResponse,
  ScoreResult,
  Supplier,
  SupplierEvent,
} from '@/lib/types';
import {
  computeScore,
  sortEventsNewestFirst,
} from '@/lib/scoring';
import { buildConditions, findAlternative } from '@/lib/advice';
import {
  localEvidenceForSupplier,
  localReflectForSupplier,
} from '@/lib/localMemory';
import {
  eventTypeLabel,
  formatDate,
  formatDelta,
  formatScore,
  TODAY,
  TODAY_LABEL,
  verdictTone,
} from '@/lib/format';
import { eventToMemorySentence, buildProfileReflectPrompt } from '@/lib/memoryText';
import { RichText } from '@/components/RichText';
import { RiskBadge } from '@/components/RiskBadge';
import { MemoryFactList } from '@/components/MemoryFactList';
import { EventTypeIcon } from '@/components/EventTypeIcon';
import { btnPrimary, btnSecondary, cardClass } from '@/components/styles';
import { cx } from '@/lib/cn';

type SummaryState =
  | { status: 'loading' }
  | { status: 'done'; text: string; facts: MemoryFact[]; at: string }
  | { status: 'offline'; text: string; facts: MemoryFact[]; at: string }
  | { status: 'error'; error: string };

function contributionChip(
  item: ScoreResult['breakdown'][number] | undefined,
  event: SupplierEvent,
): { text: string; tone: 'risk' | 'good' | 'muted' | 'remembered' } {
  if (!item) return { text: '0 pts', tone: 'muted' };
  if (item.basePoints === 0) {
    return {
      text: event.type === 'note' ? 'Not scored · promise or note' : 'Not scored · stays in memory',
      tone: 'muted',
    };
  }
  if (item.weight === 0) {
    return { text: '0 pts · remembered, outside 180 days', tone: 'remembered' };
  }
  if (item.weight === 0.5) {
    return {
      text: `${formatDelta(item.points)} pts · half weight (91–180 days)`,
      tone: item.points > 0 ? 'risk' : 'good',
    };
  }
  return {
    text: `${formatDelta(item.points)} pts · full weight`,
    tone: item.points > 0 ? 'risk' : item.points < 0 ? 'good' : 'muted',
  };
}

const CHIP_TONES: Record<'risk' | 'good' | 'muted' | 'remembered', string> = {
  risk: 'border-[#DC2626]/20 bg-[#DC2626]/5 text-[#B91C1C]',
  good: 'border-[#16A34A]/20 bg-[#16A34A]/5 text-[#15803D]',
  muted: 'border-slate-200 bg-slate-50 text-slate-500',
  remembered: 'border-[#D97706]/25 bg-[#D97706]/8 text-[#92400E]',
};

function SupplierProfileView({ supplier }: { supplier: Supplier }) {
  const {
    bankId,
    suppliers,
    events,
    memoryStatus,
    memoryError,
    memoryRequest,
    openLogModal,
    resetVersion,
  } = useStore();

  const [summary, setSummary] = useState<SummaryState>({ status: 'loading' });
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;

    if (memoryStatus === 'checking' || memoryStatus === 'seeding') {
      setSummary({ status: 'loading' });
      return () => {
        cancelled = true;
      };
    }

    if (memoryStatus === 'offline') {
      setSummary({
        status: 'offline',
        text: localReflectForSupplier(supplier, events),
        facts: localEvidenceForSupplier(supplier, events, 8),
        at: new Date().toLocaleTimeString('en-IN', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        }),
      });
      return () => {
        cancelled = true;
      };
    }

    setSummary({ status: 'loading' });
    (async () => {
      const response = await memoryRequest<ReflectResponse>('/api/reflect', {
        bankId,
        query: buildProfileReflectPrompt(supplier),
        supplierId: supplier.id,
        context: 'Supplier memory profile',
      });
      if (cancelled) return;
      if (response.ok) {
        const facts = response.data.basedOn ?? [];
        const text = (response.data.text ?? '').trim();
        setSummary({
          status: 'done',
          text:
            text ||
            (facts.length > 0
              ? 'Hindsight returned no written summary. The cited memories below are what it relied on.'
              : 'Hindsight returned no summary. Evidence for this supplier is thin.'),
          facts,
          at: new Date().toLocaleTimeString('en-IN', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
          }),
        });
      } else if (response.offline) {
        setSummary({
          status: 'offline',
          text: localReflectForSupplier(supplier, events),
          facts: localEvidenceForSupplier(supplier, events, 8),
          at: new Date().toLocaleTimeString('en-IN', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
          }),
        });
      } else {
        setSummary({ status: 'error', error: response.error });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [supplier, events, memoryStatus, bankId, memoryRequest, resetVersion, retryNonce]);

  const score = useMemo(
    () => computeScore(events, supplier.id),
    [events, supplier.id],
  );
  const conditions = useMemo(
    () => buildConditions(supplier, events, score.band),
    [supplier, events, score.band],
  );
  const alternative = useMemo(
    () => findAlternative(supplier, suppliers, events),
    [supplier, suppliers, events],
  );

  const breakdownById = useMemo(() => {
    const map = new Map<string, ScoreResult['breakdown'][number]>();
    for (const item of score.breakdown) map.set(item.event.id, item);
    return map;
  }, [score.breakdown]);

  const timeline = useMemo(
    () => sortEventsNewestFirst(events.filter((event) => event.supplierId === supplier.id)),
    [events, supplier.id],
  );

  const scoringRows = score.breakdown.filter((item) => item.basePoints !== 0);
  const activeRows = scoringRows.filter((item) => item.weight > 0);
  const verdictClasses = verdictTone(score.verdict).classes;
  const certificateExpired = supplier.certExpiry <= TODAY;
  const online = summary.status === 'done';
  const offlineSummary = summary.status === 'offline';

  return (
    <div>
      <Link
        href="/suppliers"
        className="inline-flex items-center gap-1.5 rounded-[10px] text-xs font-bold text-slate-500 transition hover:text-brand focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/15"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
        All suppliers
      </Link>

      {/* Profile header */}
      <header className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold leading-[1.12] tracking-tight text-ink sm:text-4xl">
            {supplier.name}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 shadow-sm">
              <Building2 className="h-3.5 w-3.5 text-slate-400" aria-hidden />
              {supplier.category}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 shadow-sm">
              <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden />
              {supplier.city}
            </span>
            <RiskBadge band={score.band} score={score.score} size="md" />
          </div>
        </div>
        <button
          type="button"
          onClick={() => openLogModal(supplier.id)}
          className={cx(btnPrimary, 'shrink-0 self-start')}
        >
          <PlusCircle className="h-4 w-4" aria-hidden />
          Log event for this supplier
        </button>
      </header>

      {/* What Hindsight knows */}
      <section className="mt-6 overflow-hidden rounded-card border-2 border-brand/20 bg-white shadow-lift">
        <div
          className={cx(
            'flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-white sm:px-6',
            offlineSummary
              ? 'bg-gradient-to-r from-[#B45309] to-[#92400E]'
              : 'bg-gradient-to-r from-brand to-brand-dark',
          )}
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-white/15 text-white">
              {offlineSummary ? (
                <CloudOff className="h-5 w-5" aria-hidden />
              ) : (
                <Sparkles className="h-5 w-5" aria-hidden />
              )}
            </span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/70">
                Reflect summary
              </p>
              <h2 className="text-lg font-bold tracking-tight sm:text-xl">
                {offlineSummary ? 'What local memory knows' : 'What Hindsight knows'}
              </h2>
            </div>
          </div>
          <span className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
            {online
              ? `Hindsight reflect · bank ${bankId}`
              : offlineSummary
                ? 'Offline memory · templated'
                : summary.status === 'error'
                  ? 'Reflect failed'
                  : 'Calling Hindsight reflect…'}
          </span>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs leading-relaxed text-slate-500">
            {online
              ? `Patterns, seasonal behaviour, broken promises and open commitments — reflected from ${supplier.name}'s memories with the procurement risk advisor instruction.`
              : offlineSummary
                ? 'Templated summary built in the browser from the local events listed below. Hindsight was not called; this is not Hindsight output.'
                : 'Asking Hindsight reflect to summarise repeat patterns, seasonal behaviour and promises for this supplier.'}
          </p>

          {summary.status === 'loading' ? (
            <div className="mt-4" aria-busy="true" aria-live="polite">
              <div className="flex items-center gap-2 text-sm font-semibold text-brand">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Calling Hindsight reflect…
              </div>
              <div className="mt-4 space-y-2.5">
                <div className="skeleton h-4 w-full rounded-full" />
                <div className="skeleton h-4 w-11/12 rounded-full" />
                <div className="skeleton h-4 w-4/5 rounded-full" />
                <div className="skeleton h-4 w-2/3 rounded-full" />
              </div>
            </div>
          ) : summary.status === 'error' ? (
            <div className="mt-4 rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/5 px-4 py-3 text-sm text-[#B91C1C]">
              <div className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <div className="flex-1">
                  <p className="font-semibold">Reflect could not be completed.</p>
                  <p className="mt-0.5 text-xs leading-relaxed">{summary.error}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setRetryNonce((value) => value + 1)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-[10px] border border-[#DC2626]/25 bg-white px-2.5 py-1.5 text-xs font-bold text-[#B91C1C]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                  Retry
                </button>
              </div>
            </div>
          ) : (
            <>
              <div
                className={cx(
                  'mt-4 rounded-[10px] border p-4 sm:p-5',
                  online
                    ? 'border-brand/15 bg-brand-soft/45'
                    : 'border-[#D97706]/20 bg-[#FFFBEB]',
                )}
              >
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={cx(
                      'inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em]',
                      online ? 'text-brand' : 'text-[#92400E]',
                    )}
                  >
                    {online ? (
                      <>
                        <Sparkles className="h-3.5 w-3.5" aria-hidden />
                        Reflect answer
                      </>
                    ) : (
                      <>
                        <TriangleAlert className="h-3.5 w-3.5" aria-hidden />
                        Offline templated summary
                      </>
                    )}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">
                    {online ? `Answered at ${summary.at}` : `Generated at ${summary.at}`}
                  </span>
                </div>
                <RichText
                  text={summary.text}
                  className="space-y-2.5 text-[15px] leading-relaxed text-slate-700"
                />
              </div>

              {summary.facts.length > 0 ? (
                <details className="group mt-3 rounded-[10px] border border-slate-200 bg-slate-50/70 px-3.5 py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-slate-600 outline-none focus-visible:ring-4 focus-visible:ring-brand/15 [&::-webkit-details-marker]:hidden">
                    <span>
                      {online
                        ? `Memories reflect cited (${summary.facts.length})`
                        : `Local events used for this summary (${summary.facts.length})`}
                    </span>
                    <ChevronDown
                      className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180"
                      aria-hidden
                    />
                  </summary>
                  <MemoryFactList
                    facts={summary.facts}
                    source={online ? 'hindsight' : 'offline'}
                    className="mt-3"
                  />
                </details>
              ) : (
                <p className="mt-3 text-xs text-slate-500">
                  {online
                    ? 'Reflect did not cite individual memories. The timeline below lists every stored event.'
                    : 'No local events are stored for this supplier yet.'}
                </p>
              )}
            </>
          )}
        </div>
      </section>

      {/* Memory timeline */}
      <section className="mt-6 overflow-hidden rounded-card border border-slate-200/80 bg-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
              <CalendarDays className="h-4 w-4" aria-hidden />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand">
                Memory timeline
              </p>
              <h2 className="text-lg font-bold tracking-tight text-ink">
                Every event remembered
              </h2>
            </div>
          </div>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-600">
            {timeline.length} {timeline.length === 1 ? 'memory' : 'memories'}
          </span>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs leading-relaxed text-slate-500">
            Newest first. Events older than 180 days stay in memory and remain visible here, but add
            0 risk points. Demo today is {TODAY_LABEL}.
          </p>

          {timeline.length === 0 ? (
            <div className="mt-4 rounded-[10px] border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center">
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-400 shadow-sm">
                <Database className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-2.5 text-sm font-semibold text-slate-700">
                No events remembered yet for {supplier.name}.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Log a delivery, rejection, price change, compliance expiry or promise to start its
                memory.
              </p>
              <button
                type="button"
                onClick={() => openLogModal(supplier.id)}
                className={cx(btnSecondary, 'mt-4 px-3 py-2 text-xs')}
              >
                <PlusCircle className="h-3.5 w-3.5" aria-hidden />
                Log first event
              </button>
            </div>
          ) : (
            <ol className="mt-5 space-y-3">
              {timeline.map((event, index) => {
                const chip = contributionChip(breakdownById.get(event.id), event);
                return (
                  <li key={event.id} className="relative flex gap-3">
                    {index < timeline.length - 1 ? (
                      <span
                        className="absolute bottom-[-14px] left-[17px] top-9 w-px bg-slate-200"
                        aria-hidden
                      />
                    ) : null}
                    <EventTypeIcon type={event.type} className="relative z-[1] ring-4 ring-white" />
                    <div className="min-w-0 flex-1 rounded-[10px] border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand">
                          <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                          {formatDate(event.date)}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          {eventTypeLabel(event.type)}
                        </span>
                        <span
                          className={cx(
                            'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                            CHIP_TONES[chip.tone],
                          )}
                        >
                          {chip.text}
                        </span>
                        {event.po ? (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            {event.po}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-700">
                        {eventToMemorySentence(event, supplier)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </section>

      {/* Score and contact details — smaller supporting type */}
      <section className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className={cx(cardClass, 'p-5')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink">Risk score</h2>
            <span className="text-[11px] font-medium text-slate-400">
              Computed in code · today {TODAY_LABEL}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <span className="text-3xl font-extrabold leading-none tabular-nums text-ink">
              {formatScore(score.score)}
            </span>
            <span className="text-xs font-semibold text-slate-400">/ 100</span>
            <RiskBadge band={score.band} score={score.score} size="md" />
            <span
              className={cx(
                'inline-flex items-center rounded-[10px] border px-2.5 py-1 text-xs font-bold',
                verdictClasses,
              )}
            >
              {score.verdict}
            </span>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-slate-500">
            0–90 days old counts fully, 91–180 days counts half, older events count zero but stay in
            memory. Sum is clamped to 0–100. Low 0–29 · Watch 30–59 · High 60–100.
          </p>

          {activeRows.length > 0 ? (
            <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
              {activeRows.map((item) => (
                <li
                  key={item.event.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-slate-600"
                >
                  <span>
                    <span className="font-semibold tabular-nums text-slate-500">
                      {formatDate(item.event.date)}
                    </span>{' '}
                    · {eventTypeLabel(item.event.type)}
                    {item.event.type === 'late' ? ` (${item.event.daysLate ?? 0}d)` : ''}
                    {item.event.type === 'price' ? ` (${item.event.pct ?? 0}%)` : ''}
                  </span>
                  <span
                    className={cx(
                      'font-bold tabular-nums',
                      item.points > 0
                        ? 'text-[#B91C1C]'
                        : item.points < 0
                          ? 'text-[#15803D]'
                          : 'text-slate-400',
                    )}
                  >
                    {formatDelta(item.points)} pts
                    {item.weight === 0.5 ? ' (half)' : ''}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
              No scored events inside the 180-day window yet.
            </p>
          )}

          {score.band !== 'Low' && alternative ? (
            <div className="mt-3 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-600">
              <span className="font-semibold text-slate-700">Alternative on file: </span>
              <Link
                href={`/suppliers/${alternative.supplier.id}`}
                className="inline-flex items-center gap-1 font-bold text-brand hover:text-brand-dark"
              >
                {alternative.supplier.name}
                <ArrowRight className="h-3 w-3" aria-hidden />
              </Link>{' '}
              ({formatScore(alternative.score)}, {alternative.band})
              {!alternative.sameCategory ? ' · no other supplier in this category on file' : ''}
            </div>
          ) : null}
          {score.band !== 'Low' && conditions.length > 0 ? (
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              <span className="font-semibold text-slate-600">Top safeguard: </span>
              {conditions[0]}
            </p>
          ) : null}
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400">
            <Lightbulb className="h-3.5 w-3.5" aria-hidden />
            The verdict follows the band: Low → Proceed, Watch → Proceed with conditions, High →
            Avoid.
          </p>
        </div>

        <div className={cx(cardClass, 'p-5')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink">Contact & terms</h2>
            <span className="text-[11px] font-medium text-slate-400">Supporting details</span>
          </div>
          <dl className="mt-3 grid grid-cols-1 gap-x-5 gap-y-2.5 text-xs sm:grid-cols-2">
            <div>
              <dt className="flex items-center gap-1.5 font-semibold text-slate-400">
                <UserRound className="h-3.5 w-3.5" aria-hidden />
                Contact
              </dt>
              <dd className="mt-0.5 font-medium text-slate-700">{supplier.contact}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 font-semibold text-slate-400">
                <ReceiptText className="h-3.5 w-3.5" aria-hidden />
                Payment terms
              </dt>
              <dd className="mt-0.5 font-medium text-slate-700">{supplier.paymentTerms}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-400">Category</dt>
              <dd className="mt-0.5 font-medium text-slate-700">{supplier.category}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-400">City</dt>
              <dd className="mt-0.5 font-medium text-slate-700">{supplier.city}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-400">Price index</dt>
              <dd className="mt-0.5 font-medium text-slate-700">{supplier.priceIndex}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-400">Compliance certificate</dt>
              <dd
                className={cx(
                  'mt-0.5 font-medium',
                  certificateExpired ? 'font-bold text-[#B91C1C]' : 'text-slate-700',
                )}
              >
                {certificateExpired ? 'Expired ' : 'Valid to '}
                {formatDate(supplier.certExpiry)}
              </dd>
            </div>
          </dl>
          {memoryError && offlineSummary ? (
            <p
              className="mt-3 flex items-start gap-1.5 border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-[#92400E]"
              title={memoryError}
            >
              <CloudOff className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              Offline memory active: Hindsight was unreachable, so the summary above came from local
              events and a template.
            </p>
          ) : (
            <p className="mt-3 flex items-start gap-1.5 border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-400">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              Supplier register seeded on {TODAY_LABEL}. All names and events are fictional.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

export default function SupplierProfilePage() {
  const params = useParams();
  const { getSupplier } = useStore();
  const rawId = params?.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const supplier = getSupplier(id);

  if (!supplier) {
    return (
      <div className="mx-auto max-w-lg rounded-card border border-slate-200/80 bg-white p-8 text-center shadow-card">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
          <Building2 className="h-5 w-5" aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-extrabold tracking-tight text-ink">Supplier not found</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          No supplier with ID “{id}” is in the register. It may have been cleared by a demo reset.
        </p>
        <Link href="/suppliers" className={cx(btnPrimary, 'mt-5')}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to suppliers
        </Link>
      </div>
    );
  }

  return <SupplierProfileView supplier={supplier} />;
}
