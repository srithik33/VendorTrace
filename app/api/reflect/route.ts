import { NextResponse } from 'next/server';
import { reflect, resolveBankId } from '@/lib/hindsight';

export const runtime = 'nodejs';
export const maxDuration = 60;

const NO_STORE = { 'Cache-Control': 'no-store' };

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

  const body = raw as {
    bankId?: unknown;
    query?: unknown;
    supplierId?: unknown;
    context?: unknown;
  };
  const bankId = resolveBankId(typeof body.bankId === 'string' ? body.bankId : undefined);
  const query = typeof body.query === 'string' ? body.query.trim() : '';
  if (!query) return validationError('A query is required for reflect.');
  if (query.length > 2000) return validationError('Query is too long (max 2000 characters).');

  let supplierId: string | undefined;
  if (body.supplierId !== undefined && body.supplierId !== null && body.supplierId !== '') {
    if (typeof body.supplierId !== 'string' || !/^[a-zA-Z0-9_-]{1,40}$/.test(body.supplierId)) {
      return validationError('supplierId is invalid.');
    }
    supplierId = body.supplierId;
  }

  const context =
    typeof body.context === 'string' && body.context.trim()
      ? body.context.trim().slice(0, 200)
      : undefined;

  try {
    const answer = await reflect(bankId, query, { supplierId, context });
    return NextResponse.json(
      { ok: true, text: answer.text, basedOn: answer.basedOn },
      { headers: NO_STORE },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Hindsight is unreachable';
    return NextResponse.json(
      { ok: false, offline: true, error: message },
      { status: 503, headers: NO_STORE },
    );
  }
}
