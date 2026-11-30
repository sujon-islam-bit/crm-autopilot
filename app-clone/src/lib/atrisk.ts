import "server-only";
import { prisma } from "./db";
import { daysSilent, moneyShort } from "./constants";
import { effectiveHealth } from "./health";

/**
 * At-risk accounts — companies going quiet, aggregated from the SAME
 * health rules behind the Deals "At Risk" tab and the Pipeline "Stalled"
 * tab (lib/health.ts effectiveHealth): an account appears here when at
 * least one of its open deals carries an effective health flag. Read-only
 * — this surfaces alerts; it never creates proposals or writes flags.
 *
 * Per account:
 *  - daysSilent / flag come from its quietest flagged deal;
 *  - openValue / openCount cover ALL its open deals (the money actually
 *    exposed at that company, not just the flagged ones);
 *  - hasFollowup mirrors Data Cleanup's stale rule: a pending
 *    follow-up draft or task already waits in Approvals for one of the
 *    account's deals.
 */

export type AtRiskAccount = {
  company: string;
  risk: "High" | "Medium";
  flagLabel: string;
  daysSilent: number;
  stalledCount: number;
  openCount: number;
  openValue: number;
  /** Names of the flagged deals (quietest first, max 3). */
  dealNames: string[];
  hasFollowup: boolean;
  /** "No activity in X days · $Y open" — the alert's one-line reason. */
  reason: string;
};

export async function getAtRiskAccounts(
  workspaceId: string,
  currency: string = "USD",
  scopeOwnerName?: string,
): Promise<AtRiskAccount[]> {
  const [deals, pending] = await Promise.all([
    prisma.crmDeal.findMany({
      where: { workspaceId, stage: { notIn: ["Won", "Lost"] } },
      orderBy: { lastActivityAt: "asc" },
    }),
    prisma.proposal.findMany({
      where: { workspaceId, status: "pending", type: { in: ["followup_draft", "task"] } },
      select: { dealExternalId: true },
    }),
  ]);

  // Sales Rep scope: only deals the rep owns (same rule as the rest of
  // the app — deal.ownerName matches their profile name).
  const scoped = scopeOwnerName !== undefined;
  const owner = (scopeOwnerName ?? "").trim().toLowerCase();
  const rows = scoped
    ? deals.filter((d) => owner !== "" && (d.ownerName ?? "").trim().toLowerCase() === owner)
    : deals;

  const followupDeals = new Set(
    pending.map((p) => p.dealExternalId).filter((x): x is string => Boolean(x)),
  );

  type Group = {
    company: string;
    flagged: { name: string; externalId: string; daysSilent: number; flag: string; flagLabel: string }[];
    openCount: number;
    openValue: number;
    dealIds: Set<string>;
  };
  const groups = new Map<string, Group>();
  for (const d of rows) {
    const company = d.company ?? d.name;
    const g = groups.get(company) ?? {
      company,
      flagged: [],
      openCount: 0,
      openValue: 0,
      dealIds: new Set<string>(),
    };
    g.openCount += 1;
    g.openValue += d.amount ?? 0;
    g.dealIds.add(d.externalId);
    const health = effectiveHealth(d);
    if (health) {
      g.flagged.push({
        name: d.name,
        externalId: d.externalId,
        daysSilent: daysSilent(d.lastActivityAt),
        flag: health.flag,
        flagLabel: health.label,
      });
    }
    groups.set(company, g);
  }

  const out: AtRiskAccount[] = [];
  for (const g of groups.values()) {
    if (g.flagged.length === 0) continue;
    g.flagged.sort((a, b) => b.daysSilent - a.daysSilent);
    const worst = g.flagged[0];
    const risk: "High" | "Medium" = g.flagged.some((f) => f.flag === "going_cold")
      ? "High"
      : "Medium";
    out.push({
      company: g.company,
      risk,
      flagLabel: worst.flagLabel,
      daysSilent: worst.daysSilent,
      stalledCount: g.flagged.length,
      openCount: g.openCount,
      openValue: g.openValue,
      dealNames: g.flagged.slice(0, 3).map((f) => f.name),
      hasFollowup: [...g.dealIds].some((id) => followupDeals.has(id)),
      reason: `No activity in ${worst.daysSilent} days · ${moneyShort(g.openValue, currency)} open`,
    });
  }
  return out.sort(
    (a, b) =>
      (a.risk === b.risk ? 0 : a.risk === "High" ? -1 : 1) ||
      b.daysSilent - a.daysSilent ||
      b.openValue - a.openValue,
  );
}
