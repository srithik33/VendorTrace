export type MemoryCategory =
  | "contract"
  | "exception"
  | "invoice"
  | "delivery"
  | "rule"
  | string;

export interface MemoryEntry {
  id: string;
  date: string;
  category: MemoryCategory;
  title: string;
  content: string;
  source: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
  score?: number;
}

export interface LineItem {
  description: string;
  amount: number;
}

export interface InvoiceInput {
  invoice_id: string;
  vendor: string;
  amount: number;
  line_items?: LineItem[] | null;
  invoice_date?: string;
  notes?: string;
  use_hindsight: boolean;
  auto_pilot: boolean;
}

export interface Scenario {
  id: string;
  label: string;
  tag: string;
  tone: string;
  invoice_id: string;
  vendor: string;
  amount: number;
  invoice_date: string;
  line_items: LineItem[];
  blurb: string;
  expected: string;
  exposure_inr: number;
}

export interface ToolStep {
  tool: string;
  label: string;
  status: string;
  detail?: string;
  args?: Record<string, unknown>;
  at: string;
}

export interface Finding {
  tone: string;
  label: string;
  amount_inr?: number;
  memory_id?: string | null;
}

export interface EmailDraft {
  to: string;
  subject: string;
  body: string;
  cited_dates: string[];
  dispatched: boolean;
  status: string;
  created_at?: string;
}

export interface Followup {
  invoice_id: string;
  hours: number;
  due_at: string;
  status: string;
}

export interface Counterfactual {
  decision: string;
  verdict_label: string;
  variance_inr: number;
  saved_inr: number;
  evidence_dates: string[];
  findings: string[];
  summary: string;
}

export interface InvoiceResult {
  ok: boolean;
  decision: "approve" | "hold" | string;
  verdict_label: string;
  confidence: number;
  variance_inr: number;
  saved_inr: number;
  reasoning: string;
  evidence_dates: string[];
  evidence_ids: string[];
  cited_memories: MemoryEntry[];
  has_contract?: boolean;
  contract_label?: string | null;
  contract_terms?: string | null;
  base_label?: string | null;
  payment_terms?: string | null;
  sla_reference?: string | null;
  sla_short?: string | null;
  sla_date?: string | null;
  duplicate_ref?: string | null;
  duplicate_label?: string | null;
  duplicate_paid_date?: string | null;
  tool_execution_log: ToolStep[];
  email_draft: EmailDraft | null;
  followup: Followup | null;
  breakdown: Record<string, number>;
  findings: Finding[];
  rules_applied: string[];
  mode: "hindsight" | "stateless" | string;
  agent_mode: "groq" | "policy" | string;
  llm_model?: string | null;
  memory_provider: string;
  reflection?: string | null;
  counterfactual?: Counterfactual | null;
  invoice: InvoiceInput & { notes?: string; invoice_date?: string };
  requires_approval?: boolean;
  duration_ms: number;
}

export interface MemoryInfo {
  provider: string;
  live: boolean;
  bank_id?: string;
  base_url?: string | null;
  fallback_reason?: string | null;
  label?: string;
}

export interface LlmInfo {
  provider: string;
  model?: string | null;
  fallback_model?: string | null;
  available?: boolean;
  error?: string | null;
  label?: string;
}

export interface TimelinePayload {
  memories: MemoryEntry[];
  count: number;
  by_category: Record<string, number>;
  memory: MemoryInfo;
  llm: LlmInfo;
  rules: MemoryEntry[];
  rule_suggestions: string[];
}

export interface StatusPayload {
  ok: boolean;
  app: { name: string; version: string; today: string };
  memory: MemoryInfo;
  llm: LlmInfo;
  stats: {
    memories: number;
    rules: number;
    by_category: Record<string, number>;
    scenarios: number;
  };
}

export interface ScenariosPayload {
  scenarios: Scenario[];
  rule_suggestions: string[];
  vendor_email: string;
}

export interface LearnRulePayload {
  ok: boolean;
  retained: boolean;
  rule: MemoryEntry;
  parsed: {
    text: string;
    category: string;
    vendor?: string | null;
    month?: string | null;
    type?: string;
    effects?: Array<Record<string, unknown>>;
  };
  memory: Record<string, unknown> & { provider?: string; live?: boolean };
  timeline_count: number;
}

export interface ResetPayload {
  ok: boolean;
  reset: { deleted: number | null; seeded: number; provider: string };
  memories: MemoryEntry[];
  count: number;
  memory: MemoryInfo;
}
