import type {
  RiskBand,
  ScoreBreakdownItem,
  ScoreResult,
  SupplierEvent,
  Verdict,
} from './types';
import { TODAY } from './format';

function parseDateUTC(date: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return Number.NaN;
  const [, y, m, d] = match;
  return Date.UTC(Number(y), Number(m) - 1, Number(d));
}

/** Whole days from `from` date string to `to` date string. */
export function daysBetween(from: string, to: string): number {
  const a = parseDateUTC(from);
  const b = parseDateUTC(to);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function eventAgeDays(event: Pick<SupplierEvent, 'date'>, today: string = TODAY): number {
  return daysBetween(event.date, today);
}

/** 0–90 days old: full weight. 91–180: half weight. Older: zero (but stays in memory). */
export function weightForAge(ageDays: number): number {
  if (ageDays < 0) return 0;
  if (ageDays <= 90) return 1;
  if (ageDays <= 180) return 0.5;
  return 0;
}

export function basePointsForEvent(event: SupplierEvent): number {
  switch (event.type) {
    case 'late':
      return (event.daysLate ?? 0) >= 15 ? 12 : 8;
    case 'quality':
      return 12;
    case 'price':
      return (event.pct ?? 0) > 5 ? 8 : 0;
    case 'compliance':
      return 20;
    case 'comms':
      return 4;
    case 'on_time':
      return -3;
    case 'note':
    default:
      return 0;
  }
}

export function eventContribution(event: SupplierEvent, today: string = TODAY): number {
  const age = eventAgeDays(event, today);
  return basePointsForEvent(event) * weightForAge(age);
}

export function clampScore(value: number): number {
  return Math.min(100, Math.max(0, value));
}

export function riskBandForScore(score: number): RiskBand {
  if (score >= 60) return 'High';
  if (score >= 30) return 'Watch';
  return 'Low';
}

export function verdictForBand(band: RiskBand): Verdict {
  switch (band) {
    case 'Low':
      return 'Proceed';
    case 'Watch':
      return 'Proceed with conditions';
    case 'High':
      return 'Avoid';
  }
}

export function computeScore(
  events: SupplierEvent[],
  supplierId: string,
  today: string = TODAY,
): ScoreResult {
  const breakdown: ScoreBreakdownItem[] = events
    .filter((event) => event.supplierId === supplierId)
    .map((event) => {
      const ageDays = eventAgeDays(event, today);
      const weight = weightForAge(ageDays);
      const basePoints = basePointsForEvent(event);
      return {
        event,
        ageDays,
        weight,
        basePoints,
        points: basePoints * weight,
        counted: weight > 0 && basePoints !== 0,
      };
    })
    .sort((a, b) => (a.event.date < b.event.date ? 1 : a.event.date > b.event.date ? -1 : 0));

  const raw = breakdown.reduce((sum, item) => sum + item.points, 0);
  const score = Math.round(clampScore(raw) * 100) / 100;
  const band = riskBandForScore(score);
  return {
    supplierId,
    score,
    band,
    verdict: verdictForBand(band),
    breakdown,
  };
}

export function sortEventsNewestFirst(events: SupplierEvent[]): SupplierEvent[] {
  return [...events].sort((a, b) => {
    if (a.date === b.date) return a.id.localeCompare(b.id);
    return a.date < b.date ? 1 : -1;
  });
}
