import type { EventType, MemoryFact, MemorySource } from '@/lib/types';
import { eventTypeLabel, formatDate, memoryFactDate } from '@/lib/format';
import { CalendarDays, CloudOff } from 'lucide-react';
import { EventTypeIcon, EVENT_ICONS } from './EventTypeIcon';
import { cx } from '@/lib/cn';

function factMeta(fact: MemoryFact): {
  label: string;
  eventType?: EventType;
  profile?: boolean;
} {
  if (fact.metadata?.kind === 'supplier-profile') {
    return { label: 'Supplier profile', profile: true };
  }
  if (fact.metadata?.kind === 'pre-order-check') {
    return { label: 'Pre-order check' };
  }
  if (fact.type?.startsWith('local:')) {
    const eventType = fact.type.slice('local:'.length) as EventType;
    return {
      label: eventTypeLabel(eventType),
      eventType: EVENT_ICONS[eventType] ? eventType : undefined,
    };
  }
  if (fact.type === 'world') return { label: 'Fact' };
  if (fact.type === 'experience') return { label: 'Event' };
  if (fact.type === 'observation') return { label: 'Pattern' };
  if (fact.type && fact.type in EVENT_ICONS) {
    return { label: eventTypeLabel(fact.type as EventType), eventType: fact.type as EventType };
  }
  return { label: 'Memory' };
}

export function MemoryFactList({
  facts,
  loading = false,
  source,
  emptyMessage,
  className,
}: {
  facts: MemoryFact[];
  loading?: boolean;
  source: MemorySource;
  emptyMessage?: string;
  className?: string;
}) {
  if (loading) {
    return (
      <div className={cx('space-y-2.5', className)} aria-busy="true" aria-label="Loading memories">
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="rounded-[10px] border border-slate-200/80 bg-white p-3.5"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="skeleton h-3.5 w-24 rounded-full" />
              <div className="skeleton h-4 w-16 rounded-full" />
            </div>
            <div className="mt-3 space-y-2">
              <div className="skeleton h-3.5 w-full rounded-full" />
              <div className="skeleton h-3.5 w-4/5 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (facts.length === 0) {
    return (
      <div
        className={cx(
          'rounded-[10px] border border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-sm text-slate-500',
          className,
        )}
      >
        <div className="flex items-start gap-2">
          <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <span>
            {emptyMessage ??
              (source === 'hindsight'
                ? 'Hindsight returned no relevant memories.'
                : 'No matching local events were found.')}
          </span>
        </div>
      </div>
    );
  }

  return (
    <ol className={cx('space-y-2.5', className)}>
      {facts.map((fact) => {
        const date = memoryFactDate(fact);
        const meta = factMeta(fact);
        return (
          <li
            key={fact.id}
            className="rounded-[10px] border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                {date ? formatDate(date) : 'Undated'}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {meta.eventType ? (
                  <EventTypeIcon type={meta.eventType} size="sm" className="h-4! w-4!" />
                ) : null}
                {meta.label}
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">{fact.text}</p>
          </li>
        );
      })}
    </ol>
  );
}
