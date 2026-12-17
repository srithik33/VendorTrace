'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  ChevronRight,
  Search,
  X,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import { RiskBadge } from '@/components/RiskBadge';
import { bandColorClasses, pluralize } from '@/lib/format';
import { cx } from '@/lib/cn';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export default function SuppliersPage() {
  const { suppliers, getScore } = useStore();
  const [query, setQuery] = useState('');

  const normalized = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!normalized) return suppliers;
    return suppliers.filter((supplier) =>
      [supplier.name, supplier.category, supplier.city].some((field) =>
        field.toLowerCase().includes(normalized),
      ),
    );
  }, [suppliers, normalized]);

  return (
    <div>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-brand-soft px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-brand">
            <Building2 className="h-3.5 w-3.5" aria-hidden />
            Suppliers
          </span>
          <h1 className="mt-4 text-3xl font-extrabold leading-[1.12] tracking-tight text-ink sm:text-4xl">
            Every supplier, with what memory knows
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-600">
            Search by name, category or city, then open a supplier to see what Hindsight knows, the
            full memory timeline and the code-computed risk score.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-500">
          {(['Low', 'Watch', 'High'] as const).map((band) => (
            <span
              key={band}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1',
                bandColorClasses(band).badge,
              )}
            >
              <span
                className={cx('h-1.5 w-1.5 rounded-full', bandColorClasses(band).dot)}
                aria-hidden
              />
              {band}
            </span>
          ))}
        </div>
      </header>

      <section className="mt-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-md">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search suppliers, categories or cities…"
              aria-label="Search suppliers"
              className="w-full rounded-control border border-slate-200 bg-white py-2.5 pl-10 pr-10 text-sm text-ink shadow-sm outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/10 [&::-webkit-search-cancel-button]:appearance-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            ) : null}
          </div>
          <p className="text-xs font-medium text-slate-500" role="status">
            {normalized
              ? `Showing ${filtered.length} of ${pluralize(suppliers.length, 'supplier')}`
              : pluralize(suppliers.length, 'supplier')}
            {' · '}sorted in register order
          </p>
        </div>

        {filtered.length > 0 ? (
          <ul className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-card border border-slate-200/80 bg-white shadow-card">
            {filtered.map((supplier) => {
              const score = getScore(supplier.id);
              return (
                <li key={supplier.id}>
                  <Link
                    href={`/suppliers/${supplier.id}`}
                    className="group flex items-center gap-3 px-4 py-4 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-brand/15 sm:gap-4 sm:px-5"
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-brand-soft text-xs font-extrabold tracking-wide text-brand sm:h-11 sm:w-11 sm:text-sm"
                      aria-hidden
                    >
                      {initials(supplier.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink group-hover:text-brand sm:text-[15px]">
                        {supplier.name}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                        <span>{supplier.category}</span>
                        <span className="text-slate-300" aria-hidden>
                          ·
                        </span>
                        <span>{supplier.city}</span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
                      <RiskBadge band={score.band} score={score.score} size="md" />
                      <ChevronRight
                        className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand"
                        aria-hidden
                      />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mt-4 rounded-card border border-dashed border-slate-300 bg-white/70 px-5 py-10 text-center">
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <Search className="h-5 w-5" aria-hidden />
            </span>
            <h2 className="mt-3 text-base font-bold text-ink">
              No suppliers match “{query.trim()}”
            </h2>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-slate-500">
              Try a supplier name, a category such as Steel rods, or a city such as Hyderabad.
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="mt-4 inline-flex items-center gap-1.5 rounded-control border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
              Clear search
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
