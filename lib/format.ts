import type { EventType, MemoryFact, RiskBand, Verdict } from './types';

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const TODAY = '2026-12-17';
export const TODAY_LABEL = '17 Dec 2026';

/** Format an ISO date (YYYY-MM-DD) as "19 Nov 2026" without timezone drift. */
export function formatDate(date: string | null | undefined): string {
  if (!date) return 'Undated';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return date;
  const [, y, m, d] = match;
  const monthIndex = Number(m) - 1;
  const month = MONTHS[monthIndex] ?? m;
  return `${Number(d)} ${month} ${y}`;
}

export function formatDateLong(date: string | null | undefined): string {
  if (!date) return 'Undated';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return date;
  const [, y, m, d] = match;
  const month = MONTHS_LONG[Number(m) - 1] ?? m;
  return `${Number(d)} ${month} ${y}`;
}

/** Indian digit grouping with the rupee symbol, e.g. ₹8,40,000 */
export function formatINR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  const hasPaise = Math.abs(amount % 1) > 0.0001;
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: hasPaise ? 2 : 0,
    minimumFractionDigits: hasPaise ? 2 : 0,
  }).format(amount);
  return `₹${formatted}`;
}

export function formatPct(pct: number): string {
  const rounded = Number.isInteger(pct) ? String(pct) : pct.toFixed(1);
  return `${pct > 0 ? '+' : ''}${rounded}%`;
}

export function formatScore(score: number): string {
  const rounded = Math.round(score * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function formatDelta(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  if (rounded > 0) return `+${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}`;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export const EVENT_TYPE_LABEL: Record<EventType, string> = {
  on_time: 'On-time delivery',
  late: 'Late delivery',
  quality: 'Quality rejection',
  price: 'Price change',
  compliance: 'Compliance expired',
  comms: 'Communication delay',
  note: 'Promise or note',
};

export function eventTypeLabel(type: EventType): string {
  return EVENT_TYPE_LABEL[type] ?? type;
}

export function bandColorClasses(band: RiskBand): {
  badge: string;
  dot: string;
  text: string;
  ring: string;
  soft: string;
} {
  switch (band) {
    case 'Low':
      return {
        badge: 'border-[#16A34A]/25 bg-[#16A34A]/10 text-[#15803D]',
        dot: 'bg-[#16A34A]',
        text: 'text-[#15803D]',
        ring: 'ring-[#16A34A]/20',
        soft: 'bg-[#16A34A]/10',
      };
    case 'Watch':
      return {
        badge: 'border-[#D97706]/25 bg-[#D97706]/10 text-[#B45309]',
        dot: 'bg-[#D97706]',
        text: 'text-[#B45309]',
        ring: 'ring-[#D97706]/20',
        soft: 'bg-[#D97706]/10',
      };
    case 'High':
      return {
        badge: 'border-[#DC2626]/25 bg-[#DC2626]/10 text-[#B91C1C]',
        dot: 'bg-[#DC2626]',
        text: 'text-[#B91C1C]',
        ring: 'ring-[#DC2626]/20',
        soft: 'bg-[#DC2626]/10',
      };
  }
}

export function verdictTone(verdict: Verdict): {
  classes: string;
  dot: string;
  icon: 'check' | 'alert' | 'ban';
} {
  switch (verdict) {
    case 'Proceed':
      return {
        classes: 'border-[#16A34A]/30 bg-[#16A34A]/10 text-[#15803D]',
        dot: 'bg-[#16A34A]',
        icon: 'check',
      };
    case 'Proceed with conditions':
      return {
        classes: 'border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309]',
        dot: 'bg-[#D97706]',
        icon: 'alert',
      };
    case 'Avoid':
      return {
        classes: 'border-[#DC2626]/30 bg-[#DC2626]/10 text-[#B91C1C]',
        dot: 'bg-[#DC2626]',
        icon: 'ban',
      };
  }
}

export function clockTime(date: Date | string | null | undefined): string {
  if (!date) return '';
  const parsed = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Pick the most useful date for a recalled memory:
 * occurred date first, then a date written in the fact text, then mention date.
 */
export function memoryFactDate(fact: MemoryFact): string | null {
  const source = fact.occurredStart || fact.occurredEnd || fact.date || null;
  if (source) {
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(source);
    if (match) return match[1];
    const parsed = new Date(source);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  const inText = /(\d{4}-\d{2}-\d{2})/.exec(fact.text);
  if (inText) return inText[1];
  if (fact.mentionedAt) {
    const parsed = new Date(fact.mentionedAt);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  return null;
}

export function pluralize(count: number, word: string, plural?: string): string {
  return `${count} ${count === 1 ? word : (plural ?? `${word}s`)}`;
}

export function trimTrailingPunctuation(text: string): string {
  return text.trim().replace(/[.\s]+$/, '');
}

export function sentenceWithPeriod(text: string): string {
  const clean = text.trim();
  if (!clean) return '';
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
}
