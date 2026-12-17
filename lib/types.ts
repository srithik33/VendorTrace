export type EventType =
  | 'on_time'
  | 'late'
  | 'quality'
  | 'price'
  | 'compliance'
  | 'comms'
  | 'note';

export type Supplier = {
  id: string;
  name: string;
  city: string;
  category: string;
  contact: string;
  paymentTerms: string;
  priceIndex: number;
  certExpiry: string;
};

export type SupplierEvent = {
  id: string;
  supplierId: string;
  date: string;
  type: EventType;
  daysLate?: number;
  pct?: number;
  po?: string;
  amount?: number;
  note: string;
};

export type RiskBand = 'Low' | 'Watch' | 'High';

export type Verdict = 'Proceed' | 'Proceed with conditions' | 'Avoid';

export type ScoreBreakdownItem = {
  event: SupplierEvent;
  ageDays: number;
  weight: number;
  basePoints: number;
  points: number;
  counted: boolean;
};

export type ScoreResult = {
  supplierId: string;
  score: number;
  band: RiskBand;
  verdict: Verdict;
  breakdown: ScoreBreakdownItem[];
};

export type Alternative = {
  supplier: Supplier;
  score: number;
  band: RiskBand;
  sameCategory: boolean;
  reason: string;
};

export type MemoryFact = {
  id: string;
  text: string;
  type?: string | null;
  date?: string | null;
  occurredStart?: string | null;
  occurredEnd?: string | null;
  mentionedAt?: string | null;
  documentId?: string | null;
  context?: string | null;
  tags?: string[];
  metadata?: Record<string, string> | null;
};

export type MemorySource = 'hindsight' | 'offline';

export type MemoryStatus = 'checking' | 'seeding' | 'online' | 'offline';

export type LocalData = {
  version: 1;
  bankId: string;
  seededBankId: string | null;
  suppliers: Supplier[];
  events: SupplierEvent[];
};

export type RetainItemInput = {
  text: string;
  supplierId: string;
  date: string;
  documentId?: string;
  context?: string;
  metadata?: Record<string, string>;
};

export type ApiOk<T> = T & { ok: true };
export type ApiOffline = {
  ok: false;
  offline: true;
  error: string;
};
export type ApiValidationError = {
  ok: false;
  offline?: false;
  error: string;
};
export type ApiError = ApiOffline | ApiValidationError;

export type SeedResponse = { ok: true; bankId: string; count: number };
export type RetainResponse = {
  ok: true;
  bankId: string;
  stored: Array<{ documentId: string; text: string }>;
};
export type RecallResponse = { ok: true; results: MemoryFact[] };
export type ReflectResponse = {
  ok: true;
  text: string;
  basedOn: MemoryFact[];
};
