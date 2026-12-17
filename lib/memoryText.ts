import type { Supplier, SupplierEvent } from './types';
import {
  formatDate,
  formatINR,
  sentenceWithPeriod,
  trimTrailingPunctuation,
} from './format';
import { TODAY } from './format';

export const REFLECT_INSTRUCTION =
  'You are a procurement risk advisor. Use only remembered facts. Cite dates. Point out repeat patterns, seasonal behaviour and broken promises. If evidence is thin, say so. Answer in under 120 words.';

function cleanNote(note: string | undefined | null): string {
  return trimTrailingPunctuation(note ?? '');
}

function optionalTail(po?: string, amount?: number, category?: string): string {
  let tail = '';
  if (po) tail += ` ${po}`;
  if (amount !== undefined && amount !== null) {
    const item = category ? `${category.toLowerCase()}, ` : '';
    tail += ` (${item}${formatINR(amount)})`;
  }
  return tail;
}

/**
 * Turn a structured supplier event into one full sentence stored in Hindsight.
 * Example: "On 2026-11-19, Sri Lakshmi Steel Traders delivered PO-1142
 * (steel rods, ₹8,40,000) 17 days late."
 */
export function eventToMemorySentence(event: SupplierEvent, supplier: Supplier): string {
  const date = event.date;
  const name = supplier.name;
  const note = cleanNote(event.note);

  switch (event.type) {
    case 'late': {
      const days = event.daysLate ?? 0;
      const lateText = days === 1 ? '1 day late' : `${days} days late`;
      const core = `On ${date}, ${name} delivered${optionalTail(event.po, event.amount, supplier.category)} ${lateText}`;
      return note ? `${core}; note: ${note}.` : `${core}.`;
    }
    case 'on_time': {
      const core = `On ${date}, ${name} delivered${optionalTail(event.po, event.amount, supplier.category)} on time`;
      return note ? `${core}; note: ${note}.` : `${core}.`;
    }
    case 'quality': {
      const core = `On ${date}, ${name} had a quality rejection${event.po ? ` on ${event.po}` : ''}${event.amount !== undefined ? ` (${supplier.category.toLowerCase()}, ${formatINR(event.amount)})` : ''}`;
      return note ? `${core}: ${note}.` : `${core}.`;
    }
    case 'price': {
      const pct = event.pct ?? 0;
      const abs = Math.abs(pct);
      const verb = pct > 0 ? 'raised prices' : pct < 0 ? 'lowered prices' : 'changed prices';
      const core = `On ${date}, ${name} ${verb} by ${abs}%${event.po ? ` on ${event.po}` : ''}`;
      return note ? `${core}; note: ${note}.` : `${core}.`;
    }
    case 'compliance': {
      if (note) {
        return `On ${date}, ${name} had a compliance issue: ${note}.`;
      }
      return `On ${date}, a compliance certificate for ${name} expired.`;
    }
    case 'comms': {
      const core = `On ${date}, ${name} had a communication delay`;
      return note ? `${core}: ${note}.` : `${core}.`;
    }
    case 'note':
    default: {
      return `On ${date}, note for ${name}: ${sentenceWithPeriod(note || 'general note')}`;
    }
  }
}

/** Stable supplier-register memory seeded alongside events. */
export function supplierProfileMemorySentence(supplier: Supplier): string {
  return `Supplier register: ${supplier.name} is a ${supplier.category.toLowerCase()} supplier based in ${supplier.city}. Contact: ${supplier.contact}. Payment terms: ${supplier.paymentTerms}. Price index: ${supplier.priceIndex}. Compliance certificate expires on ${supplier.certExpiry}.`;
}

export function buildCheckRetainSentence(input: {
  supplier: Supplier;
  item: string;
  orderValue: number;
  requiredBy: string;
}): string {
  return `On ${TODAY}, a pre-order check was recorded for ${input.supplier.name}: ${input.item} worth ${formatINR(input.orderValue)} required by ${formatDate(input.requiredBy)}.`;
}

export function buildCheckRecallQuery(supplier: Supplier, item: string): string {
  return `${supplier.name} ${item}: late deliveries, quality rejections, price rises, compliance expiry, communication delays and promises.`;
}

export function buildCheckReflectPrompt(input: {
  supplier: Supplier;
  item: string;
  orderValue: number;
  requiredBy: string;
}): string {
  return `A purchase manager is about to order ${input.item} worth ${formatINR(input.orderValue)} from ${input.supplier.name} (${input.supplier.category}, ${input.supplier.city}), required by ${formatDate(input.requiredBy)}. What should we remember before ordering? Identify repeat patterns, seasonal slips and broken promises in the memory, and state what conditions or safeguards are needed.`;
}

export function buildProfileReflectPrompt(supplier: Supplier): string {
  return `Summarise what is remembered about ${supplier.name}: repeat delivery, quality, price and compliance patterns, and any open or broken promises. Cite dates.`;
}

export function buildAskReflectQuery(question: string): string {
  return question.trim();
}

export function withReflectInstruction(prompt: string): string {
  return `${REFLECT_INSTRUCTION}\n\nRequest: ${prompt.trim()}`;
}
