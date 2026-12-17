'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  LocalData,
  MemoryStatus,
  ScoreResult,
  Supplier,
  SupplierEvent,
} from './types';
import {
  INITIAL_BANK_ID,
  SEED_DATA,
  cloneSeedEvents,
  cloneSeedSuppliers,
} from './seedData';
import { eventToMemorySentence } from './memoryText';
import { computeScore } from './scoring';

const SEED_EVENT_IDS = new Set(SEED_DATA.events.map((event) => event.id));

const STORAGE_KEY = 'vendortrace:v1:data';

export type MemoryCallResult<T> =
  | { ok: true; data: T }
  | { ok: false; offline: boolean; error: string };

type ToastState = {
  message: string;
  tone: 'info' | 'success' | 'error';
};

type LogModalState = {
  open: boolean;
  supplierId?: string;
};

type StoreContextValue = {
  ready: boolean;
  bankId: string;
  suppliers: Supplier[];
  events: SupplierEvent[];
  memoryStatus: MemoryStatus;
  memoryError: string | null;
  resetVersion: number;
  logModal: LogModalState;
  openLogModal: (supplierId?: string) => void;
  closeLogModal: () => void;
  getSupplier: (id: string | null | undefined) => Supplier | undefined;
  getScore: (supplierId: string) => ScoreResult;
  memoryRequest: <T>(
    path: string,
    body: Record<string, unknown>,
  ) => Promise<MemoryCallResult<T>>;
  appendEvents: (newEvents: SupplierEvent[]) => void;
  resetDemo: () => Promise<{ online: boolean; error?: string }>;
  retryConnection: () => Promise<{ online: boolean; error?: string }>;
  toast: ToastState | null;
  notify: (message: string, tone?: ToastState['tone']) => void;
  dismissToast: () => void;
};

const StoreContext = createContext<StoreContextValue | null>(null);

function freshLocalData(bankId: string = INITIAL_BANK_ID): LocalData {
  return {
    version: 1,
    bankId,
    seededBankId: null,
    suppliers: cloneSeedSuppliers(),
    events: cloneSeedEvents(),
  };
}

function isLocalData(value: unknown): value is LocalData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<LocalData>;
  return (
    candidate.version === 1 &&
    typeof candidate.bankId === 'string' &&
    candidate.bankId.length > 0 &&
    Array.isArray(candidate.suppliers) &&
    candidate.suppliers.length > 0 &&
    Array.isArray(candidate.events)
  );
}

function readLocalData(): LocalData {
  if (typeof window === 'undefined') return freshLocalData();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshLocalData();
    const parsed: unknown = JSON.parse(raw);
    if (isLocalData(parsed)) {
      return {
        ...parsed,
        seededBankId:
          typeof parsed.seededBankId === 'string' ? parsed.seededBankId : null,
      };
    }
  } catch {
    // Corrupt or inaccessible storage: start from seed.
  }
  return freshLocalData();
}

function writeLocalData(data: LocalData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Storage can be full or blocked; the session still works in memory.
  }
}

function newBankId(): string {
  const stamp = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 6);
  return `vendortrace-demo-${stamp}${random}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<LocalData | null>(null);
  const [memoryStatus, setMemoryStatus] = useState<MemoryStatus>('checking');
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [resetVersion, setResetVersion] = useState(0);
  const [logModal, setLogModal] = useState<LogModalState>({ open: false });
  const [toast, setToast] = useState<ToastState | null>(null);

  const activeBankRef = useRef<string | null>(null);
  const seedStartedRef = useRef<string | null>(null);
  const dataRef = useRef<LocalData | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastState['tone'] = 'info') => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({ message, tone });
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 4200);
    },
    [],
  );

  const runSeed = useCallback(
    async (bankId: string): Promise<{ online: boolean; error?: string }> => {
      setMemoryStatus('seeding');
      setMemoryError(null);
      try {
        const response = await fetch('/api/seed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bankId }),
          cache: 'no-store',
        });
        const payload = (await response.json().catch(() => null)) as
          | { ok?: boolean; error?: string }
          | null;

        if (activeBankRef.current !== bankId) {
          return { online: false, error: 'Superseded by a newer demo reset.' };
        }

        if (response.ok && payload?.ok) {
          const current = dataRef.current;

          // Events logged while offline live only in this browser. Push them
          // into the freshly seeded bank so Hindsight recall sees them too.
          if (current && current.bankId === bankId) {
            const supplierById = new Map(
              current.suppliers.map((supplier) => [supplier.id, supplier]),
            );
            const items = current.events
              .filter((event) => !SEED_EVENT_IDS.has(event.id))
              .flatMap((event) => {
                const supplier = supplierById.get(event.supplierId);
                if (!supplier) return [];
                return [
                  {
                    text: eventToMemorySentence(event, supplier),
                    supplierId: event.supplierId,
                    date: event.date,
                    documentId: `event-${event.id}`,
                    context: 'offline-logged supplier event',
                    metadata: {
                      kind: 'logged-event',
                      eventId: event.id,
                      eventType: event.type,
                      supplierId: event.supplierId,
                      date: event.date,
                    },
                  },
                ];
              });

            for (let index = 0; index < items.length; index += 20) {
              try {
                const syncResponse = await fetch('/api/retain', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ bankId, items: items.slice(index, index + 20) }),
                  cache: 'no-store',
                });
                if (!syncResponse.ok) {
                  const syncPayload = (await syncResponse.json().catch(() => null)) as
                    | { error?: string }
                    | null;
                  if (activeBankRef.current !== bankId) {
                    return { online: false, error: 'Superseded by a newer demo reset.' };
                  }
                  const message =
                    syncPayload?.error ||
                    `Could not sync locally logged events to Hindsight (HTTP ${syncResponse.status}).`;
                  setMemoryStatus('offline');
                  setMemoryError(message);
                  return { online: false, error: message };
                }
              } catch (error) {
                if (activeBankRef.current !== bankId) {
                  return { online: false, error: 'Superseded by a newer demo reset.' };
                }
                const message =
                  error instanceof Error
                    ? error.message
                    : 'Network error syncing locally logged events.';
                setMemoryStatus('offline');
                setMemoryError(message);
                return { online: false, error: message };
              }
            }
          }

          if (activeBankRef.current !== bankId) {
            return { online: false, error: 'Superseded by a newer demo reset.' };
          }
          if (current && current.bankId === bankId) {
            const next: LocalData = { ...current, seededBankId: bankId };
            dataRef.current = next;
            writeLocalData(next);
            setData(next);
          }
          setMemoryStatus('online');
          setMemoryError(null);
          return { online: true };
        }

        const message =
          payload?.error || `Hindsight seeding failed (HTTP ${response.status}).`;
        setMemoryStatus('offline');
        setMemoryError(message);
        return { online: false, error: message };
      } catch (error) {
        if (activeBankRef.current !== bankId) {
          return { online: false, error: 'Superseded by a newer demo reset.' };
        }
        const message =
          error instanceof Error ? error.message : 'Network error reaching Hindsight.';
        setMemoryStatus('offline');
        setMemoryError(message);
        return { online: false, error: message };
      }
    },
    [],
  );

  useEffect(() => {
    const loaded = readLocalData();
    activeBankRef.current = loaded.bankId;
    dataRef.current = loaded;
    writeLocalData(loaded);
    setData(loaded);

    if (loaded.seededBankId === loaded.bankId) {
      setMemoryStatus('online');
      seedStartedRef.current = loaded.bankId;
    } else if (seedStartedRef.current !== loaded.bankId) {
      seedStartedRef.current = loaded.bankId;
      void runSeed(loaded.bankId);
    }
    // Mount-only initialization.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const memoryRequest = useCallback(
    async function requestMemory<T>(
      path: string,
      body: Record<string, unknown>,
    ): Promise<MemoryCallResult<T>> {
      try {
        const response = await fetch(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          cache: 'no-store',
        });
        const payload = (await response.json().catch(() => null)) as
          | ({ ok?: boolean; offline?: boolean; error?: string } & T)
          | null;

        if (response.ok && payload?.ok) {
          setMemoryStatus('online');
          setMemoryError(null);
          return { ok: true, data: payload as T };
        }

        const errorMessage =
          payload?.error || `Request failed (HTTP ${response.status}).`;
        if (response.status === 503 || payload?.offline) {
          setMemoryStatus('offline');
          setMemoryError(errorMessage);
          return { ok: false, offline: true, error: errorMessage };
        }
        return { ok: false, offline: false, error: errorMessage };
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Network error reaching Hindsight.';
        setMemoryStatus('offline');
        setMemoryError(errorMessage);
        return { ok: false, offline: true, error: errorMessage };
      }
    },
    [],
  );

  const appendEvents = useCallback((newEvents: SupplierEvent[]) => {
    if (newEvents.length === 0) return;
    setData((previous) => {
      if (!previous) return previous;
      const next: LocalData = {
        ...previous,
        events: [...previous.events, ...newEvents],
      };
      dataRef.current = next;
      writeLocalData(next);
      return next;
    });
  }, []);

  const openLogModal = useCallback((supplierId?: string) => {
    setLogModal({ open: true, supplierId });
  }, []);

  const closeLogModal = useCallback(() => {
    setLogModal({ open: false });
  }, []);

  const resetDemo = useCallback(async () => {
    const bankId = newBankId();
    const fresh = freshLocalData(bankId);
    activeBankRef.current = bankId;
    seedStartedRef.current = bankId;
    dataRef.current = fresh;
    writeLocalData(fresh);
    setData(fresh);
    setResetVersion((value) => value + 1);
    setLogModal({ open: false });
    const result = await runSeed(bankId);
    if (result.online) {
      notify('Demo reset. A fresh memory bank was seeded in Hindsight.', 'success');
    } else {
      notify(
        'Demo reset locally. Hindsight is unreachable — using Offline memory.',
        'error',
      );
    }
    return result;
  }, [notify, runSeed]);

  const retryConnection = useCallback(async () => {
    const bankId = activeBankRef.current;
    if (!bankId) {
      return { online: false, error: 'No active memory bank.' };
    }
    seedStartedRef.current = bankId;
    const result = await runSeed(bankId);
    if (result.online) {
      notify('Hindsight reconnected. Supplier memory is ready.', 'success');
    } else {
      notify('Still offline. Check Hindsight settings and try again.', 'error');
    }
    return result;
  }, [notify, runSeed]);

  const suppliers = data?.suppliers ?? [];
  const events = data?.events ?? [];
  const bankId = data?.bankId ?? INITIAL_BANK_ID;

  const supplierMap = useMemo(
    () => new Map(suppliers.map((supplier) => [supplier.id, supplier])),
    [suppliers],
  );

  const scoreMap = useMemo(() => {
    const map = new Map<string, ScoreResult>();
    for (const supplier of suppliers) {
      map.set(supplier.id, computeScore(events, supplier.id));
    }
    return map;
  }, [events, suppliers]);

  const getSupplier = useCallback(
    (id: string | null | undefined) => (id ? supplierMap.get(id) : undefined),
    [supplierMap],
  );

  const getScore = useCallback(
    (supplierId: string) =>
      scoreMap.get(supplierId) ?? computeScore(events, supplierId),
    [events, scoreMap],
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      ready: data !== null,
      bankId,
      suppliers,
      events,
      memoryStatus,
      memoryError,
      resetVersion,
      logModal,
      openLogModal,
      closeLogModal,
      getSupplier,
      getScore,
      memoryRequest,
      appendEvents,
      resetDemo,
      retryConnection,
      toast,
      notify,
      dismissToast,
    }),
    [
      data,
      bankId,
      suppliers,
      events,
      memoryStatus,
      memoryError,
      resetVersion,
      logModal,
      openLogModal,
      closeLogModal,
      getSupplier,
      getScore,
      memoryRequest,
      appendEvents,
      resetDemo,
      retryConnection,
      toast,
      notify,
      dismissToast,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used inside StoreProvider');
  }
  return context;
}
