'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import {
  BrainCircuit,
  Building2,
  CheckCircle2,
  CloudOff,
  Loader2,
  MessageSquareText,
  PlusCircle,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import { LogMemoryModal } from './LogMemoryModal';
import { btnPrimary } from './styles';
import { cx } from '@/lib/cn';
import { TODAY_LABEL } from '@/lib/format';

const NAV_ITEMS = [
  { href: '/', label: 'Memory Check', icon: BrainCircuit },
  { href: '/ask', label: 'Ask', icon: MessageSquareText },
  { href: '/suppliers', label: 'Suppliers', icon: Building2 },
];

function isNavActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Brand() {
  return (
    <Link
      href="/"
      className="group flex shrink-0 items-center gap-2.5 rounded-[10px] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20"
      aria-label="VendorTrace home — Memory Check"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand text-white shadow-lift transition group-hover:bg-brand-dark">
        <BrainCircuit className="h-5 w-5" aria-hidden />
      </span>
      <span className="flex flex-col leading-none">
        <span className="text-[17px] font-extrabold tracking-tight text-ink">VendorTrace</span>
        <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-brand">
          <Sparkles className="h-2.5 w-2.5" aria-hidden />
          Powered by Hindsight
        </span>
      </span>
    </Link>
  );
}

function MemoryStatusPill({ className }: { className?: string }) {
  const { memoryStatus, bankId } = useStore();
  if (memoryStatus === 'offline') {
    return (
      <span
        className={cx(
          'items-center gap-1.5 rounded-full border border-[#D97706]/30 bg-[#D97706]/10 px-2.5 py-1.5 text-[11px] font-bold text-[#B45309]',
          className,
        )}
        title={`Hindsight is unreachable · bank ${bankId}`}
      >
        <CloudOff className="h-3.5 w-3.5" aria-hidden />
        Offline memory
      </span>
    );
  }
  if (memoryStatus === 'seeding' || memoryStatus === 'checking') {
    return (
      <span
        className={cx(
          'items-center gap-1.5 rounded-full border border-brand/20 bg-brand-soft px-2.5 py-1.5 text-[11px] font-bold text-brand',
          className,
        )}
        title={`Seeding memory bank ${bankId}`}
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        Preparing memory
      </span>
    );
  }
  return (
    <span
      className={cx(
        'items-center gap-1.5 rounded-full border border-[#16A34A]/25 bg-[#16A34A]/10 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D]',
        className,
      )}
      title={`Connected to Hindsight · bank ${bankId}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" aria-hidden />
      Hindsight live
    </span>
  );
}

function LoadingShell() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-slate-200/80 bg-white/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand text-white shadow-lift">
              <BrainCircuit className="h-5 w-5" aria-hidden />
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-[17px] font-extrabold tracking-tight text-ink">VendorTrace</span>
              <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-brand">
                <Sparkles className="h-2.5 w-2.5" aria-hidden />
                Powered by Hindsight
              </span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-brand-soft px-2.5 py-1.5 text-[11px] font-bold text-brand">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            Preparing memory
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="skeleton h-5 w-32 rounded-full" />
        <div className="skeleton mt-4 h-10 w-3/4 max-w-xl rounded-[10px]" />
        <div className="skeleton mt-3 h-4 w-2/3 max-w-lg rounded-full" />
        <div className="mt-8 grid gap-5 lg:grid-cols-[1fr_1.35fr]">
          <div className="skeleton h-72 rounded-card" />
          <div className="skeleton h-96 rounded-card" />
        </div>
      </main>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    ready,
    bankId,
    memoryStatus,
    memoryError,
    logModal,
    openLogModal,
    resetDemo,
    retryConnection,
    toast,
    dismissToast,
  } = useStore();
  const [resetting, setResetting] = useState(false);
  const [retrying, setRetrying] = useState(false);

  if (!ready) return <LoadingShell />;

  const handleReset = async () => {
    if (resetting) return;
    setResetting(true);
    try {
      await resetDemo();
    } finally {
      setResetting(false);
    }
  };

  const handleRetry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await retryConnection();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-4 lg:gap-6">
            <Brand />
            <nav className="hidden items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50/80 p-1 md:flex">
              {NAV_ITEMS.map((item) => {
                const active = isNavActive(pathname, item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cx(
                      'inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/15',
                      active
                        ? 'bg-white text-brand shadow-sm'
                        : 'text-slate-600 hover:bg-white/70 hover:text-slate-900',
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <MemoryStatusPill className="hidden sm:inline-flex" />
            <button
              type="button"
              onClick={handleReset}
              disabled={resetting}
              title="Reset demo — fresh bank ID and reseed"
              aria-label="Reset demo"
              className="hidden h-10 w-10 items-center justify-center rounded-control border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-700 disabled:opacity-50 md:inline-flex"
            >
              {resetting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <RotateCcw className="h-4 w-4" aria-hidden />
              )}
            </button>
            <button
              type="button"
              onClick={() => openLogModal()}
              className={cx(btnPrimary, 'px-3 sm:px-4')}
              aria-haspopup="dialog"
              aria-expanded={logModal.open}
            >
              <PlusCircle className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Log to Memory</span>
              <span className="sm:hidden">Log</span>
            </button>
          </div>
        </div>

        {memoryStatus === 'offline' ? (
          <div
            className="border-t border-[#D97706]/25 bg-[#FFF7ED] text-[#92400E]"
            role="status"
          >
            <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex items-start gap-2 text-xs leading-relaxed sm:text-[13px]">
                <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p title={memoryError ?? undefined}>
                  <span className="inline-flex items-center rounded-full border border-[#D97706]/30 bg-white/70 px-2 py-0.5 text-[11px] font-bold text-[#B45309]">
                    Offline memory
                  </span>{' '}
                  Hindsight is unreachable. Searches use local events and templated answers — never presented as Hindsight output.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRetry}
                disabled={retrying}
                className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-[10px] border border-[#D97706]/30 bg-white px-3 py-1.5 text-xs font-bold text-[#B45309] shadow-sm transition hover:bg-[#FFFBEB] disabled:opacity-60 sm:self-auto"
              >
                {retrying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                )}
                Retry connection
              </button>
            </div>
          </div>
        ) : null}

        {memoryStatus === 'seeding' || memoryStatus === 'checking' ? (
          <div className="border-t border-brand/15 bg-brand-soft/80 text-brand" role="status">
            <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2.5 text-xs font-medium sm:px-6 sm:text-[13px]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
              <p>
                Seeding supplier memory into Hindsight (bank <span className="font-mono font-semibold">{bankId}</span>) with stable document IDs. First run can take a moment.
              </p>
            </div>
          </div>
        ) : null}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-7 sm:px-6 sm:pt-10 md:pb-12">
        {children}
      </main>

      <footer className="border-t border-slate-200/70 bg-white/50 pb-24 pt-5 text-xs text-slate-500 md:pb-5">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            VendorTrace demo · Today is fixed at {TODAY_LABEL} · Memory bank{' '}
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
              {bankId}
            </span>
          </p>
          <div className="flex items-center gap-3">
            <MemoryStatusPill className="py-1!" />
            <button
              type="button"
              onClick={handleReset}
              disabled={resetting}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
            >
              {resetting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              )}
              {resetting ? 'Resetting…' : 'Reset demo'}
            </button>
          </div>
        </div>
      </footer>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur-md md:hidden"
        aria-label="Primary"
      >
        <div
          className="mx-auto grid max-w-md grid-cols-3 gap-1 px-2 pt-1.5"
          style={{ paddingBottom: 'max(0.375rem, env(safe-area-inset-bottom))' }}
        >
          {NAV_ITEMS.map((item) => {
            const active = isNavActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'flex flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold transition',
                  active ? 'bg-brand-soft text-brand' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800',
                )}
              >
                <Icon className="h-[18px] w-[18px]" aria-hidden />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>

      <LogMemoryModal />

      {toast ? (
        <div
          className={cx(
            'fixed inset-x-4 bottom-24 z-[60] mx-auto flex max-w-sm items-start gap-2.5 rounded-card border px-4 py-3 text-sm shadow-lift md:bottom-6 md:left-auto md:right-6 md:mx-0',
            toast.tone === 'success'
              ? 'border-[#16A34A]/25 bg-white text-[#15803D]'
              : toast.tone === 'error'
                ? 'border-[#D97706]/30 bg-white text-[#92400E]'
                : 'border-slate-200 bg-white text-slate-700',
          )}
          role="status"
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          ) : toast.tone === 'error' ? (
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          ) : (
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          )}
          <p className="flex-1 text-[13px] font-medium leading-relaxed">{toast.message}</p>
          <button
            type="button"
            onClick={dismissToast}
            className="rounded p-0.5 opacity-60 transition hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
