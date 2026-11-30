import "server-only";
import { prisma } from "./db";
import { STAGES, fmtDate, moneyShort } from "./constants";
import { parseWorkspaceSettings } from "./settings";
import { effectiveHealth } from "./health";

/**
 * Sales Forecast — every number on the Forecast tab traces to real
 * crm_deal rows. The formula is deliberately simple and shown in the UI:
 *
 *   win chance   = stage probability (table below)
 *   at-risk deal = a deal the app already flags as stalled — the exact
 *                  Pipeline Compare rule: open + effectiveHealth() != null
 *                  (going cold / no reply / promise due). Its win chance
 *                  is HALVED (rounded to a whole percent).
 *   weighted     = amount × win chance, rounded per deal; every total on
 *                  the page is the sum of the per-deal values, so the KPI
 *                  cards, the period rows and the table always agree.
 *
 * Period buckets go by close date: due this month (a deal PAST its close
 * date counts here — it is due now), due next month, and Later (after
 * next month, or no close date set). Read-only: nothing here writes.
 */

export const STAGE_PROBABILITY: Record<string, number> = {
  New: 10,
  Discovery: 20,
  Contacted: 30,
  "Meeting booked": 40,
  "Proposal sent": 50,
  Negotiation: 75,
};

/** At-risk (stalled) deals count at half their stage probability. */
export const AT_RISK_FACTOR = 0.5;

const TERMINAL = ["Won", "Lost"];

export function stageProbability(stage: string): number {
  return STAGE_PROBABILITY[stage] ?? 10;
}

export function winPctFor(stage: string, atRisk: boolean): number {
  const base = stageProbability(stage);
  return atRisk ? Math.round(base * AT_RISK_FACTOR) : base;
}

export type ForecastRow = {
  id: string;
  name: string;
  company: string | null;
  amount: number | null;
  stage: string;
  closeDateLabel: string | null;
  basePct: number;
  winPct: number;
  atRisk: boolean;
  riskLabel: string | null;
  riskFlag: string | null;
  weighted: number;
};

export type ForecastPeriod = {
  key: "this" | "next" | "later";
  label: string;
  note: string;
  deals: number;
  gross: number;
  weighted: number;
};

export type ForecastData = {
  openDeals: number;
  openTotal: number;
  weightedPipeline: number;
  expectedThisMonth: number;
  atRiskCount: number;
  atRiskRevenue: number;
  thisMonthName: string;
  summary: string;
  /** Stage → probability lines for the "how this works" note, in stage order. */
  basis: { stage: string; pct: number }[];
  periods: ForecastPeriod[];
  rows: ForecastRow[];
};

export async function getForecastData(workspaceId: string): Promise<ForecastData> {
  const wsRow = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { settings: true } });
  const currency = parseWorkspaceSettings(wsRow?.settings).currency;
  const deals = await prisma.crmDeal.findMany({ where: { workspaceId } });
  const open = deals.filter((d) => !TERMINAL.includes(d.stage));

  const now = new Date();
  const startNext = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const startAfter = new Date(now.getFullYear(), now.getMonth() + 2, 1);
  const monthName = (d: Date) => d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const thisMonthName = monthName(now);
  const nextMonthName = monthName(startNext);

  const bucketOf = (closeDate: Date | null): "this" | "next" | "later" => {
    if (!closeDate) return "later";
    if (closeDate.getTime() < startNext.getTime()) return "this";
    if (closeDate.getTime() < startAfter.getTime()) return "next";
    return "later";
  };

  type RowWithBucket = ForecastRow & { bucket: "this" | "next" | "later" };
  const enriched: RowWithBucket[] = open
    .map((d) => {
      const health = effectiveHealth(d);
      const atRisk = health != null;
      const basePct = stageProbability(d.stage);
      const winPct = winPctFor(d.stage, atRisk);
      const weighted = Math.round(((d.amount ?? 0) * winPct) / 100);
      return {
        id: d.id,
        name: d.name,
        company: d.company,
        amount: d.amount,
        stage: d.stage,
        closeDateLabel: d.closeDate ? fmtDate(d.closeDate) : null,
        basePct,
        winPct,
        atRisk,
        riskLabel: health?.label ?? null,
        riskFlag: health?.flag ?? null,
        weighted,
        bucket: bucketOf(d.closeDate),
      };
    })
    .sort((a, b) => b.weighted - a.weighted || (b.amount ?? 0) - (a.amount ?? 0) || a.name.localeCompare(b.name));

  const openTotal = open.reduce((s, d) => s + (d.amount ?? 0), 0);
  const weightedPipeline = enriched.reduce((s, r) => s + r.weighted, 0);
  const atRiskRows = enriched.filter((r) => r.atRisk);
  const atRiskRevenue = atRiskRows.reduce((s, r) => s + (r.amount ?? 0), 0);

  const periodDefs: { key: "this" | "next" | "later"; label: string; note: string }[] = [
    { key: "this", label: "This month", note: `${thisMonthName} · includes deals past their close date` },
    { key: "next", label: "Next month", note: nextMonthName },
    { key: "later", label: "Later", note: `After ${nextMonthName} · or no close date set` },
  ];
  const periods: ForecastPeriod[] = periodDefs.map((p) => {
    const inBucket = enriched.filter((r) => r.bucket === p.key);
    return {
      ...p,
      deals: inBucket.length,
      gross: inBucket.reduce((s, r) => s + (r.amount ?? 0), 0),
      weighted: inBucket.reduce((s, r) => s + r.weighted, 0),
    };
  });
  const expectedThisMonth = periods[0].weighted;

  const summary =
    open.length === 0
      ? "No open deals yet — once your pipeline has deals, your forecast builds itself from them."
      : `On track to close ${moneyShort(expectedThisMonth, currency)} of ${moneyShort(openTotal, currency)} open this month — ${atRiskRows.length} ${
          atRiskRows.length === 1 ? "deal" : "deals"
        } at risk (${moneyShort(atRiskRevenue, currency)}).`;

  return {
    openDeals: open.length,
    openTotal,
    weightedPipeline,
    expectedThisMonth,
    atRiskCount: atRiskRows.length,
    atRiskRevenue,
    thisMonthName,
    summary,
    basis: STAGES.filter((s) => s !== "Won").map((s) => ({ stage: s, pct: stageProbability(s) })),
    periods,
    rows: enriched.map(({ bucket: _bucket, ...r }) => r),
  };
}
