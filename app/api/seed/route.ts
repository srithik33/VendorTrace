import { NextResponse } from 'next/server';
import { buildSeedRetainItems } from '@/lib/seedData';
import { resolveBankId, seedBank } from '@/lib/hindsight';

export const runtime = 'nodejs';
export const maxDuration = 180;

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(request: Request) {
  let body: { bankId?: string } = {};
  try {
    const parsed = (await request.json()) as unknown;
    if (parsed && typeof parsed === 'object') body = parsed as { bankId?: string };
  } catch {
    body = {};
  }
  const bankId = resolveBankId(body.bankId);

  try {
    const items = buildSeedRetainItems();
    const result = await seedBank(bankId, items);
    return NextResponse.json(
      { ok: true, bankId, count: result.count },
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
