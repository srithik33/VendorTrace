import type {
  Alternative,
  MemoryFact,
  Supplier,
  SupplierEvent,
} from './types';
import { findAlternative, findAlternativesList } from './advice';
import {
  eventTypeLabel,
  formatDate,
  formatPct,
  formatScore,
  TODAY,
  trimTrailingPunctuation,
} from './format';
import {
  computeScore,
  daysBetween,
  eventAgeDays,
  eventContribution,
  sortEventsNewestFirst,
  weightForAge,
} from './scoring';
import { eventToMemorySentence } from './memoryText';

/** Memory Off: templated answer using only name, category and city. */
export function templatedOffAnswer(supplier: Supplier): string {
  return `${supplier.name} is a ${supplier.category.toLowerCase()} supplier based in ${supplier.city}. Memory is off, so VendorTrace can only see the supplier's name, category and city — no delivery history, quality record, price changes or promises are considered.`;
}

function supplierEvents(events: SupplierEvent[], supplierId: string): SupplierEvent[] {
  return sortEventsNewestFirst(events.filter((event) => event.supplierId === supplierId));
}

function lateDaysText(event: SupplierEvent): string {
  const days = event.daysLate ?? 0;
  return days === 1 ? '1 day late' : `${days} days late`;
}

function eventWithNote(event: SupplierEvent): string {
  const note = trimTrailingPunctuation(event.note);
  return note ? `, ${note}` : '';
}

/** Local, templated pattern summary built only from stored events. */
export function localReflectForSupplier(supplier: Supplier, events: SupplierEvent[]): string {
  const mine = supplierEvents(events, supplier.id);
  if (mine.length === 0) {
    return `No delivery, quality, price, compliance or promise records are stored for ${supplier.name}. Evidence is thin, so treat the risk as unknown.`;
  }

  const sentences: string[] = [];

  const lateEvents = mine.filter((event) => event.type === 'late');
  const qualityEvents = mine.filter((event) => event.type === 'quality');
  const priceRises = mine.filter((event) => event.type === 'price' && (event.pct ?? 0) > 5);
  const complianceEvents = mine.filter((event) => event.type === 'compliance');
  const commsEvents = mine.filter((event) => event.type === 'comms');
  const noteEvents = mine.filter((event) => event.type === 'note');
  const promiseEvents = noteEvents.filter((event) => /promis/i.test(event.note));
  const ordinaryNotes = noteEvents.filter((event) => !/promis/i.test(event.note));
  const onTimeEvents = mine.filter((event) => event.type === 'on_time');

  for (const promise of promiseEvents) {
    const laterLate = lateEvents
      .filter((event) => event.date >= promise.date)
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    if (laterLate.length > 0) {
      sentences.push(
        `Broken promise: on ${formatDate(promise.date)}, ${trimTrailingPunctuation(promise.note)}; later delivered ${lateDaysText(laterLate[0])} on ${formatDate(laterLate[0].date)}.`,
      );
    } else {
      sentences.push(
        `Open promise: on ${formatDate(promise.date)}, ${trimTrailingPunctuation(promise.note)}; no later late delivery is recorded yet.`,
      );
    }
  }

  const seasonalLate = lateEvents.filter((event) => {
    const month = Number(event.date.slice(5, 7));
    return month === 10 || month === 11;
  });

  if (lateEvents.length > 0) {
    if (seasonalLate.length >= 2) {
      const list = seasonalLate
        .slice()
        .sort((a, b) => (a.date < b.date ? 1 : -1))
        .map(
          (event) =>
            `${formatDate(event.date)} (${lateDaysText(event)}${eventWithNote(event)})`,
        )
        .join(', ');
      const oldCount = seasonalLate.filter((event) => eventAgeDays(event) > 180).length;
      sentences.push(
        `Repeat Oct–Nov slips: ${seasonalLate.length} of ${lateEvents.length} late deliveries fell in Oct–Nov — ${list}.${oldCount > 0 ? ` The ${oldCount === 1 ? 'older slip is' : `${oldCount} older slips are`} outside the 180-day score window but still remembered.` : ''}`,
      );
    } else {
      const list = lateEvents
        .slice(0, 4)
        .map(
          (event) =>
            `${lateDaysText(event)} on ${formatDate(event.date)}${eventWithNote(event)}`,
        )
        .join('; ');
      sentences.push(`Late deliveries on record (${lateEvents.length}): ${list}.`);
    }
  }

  if (qualityEvents.length >= 2) {
    const list = qualityEvents
      .slice()
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .map(
        (event) =>
          `${formatDate(event.date)}${trimTrailingPunctuation(event.note) ? ` (${trimTrailingPunctuation(event.note)})` : ''}`,
      )
      .join('; ');
    sentences.push(`Repeat quality rejections (${qualityEvents.length}): ${list}.`);
  } else if (qualityEvents.length === 1) {
    const event = qualityEvents[0];
    const note = trimTrailingPunctuation(event.note);
    sentences.push(
      `Quality rejection on ${formatDate(event.date)}${note ? `: ${note}` : ''}.`,
    );
  }

  if (complianceEvents.length > 0) {
    const first = complianceEvents[0];
    const note = trimTrailingPunctuation(first.note);
    sentences.push(
      `Compliance issue on ${formatDate(first.date)}: ${note || 'certificate expired'}.`,
    );
  } else if (supplier.certExpiry <= TODAY) {
    sentences.push(`Compliance certificate expired on ${formatDate(supplier.certExpiry)}.`);
  }

  if (priceRises.length >= 2) {
    const list = priceRises
      .slice()
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .map((event) => `${formatPct(event.pct ?? 0)} on ${formatDate(event.date)}`)
      .join(' and ');
    sentences.push(`Repeat price rises: ${list}.`);
  } else if (priceRises.length === 1) {
    const event = priceRises[0];
    sentences.push(`Price rise of ${formatPct(event.pct ?? 0)} on ${formatDate(event.date)}.`);
  }

  if (commsEvents.length > 0) {
    const event = commsEvents[0];
    const note = trimTrailingPunctuation(event.note);
    sentences.push(
      `Communication delay on ${formatDate(event.date)}${note ? `: ${note}` : ''}.`,
    );
  }

  for (const note of ordinaryNotes.slice(0, 2)) {
    sentences.push(
      `Note on ${formatDate(note.date)}: ${trimTrailingPunctuation(note.note)}.`,
    );
  }

  if (onTimeEvents.length > 0) {
    const clean = onTimeEvents.filter(
      (event) => event.type === 'on_time' && !lateEvents.length && !qualityEvents.length,
    );
    if (sentences.length === 0 || clean.length === onTimeEvents.length) {
      const list = onTimeEvents
        .slice(0, 4)
        .map((event) => formatDate(event.date))
        .join(', ');
      sentences.push(
        `Clean record: ${onTimeEvents.length} on-time ${onTimeEvents.length === 1 ? 'delivery' : 'deliveries'} (${list}). No late deliveries, rejections, price rises or compliance issues are remembered.`,
      );
    } else {
      sentences.push(
        `Also recorded: ${onTimeEvents.length} on-time ${onTimeEvents.length === 1 ? 'delivery' : 'deliveries'}.`,
      );
    }
  }

  if (sentences.length === 0) {
    return `Records exist for ${supplier.name}, but none of them are risk events. Evidence is thin.`;
  }

  return sentences.join(' ');
}

export function eventToLocalFact(event: SupplierEvent, supplier: Supplier): MemoryFact {
  return {
    id: `local-${event.id}`,
    text: eventToMemorySentence(event, supplier),
    type: `local:${event.type}`,
    date: event.date,
    occurredStart: `${event.date}T00:00:00.000Z`,
    mentionedAt: `${event.date}T00:00:00.000Z`,
    documentId: `event-${event.id}`,
    context: 'local event record',
    tags: [`supplier:${event.supplierId}`],
    metadata: {
      localEventId: event.id,
      eventType: event.type,
      supplierId: event.supplierId,
    },
  };
}

export function localEvidenceForSupplier(
  supplier: Supplier,
  events: SupplierEvent[],
  limit = 10,
): MemoryFact[] {
  return supplierEvents(events, supplier.id)
    .slice(0, limit)
    .map((event) => eventToLocalFact(event, supplier));
}

export type LocalAnswerResult = {
  text: string;
  memoryFacts: MemoryFact[];
  alternatives: Alternative[];
};

const STOPWORDS = new Set([
  'a',
  'about',
  'an',
  'and',
  'any',
  'are',
  'as',
  'at',
  'be',
  'been',
  'by',
  'can',
  'could',
  'did',
  'do',
  'does',
  'for',
  'from',
  'has',
  'have',
  'how',
  'in',
  'is',
  'it',
  'its',
  'me',
  'of',
  'on',
  'or',
  'our',
  'please',
  'remember',
  'remembered',
  'say',
  'tell',
  'that',
  'the',
  'their',
  'them',
  'there',
  'these',
  'they',
  'this',
  'to',
  'us',
  'was',
  'we',
  'were',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'with',
  'would',
  'you',
  'your',
]);

function tokensFor(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
}

export function findMentionedSuppliers(question: string, suppliers: Supplier[]): Supplier[] {
  const lower = question.toLowerCase();
  return suppliers.filter((supplier) => {
    const name = supplier.name.toLowerCase();
    if (lower.includes(name)) return true;
    const parts = name.split(/\s+/);
    if (parts.length >= 2 && lower.includes(`${parts[0]} ${parts[1]}`)) return true;
    const first = parts[0];
    if (first.length >= 4 && lower.includes(first)) return true;
    return false;
  });
}

function summarizeActiveIssues(supplier: Supplier, events: SupplierEvent[]): string {
  const active = events.filter(
    (event) => event.supplierId === supplier.id && eventContribution(event, TODAY) !== 0,
  );
  const quality = active.filter((event) => event.type === 'quality').length;
  const late = active.filter((event) => event.type === 'late').length;
  const price = active.filter((event) => event.type === 'price' && (event.pct ?? 0) > 5).length;
  const compliance = active.some((event) => event.type === 'compliance');
  const comms = active.some((event) => event.type === 'comms');

  const parts: string[] = [];
  if (quality > 0) parts.push(`${quality} quality rejection${quality === 1 ? '' : 's'}`);
  if (compliance) parts.push('a compliance expiry');
  if (late > 0) parts.push(`${late} late deliver${late === 1 ? 'y' : 'ies'}`);
  if (price > 0) parts.push(`${price} price rise${price === 1 ? '' : 's'}`);
  if (comms) parts.push('a communication delay');
  return parts.join(', ');
}

function uniqueFactsFor(
  events: SupplierEvent[],
  suppliers: Supplier[],
  limit = 12,
): MemoryFact[] {
  const facts: MemoryFact[] = [];
  const seen = new Set<string>();
  const sorted = sortEventsNewestFirst(events);
  for (const event of sorted) {
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    const supplier = suppliers.find((item) => item.id === event.supplierId);
    if (supplier) facts.push(eventToLocalFact(event, supplier));
    if (facts.length >= limit) break;
  }
  return facts;
}

function localKeywordAnswer(
  question: string,
  mentioned: Supplier[],
  suppliers: Supplier[],
  events: SupplierEvent[],
): LocalAnswerResult {
  const tokens = tokensFor(question);
  const noRelevant = (extra?: string): LocalAnswerResult => ({
    text:
      extra ??
      'Nothing relevant is remembered for this question in local events. Try naming a supplier or asking about delays, quality, prices, compliance or promises.',
    memoryFacts: [],
    alternatives: [],
  });

  const candidates = mentioned.length
    ? events.filter((event) =>
        mentioned.some((supplier) => supplier.id === event.supplierId),
      )
    : events;

  if (tokens.length === 0) {
    if (mentioned.length === 1) {
      const facts = localEvidenceForSupplier(mentioned[0], events, 6);
      if (facts.length === 0) return noRelevant();
      return {
        text: `Local memory for ${mentioned[0].name}: ${facts.map((fact) => fact.text).join(' ')}`,
        memoryFacts: facts,
        alternatives: [],
      };
    }
    if (mentioned.length === 0) return noRelevant();
  }

  const scored = candidates
    .map((event) => {
      const supplier = suppliers.find((item) => item.id === event.supplierId);
      if (!supplier) return { event, score: 0 };
      const haystack = `${eventToMemorySentence(event, supplier)} ${eventTypeLabel(event.type)} ${event.po ?? ''} ${supplier.name} ${supplier.category} ${supplier.city}`.toLowerCase();
      let score = 0;
      for (const token of tokens) {
        if (haystack.includes(token)) {
          score += 1;
          continue;
        }
        if (token === 'late' || token === 'delayed' || token === 'slip') {
          if (event.type === 'late') score += 1;
        } else if (token === 'delay' || token === 'delays') {
          if (event.type === 'late' || event.type === 'comms') score += 1;
        } else if (token === 'quality' || token === 'rejected' || token === 'rejection') {
          if (event.type === 'quality') score += 1;
        } else if (token === 'price' || token === 'expensive' || token === 'cost') {
          if (event.type === 'price') score += 1;
        } else if (token === 'compliance' || token === 'certificate' || token === 'cert') {
          if (event.type === 'compliance') score += 1;
        } else if (token === 'comms' || token === 'communication' || token === 'reply') {
          if (event.type === 'comms') score += 1;
        }
      }
      return { event, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || (a.event.date < b.event.date ? 1 : -1));

  if (scored.length === 0) {
    if (mentioned.length === 1) {
      const facts = localEvidenceForSupplier(mentioned[0], events, 6);
      if (facts.length > 0) {
        return {
          text: `Local memory for ${mentioned[0].name}: ${facts.map((fact) => fact.text).join(' ')}`,
          memoryFacts: facts,
          alternatives: [],
        };
      }
    }
    return noRelevant();
  }

  const picked = scored.slice(0, 4).map((item) => item.event);
  const facts = uniqueFactsFor(picked, suppliers, 6);
  const sentences = facts.map((fact) => fact.text).join(' ');
  return {
    text: `From local events: ${sentences}`,
    memoryFacts: facts,
    alternatives: [],
  };
}

/** Offline templated answer for Ask VendorTrace, using only local events. */
export function localAnswer(
  question: string,
  suppliers: Supplier[],
  events: SupplierEvent[],
): LocalAnswerResult {
  const q = question.trim();
  if (!q) {
    return {
      text: 'Ask a question about a supplier or a pattern in your supplier memory.',
      memoryFacts: [],
      alternatives: [],
    };
  }
  const lower = q.toLowerCase();
  const mentioned = findMentionedSuppliers(q, suppliers);
  const supplier = mentioned[0] ?? null;

  // "Who can replace X?" / alternatives
  if (/\b(replace|replacement|alternative|substitute|backup|instead)\b/i.test(lower) && supplier) {
    const alternatives = findAlternativesList(supplier, suppliers, events, 3);
    const primary = alternatives[0] ?? findAlternative(supplier, suppliers, events);
    const targetScore = computeScore(events, supplier.id, TODAY);
    const issues = summarizeActiveIssues(supplier, events);
    const targetFacts = localEvidenceForSupplier(supplier, events, 6);
    if (!primary) {
      return {
        text: `No alternative suppliers are in the register for ${supplier.name}.`,
        memoryFacts: targetFacts,
        alternatives: [],
      };
    }
    const altFacts = localEvidenceForSupplier(primary.supplier, events, 4);
    const facts = [...targetFacts, ...altFacts];
    if (primary.sameCategory) {
      const otherSame = alternatives
        .slice(1)
        .filter((item) => item.sameCategory)
        .map(
          (item) =>
            `${item.supplier.name} (${formatScore(item.score)}, ${item.band})`,
        );
      const text = `${primary.supplier.name} (${primary.supplier.category}, ${primary.supplier.city}) is the best same-category alternative on file for ${supplier.name}: risk score ${formatScore(primary.score)} (${primary.band}). ${supplier.name} currently scores ${formatScore(targetScore.score)} (${targetScore.band})${issues ? ` — ${issues} in the last 180 days` : ''}.${otherSame.length ? ` Other same-category options: ${otherSame.join('; ')}.` : ''}`;
      return { text, memoryFacts: facts, alternatives };
    }
    const text = `No other ${supplier.category} supplier is in the register. The lowest-risk recorded supplier is ${primary.supplier.name} (${primary.supplier.category}, ${primary.supplier.city}) at risk score ${formatScore(primary.score)} (${primary.band}). ${supplier.name} currently scores ${formatScore(targetScore.score)} (${targetScore.band})${issues ? ` — ${issues} in the last 180 days` : ''}.`;
    return { text, memoryFacts: facts, alternatives };
  }

  // Promises
  if (/\b(promis\w*|commit\w*)\b/i.test(lower)) {
    const scope = supplier ? [supplier] : suppliers;
    const promiseEvents = events
      .filter(
        (event) =>
          event.type === 'note' &&
          /promis/i.test(event.note) &&
          scope.some((item) => item.id === event.supplierId),
      )
      .sort((a, b) => (a.date < b.date ? 1 : -1));

    if (promiseEvents.length === 0) {
      return {
        text:
          supplier !== null
            ? `No promises are remembered for ${supplier.name}.`
            : 'No promises are remembered for any supplier.',
        memoryFacts: [],
        alternatives: [],
      };
    }

    const used: SupplierEvent[] = [];
    const pieces: string[] = [];
    for (const promise of promiseEvents) {
      const eventSupplier = suppliers.find((item) => item.id === promise.supplierId);
      if (!eventSupplier) continue;
      used.push(promise);
      let sentence = `On ${formatDate(promise.date)}, ${trimTrailingPunctuation(promise.note)} (${eventSupplier.name}).`;
      const laterLate = events
        .filter(
          (event) =>
            event.supplierId === promise.supplierId &&
            event.type === 'late' &&
            event.date >= promise.date,
        )
        .sort((a, b) => (a.date < b.date ? 1 : -1));
      if (laterLate.length > 0) {
        used.push(laterLate[0]);
        sentence += ` That promise was followed by a delivery ${lateDaysText(laterLate[0])} on ${formatDate(laterLate[0].date)}.`;
      } else {
        sentence += ' No later late delivery is recorded yet.';
      }
      pieces.push(sentence);
    }
    return {
      text: pieces.join(' '),
      memoryFacts: uniqueFactsFor(used, suppliers, 8),
      alternatives: [],
    };
  }

  // Seasonal slips: Oct / Nov
  if (/\b(slip\w*|october|november|oct|nov|season\w*|festival\w*)\b/i.test(lower)) {
    const scope = supplier ? [supplier] : suppliers;
    const seasonal = events
      .filter((event) => {
        if (event.type !== 'late') return false;
        if (!scope.some((item) => item.id === event.supplierId)) return false;
        const month = Number(event.date.slice(5, 7));
        return month === 10 || month === 11;
      })
      .sort((a, b) => {
        if (a.supplierId !== b.supplierId) return a.supplierId.localeCompare(b.supplierId);
        return a.date < b.date ? 1 : -1;
      });

    if (seasonal.length === 0) {
      return {
        text: 'No late deliveries in October or November are remembered.',
        memoryFacts: [],
        alternatives: [],
      };
    }

    const bySupplier = new Map<string, SupplierEvent[]>();
    for (const event of seasonal) {
      const list = bySupplier.get(event.supplierId) ?? [];
      list.push(event);
      bySupplier.set(event.supplierId, list);
    }
    const parts: string[] = [];
    const repeatNames: string[] = [];
    for (const [supplierId, list] of bySupplier) {
      const item = suppliers.find((candidate) => candidate.id === supplierId);
      if (!item) continue;
      const dates = list
        .map(
          (event) =>
            `${lateDaysText(event)} on ${formatDate(event.date)}${eventWithNote(event)}`,
        )
        .join(', ');
      parts.push(`${item.name}: ${dates}.`);
      if (list.length >= 2) repeatNames.push(item.name);
    }
    const texts = [
      `Late deliveries recorded in October–November — ${parts.join(' ')}`,
      repeatNames.length
        ? `Repeated October–November pattern: ${repeatNames.join(', ')}.`
        : '',
    ].filter(Boolean);
    return {
      text: texts.join(' '),
      memoryFacts: uniqueFactsFor(seasonal, suppliers, 10),
      alternatives: [],
    };
  }

  return localKeywordAnswer(q, mentioned, suppliers, events);
}

export function localCheckResult(
  supplier: Supplier,
  events: SupplierEvent[],
): { memories: MemoryFact[]; learned: string } {
  const mine = supplierEvents(events, supplier.id);
  return {
    memories: mine.slice(0, 10).map((event) => eventToLocalFact(event, supplier)),
    learned: localReflectForSupplier(supplier, events),
  };
}

export function scoreAgeNote(ageDays: number): string {
  if (weightForAge(ageDays) === 0) {
    return `Older than 180 days (${ageDays}d) · remembered, not scored`;
  }
  if (weightForAge(ageDays) === 0.5) {
    return `91–180 days (${ageDays}d) · half weight`;
  }
  return `0–90 days (${ageDays}d) · full weight`;
}

export function localEventAgeDays(event: SupplierEvent): number {
  return daysBetween(event.date, TODAY);
}
