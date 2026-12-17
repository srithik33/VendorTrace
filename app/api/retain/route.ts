import { NextResponse } from 'next/server';
import { remember, rememberMany, resolveBankId } from '@/lib/hindsight';
import { TODAY } from '@/lib/format';
import type { RetainItemInput } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

const NO_STORE = { 'Cache-Control': 'no-store' };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[a-zA-Z0-9_-]{1,40}$/;

function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validationError(message: string) {
  return NextResponse.json(
    { ok: false, offline: false, error: message },
    { status: 400, headers: NO_STORE },
  );
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return validationError('Request body must be valid JSON.');
  }

  if (!raw || typeof raw !== 'object') {
    return validationError('Request body must be an object.');
  }

  const body = raw as { bankId?: unknown; items?: unknown };
  const bankId = resolveBankId(typeof body.bankId === 'string' ? body.bankId : undefined);

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return validationError('At least one memory item is required.');
  }
  if (body.items.length > 20) {
    return validationError('Too many items in one retain request (max 20).');
  }

  const items: RetainItemInput[] = [];
  for (let index = 0; index < body.items.length; index += 1) {
    const candidate = body.items[index] as Record<string, unknown> | null;
    if (!candidate || typeof candidate !== 'object') {
      return validationError(`Item ${index + 1} must be an object.`);
    }
    const text = typeof candidate.text === 'string' ? candidate.text.trim() : '';
    if (!text) return validationError(`Item ${index + 1}: text is required.`);
    if (text.length > 2000) return validationError(`Item ${index + 1}: text is too long.`);

    const supplierId =
      typeof candidate.supplierId === 'string' ? candidate.supplierId.trim() : '';
    if (!ID_RE.test(supplierId)) {
      return validationError(`Item ${index + 1}: a valid supplierId is required.`);
    }

    const date = typeof candidate.date === 'string' ? candidate.date.trim() : '';
    if (!isValidDate(date)) {
      return validationError(`Item ${index + 1}: a valid date (YYYY-MM-DD) is required.`);
    }
    if (date > TODAY) {
      return validationError(`Item ${index + 1}: future dates are not allowed.`);
    }

    const documentId =
      typeof candidate.documentId === 'string' && candidate.documentId.trim()
        ? candidate.documentId.trim()
        : undefined;
    if (documentId && !/^[a-zA-Z0-9_.:-]{1,120}$/.test(documentId)) {
      return validationError(`Item ${index + 1}: documentId contains unsupported characters.`);
    }

    const context =
      typeof candidate.context === 'string' && candidate.context.trim()
        ? candidate.context.trim().slice(0, 200)
        : undefined;

    let metadata: Record<string, string> | undefined;
    if (candidate.metadata && typeof candidate.metadata === 'object') {
      metadata = {};
      for (const [key, value] of Object.entries(candidate.metadata as Record<string, unknown>)) {
        if (typeof value === 'string' && key.length <= 64) metadata[key] = value.slice(0, 300);
      }
    }

    items.push({ text, supplierId, date, documentId, context, metadata });
  }

  try {
    const stored =
      items.length === 1
        ? [await remember(bankId, items[0])]
        : await rememberMany(bankId, items, { timeoutMs: 30_000 });
    return NextResponse.json({ ok: true, bankId, stored }, { headers: NO_STORE });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Hindsight is unreachable';
    return NextResponse.json(
      { ok: false, offline: true, error: message },
      { status: 503, headers: NO_STORE },
    );
  }
}
