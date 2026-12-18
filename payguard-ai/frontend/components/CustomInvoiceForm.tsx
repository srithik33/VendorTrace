"use client";

import { useMemo, useState, type FormEvent } from "react";
import type { InvoiceInput, LineItem } from "@/lib/types";
import { formatINR } from "@/lib/format";
import { Loader, Plus, Sparkles, X } from "./icons";

export type CustomInvoiceDraft = Omit<InvoiceInput, "use_hindsight" | "auto_pilot">;

interface Row {
  key: number;
  description: string;
  amount: string;
}

interface CustomInvoiceFormProps {
  onSubmit: (invoice: CustomInvoiceDraft) => void;
  loading: boolean;
  disabled?: boolean;
  defaultDate: string;
}

function parseAmount(value: string): number {
  const cleaned = value.replace(/[₹,\s]/g, "");
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export default function CustomInvoiceForm({
  onSubmit,
  loading,
  disabled,
  defaultDate,
}: CustomInvoiceFormProps) {
  const [invoiceId, setInvoiceId] = useState("APX-1301");
  const [vendor, setVendor] = useState("Apex Logistics Pvt. Ltd.");
  const [invoiceDate, setInvoiceDate] = useState(defaultDate);
  const [notes, setNotes] = useState("");
  const [amount, setAmount] = useState("182000");
  const [amountTouched, setAmountTouched] = useState(false);
  const [rows, setRows] = useState<Row[]>([
    { key: 1, description: "Base Freight — December 2026", amount: "160000" },
    { key: 2, description: "Fuel Surcharge — December 2026", amount: "22000" },
  ]);
  const [nextKey, setNextKey] = useState(3);
  const [error, setError] = useState<string | null>(null);

  const lineSum = useMemo(
    () =>
      rows.reduce((total, row) => {
        const value = parseAmount(row.amount);
        return total + (Number.isFinite(value) ? value : 0);
      }, 0),
    [rows],
  );

  const amountValue = parseAmount(amount);
  const mismatch =
    amountTouched && Number.isFinite(amountValue) && Math.abs(amountValue - lineSum) > 1;

  function syncAmountIfUntouched(next: Row[]) {
    if (amountTouched) return;
    const sum = next.reduce((total, row) => {
      const value = parseAmount(row.amount);
      return total + (Number.isFinite(value) ? value : 0);
    }, 0);
    setAmount(String(Math.round(sum * 100) / 100));
  }

  function updateRow(key: number, patch: Partial<Row>) {
    const next = rows.map((row) => (row.key === key ? { ...row, ...patch } : row));
    setRows(next);
    syncAmountIfUntouched(next);
  }

  function addRow() {
    const key = nextKey;
    setNextKey(key + 1);
    setRows([...rows, { key, description: "", amount: "" }]);
  }

  function removeRow(key: number) {
    const next = rows.filter((row) => row.key !== key);
    setRows(next);
    syncAmountIfUntouched(next);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!invoiceId.trim()) {
      setError("Add an invoice number.");
      return;
    }
    if (!vendor.trim()) {
      setError("Add the vendor name.");
      return;
    }
    const total = parseAmount(amount);
    if (!Number.isFinite(total) || total <= 0) {
      setError("Invoice total must be a positive number.");
      return;
    }
    const parsedItems = rows.map((row) => ({
      description: row.description.trim() || "Line item",
      rawAmount: parseAmount(row.amount),
    }));
    if (parsedItems.some((item) => !Number.isFinite(item.rawAmount))) {
      setError("Every line item needs a numeric amount (or leave it blank for 0).");
      return;
    }
    const items: LineItem[] = parsedItems.map((item) => ({
      description: item.description,
      amount: item.rawAmount || 0,
    }));

    onSubmit({
      invoice_id: invoiceId.trim(),
      vendor: vendor.trim(),
      amount: total,
      line_items: items,
      invoice_date: invoiceDate || defaultDate,
      notes: notes.trim() || undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3" noValidate>
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="custom-invoice-id" className="label">
            Invoice #
          </label>
          <input
            id="custom-invoice-id"
            className="field font-mono text-[13px]"
            value={invoiceId}
            onChange={(event) => setInvoiceId(event.target.value)}
            placeholder="APX-1301"
            maxLength={80}
            autoComplete="off"
          />
        </div>
        <div>
          <label htmlFor="custom-invoice-date" className="label">
            Invoice date
          </label>
          <input
            id="custom-invoice-date"
            type="date"
            className="field"
            value={invoiceDate}
            onChange={(event) => setInvoiceDate(event.target.value)}
          />
        </div>
      </div>

      <div>
        <label htmlFor="custom-vendor" className="label">
          Vendor
        </label>
        <input
          id="custom-vendor"
          className="field"
          value={vendor}
          onChange={(event) => setVendor(event.target.value)}
          placeholder="Apex Logistics Pvt. Ltd."
          maxLength={140}
          autoComplete="off"
        />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="label mb-0">Line items</span>
          <button
            type="button"
            onClick={addRow}
            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11.5px] font-medium text-brand-700 transition-colors hover:bg-brand-50"
          >
            <Plus className="h-3 w-3" /> Add line
          </button>
        </div>
        <div className="space-y-1.5">
          {rows.map((row) => (
            <div key={row.key} className="flex items-center gap-1.5">
              <input
                aria-label="Line item description"
                className="field min-w-0 flex-1 px-2.5 py-1.5 text-[12.5px]"
                value={row.description}
                onChange={(event) => updateRow(row.key, { description: event.target.value })}
                placeholder="Description"
                maxLength={140}
                autoComplete="off"
              />
              <input
                aria-label="Line item amount in rupees"
                inputMode="decimal"
                className="field w-[84px] shrink-0 px-2 py-1.5 text-right font-mono text-[12.5px] tnum"
                value={row.amount}
                onChange={(event) => updateRow(row.key, { amount: event.target.value })}
                placeholder="0"
                autoComplete="off"
              />
              <button
                type="button"
                aria-label="Remove line item"
                title="Remove line item"
                onClick={() => removeRow(row.key)}
                disabled={rows.length <= 1}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-stone-500">
          <span>Positive adds to the total, negative deducts (credits).</span>
          <span className="tnum">
            Sum <span className="font-medium text-stone-700">{formatINR(lineSum)}</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="custom-amount" className="label">
            Invoice total (₹)
          </label>
          <input
            id="custom-amount"
            inputMode="decimal"
            className="field font-mono text-[13px] tnum"
            value={amount}
            onChange={(event) => {
              setAmountTouched(true);
              setAmount(event.target.value);
            }}
            placeholder="0"
            autoComplete="off"
          />
        </div>
        <div>
          <label htmlFor="custom-notes" className="label">
            Notes <span className="font-normal normal-case tracking-normal text-stone-400">optional</span>
          </label>
          <input
            id="custom-notes"
            className="field"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="e.g. December billing"
            maxLength={400}
            autoComplete="off"
          />
        </div>
      </div>

      {mismatch && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-amber-800">
          Total differs from line items by{" "}
          <span className="font-semibold tnum">{formatINR(amountValue - lineSum)}</span>. PayGuard
          will flag the arithmetic gap instead of silently approving it.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[12px] text-rose-800"
        >
          {error}
        </p>
      )}

      <button type="submit" disabled={loading || disabled} className="btn-primary w-full">
        {loading ? <Loader className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
        {loading ? "Running agent…" : "Run PayGuard on this invoice"}
      </button>
      <p className="text-center text-[11px] leading-relaxed text-stone-500">
        Apex Logistics invoices are checked against MSA-2026-09. Other vendors clear on
        arithmetic alone unless a matching memory exists.
      </p>
    </form>
  );
}
