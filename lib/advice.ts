import type {
  Alternative,
  RiskBand,
  Supplier,
  SupplierEvent,
  Verdict,
} from './types';
import { TODAY } from './format';
import { computeScore, eventContribution, riskBandForScore, verdictForBand } from './scoring';

export function verdictForScore(score: number): { verdict: Verdict; band: RiskBand } {
  const band = riskBandForScore(score);
  return { verdict: verdictForBand(band), band };
}

function activeEvents(events: SupplierEvent[], supplierId: string): SupplierEvent[] {
  return events
    .filter((event) => event.supplierId === supplierId)
    .filter((event) => eventContribution(event, TODAY) !== 0 || event.type === 'note')
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Code-generated safeguards that match the risk band and active event types. */
export function buildConditions(
  supplier: Supplier,
  events: SupplierEvent[],
  band: RiskBand,
): string[] {
  const relevant = activeEvents(events, supplier.id);
  const conditions: string[] = [];

  const hasCompliance =
    relevant.some((event) => event.type === 'compliance') ||
    (supplier.certExpiry <= TODAY && band !== 'Low');
  const hasQuality = relevant.some((event) => event.type === 'quality');
  const hasLate = relevant.some((event) => event.type === 'late');
  const hasPrice = relevant.some((event) => event.type === 'price' && (event.pct ?? 0) > 5);
  const hasComms = relevant.some((event) => event.type === 'comms');
  const hasPromise = relevant.some(
    (event) => event.type === 'note' && /promis/i.test(event.note),
  );

  if (hasCompliance) {
    conditions.push('Verify the renewed compliance certificate before releasing the PO.');
  }
  if (hasQuality) {
    conditions.push('Inspect goods on arrival and release payment only after quality acceptance.');
  }
  if (hasLate || hasPromise) {
    conditions.push(
      'Get a written dispatch date with a late-delivery penalty clause; do not rely on verbal promises.',
    );
  }
  if (hasPrice) {
    conditions.push('Lock the agreed price in writing before raising the PO.');
  }
  if (hasComms) {
    conditions.push('Confirm one point of contact and follow up every commitment in writing.');
  }

  if (band === 'High') {
    // For Avoid, keep the strongest mitigations even if the list grows beyond five.
    return conditions;
  }
  return conditions.slice(0, 4);
}

function activeNegativeCount(supplierId: string, events: SupplierEvent[]): number {
  return events.filter(
    (event) =>
      event.supplierId === supplierId &&
      event.type !== 'on_time' &&
      event.type !== 'note' &&
      eventContribution(event, TODAY) > 0,
  ).length;
}

function onTimeCount(supplierId: string, events: SupplierEvent[]): number {
  return events.filter(
    (event) => event.supplierId === supplierId && event.type === 'on_time',
  ).length;
}

/** Best alternative: same category and lowest risk, else lowest-risk supplier overall. */
export function findAlternative(
  current: Supplier,
  suppliers: Supplier[],
  events: SupplierEvent[],
): Alternative | null {
  const others = suppliers.filter((supplier) => supplier.id !== current.id);
  if (others.length === 0) return null;

  const scored = others
    .map((supplier) => ({
      supplier,
      result: computeScore(events, supplier.id, TODAY),
      negatives: activeNegativeCount(supplier.id, events),
      onTime: onTimeCount(supplier.id, events),
    }))
    .sort((a, b) => {
      if (a.result.score !== b.result.score) return a.result.score - b.result.score;
      if (a.negatives !== b.negatives) return a.negatives - b.negatives;
      if (a.onTime !== b.onTime) return b.onTime - a.onTime;
      return a.supplier.name.localeCompare(b.supplier.name);
    });

  const sameCategory = scored.filter(
    (item) => item.supplier.category.toLowerCase() === current.category.toLowerCase(),
  );

  if (sameCategory.length > 0) {
    const pick = sameCategory[0];
    return {
      supplier: pick.supplier,
      score: pick.result.score,
      band: pick.result.band,
      sameCategory: true,
      reason: `Same category (${current.category}) · lowest risk score`,
    };
  }

  const pick = scored[0];
  return {
    supplier: pick.supplier,
    score: pick.result.score,
    band: pick.result.band,
    sameCategory: false,
    reason: `No other ${current.category} supplier on file · lowest-risk supplier in the register`,
  };
}

export function findAlternativesList(
  current: Supplier,
  suppliers: Supplier[],
  events: SupplierEvent[],
  limit = 3,
): Alternative[] {
  const primary = findAlternative(current, suppliers, events);
  if (!primary) return [];
  const others = suppliers
    .filter((supplier) => supplier.id !== current.id && supplier.id !== primary.supplier.id)
    .map((supplier) => {
      const result = computeScore(events, supplier.id, TODAY);
      return {
        supplier,
        score: result.score,
        band: result.band,
        sameCategory:
          supplier.category.toLowerCase() === current.category.toLowerCase(),
        reason: '',
      };
    })
    .filter(
      (item) => primary.sameCategory && item.sameCategory,
    )
    .sort((a, b) => a.score - b.score || a.supplier.name.localeCompare(b.supplier.name))
    .slice(0, Math.max(0, limit - 1));

  return [primary, ...others];
}
