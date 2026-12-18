import type {
  InvoiceInput,
  InvoiceResult,
  LearnRulePayload,
  ResetPayload,
  ScenariosPayload,
  StatusPayload,
  TimelinePayload,
} from "./types";

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, status: number, code = "REQUEST_FAILED") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers || {}),
      },
    });
  } catch {
    throw new ApiError(
      "Cannot reach the VendorTrace backend. Is the FastAPI server running on port 8000?",
      0,
      "NETWORK_ERROR",
    );
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      (data && (data.error?.message || data.detail)) ||
      `Request failed with status ${response.status}`;
    const code = (data && data.error?.code) || "REQUEST_FAILED";
    throw new ApiError(String(message), response.status, String(code));
  }
  return data as T;
}

export const api = {
  timeline: () => request<TimelinePayload>("/api/timeline"),
  status: () => request<StatusPayload>("/api/status"),
  scenarios: () => request<ScenariosPayload>("/api/scenarios"),
  processInvoice: (invoice: InvoiceInput) =>
    request<InvoiceResult>("/api/process-invoice", {
      method: "POST",
      body: JSON.stringify(invoice),
    }),
  learnRule: (rule_text: string, category: string) =>
    request<LearnRulePayload>("/api/learn-rule", {
      method: "POST",
      body: JSON.stringify({ rule_text, category }),
    }),
  resetDemo: () =>
    request<ResetPayload>("/api/reset-demo", {
      method: "POST",
      body: JSON.stringify({}),
    }),
};
