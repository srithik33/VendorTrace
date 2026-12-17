'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CloudOff,
  Database,
  Loader2,
  PlusCircle,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import type {
  EventType,
  RetainResponse,
  RiskBand,
  SupplierEvent,
} from '@/lib/types';
import { computeScore } from '@/lib/scoring';
import { eventToMemorySentence } from '@/lib/memoryText';
import {
  EVENT_TYPE_LABEL,
  formatDate,
  formatDelta,
  formatINR,
  formatScore,
  TODAY,
  TODAY_LABEL,
} from '@/lib/format';
import { EVENT_ICONS } from './EventTypeIcon';
import { RiskBadge } from './RiskBadge';
import {
  btnGhost,
  btnPrimary,
  btnSecondary,
  errorClass,
  helpClass,
  inputClass,
  labelClass,
} from './styles';
import { cx } from '@/lib/cn';

const TYPE_ORDER: EventType[] = [
  'on_time',
  'late',
  'quality',
  'price',
  'compliance',
  'comms',
  'note',
];

const NOTE_PLACEHOLDERS: Partial<Record<EventType, string>> = {
  late: 'e.g. festival-season labour shortage, or 12% rods rejected',
  quality: 'e.g. 12% rods rejected, torn cartons',
  price: 'e.g. mill price revision',
  compliance: 'e.g. pollution control certificate expired',
  comms: 'e.g. no reply for 4 days',
  note: 'e.g. manager Ramesh promised on-time dispatch from December',
  on_time: 'Optional note',
};

type LoggedResult = {
  supplierId: string;
  supplierName: string;
  sentences: string[];
  oldScore: number;
  newScore: number;
  oldBand: RiskBand;
  newBand: RiskBand;
  online: boolean;
  offline: boolean;
  error?: string;
};

type FormErrors = Record<string, string>;

function validateForm(input: {
  supplierId: string;
  selectedTypes: EventType[];
  date: string;
  daysLate: string;
  pct: string;
  po: string;
  amount: string;
  note: string;
  knownSupplierIds: Set<string>;
}): FormErrors {
  const errors: FormErrors = {};

  if (!input.supplierId) {
    errors.supplierId = 'Choose a supplier.';
  } else if (!input.knownSupplierIds.has(input.supplierId)) {
    errors.supplierId = 'Choose a supplier from the list.';
  }

  if (input.selectedTypes.length === 0) {
    errors.types = 'Choose at least one event type.';
  }

  if (!input.date) {
    errors.date = 'Enter the event date.';
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    errors.date = 'Enter a valid date.';
  } else if (input.date > TODAY) {
    errors.date = `Future dates are not allowed. Today is ${TODAY_LABEL}.`;
  }

  if (input.selectedTypes.includes('late')) {
    const value = Number(input.daysLate);
    if (!input.daysLate.trim()) {
      errors.daysLate = 'Days late is required for a late delivery.';
    } else if (!Number.isFinite(value) || value < 1 || !Number.isInteger(value)) {
      errors.daysLate = 'Enter whole days late (1 or more).';
    } else if (value > 365) {
      errors.daysLate = 'Days late looks too high (max 365).';
    }
  }

  if (input.selectedTypes.includes('price')) {
    const value = Number(input.pct);
    if (!input.pct.trim()) {
      errors.pct = 'Enter the price change percentage.';
    } else if (!Number.isFinite(value)) {
      errors.pct = 'Enter a number such as 8 for +8% or -4 for -4%.';
    } else if (value === 0) {
      errors.pct = 'Enter a non-zero percentage change.';
    } else if (value < -100 || value > 1000) {
      errors.pct = 'Percentage change must be between -100 and 1000.';
    }
  }

  if (input.amount.trim()) {
    const value = Number(input.amount);
    if (!Number.isFinite(value) || value < 0) {
      errors.amount = 'Enter a valid amount in rupees.';
    }
  }

  if (input.po.trim().length > 60) {
    errors.po = 'PO number is too long (max 60 characters).';
  }

  if (input.note.length > 600) {
    errors.note = 'Note is too long (max 600 characters).';
  }

  if (input.selectedTypes.includes('note') && !input.note.trim()) {
    errors.note = 'Add the promise or note text.';
  }

  return errors;
}

export function LogMemoryModal() {
  const {
    bankId,
    suppliers,
    events,
    memoryStatus,
    memoryError,
    logModal,
    closeLogModal,
    getSupplier,
    getScore,
    memoryRequest,
    appendEvents,
  } = useStore();

  const [supplierId, setSupplierId] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<EventType[]>(['late']);
  const [date, setDate] = useState(TODAY);
  const [daysLate, setDaysLate] = useState('');
  const [pct, setPct] = useState('');
  const [po, setPo] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<LoggedResult | null>(null);

  const knownSupplierIds = useMemo(
    () => new Set(suppliers.map((supplier) => supplier.id)),
    [suppliers],
  );

  const resetForm = useCallback(
    (keepSupplier?: string) => {
      setSupplierId(keepSupplier ?? '');
      setSelectedTypes(['late']);
      setDate(TODAY);
      setDaysLate('');
      setPct('');
      setPo('');
      setAmount('');
      setNote('');
      setErrors({});
      setResult(null);
    },
    [],
  );

  useEffect(() => {
    if (!logModal.open) return;
    resetForm(logModal.supplierId ?? '');
    setSubmitting(false);
  }, [logModal.open, logModal.supplierId, resetForm]);

  useEffect(() => {
    if (!logModal.open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        closeLogModal();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [logModal.open, submitting, closeLogModal]);

  if (!logModal.open) return null;

  const toggleType = (type: EventType) => {
    setSelectedTypes((previous) =>
      previous.includes(type)
        ? previous.filter((item) => item !== type)
        : [...previous, type],
    );
    setErrors((previous) => {
      if (!previous.types) return previous;
      const next = { ...previous };
      delete next.types;
      return next;
    });
  };

  const amountPreview = amount.trim() && Number.isFinite(Number(amount)) ? formatINR(Number(amount)) : null;
  const isSeeding = memoryStatus === 'seeding' || memoryStatus === 'checking';
  const firstWithPlaceholder = TYPE_ORDER.find(
    (type) => selectedTypes.includes(type) && NOTE_PLACEHOLDERS[type],
  );
  const notePlaceholder = firstWithPlaceholder
    ? NOTE_PLACEHOLDERS[firstWithPlaceholder]
    : 'Add context';

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || isSeeding) return;
    const validation = validateForm({
      supplierId,
      selectedTypes,
      date,
      daysLate,
      pct,
      po,
      amount,
      note,
      knownSupplierIds,
    });
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    const supplier = getSupplier(supplierId);
    if (!supplier) return;

    const oldResult = getScore(supplierId);
    const baseId = `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const poValue = po.trim() || undefined;
    const amountValue = amount.trim() ? Number(amount) : undefined;
    const noteValue = note.trim();

    const newEvents: SupplierEvent[] = TYPE_ORDER.filter((type) =>
      selectedTypes.includes(type),
    ).map((type) => ({
      id: `${baseId}-${type}`,
      supplierId,
      date,
      type,
      note: noteValue,
      ...(poValue ? { po: poValue } : {}),
      ...(amountValue !== undefined ? { amount: amountValue } : {}),
      ...(type === 'late' ? { daysLate: Number(daysLate) } : {}),
      ...(type === 'price' ? { pct: Number(pct) } : {}),
    }));

    const newResult = computeScore([...events, ...newEvents], supplierId);
    const sentences = newEvents.map((item) => eventToMemorySentence(item, supplier));

    setSubmitting(true);
    let online = false;
    let offline = false;
    let errorMessage: string | undefined;

    if (memoryStatus === 'offline') {
      offline = true;
    } else {
      const response = await memoryRequest<RetainResponse>('/api/retain', {
        bankId,
        items: newEvents.map((item, index) => ({
          text: sentences[index],
          supplierId,
          date,
          documentId: `event-${item.id}`,
          context: 'logged supplier event',
          metadata: {
            kind: 'logged-event',
            eventId: item.id,
            eventType: item.type,
            supplierId,
            date,
          },
        })),
      });
      if (response.ok) {
        online = true;
      } else {
        offline = response.offline;
        errorMessage = response.error;
      }
    }

    appendEvents(newEvents);
    setResult({
      supplierId,
      supplierName: supplier.name,
      sentences,
      oldScore: oldResult.score,
      newScore: newResult.score,
      oldBand: oldResult.band,
      newBand: newResult.band,
      online,
      offline,
      error: errorMessage,
    });
    setSubmitting(false);
  };

  const closeModal = () => {
    if (submitting) return;
    closeLogModal();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeModal();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="log-memory-title"
        className="max-h-[94vh] w-full overflow-y-auto rounded-t-[20px] bg-white shadow-lift sm:max-h-[90vh] sm:max-w-xl sm:rounded-card"
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-100 bg-white/95 px-5 py-4 backdrop-blur">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
              <PlusCircle className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h2 id="log-memory-title" className="text-lg font-bold tracking-tight text-ink">
                Log to Memory
              </h2>
              <p className="text-xs text-slate-500">
                One tap now prevents the same surprise later.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="rounded-[10px] p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            aria-label="Close Log to Memory"
            disabled={submitting}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {result ? (
          <div className="space-y-5 px-5 py-6">
            <div className="flex items-start gap-3">
              <span
                className={cx(
                  'flex h-11 w-11 shrink-0 items-center justify-center rounded-full',
                  result.online
                    ? 'bg-[#16A34A]/10 text-[#15803D]'
                    : 'bg-[#D97706]/10 text-[#B45309]',
                )}
              >
                {result.online ? (
                  <CheckCircle2 className="h-6 w-6" aria-hidden />
                ) : (
                  <CloudOff className="h-6 w-6" aria-hidden />
                )}
              </span>
              <div>
                <h3 className="text-lg font-bold tracking-tight text-ink">
                  {result.online
                    ? 'Hindsight remembered this'
                    : result.offline
                      ? 'Offline memory — saved on this device'
                      : 'Saved locally — Hindsight did not store this'}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">
                  {result.online
                    ? `Retained for ${result.supplierName} in memory bank ${bankId}.`
                    : result.offline
                      ? 'Hindsight was unreachable, so one exact sentence per event was saved in this browser only. It will appear in offline search.'
                      : `The event was saved in this browser, but Hindsight returned an error: ${result.error ?? 'unknown error'}`}
                </p>
                {!result.online && result.offline ? (
                  <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#D97706]/25 bg-[#D97706]/10 px-2.5 py-1 text-[11px] font-bold text-[#B45309]">
                    <CloudOff className="h-3.5 w-3.5" aria-hidden />
                    Offline memory
                  </span>
                ) : null}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-brand">
                {result.online ? 'Exact sentence stored in Hindsight' : 'Exact sentence stored locally'}
              </p>
              <div className="space-y-2">
                {result.sentences.map((sentence, index) => (
                  <p
                    key={index}
                    className="rounded-[10px] border border-brand/15 bg-brand-soft/60 px-3.5 py-3 text-sm leading-relaxed text-slate-800"
                  >
                    {sentence}
                  </p>
                ))}
              </div>
            </div>

            <div className="rounded-card border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                    Risk score change · {result.supplierName}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2.5">
                    <span className="text-2xl font-bold tabular-nums text-slate-500 line-through decoration-slate-300">
                      {formatScore(result.oldScore)}
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden />
                    <span className="text-3xl font-extrabold tabular-nums text-ink">
                      {formatScore(result.newScore)}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-white px-2 py-1 text-xs font-bold text-slate-700 shadow-sm">
                      {formatDelta(result.newScore - result.oldScore)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <RiskBadge band={result.oldBand} size="sm" />
                  <RiskBadge band={result.newBand} size="md" />
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Score is computed in code from events in the last 180 days (0–90 full, 91–180 half). Demo today is {TODAY_LABEL}.
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className={btnSecondary}
                onClick={() => resetForm(result.supplierId)}
              >
                <PlusCircle className="h-4 w-4" aria-hidden />
                Log another
              </button>
              <button type="button" className={btnPrimary} onClick={closeLogModal}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-5 px-5 py-5">
            {memoryStatus === 'offline' ? (
              <div className="flex items-start gap-2 rounded-[10px] border border-[#D97706]/25 bg-[#D97706]/10 px-3.5 py-3 text-xs leading-relaxed text-[#92400E]">
                <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  <strong className="font-bold">Offline memory.</strong> Hindsight is unreachable, so this will be saved on this device only and searched locally.
                </span>
              </div>
            ) : isSeeding ? (
              <div className="flex items-start gap-2 rounded-[10px] border border-brand/20 bg-brand-soft px-3.5 py-3 text-xs leading-relaxed text-brand">
                <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden />
                <span>Seeding supplier memory into Hindsight. Logging unlocks as soon as seeding finishes.</span>
              </div>
            ) : memoryError ? (
              <div className="flex items-start gap-2 rounded-[10px] border border-[#D97706]/25 bg-[#D97706]/10 px-3.5 py-3 text-xs leading-relaxed text-[#92400E]">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{memoryError}</span>
              </div>
            ) : null}

            <div>
              <label htmlFor="log-supplier" className={labelClass}>
                Supplier
              </label>
              <select
                id="log-supplier"
                value={supplierId}
                onChange={(event) => {
                  setSupplierId(event.target.value);
                  setErrors((previous) => {
                    if (!previous.supplierId) return previous;
                    const next = { ...previous };
                    delete next.supplierId;
                    return next;
                  });
                }}
                className={inputClass}
                aria-invalid={Boolean(errors.supplierId)}
              >
                <option value="">Select a supplier</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name} · {supplier.category}
                  </option>
                ))}
              </select>
              {errors.supplierId ? <p className={errorClass}>{errors.supplierId}</p> : null}
            </div>

            <fieldset>
              <legend className={labelClass}>What happened?</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {TYPE_ORDER.map((type) => {
                  const selected = selectedTypes.includes(type);
                  const Icon = EVENT_ICONS[type];
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => toggleType(type)}
                      aria-pressed={selected}
                      className={cx(
                        'flex items-center gap-2 rounded-[10px] border px-3 py-2.5 text-left text-xs font-semibold transition',
                        selected
                          ? 'border-brand bg-brand-soft text-brand shadow-sm'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden />
                      <span className="leading-tight">{EVENT_TYPE_LABEL[type]}</span>
                    </button>
                  );
                })}
              </div>
              <p className={helpClass}>
                Select all that apply — one submission can hold a late delivery and a quality rejection together.
              </p>
              {errors.types ? <p className={errorClass}>{errors.types}</p> : null}
            </fieldset>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="log-date" className={labelClass}>
                  Date
                </label>
                <input
                  id="log-date"
                  type="date"
                  value={date}
                  max={TODAY}
                  onChange={(event) => {
                    setDate(event.target.value);
                    setErrors((previous) => {
                      if (!previous.date) return previous;
                      const next = { ...previous };
                      delete next.date;
                      return next;
                    });
                  }}
                  className={inputClass}
                  aria-invalid={Boolean(errors.date)}
                />
                {errors.date ? (
                  <p className={errorClass}>{errors.date}</p>
                ) : (
                  <p className={helpClass}>Demo today is {TODAY_LABEL}; future dates are rejected.</p>
                )}
              </div>
              <div>
                <label htmlFor="log-po" className={labelClass}>
                  PO number <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  id="log-po"
                  type="text"
                  value={po}
                  onChange={(event) => setPo(event.target.value)}
                  placeholder="e.g. PO-1187"
                  className={inputClass}
                  autoComplete="off"
                />
                {errors.po ? <p className={errorClass}>{errors.po}</p> : null}
              </div>
            </div>

            {(selectedTypes.includes('late') || selectedTypes.includes('price')) && (
              <div className="grid grid-cols-1 gap-4 rounded-card border border-brand/15 bg-brand-soft/40 p-4 sm:grid-cols-2">
                {selectedTypes.includes('late') ? (
                  <div>
                    <label htmlFor="log-days-late" className={labelClass}>
                      Days late
                    </label>
                    <input
                      id="log-days-late"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      value={daysLate}
                      onChange={(event) => {
                        setDaysLate(event.target.value);
                        setErrors((previous) => {
                          if (!previous.daysLate) return previous;
                          const next = { ...previous };
                          delete next.daysLate;
                          return next;
                        });
                      }}
                      placeholder="e.g. 18"
                      className={inputClass}
                      aria-invalid={Boolean(errors.daysLate)}
                    />
                    {errors.daysLate ? (
                      <p className={errorClass}>{errors.daysLate}</p>
                    ) : (
                      <p className={helpClass}>1–14 days adds 8 points; 15+ adds 12.</p>
                    )}
                  </div>
                ) : null}
                {selectedTypes.includes('price') ? (
                  <div>
                    <label htmlFor="log-pct" className={labelClass}>
                      Price change (%)
                    </label>
                    <input
                      id="log-pct"
                      type="number"
                      inputMode="decimal"
                      step="any"
                      value={pct}
                      onChange={(event) => {
                        setPct(event.target.value);
                        setErrors((previous) => {
                          if (!previous.pct) return previous;
                          const next = { ...previous };
                          delete next.pct;
                          return next;
                        });
                      }}
                      placeholder="e.g. 9 for +9%"
                      className={inputClass}
                      aria-invalid={Boolean(errors.pct)}
                    />
                    {errors.pct ? (
                      <p className={errorClass}>{errors.pct}</p>
                    ) : (
                      <p className={helpClass}>Use a negative number for a price drop. Rises above 5% add 8 points.</p>
                    )}
                  </div>
                ) : null}
              </div>
            )}

            <div>
              <label htmlFor="log-amount" className={labelClass}>
                Order amount <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-slate-400">
                  ₹
                </span>
                <input
                  id="log-amount"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="e.g. 840000"
                  className={cx(inputClass, 'pl-7')}
                  aria-invalid={Boolean(errors.amount)}
                />
              </div>
              {errors.amount ? (
                <p className={errorClass}>{errors.amount}</p>
              ) : amountPreview ? (
                <p className={helpClass}>Saved as {amountPreview}</p>
              ) : (
                <p className={helpClass}>Shown in Indian format, e.g. ₹8,40,000.</p>
              )}
            </div>

            <div>
              <label htmlFor="log-note" className={labelClass}>
                Note{' '}
                {selectedTypes.includes('note') ? (
                  <span className="font-normal text-[#B45309]">(required for a promise or note)</span>
                ) : (
                  <span className="font-normal text-slate-400">(optional)</span>
                )}
              </label>
              <textarea
                id="log-note"
                rows={3}
                value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                  setErrors((previous) => {
                    if (!previous.note) return previous;
                    const next = { ...previous };
                    delete next.note;
                    return next;
                  });
                }}
                placeholder={notePlaceholder}
                className={cx(inputClass, 'resize-y')}
                aria-invalid={Boolean(errors.note)}
              />
              {errors.note ? <p className={errorClass}>{errors.note}</p> : null}
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">
                Stored with date {formatDate(date)} · one exact sentence per selected type.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button type="button" className={btnGhost} onClick={closeModal} disabled={submitting}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className={btnPrimary}
                  disabled={submitting || isSeeding}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      Retaining…
                    </>
                  ) : (
                    <>
                      <Database className="h-4 w-4" aria-hidden />
                      Save to memory
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
