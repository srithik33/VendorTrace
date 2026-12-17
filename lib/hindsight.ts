import { randomUUID } from 'node:crypto';
import {
  HindsightClient,
  type MemoryItemInput,
  type RecallResult,
} from '@vectorize-io/hindsight-client';
import type { MemoryFact, RetainItemInput } from './types';
import { TODAY } from './format';
import { REFLECT_INSTRUCTION, withReflectInstruction } from './memoryText';

const CLOUD_BASE_URL = 'https://api.hindsight.vectorize.io';
const DEFAULT_BANK = 'vendortrace-demo';

const CALL_TIMEOUT_MS = 30_000;
const SEED_TIMEOUT_MS = 180_000;

export class HindsightOfflineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HindsightOfflineError';
  }
}

type HindsightConfig = {
  baseUrl: string;
  apiKey?: string;
};

function readConfig(): HindsightConfig | null {
  const baseUrlRaw = process.env.HINDSIGHT_BASE_URL?.trim();
  const apiKeyRaw = process.env.HINDSIGHT_API_KEY?.trim();
  if (!baseUrlRaw && !apiKeyRaw) return null;
  const baseUrl = (baseUrlRaw || CLOUD_BASE_URL).replace(/\/+$/, '');
  return { baseUrl, apiKey: apiKeyRaw || undefined };
}

export function isHindsightConfigured(): boolean {
  return readConfig() !== null;
}

export function resolveBankId(bankId: string | null | undefined): string {
  const candidate = (bankId ?? '').trim();
  if (/^[a-zA-Z0-9_-]{1,80}$/.test(candidate)) return candidate;
  return DEFAULT_BANK;
}

function getClient(): HindsightClient {
  const config = readConfig();
  if (!config) {
    throw new HindsightOfflineError(
      'Hindsight is not configured. Add HINDSIGHT_BASE_URL and HINDSIGHT_API_KEY to .env.local.',
    );
  }
  return new HindsightClient({
    baseUrl: config.baseUrl,
    ...(config.apiKey ? { apiKey: config.apiKey } : {}),
  });
}

function sanitizeError(error: unknown): string {
  const apiKey = process.env.HINDSIGHT_API_KEY?.trim();
  let message = error instanceof Error ? error.message : String(error);
  if (apiKey && message.includes(apiKey)) {
    message = message.replaceAll(apiKey, '[redacted]');
  }
  return message.slice(0, 400);
}

function toOfflineError(error: unknown): HindsightOfflineError {
  if (error instanceof HindsightOfflineError) return error;
  return new HindsightOfflineError(`Hindsight is unreachable (${sanitizeError(error)})`);
}

function timeoutSignal(ms: number): AbortSignal {
  return AbortSignal.timeout(ms);
}

function normalizeFact(
  raw: {
    id?: string | null;
    text?: string | null;
    type?: string | null;
    occurred_start?: string | null;
    occurred_end?: string | null;
    mentioned_at?: string | null;
    document_id?: string | null;
    context?: string | null;
    tags?: string[] | null;
    metadata?: Record<string, string> | null;
    date?: string | null;
  } | null
  | undefined,
): MemoryFact | null {
  if (!raw || typeof raw.text !== 'string' || !raw.text.trim()) return null;
  return {
    id: raw.id ?? randomUUID(),
    text: raw.text.trim(),
    type: raw.type ?? null,
    date: raw.date ?? null,
    occurredStart: raw.occurred_start ?? null,
    occurredEnd: raw.occurred_end ?? null,
    mentionedAt: raw.mentioned_at ?? null,
    documentId: raw.document_id ?? null,
    context: raw.context ?? null,
    tags: raw.tags ?? [],
    metadata: raw.metadata ?? null,
  };
}

/**
 * Ensure the bank exists with the procurement-risk mission.
 * Best-effort: retain/recall/reflect still work if this endpoint is unavailable.
 */
export async function ensureBank(bankId: string): Promise<void> {
  const client = getClient();
  try {
    await client.createBank(bankId, {
      name: 'VendorTrace',
      reflectMission: REFLECT_INSTRUCTION,
      dispositionSkepticism: 4,
      dispositionLiteralism: 3,
      dispositionEmpathy: 2,
    });
  } catch {
    // Existing deployments may restrict bank config writes; the reflect
    // instruction is also sent with every reflect request.
  }
}

/** Retain one memory, scoped to its supplier with a stable document ID. */
export async function remember(
  bankId: string,
  item: RetainItemInput,
): Promise<{ documentId: string; text: string }> {
  const client = getClient();
  const documentId = item.documentId || `event-${randomUUID()}`;
  try {
    const response = await client.retain(bankId, item.text, {
      timestamp: new Date(item.date),
      tags: [`supplier:${item.supplierId}`],
      documentId,
      context: item.context ?? 'VendorTrace supplier memory',
      metadata: item.metadata,
      async: false,
      signal: timeoutSignal(CALL_TIMEOUT_MS),
    });
    if (!response.success) {
      throw new Error('Hindsight did not confirm the retain operation');
    }
    return { documentId, text: item.text };
  } catch (error) {
    throw toOfflineError(error);
  }
}

/** Retain several memories in one synchronous batch call. */
export async function rememberMany(
  bankId: string,
  items: RetainItemInput[],
  options?: { timeoutMs?: number },
): Promise<Array<{ documentId: string; text: string }>> {
  const client = getClient();
  const mapped: MemoryItemInput[] = items.map((item) => ({
    content: item.text,
    timestamp: new Date(item.date),
    tags: [`supplier:${item.supplierId}`],
    document_id: item.documentId || `event-${randomUUID()}`,
    context: item.context ?? 'VendorTrace supplier memory',
    metadata: item.metadata,
  }));
  try {
    const response = await client.retainBatch(bankId, mapped, {
      async: false,
      signal: timeoutSignal(options?.timeoutMs ?? SEED_TIMEOUT_MS),
    });
    if (!response.success) {
      throw new Error('Hindsight did not confirm the retain batch');
    }
    return items.map((item) => ({
      documentId: item.documentId || '',
      text: item.text,
    }));
  } catch (error) {
    throw toOfflineError(error);
  }
}

/** Recall evidence from the memory bank, optionally filtered by supplier tag. */
export async function recall(
  bankId: string,
  query: string,
  options?: { supplierId?: string; budget?: 'low' | 'mid' | 'high'; maxTokens?: number },
): Promise<MemoryFact[]> {
  const client = getClient();
  try {
    const response = await client.recall(bankId, query, {
      ...(options?.supplierId
        ? { tags: [`supplier:${options.supplierId}`], tagsMatch: 'any_strict' as const }
        : {}),
      budget: options?.budget ?? 'mid',
      maxTokens: options?.maxTokens ?? 2048,
      queryTimestamp: `${TODAY}T12:00:00.000Z`,
      signal: timeoutSignal(CALL_TIMEOUT_MS),
    });
    return (response.results ?? [])
      .map((result: RecallResult) => normalizeFact(result))
      .filter((fact): fact is MemoryFact => fact !== null);
  } catch (error) {
    throw toOfflineError(error);
  }
}

/** Reflect over memory with the procurement risk advisor instruction. */
export async function reflect(
  bankId: string,
  query: string,
  options?: { supplierId?: string; budget?: 'low' | 'mid' | 'high'; context?: string },
): Promise<{ text: string; basedOn: MemoryFact[] }> {
  const client = getClient();
  try {
    const response = await client.reflect(bankId, withReflectInstruction(query), {
      ...(options?.supplierId
        ? { tags: [`supplier:${options.supplierId}`], tagsMatch: 'any_strict' as const }
        : {}),
      budget: options?.budget ?? 'mid',
      context: options?.context ?? 'VendorTrace procurement decision support',
      includeFacts: true,
      signal: timeoutSignal(CALL_TIMEOUT_MS),
    });
    const basedOn = (response.based_on?.memories ?? [])
      .map((memory) => normalizeFact(memory))
      .filter((fact): fact is MemoryFact => fact !== null);
    return { text: response.text ?? '', basedOn };
  } catch (error) {
    throw toOfflineError(error);
  }
}

/** Seed the bank with supplier-register and event memories using stable document IDs. */
export async function seedBank(
  bankId: string,
  items: RetainItemInput[],
): Promise<{ count: number }> {
  getClient();
  await ensureBank(bankId);
  await rememberMany(bankId, items, { timeoutMs: SEED_TIMEOUT_MS });
  return { count: items.length };
}
