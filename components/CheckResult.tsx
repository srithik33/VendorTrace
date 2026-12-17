'use client';

import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CloudOff,
  Database,
  EyeOff,
  IndianRupee,
  Lightbulb,
  ListChecks,
  MapPin,
  PlusCircle,
  RefreshCw,
  Search,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import type {
  Alternative,
  MemoryFact,
  MemorySource,
  ScoreResult,
  Supplier,
  SupplierEvent,
} from '@/lib/types';
import {
  eventTypeLabel,
  formatDate,
  formatDelta,
  formatINR,
  formatScore,
  verdictTone,
} from '@/lib/format';
import { templatedOffAnswer } from '@/lib/localMemory';
import { RiskBadge } from './RiskBadge';
import { MemoryFactList } from './MemoryFactList';
import { RichText } from './RichText';
import { btnPrimary, btnSecondary } from './styles';
import { cx } from '@/lib/cn';

export type CheckOutcome = {
  source: MemorySource;
  supplierId: string;
  item: string;
  orderValue: number;
  requiredBy: string;
  checkedAt: string;
  bankId: string;
  checkDocId: string;
  retainedSentence: string | null;
  memories: MemoryFact[];
  reflectCited: MemoryFact[];
  learned: string;
  scoreResult: ScoreResult;
  conditions: string[];
  alternative: Alternative | null;
  eventCountSnapshot: number;
  resetVersion: number;
  offlineReason?: string;
};

function breakdownLabel(event: SupplierEvent): string {
  switch (event.type) {
    case 'late':
      return `Late delivery · ${event.daysLate ?? 0} days late`;
    case 'quality':
      return 'Quality rejection';
    case 'price':
      return `Price rise · ${event.pct ?? 0}%`;
    case 'compliance':
      return 'Compliance certificate expired';
    case 'comms':
      return 'Communication delay';
    case 'on_time':
      return 'On-time delivery';
    default:
      return eventTypeLabel(event.type);
  }
}

function pointsDetail(item: ScoreResult['breakdown'][number]): {
  text: string;
  tone: 'risk' | 'good' | 'muted';
} {
  if (item.basePoints === 0) {
    return { text: '0 pts · context only', tone: 'muted' };
  }
  if (item.weight === 0) {
    return { text: '0 pts · outside 180 days, still remembered', tone: 'muted' };
  }
  if (item.weight === 0.5) {
    return {
      text: `${formatDelta(item.points)} pts · half weight (91–180 days)`,
      tone: item.points > 0 ? 'risk' : 'good',
    };
  }
  return {
    text: `${formatDelta(item.points)} pts`,
    tone: item.points > 0 ? 'risk' : item.points < 0 ? 'good' : 'muted',
  };
}

function DecisionPanel({
  outcome,
  supplier,
}: {
  outcome: CheckOutcome;
  supplier: Supplier;
}) {
  const { scoreResult, conditions, alternative, source } = outcome;
  const tone = verdictTone(scoreResult.verdict);
  const score = scoreResult.score;
  const markerLeft = Math.min(98.5, Math.max(1.5, score));
  const scoringRows = scoreResult.breakdown.filter((item) => item.basePoints !== 0);
  const rawSum =
    Math.round(scoreResult.breakdown.reduce((sum, item) => sum + item.points, 0) * 100) / 100;

  const bandExplanation =
    scoreResult.band === 'Low'
      ? 'Active memory in the last 180 days shows no risk points above the clean-delivery offsets.'
      : scoreResult.band === 'Watch'
        ? 'Recent memory shows real risk drivers. The order can go ahead only with the safeguards below.'
        : 'Active memory shows serious or repeated problems. Choose another supplier or escalate before ordering.';

  return (
    <section
      aria-labelledby="decision-heading"
      className="mt-5 overflow-hidden rounded-card border border-slate-200/80 bg-white shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
            <ListChecks className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand">
              What to do
            </p>
            <h2 id="decision-heading" className="text-lg font-bold tracking-tight text-ink">
              Recommended action
            </h2>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
          <CheckCircle2 className="h-3.5 w-3.5 text-brand" aria-hidden />
          Verdict computed in code from the risk score
        </span>
      </div>

      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        {/* Score + verdict */}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <RiskBadge band={scoreResult.band} score={score} size="md" />
            <span className="text-xs font-medium text-slate-500">
              {source === 'hindsight' ? 'Matches the Memory On evidence' : 'Offline memory · code score from local events'}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-1">
            <span className="text-4xl font-extrabold leading-none tracking-tight tabular-nums text-ink sm:text-[42px]">
              {formatScore(score)}
            </span>
            <span className="pb-0.5 text-sm font-semibold text-slate-400">/ 100 risk score</span>
          </div>

          <p
            className={cx(
              'mt-4 inline-flex items-center gap-2 rounded-[10px] border px-3.5 py-2 text-lg font-extrabold tracking-tight',
              tone.classes,
            )}
          >
            <span className={cx('h-2.5 w-2.5 rounded-full', tone.dot)} aria-hidden />
            {scoreResult.verdict}
          </p>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{bandExplanation}</p>

          <div className="mt-5">
            <div className="relative h-2.5 w-full overflow-hidden rounded-full">
              <div className="absolute inset-y-0 left-0 w-[30%] bg-[#16A34A]/25" />
              <div className="absolute inset-y-0 left-[30%] w-[30%] bg-[#D97706]/30" />
              <div className="absolute inset-y-0 left-[60%] w-[40%] bg-[#DC2626]/25" />
            </div>
            <div className="relative mt-0 h-0">
              <span
                className={cx(
                  'absolute -top-[17px] h-4 w-4 -translate-x-1/2 rounded-full border-[3px] border-white shadow-md',
                  tone.dot,
                )}
                style={{ left: `${markerLeft}%` }}
                aria-hidden
              />
            </div>
            <div className="mt-2 grid grid-cols-3 text-[11px] font-semibold">
              <span className="text-[#15803D]">Low · 0–29</span>
              <span className="text-center text-[#B45309]">Watch · 30–59</span>
              <span className="text-right text-[#B91C1C]">High · 60–100</span>
            </div>
          </div>

          <details className="group mt-5 rounded-[10px] border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-xs text-slate-600">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold text-slate-700 outline-none focus-visible:ring-4 focus-visible:ring-brand/15 [&::-webkit-details-marker]:hidden">
              <span>How the score of {formatScore(score)} is calculated</span>
              <ChevronDown
                className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180"
                aria-hidden
              />
            </summary>
            <ul className="mt-3 space-y-2">
              {scoringRows.length === 0 ? (
                <li className="text-slate-500">
                  No scored events are remembered for {supplier.name} yet.
                </li>
              ) : (
                scoringRows.map((item) => {
                  const detail = pointsDetail(item);
                  return (
                    <li
                      key={item.event.id}
                      className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5"
                    >
                      <span className="text-slate-700">
                        <span className="font-semibold tabular-nums text-slate-500">
                          {formatDate(item.event.date)}
                        </span>{' '}
                        · {breakdownLabel(item.event)}
                      </span>
                      <span
                        className={cx(
                          'font-semibold tabular-nums',
                          detail.tone === 'risk'
                            ? 'text-[#B45309]'
                            : detail.tone === 'good'
                              ? 'text-[#15803D]'
                              : 'text-slate-400',
                        )}
                      >
                        {detail.text}
                      </span>
                    </li>
                  );
                })
              )}
            </ul>
            <p className="mt-3 border-t border-slate-200/80 pt-2.5 text-[11px] leading-relaxed text-slate-500">
              {rawSum !== score
                ? `Sum of points ${rawSum > 0 ? '+' : ''}${rawSum} → clamped to 0–100 → ${formatScore(score)}/100. `
                : `Sum of points ${rawSum > 0 ? '+' : ''}${rawSum} → ${formatScore(score)}/100. `}
              Events 0–90 days old count fully, 91–180 days count half, older events count zero but
              stay in memory. Promises and notes add 0 points.
            </p>
          </details>
        </div>

        {/* Conditions + alternative */}
        <div className="space-y-5">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand">
                <Lightbulb className="h-3.5 w-3.5" aria-hidden />
              </span>
              {scoreResult.band === 'Low' ? 'Safeguards' : 'Conditions before you order'}
            </h3>
            {conditions.length > 0 ? (
              <ul className="mt-3 space-y-2.5">
                {conditions.map((condition, index) => (
                  <li key={index} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-bold text-brand">
                      {index + 1}
                    </span>
                    <span>{condition}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2.5 rounded-[10px] border border-[#16A34A]/20 bg-[#16A34A]/5 px-3.5 py-3 text-sm leading-relaxed text-slate-700">
                No active risk drivers in the last 180 days. Standard PO terms and normal receiving
                checks are enough.
              </p>
            )}
          </div>

          <div className="rounded-card border border-slate-200 bg-slate-50/70 p-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
              Alternative supplier
            </p>
            {alternative ? (
              <>
                <div className="mt-2.5 flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/suppliers/${alternative.supplier.id}`}
                      className="inline-flex items-center gap-1.5 text-[15px] font-bold text-ink underline-offset-4 hover:text-brand hover:underline"
                    >
                      <Building2 className="h-4 w-4 shrink-0 text-brand" aria-hidden />
                      {alternative.supplier.name}
                    </Link>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span>{alternative.supplier.category}</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" aria-hidden />
                        {alternative.supplier.city}
                      </span>
                    </p>
                  </div>
                  <RiskBadge band={alternative.band} score={alternative.score} size="md" />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{alternative.reason}.</p>
                {!alternative.sameCategory ? (
                  <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-[#92400E]">
                    <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>
                      No other {supplier.category} supplier is on file, so this is the lowest-risk
                      supplier in the register overall.
                    </span>
                  </p>
                ) : null}
                {alternative.score > score ? (
                  <p className="mt-2 text-xs leading-relaxed text-slate-500">
                    Scores higher than {supplier.name} ({formatScore(score)}, {scoreResult.band}).
                    Keep {supplier.name} for now and treat this as a backup option.
                  </p>
                ) : null}
                <Link
                  href={`/suppliers/${alternative.supplier.id}`}
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-brand hover:text-brand-dark"
                >
                  Open memory profile
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                No other supplier is in the register to suggest.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export function CheckResult({
  outcome,
  supplier,
  currentEventCount,
  onRerun,
  onLog,
}: {
  outcome: CheckOutcome;
  supplier: Supplier;
  currentEventCount: number;
  onRerun: () => void;
  onLog: () => void;
}) {
  const online = outcome.source === 'hindsight';
  const staleCount = currentEventCount - outcome.eventCountSnapshot;
  const stale = staleCount !== 0;
  const offText = templatedOffAnswer(supplier);

  return (
    <section aria-live="polite" className="mt-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand">
            Memory Off vs Memory On
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Memory changes the decision
          </h2>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
            <span className="font-semibold text-slate-700">{outcome.item}</span>
            <span className="inline-flex items-center gap-1">
              <IndianRupee className="h-3 w-3" aria-hidden />
              {formatINR(outcome.orderValue)}
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="h-3 w-3" aria-hidden />
              Required by {formatDate(outcome.requiredBy)}
            </span>
            <span>Checked at {outcome.checkedAt}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-bold',
              online
                ? 'border-brand/25 bg-brand-soft text-brand'
                : 'border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309]',
            )}
            title={!online && outcome.offlineReason ? outcome.offlineReason : undefined}
          >
            {online ? (
              <>
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                Hindsight result · bank {outcome.bankId}
              </>
            ) : (
              <>
                <CloudOff className="h-3.5 w-3.5" aria-hidden />
                Offline memory · local events + templates
              </>
            )}
          </span>
          <button type="button" onClick={onRerun} className={cx(btnSecondary, 'px-3 py-2 text-xs')}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            Run check again
          </button>
          <button type="button" onClick={onLog} className={cx(btnPrimary, 'px-3 py-2 text-xs')}>
            <PlusCircle className="h-3.5 w-3.5" aria-hidden />
            Log what happens
          </button>
        </div>
      </div>

      {stale ? (
        <div
          className="mt-4 flex flex-col gap-2 rounded-card border border-[#D97706]/30 bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E] sm:flex-row sm:items-center sm:justify-between"
          role="status"
        >
          <div className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <p className="leading-relaxed">
              {staleCount > 0
                ? `${staleCount} new memory${staleCount === 1 ? '' : ' entries'} logged since this check.`
                : 'Local events changed since this check.'}{' '}
              Run the check again to refresh the recall, reflect and verdict.
            </p>
          </div>
          <button
            type="button"
            onClick={onRerun}
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-[10px] border border-[#D97706]/30 bg-white px-3 py-1.5 text-xs font-bold text-[#B45309] shadow-sm transition hover:bg-[#FFFBEB] sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            Re-run check
          </button>
        </div>
      ) : null}

      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.55fr)] lg:items-start">
        {/* Memory Off */}
        <article className="rounded-card border border-slate-200/80 bg-white shadow-card">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-slate-100 text-slate-500">
                <EyeOff className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <h3 className="text-base font-bold tracking-tight text-ink">Memory Off</h3>
                <p className="text-xs text-slate-500">Templated answer · no memory used</p>
              </div>
            </div>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Off
            </span>
          </div>
          <div className="p-5">
            <p className="rounded-[10px] border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-600">
              {offText}
            </p>
            <ul className="mt-4 space-y-1.5 text-xs leading-relaxed text-slate-500">
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400" aria-hidden />
                Sees only name, category and city.
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400" aria-hidden />
                No delivery, quality, price, compliance or promise history is considered.
              </li>
            </ul>
            <p className="mt-4 text-xs font-medium text-slate-500">
              Same answer for every {supplier.category.toLowerCase()} supplier. Switch memory on to
              see the evidence.
            </p>
          </div>
        </article>

        {/* Memory On */}
        <article className="overflow-hidden rounded-card border-2 border-brand/25 bg-white shadow-lift">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-brand to-brand-dark px-5 py-4 text-white">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-white/15 text-white">
                {online ? (
                  <Sparkles className="h-4 w-4" aria-hidden />
                ) : (
                  <CloudOff className="h-4 w-4" aria-hidden />
                )}
              </span>
              <div>
                <h3 className="text-base font-bold tracking-tight">Memory On</h3>
                <p className="text-xs text-white/80">
                  {online
                    ? 'Hindsight recall + reflect'
                    : 'Offline memory · local events + templated summary'}
                </p>
              </div>
            </div>
            <span className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
              {online ? 'On · Hindsight live' : 'On · Offline memory'}
            </span>
          </div>

          <div className="space-y-5 p-5">
            <div className="flex items-start gap-2.5 rounded-[10px] border border-brand/15 bg-brand-soft/60 px-3.5 py-3 text-xs leading-relaxed text-slate-700">
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
              {online && outcome.retainedSentence ? (
                <p>
                  <strong className="font-bold text-brand">Retain ·</strong> stored this pre-order
                  check in Hindsight:{' '}
                  <span className="font-medium text-slate-800">
                    “{outcome.retainedSentence}”
                  </span>
                </p>
              ) : (
                <p>
                  <strong className="font-bold text-[#B45309]">Retain skipped ·</strong> offline
                  memory does not write to Hindsight. This check searched local events only.
                </p>
              )}
            </div>

            <section>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand">
                    <Search className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  {online ? 'What Hindsight remembers' : 'What local memory remembers'}
                </h4>
                <p className="text-[11px] font-medium text-slate-500">
                  {online
                    ? `Recall · ${outcome.memories.length} dated ${
                        outcome.memories.length === 1 ? 'memory' : 'memories'
                      } · bank ${outcome.bankId}`
                    : `From local events · ${outcome.memories.length} dated ${
                        outcome.memories.length === 1 ? 'memory' : 'memories'
                      } · Hindsight not called`}
                </p>
              </div>
              <MemoryFactList
                facts={outcome.memories}
                source={outcome.source}
                className="mt-3"
                emptyMessage={
                  online
                    ? 'Hindsight recalled no memories for this supplier yet. Evidence is thin.'
                    : 'No local events are stored for this supplier yet. Evidence is thin.'
                }
              />
            </section>

            <section>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand">
                    <Lightbulb className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  {online ? 'What it learned' : 'What the local summary found'}
                </h4>
                <p className="text-[11px] font-medium text-slate-500">
                  {online
                    ? 'Reflect · repeat patterns, seasonal slips and promises'
                    : 'Templated summary · not Hindsight output'}
                </p>
              </div>
              <div className="mt-3 rounded-[10px] border border-brand/15 bg-brand-soft/50 p-4">
                <RichText
                  text={outcome.learned}
                  className="space-y-2 text-sm leading-relaxed text-slate-700"
                />
                {online ? (
                  <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-brand/10 pt-2.5 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1 font-semibold text-brand">
                      <Sparkles className="h-3 w-3" aria-hidden />
                      Reflect
                    </span>
                    {outcome.reflectCited.length > 0
                      ? `cited ${outcome.reflectCited.length} ${
                          outcome.reflectCited.length === 1 ? 'memory' : 'memories'
                        } from the bank.`
                      : 'returned no explicit citations — check the recalled memories above.'}
                  </p>
                ) : (
                  <p className="mt-3 border-t border-brand/10 pt-2.5 text-[11px] text-slate-500">
                    Built in the browser from the local events above. No Hindsight call was made.
                  </p>
                )}
              </div>
            </section>
          </div>
        </article>
      </div>

      <DecisionPanel outcome={outcome} supplier={supplier} />
    </section>
  );
}

export function CheckResultSkeleton({
  stepLabel,
  source,
}: {
  stepLabel: string;
  source: 'online' | 'offline';
}) {
  return (
    <div className="mt-8" aria-busy="true" aria-live="polite">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="skeleton h-3 w-36 rounded-full" />
          <div className="skeleton mt-2.5 h-8 w-64 max-w-full rounded-[10px]" />
          <div className="skeleton mt-2.5 h-3.5 w-72 max-w-full rounded-full" />
        </div>
        <div className="skeleton h-9 w-40 rounded-full" />
      </div>
      <p className="mt-4 flex items-center gap-2 text-sm font-medium text-slate-600">
        <span className="inline-flex h-2 w-2 animate-pulse rounded-full bg-brand" aria-hidden />
        {stepLabel}
      </p>
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.55fr)] lg:items-start">
        <div className="rounded-card border border-slate-200/80 bg-white p-5 shadow-card">
          <div className="skeleton h-5 w-32 rounded-full" />
          <div className="mt-4 space-y-2.5">
            <div className="skeleton h-4 w-full rounded-full" />
            <div className="skeleton h-4 w-5/6 rounded-full" />
            <div className="skeleton h-4 w-2/3 rounded-full" />
          </div>
        </div>
        <div className="rounded-card border-2 border-brand/20 bg-white p-5 shadow-lift">
          <div className="flex items-center justify-between">
            <div className="skeleton h-5 w-36 rounded-full" />
            <div className="skeleton h-5 w-28 rounded-full" />
          </div>
          <div className="skeleton mt-4 h-12 w-full rounded-[10px]" />
          <div className="mt-4 flex items-center justify-between">
            <div className="skeleton h-5 w-48 rounded-full" />
            <div className="skeleton h-3.5 w-36 rounded-full" />
          </div>
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="mt-2.5 rounded-[10px] border border-slate-200/80 p-3.5"
            >
              <div className="flex items-center justify-between">
                <div className="skeleton h-3.5 w-24 rounded-full" />
                <div className="skeleton h-4 w-20 rounded-full" />
              </div>
              <div className="skeleton mt-2.5 h-3.5 w-full rounded-full" />
              <div className="skeleton mt-2 h-3.5 w-3/4 rounded-full" />
            </div>
          ))}
          <div className="skeleton mt-4 h-24 w-full rounded-[10px]" />
        </div>
      </div>
      <div className="mt-5 flex items-center gap-2 rounded-card border border-slate-200/80 bg-white px-5 py-4 text-xs text-slate-500 shadow-card">
        {source === 'online' ? (
          <Sparkles className="h-4 w-4 text-brand" aria-hidden />
        ) : (
          <CloudOff className="h-4 w-4 text-[#B45309]" aria-hidden />
        )}
        {source === 'online'
          ? 'Waiting for Hindsight Retain → Recall → Reflect. Each step lights up above as the real call runs.'
          : 'Hindsight is unreachable — switching to offline memory, which uses local events and templates.'}
      </div>
    </div>
  );
}
