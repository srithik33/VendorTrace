import {
  Check,
  ChevronRight,
  CloudOff,
  Database,
  Lightbulb,
  Loader2,
  Search,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { cx } from '@/lib/cn';

export type StepState = 'idle' | 'active' | 'done' | 'offline' | 'error';

export type MemorySteps = {
  retain: StepState;
  recall: StepState;
  reflect: StepState;
};

const STEP_DEFS: Array<{
  key: keyof MemorySteps;
  label: string;
  icon: LucideIcon;
  doneWord: string;
}> = [
  { key: 'retain', label: 'Retain', icon: Database, doneWord: 'Stored' },
  { key: 'recall', label: 'Recall', icon: Search, doneWord: 'Recalled' },
  { key: 'reflect', label: 'Reflect', icon: Lightbulb, doneWord: 'Reasoned' },
];

function stateClasses(state: StepState): string {
  switch (state) {
    case 'active':
      return 'border-brand bg-brand-soft text-brand shadow-sm step-active';
    case 'done':
      return 'border-brand/30 bg-brand text-white shadow-sm';
    case 'offline':
      return 'border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309]';
    case 'error':
      return 'border-[#DC2626]/30 bg-[#DC2626]/10 text-[#B91C1C]';
    case 'idle':
    default:
      return 'border-slate-200 bg-slate-50 text-slate-500';
  }
}

function statusWord(state: StepState, doneWord: string): string {
  switch (state) {
    case 'active':
      return 'Calling…';
    case 'done':
      return doneWord;
    case 'offline':
      return 'Offline';
    case 'error':
      return 'Failed';
    case 'idle':
    default:
      return 'Waiting';
  }
}

export function MemoryStepStrip({
  steps,
  offline,
  caption,
}: {
  steps: MemorySteps;
  offline?: boolean;
  caption?: string;
}) {
  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
        {STEP_DEFS.map((definition, index) => {
          const state = steps[definition.key];
          const Icon = definition.icon;
          return (
            <div key={definition.key} className="flex flex-1 items-center gap-1.5">
              <div
                className={cx(
                  'flex flex-1 items-center gap-2.5 rounded-[10px] border px-3 py-2.5 transition-colors',
                  stateClasses(state),
                )}
                aria-live="polite"
              >
                <span
                  className={cx(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                    state === 'done'
                      ? 'bg-white/20 text-white'
                      : state === 'active'
                        ? 'bg-white text-brand'
                        : state === 'offline'
                          ? 'bg-white/70 text-[#B45309]'
                          : state === 'error'
                            ? 'bg-white/70 text-[#B91C1C]'
                            : 'bg-white text-slate-400',
                  )}
                >
                  {state === 'active' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : state === 'done' ? (
                    <Check className="h-4 w-4" aria-hidden />
                  ) : state === 'offline' ? (
                    <CloudOff className="h-4 w-4" aria-hidden />
                  ) : state === 'error' ? (
                    <TriangleAlert className="h-4 w-4" aria-hidden />
                  ) : (
                    <Icon className="h-4 w-4" aria-hidden />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-bold leading-tight">
                    {definition.label}
                    <span className="hidden text-[10px] font-semibold uppercase tracking-wide opacity-70 sm:inline">
                      · {statusWord(state, definition.doneWord)}
                    </span>
                  </span>
                  <span className="block text-[10px] font-medium opacity-80 sm:hidden">
                    {statusWord(state, definition.doneWord)}
                  </span>
                </span>
              </div>
              {index < STEP_DEFS.length - 1 ? (
                <ChevronRight className="hidden h-4 w-4 shrink-0 text-slate-300 sm:block" aria-hidden />
              ) : null}
            </div>
          );
        })}
      </div>
      <p
        className={cx(
          'mt-2 text-xs font-medium',
          offline ? 'text-[#B45309]' : 'text-slate-500',
        )}
      >
        {caption ??
          (offline
            ? 'Offline memory — Hindsight was unreachable, so these steps used local events and templates.'
            : 'Retain, Recall and Reflect are real Hindsight calls on memory bank vendortrace-demo.')}
      </p>
    </div>
  );
}
