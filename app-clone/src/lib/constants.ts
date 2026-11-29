export const STAGES = [
  "New",
  "Discovery",
  "Contacted",
  "Meeting booked",
  "Proposal sent",
  "Negotiation",
  "Won",
] as const;

export type StageLabel = (typeof STAGES)[number];

/**
 * Display currency (Settings → Workspace). Amounts are stored as plain
 * numbers; the workspace's chosen currency only changes the SYMBOL shown —
 * values are never converted. Default USD everywhere.
 */
export const CURRENCY_CODES = ["USD", "EUR", "GBP", "INR", "BDT"] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  INR: "₹",
  BDT: "৳",
};

export const CURRENCY_OPTIONS: { code: CurrencyCode; label: string }[] = [
  { code: "USD", label: "USD — US Dollar ($)" },
  { code: "EUR", label: "EUR — Euro (€)" },
  { code: "GBP", label: "GBP — British Pound (£)" },
  { code: "INR", label: "INR — Indian Rupee (₹)" },
  { code: "BDT", label: "BDT — Bangladeshi Taka (৳)" },
];

export function isCurrencyCode(v: unknown): v is CurrencyCode {
  return typeof v === "string" && (CURRENCY_CODES as readonly string[]).includes(v);
}

export function currencySymbol(code?: string | null): string {
  return isCurrencyCode(code) ? CURRENCY_SYMBOLS[code] : CURRENCY_SYMBOLS.USD;
}

export function money(n: number | null | undefined, currency: string | null = "USD"): string {
  if (n == null) return "—";
  return currencySymbol(currency) + Math.round(n).toLocaleString("en-US");
}

export function moneyShort(n: number, currency: string | null = "USD"): string {
  const s = currencySymbol(currency);
  if (n >= 1_000_000) return s + (n / 1_000_000).toFixed(2).replace(/\.?0+$/, "") + "M";
  if (n >= 1_000) return s + Math.round(n / 1_000) + "K";
  return s + Math.round(n);
}

/** Company profile options (Settings → Workspace). */
export const INDUSTRIES = [
  "Software & SaaS",
  "IT Services",
  "Finance & Banking",
  "Insurance",
  "Healthcare",
  "Manufacturing",
  "Retail & E-commerce",
  "Real Estate",
  "Construction",
  "Logistics & Transport",
  "Media & Marketing",
  "Education",
  "Hospitality",
  "Energy & Utilities",
  "Professional Services",
  "Other",
] as const;

export const COMPANY_SIZES = ["1–10", "11–50", "51–200", "201–500", "500+"] as const;

export function timeAgo(d: Date | string): string {
  const t = typeof d === "string" ? new Date(d) : d;
  const s = Math.max(1, Math.floor((Date.now() - t.getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 30) return `${days}d ago`;
  return t.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function daysSilent(d: Date | string): number {
  const t = typeof d === "string" ? new Date(d) : d;
  return Math.floor((Date.now() - t.getTime()) / 86400000);
}

/** Start of the current week (Monday 00:00 local). */
export function startOfWeek(from = new Date()): Date {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return d;
}

export function fmtDate(d: Date | string): string {
  const t = typeof d === "string" ? new Date(d) : d;
  return t.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
