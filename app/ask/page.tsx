'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  ChevronRight,
  CloudOff,
  Lightbulb,
  Loader2,
  MessageSquareText,
  Search,
  Send,
  Sparkles,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import type {
  Alternative,
  MemoryFact,
  MemorySource,
  RecallResponse,
  ReflectResponse,
} from '@/lib/types';
import { findAlternativesList } from '@/lib/advice';
import {
  findMentionedSuppliers,
  localAnswer,
} from '@/lib/localMemory';
import { clockTime } from '@/lib/format';
import { RichText } from '@/components/RichText';
import { RiskBadge } from '@/components/RiskBadge';
import { MemoryFactList } from '@/components/MemoryFactList';
import type { StepState } from '@/components/MemoryStepStrip';
import {
  btnPrimary,
  errorClass,
  inputClass,
} from '@/components/styles';
import { cx } from '@/lib/cn';

const SUGGESTED_QUESTIONS = [
  'Which suppliers usually slip in October and November?',
  'What has Sri Lakshmi Steel promised us?',
  'Who can replace Deccan Polymers?',
];

const REPLACE_RE = /\b(replace|replacement|alternative|substitute|backup|instead)\b/i;

type AskSteps = { recall: StepState; reflect: StepState };
const IDLE_ASK_STEPS: AskSteps = { recall: 'idle', reflect: 'idle' };

type AskAnswer = {
  question: string;
  source: MemorySource;
  text: string;
  facts: MemoryFact[];
  factOrigin: 'recall' | 'reflect' | 'local';
  alternatives: Alternative[];
  askedAt: string;
  bankId: string;
  offlineReason?: string;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function StepChip({
  label,
  state,
  icon: Icon,
}: {
  label: string;
  state: StepState;
  icon: LucideIcon;
}) {
  const stateClass =
    state === 'active'
      ? 'border-brand bg-brand-soft text-brand'
      : state === 'done'
        ? 'border-brand/30 bg-brand text-white'
        : state === 'offline'
          ? 'border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309]'
          : state === 'error'
            ? 'border-[#DC2626]/30 bg-[#DC2626]/10 text-[#B91C1C]'
            : 'border-slate-200 bg-slate-50 text-slate-400';
  const word =
    state === 'active'
      ? 'Calling…'
      : state === 'done'
        ? 'Done'
        : state === 'offline'
          ? 'Offline'
          : state === 'error'
            ? 'Failed'
            : 'Waiting';
  return (
    <span
      className={cx(
        'inline-flex items-center gap-2 rounded-[10px] border px-3 py-2 text-xs font-bold',
        stateClass,
      )}
    >
      {state === 'active' ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      ) : (
        <Icon className="h-3.5 w-3.5" aria-hidden />
      )}
      {label}
      <span className="text-[10px] font-semibold uppercase tracking-wide opacity-80">{word}</span>
    </span>
  );
}

export default function AskPage() {
  const {
    bankId,
    suppliers,
    events,
    memoryStatus,
    memoryError,
    memoryRequest,
    resetVersion,
  } = useStore();

  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [steps, setSteps] = useState<AskSteps>(IDLE_ASK_STEPS);
  const [answer, setAnswer] = useState<AskAnswer | null>(null);

  const tokenRef = useRef(0);
  const lastResetRef = useRef(resetVersion);

  useEffect(() => {
    if (lastResetRef.current === resetVersion) return;
    lastResetRef.current = resetVersion;
    tokenRef.current += 1;
    setLoading(false);
    setAnswer(null);
    setSteps(IDLE_ASK_STEPS);
    setInput('');
    setError(null);
  }, [resetVersion]);

  const seeding = memoryStatus === 'checking' || memoryStatus === 'seeding';

  const ask = async (questionOverride?: string) => {
    if (loading) return;
    const q = (questionOverride ?? input).trim();
    if (!q) {
      setError('Type a question first.');
      return;
    }
    if (questionOverride !== undefined) setInput(questionOverride);
    setError(null);

    const token = ++tokenRef.current;
    setLoading(true);
    setAnswer(null);
    setSteps(IDLE_ASK_STEPS);

    const mentioned = findMentionedSuppliers(q, suppliers);
    const directSupplier = mentioned[0] ?? null;
    const wantsReplacement = REPLACE_RE.test(q) && Boolean(directSupplier);
    const codeAlternatives =
      wantsReplacement && directSupplier
        ? findAlternativesList(directSupplier, suppliers, events, 3)
        : [];

    const finishOffline = (reason: string) => {
      if (tokenRef.current !== token) return;
      const local = localAnswer(q, suppliers, events);
      setSteps({ recall: 'offline', reflect: 'offline' });
      setLoading(false);
      setAnswer({
        question: q,
        source: 'offline',
        text: local.text,
        facts: local.memoryFacts,
        factOrigin: 'local',
        alternatives: local.alternatives,
        askedAt: clockTime(new Date()),
        bankId,
        offlineReason: reason,
      });
    };

    if (memoryStatus === 'offline') {
      finishOffline(memoryError ?? 'Hindsight is unreachable.');
      return;
    }
    if (memoryStatus !== 'online') {
      setLoading(false);
      return;
    }

    const scopeSupplierId =
      directSupplier && !wantsReplacement ? directSupplier.id : undefined;

    // 1. Recall: fetch the evidence.
    setSteps({ recall: 'active', reflect: 'idle' });
    const recallRes = await memoryRequest<RecallResponse>('/api/recall', {
      bankId,
      query: q,
      ...(scopeSupplierId ? { supplierId: scopeSupplierId } : {}),
    });
    if (tokenRef.current !== token) return;
    if (!recallRes.ok) {
      finishOffline(recallRes.error);
      return;
    }
    await sleep(260);
    if (tokenRef.current !== token) return;

    // 2. Reflect: reason over the recalled memories.
    setSteps({ recall: 'done', reflect: 'active' });
    const reflectRes = await memoryRequest<ReflectResponse>('/api/reflect', {
      bankId,
      query: q,
      ...(scopeSupplierId ? { supplierId: scopeSupplierId } : {}),
      context: 'Ask VendorTrace',
    });
    if (tokenRef.current !== token) return;
    if (!reflectRes.ok) {
      finishOffline(reflectRes.error);
      return;
    }
    await sleep(160);
    if (tokenRef.current !== token) return;

    const recalled = recallRes.data.results ?? [];
    const cited = reflectRes.data.basedOn ?? [];
    const facts = recalled.length > 0 ? recalled : cited;
    const factOrigin: AskAnswer['factOrigin'] =
      recalled.length > 0 ? 'recall' : cited.length > 0 ? 'reflect' : 'recall';
    let text = (reflectRes.data.text ?? '').trim();
    if (!text) {
      text =
        facts.length === 0
          ? 'Nothing relevant is remembered for that question, so there is no evidence to answer from.'
          : 'Hindsight returned no written reflection. The memories used below are what recall found.';
    }

    setSteps({ recall: 'done', reflect: 'done' });
    setLoading(false);
    setAnswer({
      question: q,
      source: 'hindsight',
      text,
      facts,
      factOrigin,
      alternatives: codeAlternatives,
      askedAt: clockTime(new Date()),
      bankId,
      offlineReason: undefined,
    });
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void ask();
  };

  const online = answer?.source === 'hindsight';

  const factsCaption = !answer
    ? ''
    : online
      ? answer.factOrigin === 'reflect'
        ? `Cited by Hindsight reflect · bank ${answer.bankId}`
        : `Recalled from Hindsight · bank ${answer.bankId}`
      : 'Matched from local events · Hindsight not called';

  const emptyFactsMessage = !answer
    ? ''
    : online
      ? 'Nothing relevant was recalled for this question, so the answer above says so rather than inventing incidents.'
      : 'Nothing relevant was found in local events for this question, so the answer above says so rather than inventing incidents.';

  return (
    <div className="mx-auto max-w-4xl">
      <header>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-brand-soft px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-brand">
          <MessageSquareText className="h-3.5 w-3.5" aria-hidden />
          Ask VendorTrace
        </span>
        <h1 className="mt-4 text-3xl font-extrabold leading-[1.12] tracking-tight text-ink sm:text-4xl">
          Ask anything about your supplier memory
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-slate-600 sm:text-base">
          Every answer cites dates, shows the memories used and says so when nothing relevant is
          remembered. Ask recall fetches evidence; Ask reflect reasons over it.
        </p>
      </header>

      {/* Ask panel */}
      <section className="mt-7 rounded-card border border-slate-200/80 bg-white p-5 shadow-card sm:p-6">
        <form onSubmit={handleSubmit}>
          <label htmlFor="ask-input" className="mb-1.5 block text-sm font-semibold text-slate-700">
            Your question
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start">
            <textarea
              id="ask-input"
              rows={2}
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  if (!loading && !seeding) void ask();
                }
              }}
              placeholder="e.g. What has Sri Lakshmi Steel promised us?"
              className={cx(inputClass, 'min-h-[74px] flex-1 resize-y')}
              aria-invalid={Boolean(error)}
              disabled={seeding}
            />
            <button
              type="submit"
              className={cx(btnPrimary, 'h-[46px] shrink-0 px-5 sm:mt-0')}
              disabled={loading || seeding}
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Asking…
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" aria-hidden />
                  Ask
                </>
              )}
            </button>
          </div>
          {error ? <p className={errorClass}>{error}</p> : null}
          {seeding ? (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-brand">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Seeding supplier memory into Hindsight. Asking unlocks as soon as seeding finishes.
            </p>
          ) : null}

          <div className="mt-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
              Suggested questions
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {SUGGESTED_QUESTIONS.map((question) => (
                <button
                  key={question}
                  type="button"
                  onClick={() => void ask(question)}
                  disabled={loading || seeding}
                  className="group inline-flex items-center justify-between gap-2 rounded-[10px] border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs font-semibold text-slate-700 transition hover:border-brand/30 hover:bg-brand-soft hover:text-brand focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/15 disabled:cursor-not-allowed disabled:opacity-55 sm:justify-start"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden />
                  <span>{question}</span>
                </button>
              ))}
            </div>
          </div>
        </form>
      </section>

      {/* Loading state */}
      {loading ? (
        <section
          className="mt-5 rounded-card border-2 border-brand/20 bg-white p-5 shadow-lift sm:p-6"
          aria-busy="true"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
                <Sparkles className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <div className="skeleton h-4 w-32 rounded-full" />
                <div className="skeleton mt-1.5 h-3 w-44 rounded-full" />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StepChip label="Recall" state={steps.recall} icon={Search} />
              <ChevronRight className="h-4 w-4 text-slate-300" aria-hidden />
              <StepChip label="Reflect" state={steps.reflect} icon={Lightbulb} />
            </div>
          </div>
          <div className="mt-5 space-y-2.5">
            <div className="skeleton h-4 w-full rounded-full" />
            <div className="skeleton h-4 w-11/12 rounded-full" />
            <div className="skeleton h-4 w-4/5 rounded-full" />
            <div className="skeleton h-4 w-2/3 rounded-full" />
          </div>
          <p className="mt-4 text-xs font-medium text-slate-500">
            {steps.reflect === 'active'
              ? 'Reflecting over the recalled memories — finding repeat patterns, seasonal slips and broken promises…'
              : 'Recalling dated memories from Hindsight…'}
          </p>
        </section>
      ) : null}

      {/* Answer */}
      {answer ? (
        <section
          aria-live="polite"
          className={cx(
            'mt-5 overflow-hidden rounded-card bg-white shadow-lift',
            online ? 'border-2 border-brand/20' : 'border-2 border-[#D97706]/25',
          )}
        >
          <div
            className={cx(
              'flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-white sm:px-6',
              online
                ? 'bg-gradient-to-r from-brand to-brand-dark'
                : 'bg-gradient-to-r from-[#B45309] to-[#92400E]',
            )}
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-white/15 text-white">
                {online ? (
                  <Sparkles className="h-4 w-4" aria-hidden />
                ) : (
                  <CloudOff className="h-4 w-4" aria-hidden />
                )}
              </span>
              <div>
                <h2 className="text-base font-bold tracking-tight">
                  {online ? 'Hindsight answer' : 'Offline templated answer'}
                </h2>
                <p className="text-xs text-white/80">
                  {online
                    ? `Recall + Reflect · bank ${answer.bankId}`
                    : 'Local events + template · not Hindsight output'}
                </p>
              </div>
            </div>
            <span
              className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white"
              title={!online && answer.offlineReason ? answer.offlineReason : undefined}
            >
              {online ? 'On · Hindsight live' : 'Offline memory'}
            </span>
          </div>

          <div className="p-5 sm:p-6">
            <div className="flex items-start gap-2.5">
              <MessageSquareText className="mt-1 h-4 w-4 shrink-0 text-brand" aria-hidden />
              <h3 className="text-base font-bold leading-snug tracking-tight text-ink">
                {answer.question}
              </h3>
            </div>
            <p className="mt-1 pl-[26px] text-[11px] font-medium text-slate-400">
              Asked at {answer.askedAt}
            </p>

            <div
              className={cx(
                'mt-4 rounded-[10px] border p-4 sm:p-5',
                online
                  ? 'border-brand/15 bg-brand-soft/45'
                  : 'border-[#D97706]/20 bg-[#FFFBEB]',
              )}
            >
              <p
                className={cx(
                  'mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em]',
                  online ? 'text-brand' : 'text-[#92400E]',
                )}
              >
                {online ? (
                  <>
                    <Lightbulb className="h-3.5 w-3.5" aria-hidden />
                    Reflect answer
                  </>
                ) : (
                  <>
                    <TriangleAlert className="h-3.5 w-3.5" aria-hidden />
                    Templated from local events
                  </>
                )}
              </p>
              <RichText
                text={answer.text}
                className="space-y-2.5 text-[15px] leading-relaxed text-slate-700"
              />
            </div>

            {/* Memories used */}
            <div className="mt-6 border-t border-slate-100 pt-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand">
                    <Search className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  Memories used
                  <span
                    className={cx(
                      'rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                      online ? 'bg-brand-soft text-brand' : 'bg-[#D97706]/10 text-[#B45309]',
                    )}
                  >
                    {answer.facts.length}
                  </span>
                </h3>
                <p className="text-[11px] font-medium text-slate-500">{factsCaption}</p>
              </div>
              {answer.facts.length === 0 ? (
                <div className="mt-3 flex items-start gap-2 rounded-[10px] border border-dashed border-slate-300 bg-slate-50/70 px-4 py-4 text-sm leading-relaxed text-slate-600">
                  <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                  <p>
                    <strong className="font-semibold text-slate-700">No memories matched.</strong>{' '}
                    {emptyFactsMessage}
                  </p>
                </div>
              ) : (
                <MemoryFactList facts={answer.facts} source={answer.source} className="mt-3" />
              )}
            </div>

            {/* Replacement options */}
            {answer.alternatives.length > 0 ? (
              <div className="mt-6 border-t border-slate-100 pt-5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand">
                      <Building2 className="h-3.5 w-3.5" aria-hidden />
                    </span>
                    Replacement options from the register
                  </h3>
                  <p className="text-[11px] font-medium text-slate-500">
                    Risk scores computed in code from stored events
                  </p>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {answer.alternatives.map((alt) => (
                    <Link
                      key={alt.supplier.id}
                      href={`/suppliers/${alt.supplier.id}`}
                      className="group rounded-[10px] border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition hover:border-brand/30 hover:bg-brand-soft/30"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-ink group-hover:text-brand">
                            {alt.supplier.name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {alt.supplier.category} · {alt.supplier.city}
                          </p>
                        </div>
                        <RiskBadge band={alt.band} score={alt.score} size="sm" />
                      </div>
                      <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                        {alt.reason || `Same category (${alt.supplier.category}) · lower risk score`}.
                      </p>
                      <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-bold text-brand">
                        Open memory profile
                        <ArrowRight className="h-3 w-3 transition group-hover:translate-x-0.5" aria-hidden />
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Idle hint */}
      {!loading && !answer ? (
        <section className="mt-5 rounded-card border border-dashed border-slate-300 bg-white/70 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
              <Sparkles className="h-4 w-4" aria-hidden />
            </span>
            <div>
              <h2 className="text-sm font-bold text-ink">How Ask works</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Pick a suggested question or ask your own. VendorTrace recalls the relevant dated
                memories, reflects over them with the procurement risk advisor instruction, and
                lists every memory it used. If nothing relevant is remembered, it says so — it
                never invents incidents.
              </p>
              <p className="mt-2 text-xs text-slate-500">
                Try naming a supplier, a category or a promise. Questions about a single supplier
                are scoped to that supplier&apos;s memories.
              </p>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
