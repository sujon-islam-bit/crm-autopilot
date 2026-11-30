import "server-only";
import { prisma } from "./db";
import { fmtDate } from "./constants";

/**
 * Win/Loss analysis — every number traces to real rows:
 *
 * - The closed set is the deals whose current stage is Won or Lost.
 * - A deal's CLOSE MOMENT and the STAGE IT WAS IN BEFORE CLOSING come from
 *   its applied deal_stage proposals — the same stage-history rule
 *   Pipeline Compare uses (detail.fromValue → detail.toValue at
 *   appliedAt): the close moment is when the stage move INTO Won/Lost was
 *   applied, and the stage before closing is that move's fromValue.
 * - Days open = close moment − deal createdAt. Deals with no recorded
 *   stage move into their terminal stage are counted in the totals but
 *   excluded from the day averages — the UI says how many were excluded
 *   rather than guessing a close date.
 * - Days in final stage = close moment − the previous stage move (or the
 *   deal's creation when the final stage was its first recorded stage).
 * - CrmDeal carries no loss-reason field, so no reasons are shown —
 *   inventing them would be worse than omitting them.
 *
 * Read-only: nothing here writes. With few closed deals the patterns are
 * thin, and the UI says so plainly (SMALL_SAMPLE_BELOW).
 */

const DAY = 86_400_000;
export const SMALL_SAMPLE_BELOW = 10;

export type WinLossRow = {
  id: string;
  name: string;
  company: string | null;
  outcome: "Won" | "Lost";
  amount: number | null;
  closedLabel: string | null;
  daysOpen: number | null;
  /** Stage the deal sat in immediately before it closed. */
  finalStage: string | null;
  daysInFinalStage: number | null;
};

export type WinLossData = {
  closedCount: number;
  wonCount: number;
  lostCount: number;
  wonAmount: number;
  lostAmount: number;
  /** Win rate by deal count, % (null when nothing has closed). */
  winRatePct: number | null;
  avgAmountWon: number | null;
  avgAmountLost: number | null;
  avgDaysOpenWon: number | null;
  avgDaysOpenLost: number | null;
  /** How many closed deals had a recorded close moment (day averages' base). */
  daysOpenBase: number;
  avgDaysInFinalStageWon: number | null;
  avgDaysInFinalStageLost: number | null;
  /** Lost deals grouped by the stage they were in when they were lost. */
  lostFromStages: { stage: string; count: number }[];
  smallSample: boolean;
  summary: string;
  rows: WinLossRow[];
};

type StageEvent = { at: Date; from: string; to: string };

const avg = (xs: number[]): number | null =>
  xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null;

export async function getWinLossData(workspaceId: string): Promise<WinLossData> {
  const [deals, stageProps] = await Promise.all([
    prisma.crmDeal.findMany({ where: { workspaceId } }),
    prisma.proposal.findMany({
      where: { workspaceId, type: "deal_stage", status: "applied", appliedAt: { not: null }, dealExternalId: { not: null } },
      select: { dealExternalId: true, detail: true, appliedAt: true },
    }),
  ]);

  // Stage events per deal — identical derivation to Pipeline Compare.
  const eventsByDeal = new Map<string, StageEvent[]>();
  for (const p of stageProps) {
    if (!p.dealExternalId || !p.appliedAt) continue;
    const d = (p.detail ?? {}) as Record<string, unknown>;
    const s = (v: unknown) => (typeof v === "string" ? v : "");
    const from = s(d.fromValue) || s(d._prevStage);
    const to = s(d.toValue);
    if (!from || !to) continue;
    const list = eventsByDeal.get(p.dealExternalId) ?? [];
    list.push({ at: p.appliedAt, from, to });
    eventsByDeal.set(p.dealExternalId, list);
  }
  for (const list of eventsByDeal.values()) list.sort((a, b) => a.at.getTime() - b.at.getTime());

  const closed = deals.filter((d) => d.stage === "Won" || d.stage === "Lost");
  const built = closed.map((deal) => {
    const events = eventsByDeal.get(deal.externalId) ?? [];
    const closeEvent = [...events].reverse().find((e) => e.to === deal.stage) ?? null;
    const closeAt = closeEvent?.at ?? null;
    const daysOpen = closeAt ? Math.max(0, Math.round((closeAt.getTime() - deal.createdAt.getTime()) / DAY)) : null;
    let daysInFinalStage: number | null = null;
    if (closeEvent && closeAt) {
      const idx = events.indexOf(closeEvent);
      const prevAt = idx > 0 ? events[idx - 1].at : deal.createdAt;
      daysInFinalStage = Math.max(0, Math.round((closeAt.getTime() - prevAt.getTime()) / DAY));
    }
    return {
      closeAt,
      row: {
        id: deal.id,
        name: deal.name,
        company: deal.company,
        outcome: deal.stage as "Won" | "Lost",
        amount: deal.amount,
        closedLabel: closeAt ? fmtDate(closeAt) : null,
        daysOpen,
        finalStage: closeEvent?.from ?? null,
        daysInFinalStage,
      } satisfies WinLossRow,
    };
  });
  // Newest close first; deals without a recorded close moment go last.
  built.sort(
    (a, b) =>
      (b.closeAt?.getTime() ?? -1) - (a.closeAt?.getTime() ?? -1) || a.row.name.localeCompare(b.row.name),
  );
  const rows: WinLossRow[] = built.map((b) => b.row);

  const won = rows.filter((r) => r.outcome === "Won");
  const lost = rows.filter((r) => r.outcome === "Lost");
  const sum = (rs: WinLossRow[]) => rs.reduce((s, r) => s + (r.amount ?? 0), 0);
  const amounts = (rs: WinLossRow[]) => rs.map((r) => r.amount).filter((a): a is number => a != null);
  const days = (rs: WinLossRow[]) => rs.map((r) => r.daysOpen).filter((x): x is number => x != null);
  const finalDays = (rs: WinLossRow[]) => rs.map((r) => r.daysInFinalStage).filter((x): x is number => x != null);

  const lostFromMap = new Map<string, number>();
  for (const r of lost) {
    if (r.finalStage) lostFromMap.set(r.finalStage, (lostFromMap.get(r.finalStage) ?? 0) + 1);
  }
  const lostFromStages = [...lostFromMap.entries()]
    .map(([stage, count]) => ({ stage, count }))
    .sort((a, b) => b.count - a.count || a.stage.localeCompare(b.stage));

  const closedCount = rows.length;
  const winRatePct = closedCount ? Math.round((won.length / closedCount) * 1000) / 10 : null;
  const daysOpenBase = rows.filter((r) => r.daysOpen != null).length;

  const summary =
    closedCount === 0
      ? "No deals have closed yet — once deals are won or lost, the patterns behind the outcomes build themselves here."
      : `${won.length} won, ${lost.length} lost — a ${winRatePct}% win rate across ${closedCount} closed ${
          closedCount === 1 ? "deal" : "deals"
        }.`;

  return {
    closedCount,
    wonCount: won.length,
    lostCount: lost.length,
    wonAmount: sum(won),
    lostAmount: sum(lost),
    winRatePct,
    avgAmountWon: avg(amounts(won)),
    avgAmountLost: avg(amounts(lost)),
    avgDaysOpenWon: avg(days(won)),
    avgDaysOpenLost: avg(days(lost)),
    daysOpenBase,
    avgDaysInFinalStageWon: avg(finalDays(won)),
    avgDaysInFinalStageLost: avg(finalDays(lost)),
    lostFromStages,
    smallSample: closedCount < SMALL_SAMPLE_BELOW,
    summary,
    rows,
  };
}
