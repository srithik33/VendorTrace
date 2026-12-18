export function formatINR(value: number | null | undefined, withDecimals = false): string {
  const amount = Number(value || 0);
  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: withDecimals ? 2 : 0,
    minimumFractionDigits: withDecimals ? 2 : 0,
  }).format(Math.abs(amount));
  return `${amount < 0 ? "−" : ""}₹${formatted}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatDay(iso: string | null | undefined): { day: string; month: string; year: string } {
  if (!iso) return { day: "—", month: "", year: "" };
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return { day: "—", month: "", year: "" };
  return {
    day: new Intl.DateTimeFormat("en-IN", { day: "2-digit", timeZone: "UTC" }).format(date),
    month: new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" }).format(date).toUpperCase(),
    year: new Intl.DateTimeFormat("en-IN", { year: "numeric", timeZone: "UTC" }).format(date),
  };
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function relativeDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export interface CategoryStyle {
  label: string;
  badge: string;
  dot: string;
  accent: string;
}

const CATEGORY_STYLES: Record<string, CategoryStyle> = {
  contract: {
    label: "Contract",
    badge: "border-sky-200 bg-sky-50 text-sky-800",
    dot: "bg-sky-600",
    accent: "border-sky-500",
  },
  exception: {
    label: "Exception",
    badge: "border-amber-200 bg-amber-50 text-amber-800",
    dot: "bg-amber-500",
    accent: "border-amber-500",
  },
  invoice: {
    label: "Invoice",
    badge: "border-stone-200 bg-stone-100 text-stone-700",
    dot: "bg-stone-500",
    accent: "border-stone-400",
  },
  delivery: {
    label: "Delivery",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-800",
    dot: "bg-emerald-600",
    accent: "border-emerald-500",
  },
  rule: {
    label: "Rule",
    badge: "border-rose-200 bg-rose-50 text-rose-800",
    dot: "bg-rose-500",
    accent: "border-rose-500",
  },
};

export function categoryStyle(category: string): CategoryStyle {
  return (
    CATEGORY_STYLES[category] ?? {
      label: category ? category.charAt(0).toUpperCase() + category.slice(1) : "Memory",
      badge: "border-stone-200 bg-stone-100 text-stone-700",
      dot: "bg-stone-500",
      accent: "border-stone-400",
    }
  );
}

export interface ToneStyle {
  dot: string;
  text: string;
  chip: string;
}

export function toneStyle(tone: string): ToneStyle {
  switch (tone) {
    case "danger":
      return { dot: "bg-rose-500", text: "text-rose-900", chip: "border-rose-200 bg-rose-50 text-rose-800" };
    case "warning":
      return { dot: "bg-amber-500", text: "text-amber-900", chip: "border-amber-200 bg-amber-50 text-amber-800" };
    case "success":
      return { dot: "bg-emerald-600", text: "text-emerald-900", chip: "border-emerald-200 bg-emerald-50 text-emerald-800" };
    case "info":
      return { dot: "bg-brand-600", text: "text-brand-900", chip: "border-brand-200 bg-brand-50 text-brand-800" };
    default:
      return { dot: "bg-stone-400", text: "text-stone-700", chip: "border-stone-200 bg-stone-50 text-stone-700" };
  }
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function monthName(yyyymm: string | null | undefined): string {
  if (!yyyymm) return "";
  const [year, month] = yyyymm.slice(0, 7).split("-");
  const index = Number(month) - 1;
  if (!Number.isFinite(index) || index < 0 || index > 11) return yyyymm;
  return `${MONTH_NAMES[index]} ${year}`;
}

export interface ParsedRule {
  text?: string;
  category?: string;
  vendor?: string | null;
  month?: string | null;
  type?: string;
  effects?: Array<Record<string, unknown>>;
}

export function describeRule(parsed: ParsedRule | null | undefined): string {
  const effects = parsed?.effects || [];
  if (effects.length === 0) return "Stored as a rule memory";
  const parts = effects.map((effect) => {
    const type = String(effect.type || "");
    const month =
      typeof effect.month === "string" && effect.month ? monthName(effect.month) : "";
    if (type === "surcharge_allowance") {
      const value =
        typeof effect.percent === "number"
          ? `${effect.percent}%`
          : typeof effect.amount_inr === "number"
            ? formatINR(effect.amount_inr)
            : "an";
      return `Allows ${value} surcharge${month ? ` for ${month}` : ""}`;
    }
    if (type === "credit_application") return "Applies the SLA credit as a deduction";
    if (type === "credit_waiver") return "Waives the SLA credit";
    if (type === "duplicate_waiver") return "Allows duplicate charges";
    return "Stored as a guidance note";
  });
  return Array.from(new Set(parts)).join(" · ");
}

export function scenarioTone(tone: string): { ring: string; badge: string; bar: string } {
  switch (tone) {
    case "danger":
      return {
        ring: "border-rose-200/80 hover:border-rose-300",
        badge: "border-rose-200 bg-rose-50 text-rose-800",
        bar: "bg-rose-500",
      };
    case "amber":
      return {
        ring: "border-amber-200/80 hover:border-amber-300",
        badge: "border-amber-200 bg-amber-50 text-amber-800",
        bar: "bg-amber-500",
      };
    default:
      return {
        ring: "border-emerald-200/80 hover:border-emerald-300",
        badge: "border-emerald-200 bg-emerald-50 text-emerald-800",
        bar: "bg-brand-600",
      };
  }
}
