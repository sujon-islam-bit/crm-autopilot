import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { getCurrentUser } from "../../../../lib/session";
import { can } from "../../../../lib/permissions";
import { parseWorkspaceSettings } from "../../../../lib/settings";

/**
 * GET /api/settings/export — download the whole workspace as one JSON file.
 * Owner/Admin only (same gate as workspace settings writes). Connection
 * credentials are NEVER included: only the provider, account label and
 * non-secret preferences leave the server.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const membership = await prisma.membership.findFirst({
    where: { userId: user.id },
    include: { workspace: true },
    orderBy: { createdAt: "asc" },
  });
  if (!membership) return NextResponse.json({ error: "No workspace" }, { status: 404 });
  if (!can(membership.role, "settings.write")) {
    return NextResponse.json(
      { error: "Only the Owner or an Admin can export workspace data" },
      { status: 403 },
    );
  }
  const workspace = membership.workspace;
  const workspaceId = workspace.id;
  const settings = parseWorkspaceSettings(workspace.settings);

  const [members, deals, contacts, accounts, proposals, connections, audits, captures, signatures, snapshots] =
    await Promise.all([
      prisma.membership.findMany({
        where: { workspaceId },
        include: { user: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.crmDeal.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" } }),
      prisma.crmContact.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" } }),
      prisma.crmAccount.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" } }),
      prisma.proposal.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" } }),
      prisma.connection.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" } }),
      prisma.auditEvent.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" } }),
      prisma.capture.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" } }),
      prisma.signatureRequest.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" } }),
      prisma.healthSnapshot.findMany({ where: { workspaceId }, orderBy: { date: "asc" } }),
    ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    exportedBy: user.email,
    workspace: {
      id: workspace.id,
      name: workspace.name,
      plan: workspace.plan,
      healthScore: workspace.healthScore,
      healthDelta: workspace.healthDelta,
      createdAt: workspace.createdAt,
      profile: {
        companyName: settings.companyName,
        location: settings.location,
        website: settings.website,
        industry: settings.industry,
        companySize: settings.companySize,
        currency: settings.currency,
        hasLogo: settings.logo != null,
      },
    },
    members: members.map((m) => ({
      name: m.user.name,
      email: m.user.email,
      role: m.role,
      roleLabel: m.roleLabel,
      jobRole: m.jobRole,
      joinedAt: m.createdAt,
    })),
    deals,
    contacts,
    accounts,
    proposals,
    // Deliberately excludes `data` (encrypted OAuth credentials).
    connections: connections.map((c) => ({
      provider: c.provider,
      accountEmail: c.accountEmail,
      settings: c.settings,
      lastSyncAt: c.lastSyncAt,
      connectedAt: c.createdAt,
    })),
    captures,
    signatureRequests: signatures,
    healthSnapshots: snapshots,
    auditHistory: audits,
  };

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="vouchso-workspace-export-${stamp}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
