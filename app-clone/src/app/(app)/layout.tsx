import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import Sidebar from "../../components/Sidebar";
import TopBar from "../../components/TopBar";
import IdleSignOut from "../../components/IdleSignOut";
import { requireWorkspace } from "../../lib/session";
import { prisma } from "../../lib/db";
import { timeAgo } from "../../lib/constants";
import { can } from "../../lib/permissions";
import { maybeSendTrialWarningEmail, trialInfoFor } from "../../lib/trial";

const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  manager: "Manager",
  rep: "Sales Rep",
  viewer: "Viewer",
  member: "Member",
};

async function Shell({ children }: { children: React.ReactNode }) {
  await connection();
  const { user, workspace, role, roleLabel } = await requireWorkspace();
  // Trial state (lib/trial.ts): drives the shell banners below. The
  // one-time warning email fires from here — flag-guarded in settings, so
  // it can only ever go out once per workspace.
  const trial = trialInfoFor(workspace);
  if (trial.state === "trialing" && trial.daysLeft != null && trial.daysLeft <= 3) {
    void maybeSendTrialWarningEmail(workspace.id).catch(() => null);
  }
  const selfRow = await prisma.user.findUnique({
    where: { id: user.id },
    select: { idleTimeoutMinutes: true },
  });
  const [conn, auditsToday] = await Promise.all([
    prisma.connection.findFirst({
      where: { workspaceId: workspace.id, lastSyncAt: { not: null } },
      orderBy: { lastSyncAt: "desc" },
    }),
    prisma.auditEvent.count({
      where: { workspaceId: workspace.id, createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } },
    }),
  ]);
  // The Approvals badge follows the same scope as the Approvals list: a
  // Sales Rep only counts suggestions tied to deals they own.
  let pendingCount: number;
  if (role === "rep") {
    const ownDeals = await prisma.crmDeal.findMany({
      where: { workspaceId: workspace.id, ownerName: user.name },
      select: { externalId: true },
    });
    pendingCount = await prisma.proposal.count({
      where: {
        workspaceId: workspace.id,
        status: "pending",
        dealExternalId: { in: ownDeals.map((d) => d.externalId) },
      },
    });
  } else {
    pendingCount = await prisma.proposal.count({ where: { workspaceId: workspace.id, status: "pending" } });
  }
  const providerLabel =
    conn?.provider === "hubspot"
      ? "HubSpot"
      : conn?.provider === "salesforce"
        ? "Salesforce"
        : conn?.provider === "google"
          ? "Google"
          : "CRM";
  const syncText = conn?.lastSyncAt ? `${providerLabel} • ${timeAgo(conn.lastSyncAt)}` : "Not synced yet";
  // OTP signups can arrive with an empty profile name — fall back to the
  // email handle so the shell never renders a blank user.
  const rawName = user.name.trim();
  const emailHandle = user.email.split("@")[0].replace(/[._-]+/g, " ").trim();
  const displayName =
    rawName || (emailHandle ? emailHandle.charAt(0).toUpperCase() + emailHandle.slice(1) : "New user");

  // Page visibility (sidebar mirrors the server-side page gates).
  const hiddenHrefs = [
    ...(!can(role, "pages.cleanup") ? ["/hygiene"] : []),
    ...(!can(role, "pages.history") ? ["/activity"] : []),
    ...(!can(role, "pages.connections") ? ["/connections"] : []),
  ];

  return (
    <div className="app-shell flex h-screen overflow-hidden">
      <IdleSignOut minutes={selfRow?.idleTimeoutMinutes ?? null} />
      <Sidebar
        pendingCount={pendingCount}
        userName={displayName}
        userRole={roleLabel ?? ROLE_LABEL[role] ?? "Member"}
        userImage={user.image ?? null}
        hiddenHrefs={hiddenHrefs}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        {trial.state === "expired" && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-[#F7ECEA] px-7 py-2.5 text-[13px] font-medium text-red">
            <span>
              <strong className="font-bold">Your trial has ended</strong> — your data is safe.
              Pick a plan to continue.
            </span>
            <Link href="/settings#billing" className="font-bold underline underline-offset-2">
              Go to Billing →
            </Link>
          </div>
        )}
        {trial.state === "trialing" && trial.daysLeft != null && trial.daysLeft <= 3 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-[#FDF0D7] px-7 py-2.5 text-[13px] font-medium text-[#8A5F00]">
            <span>
              Your free trial ends in <strong className="font-bold">{trial.daysLeft} day{trial.daysLeft === 1 ? "" : "s"}</strong>{" "}
              — pick a plan to keep going.
            </span>
            <Link href="/settings#billing" className="font-bold underline underline-offset-2">
              See plans →
            </Link>
          </div>
        )}
        <TopBar healthScore={workspace.healthScore} syncText={syncText} bellCount={auditsToday} userName={displayName} userImage={user.image ?? null} />
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        /* Instant shell skeleton (Light Ink performance spec): the sidebar +
           header shape renders immediately with #EFEDF4 shimmer blocks in
           place of data, instead of a spinner or blank screen, while the
           real shell's data loads. Purely visual — no logic lives here. */
        <div className="flex h-screen overflow-hidden bg-[#F6F5F9]" aria-hidden="true">
          <div className="hidden w-[204px] shrink-0 flex-col gap-3 border-r border-[#E8E6EE] bg-white px-3.5 py-5 min-[900px]:flex">
            <div className="h-8 w-32 animate-pulse rounded-lg bg-[#EFEDF4]" />
            <div className="mt-4 h-9 w-full animate-pulse rounded-[10px] bg-[#EFEDF4]" />
            <div className="mt-4 flex flex-col gap-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-8 w-full animate-pulse rounded-[10px] bg-[#EFEDF4]" />
              ))}
            </div>
            <div className="mt-auto h-24 w-full animate-pulse rounded-2xl bg-[#EFEDF4]" />
          </div>
          <div className="min-w-0 flex-1 px-7 pt-5">
            <div className="h-11 w-[46%] animate-pulse rounded-full bg-[#EFEDF4]" />
            <div className="mt-8 h-8 w-56 animate-pulse rounded-lg bg-[#EFEDF4]" />
            <div className="mt-5 grid grid-cols-4 gap-4 max-[1200px]:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-24 animate-pulse rounded-[14px] bg-[#EFEDF4]" />
              ))}
            </div>
            <div className="mt-4 h-64 w-full animate-pulse rounded-[14px] bg-[#EFEDF4]" />
          </div>
        </div>
      }
    >
      <Shell>{children}</Shell>
    </Suspense>
  );
}
