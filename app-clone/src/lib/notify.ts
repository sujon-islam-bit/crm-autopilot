import "server-only";
import { prisma } from "./db";
import { sendMail } from "./mail";
import { parseWorkspaceSettings } from "./settings";
import type { Prisma } from "../generated/prisma/client";

/**
 * Instant proposal alerts (Settings → Notifications → Workspace alerts).
 *
 * When an engine scan creates NEW proposals and the workspace preference
 * is on (default), ONE summary email goes to the workspace Owner through
 * lib/mail.ts — the one-setting sender (log channel today, SES at
 * launch). The dispatch is recorded in the workspace settings
 * (proposalAlertsLastNotifiedAt / LastCount / LastIds) and any proposal
 * already covered by an earlier alert is filtered out, so the same batch
 * can never be emailed twice. A mail failure is swallowed: an alert must
 * never break the scan that created the proposals.
 */
export async function maybeNotifyNewProposals(
  workspaceId: string,
  created: { id: string; title: string }[],
): Promise<void> {
  if (!created.length) return;
  try {
    const ws = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { name: true, settings: true },
    });
    if (!ws) return;
    const settings = parseWorkspaceSettings(ws.settings);
    if (!settings.proposalEmailAlerts) return;

    const alreadyCovered = new Set(settings.proposalAlertsLastIds);
    const fresh = created.filter((c) => !alreadyCovered.has(c.id));
    if (!fresh.length) return;

    const owner = await prisma.membership.findFirst({
      where: { workspaceId, role: "owner" },
      include: { user: { select: { email: true, name: true } } },
      orderBy: { createdAt: "asc" },
    });
    if (!owner) return;

    const n = fresh.length;
    const lines = fresh.slice(0, 5).map((c) => `- ${c.title}`);
    if (n > 5) lines.push(`- …and ${n - 5} more`);
    await sendMail({
      to: owner.user.email,
      subject: `${n} new proposal${n === 1 ? "" : "s"} waiting in Vouchso`,
      text: [
        `Hi ${owner.user.name?.trim() || "there"},`,
        ``,
        `A scan of "${ws.name}" just created ${n} new proposal${n === 1 ? "" : "s"} for your review:`,
        ``,
        ...lines,
        ``,
        `Nothing is applied without your yes — review them in Vouchso under Approvals.`,
        ``,
        `— Vouchso`,
      ].join("\n"),
    });

    // Record the dispatch on the RAW settings object (the trial-warning
    // pattern) so unknown keys survive the write.
    const raw =
      ws.settings && typeof ws.settings === "object" && !Array.isArray(ws.settings)
        ? (ws.settings as Record<string, unknown>)
        : {};
    await prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        settings: {
          ...raw,
          proposalEmailAlerts: true,
          proposalAlertsLastNotifiedAt: new Date().toISOString(),
          proposalAlertsLastCount: n,
          proposalAlertsLastIds: [...settings.proposalAlertsLastIds, ...fresh.map((c) => c.id)].slice(-100),
        } as Prisma.InputJsonValue,
      },
    });
  } catch {
    // Alerts are best-effort — the scan's result stands either way.
  }
}
