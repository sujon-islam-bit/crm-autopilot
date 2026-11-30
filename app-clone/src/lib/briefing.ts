import "server-only";
import { prisma } from "./db";
import { fmtDate } from "./constants";
import { effectiveHealth } from "./health";
import { getAssistantUsage } from "./assistant";

/**
 * Morning briefing — the Dashboard's top card, computed live at render
 * from real rows only. Every line is a template over a counted number:
 *  - proposals waiting (+ how many are high-confidence, ≥90%);
 *  - open deals whose close date falls in the next 7 days (names + $);
 *  - stalled / going-cold deals (the lib/health.ts flags) and the open
 *    money sitting in them;
 *  - the caller's assistant messages left today — included only once
 *    they have actually used the assistant today (used > 0), via the
 *    same usage counter the Assistant page enforces.
 * Role-scoped like the dashboard itself: a Sales Rep's briefing counts
 * only proposals and deals tied to their own deals. When every count is
 * zero the card shows an honest "All quiet" state.
 */

export type MorningBriefing = {
  pendingCount: number;
  highConfidenceCount: number;
  closingSoon: { name: string; company: string | null; amount: number | null; closeDateLabel: string }[];
  closingSoonCount: number;
  closingSoonTotal: number;
  atRiskCount: number;
  atRiskTotal: number;
  assistant: { limit: number; used: number; remaining: number } | null;
  allQuiet: boolean;
};

const DAY = 86_400_000;

export async function getMorningBriefing(
  workspaceId: string,
  user: { id: string; name: string; role: string },
  scopeOwnerName?: string,
): Promise<MorningBriefing> {
  const now = new Date();
  const scoped = scopeOwnerName !== undefined;
  const owner = (scopeOwnerName ?? "").trim().toLowerCase();

  const [pending, deals, usage] = await Promise.all([
    prisma.proposal.findMany({
      where: { workspaceId, status: "pending" },
      select: { confidence: true, dealExternalId: true },
    }),
    prisma.crmDeal.findMany({
      where: { workspaceId, stage: { notIn: ["Won", "Lost"] } },
      select: {
        externalId: true,
        name: true,
        company: true,
        amount: true,
        closeDate: true,
        lastActivityAt: true,
        stage: true,
        healthFlag: true,
        healthNote: true,
        ownerName: true,
      },
    }),
    getAssistantUsage({
      workspaceId,
      userId: user.id,
      userName: user.name,
      role: user.role,
    }),
  ]);

  const ownDeals = scoped
    ? deals.filter((d) => owner !== "" && (d.ownerName ?? "").trim().toLowerCase() === owner)
    : deals;
  const ownIds = new Set(ownDeals.map((d) => d.externalId));
  const ownPending = scoped ? pending.filter((p) => p.dealExternalId && ownIds.has(p.dealExternalId)) : pending;

  const closing = ownDeals
    .filter((d) => d.closeDate && d.closeDate.getTime() >= now.getTime() && d.closeDate.getTime() <= now.getTime() + 7 * DAY)
    .sort((a, b) => (a.closeDate?.getTime() ?? 0) - (b.closeDate?.getTime() ?? 0));

  const atRisk = ownDeals.filter((d) => effectiveHealth(d) !== null);

  const pendingCount = ownPending.length;
  const highConfidenceCount = ownPending.filter((p) => (p.confidence ?? 0) >= 90).length;
  const closingSoonTotal = closing.reduce((s, d) => s + (d.amount ?? 0), 0);
  const atRiskTotal = atRisk.reduce((s, d) => s + (d.amount ?? 0), 0);

  return {
    pendingCount,
    highConfidenceCount,
    closingSoon: closing.slice(0, 3).map((d) => ({
      name: d.name,
      company: d.company,
      amount: d.amount,
      closeDateLabel: d.closeDate ? fmtDate(d.closeDate) : "",
    })),
    closingSoonCount: closing.length,
    closingSoonTotal,
    atRiskCount: atRisk.length,
    atRiskTotal,
    assistant: usage.used > 0 ? usage : null,
    allQuiet: pendingCount === 0 && closing.length === 0 && atRisk.length === 0,
  };
}
