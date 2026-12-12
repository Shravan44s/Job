export type SalaryPeriod = "year" | "month" | "hour";

export interface SalaryRange {
  min?: number | null;
  max?: number | null;
  currency?: string | null;
  period?: SalaryPeriod | null;
}

const PER_YEAR: Record<SalaryPeriod, number> = { year: 1, month: 12, hour: 2080 };

/** Convert an amount to a yearly figure (hourly assumes 40h × 52 weeks). */
export function annualize(amount: number, period: SalaryPeriod | null | undefined): number {
  return Math.round(amount * PER_YEAR[period ?? "year"]);
}

export function hasSalary(s: SalaryRange | null | undefined): boolean {
  return Boolean(s && (s.min != null || s.max != null));
}

/** The top of the advertised range, per year — what you could negotiate up to. */
export function annualTop(s: SalaryRange): number | undefined {
  const top = s.max ?? s.min;
  return top == null ? undefined : annualize(top, s.period);
}

/** Compact money: ₹18.5L, ₹1.2Cr for INR (lakh/crore), $120k otherwise. */
export function formatMoney(amount: number, currency = "INR"): string {
  const cur = currency.toUpperCase();
  const symbol: Record<string, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£", SGD: "S$", AED: "AED " };
  const sym = symbol[cur] ?? `${cur} `;
  const trim = (n: number) => (Math.round(n * 10) / 10).toString();
  if (cur === "INR") {
    if (amount >= 1e7) return `${sym}${trim(amount / 1e7)}Cr`;
    if (amount >= 1e5) return `${sym}${trim(amount / 1e5)}L`;
    return `${sym}${Math.round(amount).toLocaleString("en-IN")}`;
  }
  if (amount >= 1e6) return `${sym}${trim(amount / 1e6)}M`;
  if (amount >= 1e3) return `${sym}${trim(amount / 1e3)}k`;
  return `${sym}${Math.round(amount)}`;
}

export function formatSalaryRange(s: SalaryRange): string | undefined {
  if (!hasSalary(s)) return undefined;
  const cur = s.currency ?? "INR";
  const per = s.period === "month" ? "/mo" : s.period === "hour" ? "/hr" : "/yr";
  const lo = s.min != null ? formatMoney(s.min, cur) : undefined;
  const hi = s.max != null ? formatMoney(s.max, cur) : undefined;
  return `${lo && hi && lo !== hi ? `${lo}–${hi}` : (lo ?? hi)}${per}`;
}
