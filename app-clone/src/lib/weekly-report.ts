import "server-only";
import { prisma } from "./db";
import { fmtDate, money, startOfWeek } from "./constants";
import { parseWorkspaceSettings } from "./settings";
import { getForecastData } from "./forecast";
import { computeHygiene } from "./hygiene";

/**
 * Weekly Report — this week's numbers (week = Monday 00:00 local, the
 * app's own startOfWeek) assembled from the SAME sources the rest of the
 * app reads, so the report can never disagree with the screens:
 *
 * - Proposals: created / applied / rejected counted on the proposal rows
 *   themselves (createdAt / appliedAt / decidedAt inside the week);
 *   "waiting now" is the live pending count.
 * - Pipeline movement: deals created this week (opened), and deals whose
 *   applied stage move INTO Won/Lost landed this week — the same
 *   stage-history rule Pipeline Compare and Win/Loss use.
 * - Forecast snapshot: lib/forecast.ts, unchanged.
 * - Data health: lib/hygiene.ts score now; the week-start score is the
 *   latest HealthSnapshot dated on or before Monday (snapshots are
 *   recorded by the engine). When no such snapshot exists the report
 *   shows the current score only — no delta is invented.
 *
 * Read-only: nothing here writes.
 */

export type WeeklyReportData = {
  workspaceName: string;
  currency: string;
  weekStartLabel: string;
  weekEndLabel: string;
  generatedLabel: string;
  proposalsCreated: number;
  proposalsApplied: number;
  proposalsRejected: number;
  proposalsPendingNow: number;
  openedCount: number;
  openedAmount: number;
  wonCount: number;
  wonAmount: number;
  lostCount: number;
  lostAmount: number;
  forecastWeighted: number;
  forecastOpenTotal: number;
  forecastAtRiskCount: number;
  forecastAtRiskRevenue: number;
  healthNow: number | null;
  healthWeekStart: number | null;
  healthDelta: number | null;
};

export async function getWeeklyReportData(workspaceId: string): Promise<WeeklyReportData> {
  const now = new Date();
  const weekStart = startOfWeek(now);
  const ws = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { name: true, settings: true },
  });
  const currency = parseWorkspaceSettings(ws?.settings).currency;

  const [created, applied, rejected, pendingNow, newDeals, stageProps, deals, forecast, hygiene, snapshot] =
    await Promise.all([
      prisma.proposal.count({ where: { workspaceId, createdAt: { gte: weekStart } } }),
      prisma.proposal.count({ where: { workspaceId, appliedAt: { gte: weekStart } } }),
      prisma.proposal.count({
        where: { workspaceId, status: "rejected", decidedAt: { gte: weekStart } },
      }),
      prisma.proposal.count({ where: { workspaceId, status: "pending" } }),
      prisma.crmDeal.findMany({
        where: { workspaceId, createdAt: { gte: weekStart } },
        select: { amount: true },
      }),
      prisma.proposal.findMany({
        where: {
          workspaceId,
          type: "deal_stage",
          status: "applied",
          appliedAt: { gte: weekStart },
          dealExternalId: { not: null },
        },
        select: { dealExternalId: true, detail: true, appliedAt: true },
      }),
      prisma.crmDeal.findMany({ where: { workspaceId }, select: { externalId: true, amount: true } }),
      getForecastData(workspaceId),
      computeHygiene(workspaceId),
      prisma.healthSnapshot.findFirst({
        where: { workspaceId, date: { lte: weekStart } },
        orderBy: { date: "desc" },
        select: { score: true },
      }),
    ]);

  const amountByExt = new Map(deals.map((d) => [d.externalId, d.amount ?? 0]));
  let wonCount = 0;
  let wonAmount = 0;
  let lostCount = 0;
  let lostAmount = 0;
  for (const p of stageProps) {
    const d = (p.detail ?? {}) as Record<string, unknown>;
    const to = typeof d.toValue === "string" ? d.toValue : "";
    if (to !== "Won" && to !== "Lost") continue;
    const amount = (p.dealExternalId && amountByExt.get(p.dealExternalId)) || 0;
    if (to === "Won") {
      wonCount++;
      wonAmount += amount;
    } else {
      lostCount++;
      lostAmount += amount;
    }
  }

  const healthNow = hygiene.score;
  const healthWeekStart = snapshot?.score ?? null;

  return {
    workspaceName: ws?.name ?? "Workspace",
    currency,
    weekStartLabel: fmtDate(weekStart),
    weekEndLabel: fmtDate(now),
    generatedLabel: fmtDate(now),
    proposalsCreated: created,
    proposalsApplied: applied,
    proposalsRejected: rejected,
    proposalsPendingNow: pendingNow,
    openedCount: newDeals.length,
    openedAmount: newDeals.reduce((s, d) => s + (d.amount ?? 0), 0),
    wonCount,
    wonAmount,
    lostCount,
    lostAmount,
    forecastWeighted: forecast.weightedPipeline,
    forecastOpenTotal: forecast.openTotal,
    forecastAtRiskCount: forecast.atRiskCount,
    forecastAtRiskRevenue: forecast.atRiskRevenue,
    healthNow,
    healthWeekStart,
    healthDelta: healthNow != null && healthWeekStart != null ? healthNow - healthWeekStart : null,
  };
}

/** The downloadable file — the same numbers as the on-screen report. */
export function renderWeeklyReportMarkdown(r: WeeklyReportData): string {
  const m = (v: number) => money(v, r.currency);
  const healthLine =
    r.healthNow == null
      ? "Not scored yet"
      : r.healthDelta != null
        ? `${r.healthNow}/100 (${r.healthDelta >= 0 ? "+" : "−"}${Math.abs(r.healthDelta)} since the start of the week)`
        : `${r.healthNow}/100 (no snapshot from the start of the week to compare against)`;
  return [
    `# Weekly Report — ${r.workspaceName}`,
    ``,
    `Week of ${r.weekStartLabel} – ${r.weekEndLabel} · Generated ${r.generatedLabel}`,
    ``,
    `## Proposals`,
    `- Created this week: ${r.proposalsCreated}`,
    `- Approved & applied: ${r.proposalsApplied}`,
    `- Rejected: ${r.proposalsRejected}`,
    `- Waiting for review right now: ${r.proposalsPendingNow}`,
    ``,
    `## Pipeline movement`,
    `- Opened: ${r.openedCount} ${r.openedCount === 1 ? "deal" : "deals"} (${m(r.openedAmount)})`,
    `- Won: ${r.wonCount} (${m(r.wonAmount)})`,
    `- Lost: ${r.lostCount} (${m(r.lostAmount)})`,
    ``,
    `## Forecast snapshot`,
    `- Open pipeline: ${m(r.forecastOpenTotal)}`,
    `- Weighted forecast: ${m(r.forecastWeighted)}`,
    `- At risk: ${r.forecastAtRiskCount} ${r.forecastAtRiskCount === 1 ? "deal" : "deals"} (${m(r.forecastAtRiskRevenue)})`,
    ``,
    `## Data health`,
    `- Score: ${healthLine}`,
    ``,
    `— Generated by Vouchso from your live workspace data.`,
    ``,
  ].join("\n");
}
