import "server-only";
import { prisma } from "./db";
import { trialInfoFor } from "./trial";
import { normalizeRole, ROLE_LABELS, type RoleKey } from "./permissions";
import { COMPANY_SIZES, INDUSTRIES, isCurrencyCode, type CurrencyCode } from "./constants";

/** Workspace-scoped settings (Workspace.settings JSON). */
export type WorkspaceSettings = {
  companyName: string;
  location: string;
  /** Company profile (Settings → Workspace): public website URL. */
  website: string;
  /** Company profile: one of INDUSTRIES, "" = not set. */
  industry: string;
  /** Company profile: one of COMPANY_SIZES, "" = not set. */
  companySize: string;
  /** Display currency for money figures (symbol only — no conversion). */
  currency: CurrencyCode;
  /** Workspace logo: resized data URL (same pattern as the profile photo), null = monogram tile. */
  logo: string | null;
  /** AI Preferences: proposals below this confidence get a marker in Approvals. */
  confidenceThreshold: number;
  /** AI Preferences: per-user daily cap on AI Assistant chat messages. */
  assistantDailyLimit: number;
  analysisFocus: "balanced" | "deals" | "quality" | "enrichment" | "followups";
  /** Security: how long activity history is kept, in months. */
  dataRetentionMonths: number;
  /** Billing: the plan the workspace picked for launch (null = not picked).
   *  A selection only — billing starts at launch, nothing is charged. */
  selectedPlan: "starter" | "team" | "scale" | "enterprise" | null;
  /** Billing: where invoices will be sent when billing starts at launch. */
  billingEmail: string;
  /** Trial: the one-time "trial ending soon" warning email has gone out. */
  trialWarningEmailSent: boolean;
  /** Notifications: email the workspace Owner when a scan creates new
   *  proposals (one summary email per scan). Default ON. */
  proposalEmailAlerts: boolean;
  /** Notifications: when the last proposal-alert email went out (ISO). */
  proposalAlertsLastNotifiedAt: string | null;
  /** Notifications: how many proposals the last alert covered. */
  proposalAlertsLastCount: number;
  /** Notifications: ids the alerts have already covered, so the same
   *  batch can never be emailed twice. */
  proposalAlertsLastIds: string[];
};

export const WORKSPACE_SETTINGS_DEFAULTS: WorkspaceSettings = {
  companyName: "",
  location: "",
  website: "",
  industry: "",
  companySize: "",
  currency: "USD",
  logo: null,
  // 50%: the demo's pending proposals run 73–96, so the standing state shows
  // no "Below threshold" markers until someone deliberately raises this.
  confidenceThreshold: 50,
  assistantDailyLimit: 30,
  analysisFocus: "balanced",
  dataRetentionMonths: 12,
  selectedPlan: null,
  billingEmail: "",
  trialWarningEmailSent: false,
  proposalEmailAlerts: true,
  proposalAlertsLastNotifiedAt: null,
  proposalAlertsLastCount: 0,
  proposalAlertsLastIds: [],
};

export function parseWorkspaceSettings(raw: unknown): WorkspaceSettings {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const focus = String(o.analysisFocus ?? "");
  return {
    companyName: typeof o.companyName === "string" ? o.companyName : "",
    location: typeof o.location === "string" ? o.location : "",
    website: typeof o.website === "string" ? o.website : "",
    industry:
      typeof o.industry === "string" && (INDUSTRIES as readonly string[]).includes(o.industry)
        ? o.industry
        : "",
    companySize:
      typeof o.companySize === "string" && (COMPANY_SIZES as readonly string[]).includes(o.companySize)
        ? o.companySize
        : "",
    currency: isCurrencyCode(o.currency) ? o.currency : "USD",
    logo:
      typeof o.logo === "string" &&
      (o.logo.startsWith("data:image/jpeg;base64,") ||
        o.logo.startsWith("data:image/png;base64,") ||
        o.logo.startsWith("data:image/webp;base64,")) &&
      o.logo.length <= 500_000
        ? o.logo
        : null,
    confidenceThreshold:
      typeof o.confidenceThreshold === "number" && [50, 60, 70, 80, 90].includes(o.confidenceThreshold)
        ? o.confidenceThreshold
        : WORKSPACE_SETTINGS_DEFAULTS.confidenceThreshold,
    assistantDailyLimit:
      typeof o.assistantDailyLimit === "number" &&
      Number.isFinite(o.assistantDailyLimit) &&
      Math.round(o.assistantDailyLimit) >= 5 &&
      Math.round(o.assistantDailyLimit) <= 500
        ? Math.round(o.assistantDailyLimit)
        : WORKSPACE_SETTINGS_DEFAULTS.assistantDailyLimit,
    analysisFocus: (["balanced", "deals", "quality", "enrichment", "followups"].includes(focus)
      ? focus
      : "balanced") as WorkspaceSettings["analysisFocus"],
    dataRetentionMonths:
      typeof o.dataRetentionMonths === "number" && [6, 12, 24].includes(o.dataRetentionMonths)
        ? o.dataRetentionMonths
        : 12,
    selectedPlan:
      typeof o.selectedPlan === "string" &&
      ["starter", "team", "scale", "enterprise"].includes(o.selectedPlan)
        ? (o.selectedPlan as WorkspaceSettings["selectedPlan"])
        : null,
    billingEmail: typeof o.billingEmail === "string" ? o.billingEmail : "",
    trialWarningEmailSent: o.trialWarningEmailSent === true,
    proposalEmailAlerts: o.proposalEmailAlerts !== false,
    proposalAlertsLastNotifiedAt:
      typeof o.proposalAlertsLastNotifiedAt === "string" ? o.proposalAlertsLastNotifiedAt : null,
    proposalAlertsLastCount:
      typeof o.proposalAlertsLastCount === "number" && Number.isFinite(o.proposalAlertsLastCount)
        ? Math.max(0, Math.round(o.proposalAlertsLastCount))
        : 0,
    proposalAlertsLastIds: Array.isArray(o.proposalAlertsLastIds)
      ? o.proposalAlertsLastIds.filter((x): x is string => typeof x === "string").slice(-100)
      : [],
  };
}

/** Per-user notification preferences (Membership.settings JSON). */
export type NotificationPrefs = {
  emailNotifications: boolean;
  slackNotifications: boolean;
  approvalReminders: boolean;
  syncAlerts: boolean;
  frequency: "instant" | "daily" | "weekly";
};

export const NOTIFICATION_DEFAULTS: NotificationPrefs = {
  emailNotifications: true,
  slackNotifications: true,
  approvalReminders: true,
  syncAlerts: true,
  frequency: "instant",
};

export function parseNotificationPrefs(raw: unknown): NotificationPrefs {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const bool = (v: unknown, dflt: boolean) => (typeof v === "boolean" ? v : dflt);
  const freq = String(o.frequency ?? "");
  return {
    emailNotifications: bool(o.emailNotifications, true),
    slackNotifications: bool(o.slackNotifications, true),
    approvalReminders: bool(o.approvalReminders, true),
    syncAlerts: bool(o.syncAlerts, true),
    frequency: (["instant", "daily", "weekly"].includes(freq) ? freq : "instant") as NotificationPrefs["frequency"],
  };
}

export type MemberView = {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  role: RoleKey;
  roleLabel: string;
  joinedAt: string;
  isSelf: boolean;
  /** Most recent session activity for this member (ISO), null = no sign-in recorded. */
  lastActiveAt: string | null;
  /** True once the member has confirmed a two-factor enrolment. */
  twoFactorEnabled: boolean;
};

export type AccessLogView = {
  id: string;
  createdAt: string;
  ipAddress: string | null;
  userAgent: string | null;
  isNewDevice: boolean;
  alertDispatched: boolean;
};

export type InviteView = {
  id: string;
  email: string;
  role: RoleKey;
  token: string;
  expiresAt: string;
  createdAt: string;
};

export type SessionView = {
  id: string;
  createdAt: string;
  expiresAt: string;
  ipAddress: string | null;
  userAgent: string | null;
  current: boolean;
};

export type ProfileView = {
  image: string | null;
  phone: string;
  /** IANA timezone the user picked in Profile; "" = none picked yet. */
  timezone: string;
  /** The member's self-described job (Membership.jobRole); "" = not set. */
  jobRole: string;
  /** True when the account has a credential password (vs email-code only). */
  hasPassword: boolean;
  /** True once a two-factor enrolment has been confirmed with a code. */
  twoFactorEnabled: boolean;
  /** Idle auto sign-out preference in minutes; null = Never. */
  idleTimeoutMinutes: number | null;
};

export async function getSettingsData(workspaceId: string, userId: string, currentSessionId: string | null) {
  const [workspace, memberships, invites, selfMembership, sessions, connectionCount, slackConnected, selfUser, credential] =
    await Promise.all([
      prisma.workspace.findUnique({ where: { id: workspaceId } }),
      prisma.membership.findMany({
        where: { workspaceId },
        include: { user: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.invite.findMany({
        where: { workspaceId, status: "pending" },
        orderBy: { createdAt: "desc" },
      }),
      prisma.membership.findFirst({ where: { workspaceId, userId } }),
      prisma.session.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
      }),
      prisma.connection.count({ where: { workspaceId } }),
      prisma.connection.findFirst({ where: { workspaceId, provider: "slack" }, select: { id: true } }),
      prisma.user.findUnique({ where: { id: userId } }),
      prisma.account.findFirst({
        where: { userId, providerId: "credential" },
        select: { password: true },
      }),
    ]);
  if (!workspace) throw new Error("workspace not found");

  const settings = parseWorkspaceSettings(workspace.settings);
  const notifications = parseNotificationPrefs(selfMembership?.settings);

  // Last activity per member: the newest session row (Better Auth touches
  // updatedAt as a session is used). No session row at all → never signed in.
  const memberSessions = memberships.length
    ? await prisma.session.findMany({
        where: { userId: { in: memberships.map((m) => m.userId) } },
        select: { userId: true, updatedAt: true },
      })
    : [];
  const lastActiveByUser = new Map<string, number>();
  for (const s of memberSessions) {
    const t = s.updatedAt.getTime();
    if (t > (lastActiveByUser.get(s.userId) ?? 0)) lastActiveByUser.set(s.userId, t);
  }

  const members: MemberView[] = memberships.map((m) => {
    const role = normalizeRole(m.role);
    const lastActive = lastActiveByUser.get(m.userId);
    return {
      membershipId: m.id,
      userId: m.userId,
      name: m.user.name?.trim() || m.user.email.split("@")[0],
      email: m.user.email,
      role,
      roleLabel: m.roleLabel ?? ROLE_LABELS[role],
      joinedAt: m.createdAt.toISOString(),
      isSelf: m.userId === userId,
      lastActiveAt: lastActive ? new Date(lastActive).toISOString() : null,
      twoFactorEnabled: Boolean(m.user.twoFactorEnabled),
    };
  });

  const inviteViews: InviteView[] = invites
    .filter((i) => i.expiresAt.getTime() > Date.now())
    .map((i) => ({
      id: i.id,
      email: i.email,
      role: normalizeRole(i.role),
      token: i.token,
      expiresAt: i.expiresAt.toISOString(),
      createdAt: i.createdAt.toISOString(),
    }));

  const sessionViews: SessionView[] = sessions.map((s) => ({
    id: s.id,
    createdAt: s.createdAt.toISOString(),
    expiresAt: s.expiresAt.toISOString(),
    ipAddress: s.ipAddress,
    userAgent: s.userAgent,
    current: currentSessionId != null && s.id === currentSessionId,
  }));

  // Billing (honest counts, last 30 days): sync operations = distinct apply
  // batches; AI analyses = proposals the engine created.
  const since = new Date(Date.now() - 30 * 86400000);
  const [appliedRows, analysesCount] = await Promise.all([
    prisma.proposal.findMany({
      where: { workspaceId, appliedAt: { gte: since }, batchId: { not: null } },
      select: { batchId: true },
    }),
    prisma.proposal.count({ where: { workspaceId, createdAt: { gte: since } } }),
  ]);
  const syncOps = new Set(appliedRows.map((r) => r.batchId)).size;

  const profile: ProfileView = {
    image: selfUser?.image ?? null,
    phone: selfUser?.phone ?? "",
    timezone: selfUser?.timezone ?? "",
    jobRole: selfMembership?.jobRole ?? "",
    hasPassword: Boolean(credential?.password),
    twoFactorEnabled: Boolean(selfUser?.twoFactorEnabled),
    idleTimeoutMinutes: selfUser?.idleTimeoutMinutes ?? null,
  };

  // Access Logs (Security): this user's recent completed sign-ins.
  const signInRows = await prisma.signInLog.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const accessLogs: AccessLogView[] = signInRows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    ipAddress: r.ipAddress,
    userAgent: r.userAgent,
    isNewDevice: r.isNewDevice,
    alertDispatched: r.alertDispatched,
  }));

  const trial = trialInfoFor(workspace);

  return {
    profile,
    workspace: {
      id: workspace.id,
      name: workspace.name,
      plan: workspace.plan,
      settings,
      // Trial state for the Billing + AI Preferences sections (derived by
      // lib/trial.ts; the demo workspace has no trial dates → "beta").
      trial: {
        state: trial.state,
        trialEndsAt: trial.trialEndsAt ? trial.trialEndsAt.toISOString() : null,
        daysLeft: trial.daysLeft,
      },
    },
    members,
    invites: inviteViews,
    notifications,
    sessions: sessionViews,
    accessLogs,
    connectionCount,
    slackConnected: Boolean(slackConnected),
    billing: {
      syncOps,
      analysesCount,
      memberCount: members.length,
      pendingInvites: inviteViews.length,
      seatsUsed: members.length + inviteViews.length,
    },
    selfRole: normalizeRole(selfMembership?.role),
  };
}

export type SettingsData = Awaited<ReturnType<typeof getSettingsData>>;
