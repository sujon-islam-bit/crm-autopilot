"use server";

import { createHash, randomInt, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { prisma } from "./db";
import { requireWorkspace, requireUser } from "./session";
import { auth } from "./auth";
import { audit } from "./audit";
import { passwordProblem } from "./password";
import { SIGNUP_ROLES } from "./signup-roles";
import { isValidTimezone } from "./timezones";
import { can, normalizeRole, ROLE_LABELS, type RoleKey } from "./permissions";
import {
  parseWorkspaceSettings,
  parseNotificationPrefs,
  type NotificationPrefs,
} from "./settings";
import { COMPANY_SIZES, INDUSTRIES, isCurrencyCode } from "./constants";
import { assertWorkspaceWritable, newTrialDates } from "./trial";
import type { Prisma } from "../generated/prisma/client";

function refreshSettings() {
  revalidatePath("/settings");
  revalidatePath("/dashboard");
  revalidatePath("/approvals");
  revalidatePath("/deals");
}

async function writeWorkspaceSettings(
  workspaceId: string,
  patch: Partial<ReturnType<typeof parseWorkspaceSettings>>,
) {
  const ws = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { settings: true } });
  const merged = { ...parseWorkspaceSettings(ws?.settings), ...patch };
  await prisma.workspace.update({
    where: { id: workspaceId },
    data: { settings: merged as unknown as Prisma.InputJsonValue },
  });
}

// ---------- Profile ----------

export async function saveProfileNameAction(name: string) {
  const { user } = await requireWorkspace();
  const clean = name.trim().slice(0, 80);
  if (!clean) return { ok: false, error: "Name can't be empty" };
  await prisma.user.update({ where: { id: user.id }, data: { name: clean } });
  refreshSettings();
  return { ok: true };
}

// ---------- Profile: photo ----------

const PHOTO_PREFIXES = ["data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,"];

export async function saveProfilePhotoAction(dataUrl: string) {
  const { user } = await requireWorkspace();
  if (!PHOTO_PREFIXES.some((p) => dataUrl.startsWith(p))) {
    return { ok: false, error: "That file isn't a photo we can use — pick a JPG, PNG or WebP image" };
  }
  // The client resizes to ≤256px before upload, so a real photo lands far
  // below this cap; anything bigger didn't come from the picker.
  if (dataUrl.length > 500_000) {
    return { ok: false, error: "That photo is too large — pick a smaller one" };
  }
  await prisma.user.update({ where: { id: user.id }, data: { image: dataUrl } });
  refreshSettings();
  return { ok: true };
}

export async function removeProfilePhotoAction() {
  const { user } = await requireWorkspace();
  await prisma.user.update({ where: { id: user.id }, data: { image: null } });
  refreshSettings();
  return { ok: true };
}

// ---------- Profile: job title / phone / timezone ----------

export async function saveJobRoleAction(jobRole: string) {
  const { workspace, user } = await requireWorkspace();
  const clean = (SIGNUP_ROLES as readonly string[]).includes(jobRole) ? jobRole : null;
  await prisma.membership.update({
    where: { userId_workspaceId: { userId: user.id, workspaceId: workspace.id } },
    data: { jobRole: clean },
  });
  revalidatePath("/settings");
  return { ok: true };
}

export async function savePhoneAction(phone: string) {
  const { user } = await requireWorkspace();
  const clean = phone.trim().slice(0, 32);
  if (clean && !/^[+\d][\d\s().-]{4,31}$/.test(clean)) {
    return { ok: false, error: "That phone number doesn't look right — digits, spaces and + ( ) - only" };
  }
  await prisma.user.update({ where: { id: user.id }, data: { phone: clean || null } });
  revalidatePath("/settings");
  return { ok: true };
}

export async function saveTimezoneAction(timezone: string) {
  const { user } = await requireWorkspace();
  const clean = timezone.trim();
  if (clean && !isValidTimezone(clean)) {
    return { ok: false, error: "That timezone isn't recognised" };
  }
  await prisma.user.update({ where: { id: user.id }, data: { timezone: clean || null } });
  refreshSettings();
  return { ok: true };
}

// ---------- Profile: password ----------

async function credentialPassword(userId: string) {
  const credential = await prisma.account.findFirst({
    where: { userId, providerId: "credential" },
    select: { password: true },
  });
  return credential?.password ?? null;
}

export async function changePasswordAction(currentPassword: string, newPassword: string) {
  const user = await requireUser();
  if (!(await credentialPassword(user.id))) {
    return { ok: false, error: "This account doesn't have a password yet — set one first" };
  }
  const problem = passwordProblem(newPassword);
  if (problem) return { ok: false, error: problem };
  if (newPassword.length > 128) return { ok: false, error: "Password must be 128 characters or fewer" };
  if (currentPassword === newPassword) {
    return { ok: false, error: "Your new password is the same as your current one — pick a different one" };
  }
  try {
    await auth.api.changePassword({
      body: { currentPassword, newPassword, revokeOtherSessions: false },
      headers: await headers(),
    });
  } catch {
    return { ok: false, error: "Your current password doesn't match — check it and try again" };
  }
  revalidatePath("/settings");
  return { ok: true };
}

export async function setProfilePasswordAction(newPassword: string) {
  const user = await requireUser();
  if (await credentialPassword(user.id)) {
    return { ok: false, error: "This account already has a password — use Change password instead" };
  }
  const problem = passwordProblem(newPassword);
  if (problem) return { ok: false, error: problem };
  if (newPassword.length > 128) return { ok: false, error: "Password must be 128 characters or fewer" };
  try {
    await auth.api.setPassword({
      body: { newPassword },
      headers: await headers(),
    });
  } catch {
    return { ok: false, error: "Could not save the password — try again" };
  }
  revalidatePath("/settings");
  return { ok: true };
}

// ---------- Profile: sessions ----------

export async function signOutOtherSessionsAction() {
  const user = await requireUser();
  const current = await auth.api.getSession({ headers: await headers() });
  await prisma.session.deleteMany({
    where: {
      userId: user.id,
      ...(current?.session.id ? { id: { not: current.session.id } } : {}),
    },
  });
  revalidatePath("/settings");
  return { ok: true };
}

// ---------- Profile: change email ----------

const EMAIL_CHANGE_PREFIX = "change-email:";

function hashEmailCode(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

export async function requestEmailChangeAction(newEmail: string) {
  const user = await requireUser();
  const clean = newEmail.trim().toLowerCase();
  if (!EMAIL_RE.test(clean)) return { ok: false, error: "Enter a valid email address" };
  if (clean === user.email.toLowerCase()) {
    return { ok: false, error: "That's already your email address" };
  }
  const taken = await prisma.user.findUnique({ where: { email: clean }, select: { id: true } });
  if (taken) return { ok: false, error: "That email is already used by another account" };
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const identifier = `${EMAIL_CHANGE_PREFIX}${user.id}`;
  await prisma.verification.deleteMany({ where: { identifier } });
  await prisma.verification.create({
    data: {
      id: randomUUID(),
      identifier,
      value: JSON.stringify({ email: clean, codeHash: hashEmailCode(code) }),
      expiresAt: new Date(Date.now() + 10 * 60_000),
    },
  });
  // Production plugs a real sender (SES) in here. In dev the code prints in
  // the server log so the flow can be tested end to end — the same pattern
  // as the sign-in codes (see lib/auth.ts).
  console.log(`[auth] verification code for ${clean} (change-email): ${code}`);
  return { ok: true, email: clean };
}

export async function confirmEmailChangeAction(code: string) {
  const user = await requireUser();
  const identifier = `${EMAIL_CHANGE_PREFIX}${user.id}`;
  const row = await prisma.verification.findFirst({
    where: { identifier },
    orderBy: { createdAt: "desc" },
  });
  if (!row) {
    return { ok: false, error: "There's no email change waiting — ask for a code first" };
  }
  if (row.expiresAt.getTime() < Date.now()) {
    await prisma.verification.deleteMany({ where: { identifier } });
    return { ok: false, error: "That code has expired — ask for a new one" };
  }
  let parsed: { email?: string; codeHash?: string } = {};
  try {
    parsed = JSON.parse(row.value) as { email?: string; codeHash?: string };
  } catch {
    parsed = {};
  }
  if (!parsed.email || parsed.codeHash !== hashEmailCode(code.trim())) {
    return { ok: false, error: "That code doesn't match — check it and try again" };
  }
  const taken = await prisma.user.findUnique({ where: { email: parsed.email }, select: { id: true } });
  if (taken && taken.id !== user.id) {
    return { ok: false, error: "That email is already used by another account" };
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { email: parsed.email, emailVerified: true },
  });
  await prisma.verification.deleteMany({ where: { identifier } });
  refreshSettings();
  return { ok: true, email: parsed.email };
}

// ---------- Profile: delete account (danger zone) ----------

export async function deleteAccountAction(typedEmail: string) {
  const user = await requireUser();
  if (typedEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
    return { ok: false, error: "Type your full email address to confirm" };
  }
  const memberships = await prisma.membership.findMany({
    where: { userId: user.id },
    include: { workspace: true },
  });
  // A workspace the user owns together with other people must change hands
  // first (the same rule as removing an Owner from a team).
  for (const m of memberships) {
    if (normalizeRole(m.role) === "owner") {
      const others = await prisma.membership.count({
        where: { workspaceId: m.workspaceId, userId: { not: user.id } },
      });
      if (others > 0) {
        return {
          ok: false,
          error: `You're the Owner of "${m.workspace.name}", which has other members — transfer ownership to one of them first, then delete your account`,
        };
      }
    }
  }
  for (const m of memberships) {
    if (normalizeRole(m.role) === "owner") {
      // Sole member and Owner: the workspace and all its data are deleted
      // with the account (the confirm copy says exactly this).
      await prisma.workspace.delete({ where: { id: m.workspaceId } });
    } else {
      await audit(m.workspaceId, "member_removed", `${user.email} deleted their account and left the workspace`, {
        meta: { accountDeleted: true },
      });
    }
  }
  // Cascades remove the user's sessions, auth accounts and any remaining
  // memberships.
  await prisma.user.delete({ where: { id: user.id } });
  return { ok: true };
}

// ---------- Workspace ----------

export async function saveWorkspaceNameAction(name: string) {
  const { workspace, role } = await requireWorkspace();
  if (!can(role, "settings.write")) return { ok: false, error: "Only the Owner or an Admin can rename the workspace" };
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) return trial;
  const clean = name.trim().slice(0, 80);
  if (!clean) return { ok: false, error: "Workspace name can't be empty" };
  await prisma.workspace.update({ where: { id: workspace.id }, data: { name: clean } });
  refreshSettings();
  return { ok: true };
}

export async function saveCompanyDetailsAction(input: {
  companyName: string;
  location: string;
  website: string;
  industry: string;
  companySize: string;
}) {
  const { workspace, role } = await requireWorkspace();
  if (!can(role, "settings.write")) return { ok: false, error: "Only the Owner or an Admin can edit company details" };
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) return trial;
  const website = input.website.trim().slice(0, 200);
  if (website && !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(website)) {
    return { ok: false, error: "That website doesn't look right — e.g. acme.com or https://acme.com" };
  }
  await writeWorkspaceSettings(workspace.id, {
    companyName: input.companyName.trim().slice(0, 120),
    location: input.location.trim().slice(0, 120),
    website,
    industry: (INDUSTRIES as readonly string[]).includes(input.industry) ? input.industry : "",
    companySize: (COMPANY_SIZES as readonly string[]).includes(input.companySize) ? input.companySize : "",
  });
  refreshSettings();
  return { ok: true };
}

// ---------- Workspace: logo ----------

export async function saveWorkspaceLogoAction(dataUrl: string) {
  const { workspace, role } = await requireWorkspace();
  if (!can(role, "settings.write")) return { ok: false, error: "Only the Owner or an Admin can change the workspace logo" };
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) return trial;
  if (!PHOTO_PREFIXES.some((p) => dataUrl.startsWith(p))) {
    return { ok: false, error: "That file isn't an image we can use — pick a JPG, PNG or WebP image" };
  }
  if (dataUrl.length > 500_000) {
    return { ok: false, error: "That logo is too large — pick a smaller one" };
  }
  await writeWorkspaceSettings(workspace.id, { logo: dataUrl });
  refreshSettings();
  return { ok: true };
}

export async function removeWorkspaceLogoAction() {
  const { workspace, role } = await requireWorkspace();
  if (!can(role, "settings.write")) return { ok: false, error: "Only the Owner or an Admin can change the workspace logo" };
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) return trial;
  await writeWorkspaceSettings(workspace.id, { logo: null });
  refreshSettings();
  return { ok: true };
}

// ---------- Workspace: display currency ----------

export async function saveCurrencyAction(currency: string) {
  const { workspace, role } = await requireWorkspace();
  if (!can(role, "settings.write")) return { ok: false, error: "Only the Owner or an Admin can change the currency" };
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) return trial;
  if (!isCurrencyCode(currency)) return { ok: false, error: "Pick one of the listed currencies" };
  await writeWorkspaceSettings(workspace.id, { currency });
  refreshSettings();
  return { ok: true };
}

// ---------- Workspace: leave / delete / create ----------

/**
 * Leave the current workspace (non-owners). Only the membership is removed —
 * the member's past work and audit trail stay with the workspace.
 */
export async function leaveWorkspaceAction() {
  const { workspace, user, role } = await requireWorkspace();
  if (normalizeRole(role) === "owner") {
    return {
      ok: false,
      error: "You're the Owner of this workspace — transfer ownership to another member first, then you can leave",
    };
  }
  await audit(workspace.id, "member_left", `${user.email} left the workspace`, { userId: user.id });
  await prisma.membership.delete({
    where: { userId_workspaceId: { userId: user.id, workspaceId: workspace.id } },
  });
  return { ok: true };
}

/**
 * Delete the current workspace (Owner only). Every child table hangs off
 * Workspace with onDelete: Cascade, so one delete removes deals, contacts,
 * accounts, captures, proposals, audits, invites, connections, snapshots,
 * guardrails, signatures, assistant messages and memberships together.
 */
export async function deleteWorkspaceAction(typedName: string) {
  const { workspace, role } = await requireWorkspace();
  if (normalizeRole(role) !== "owner") {
    return { ok: false, error: "Only the workspace Owner can delete the workspace" };
  }
  if (typedName.trim() !== workspace.name) {
    return { ok: false, error: "Type the workspace name exactly to confirm" };
  }
  await prisma.workspace.delete({ where: { id: workspace.id } });
  return { ok: true };
}

/** Create a fresh workspace for a signed-in user who has none (or wants one). */
export async function createWorkspaceAction(name: string) {
  const user = await requireUser();
  const clean = name.trim().slice(0, 80);
  if (!clean) return { ok: false, error: "Give your workspace a name" };
  const ws = await prisma.workspace.create({
    data: { name: clean, plan: "trial", ...newTrialDates() },
  });
  await prisma.membership.create({
    data: { userId: user.id, workspaceId: ws.id, role: "owner" },
  });
  return { ok: true, workspaceId: ws.id };
}

// ---------- AI Preferences ----------

export async function saveAiPreferencesAction(input: {
  confidenceThreshold: number;
  analysisFocus: string;
  assistantDailyLimit: number;
}) {
  const { workspace, role } = await requireWorkspace();
  if (!can(role, "settings.write")) return { ok: false, error: "Only the Owner or an Admin can change AI preferences" };
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) return trial;
  const focus = ["balanced", "deals", "quality", "enrichment", "followups"].includes(input.analysisFocus)
    ? input.analysisFocus
    : "balanced";
  const threshold = [50, 60, 70, 80, 90].includes(input.confidenceThreshold) ? input.confidenceThreshold : 50;
  const rawLimit = Math.round(Number(input.assistantDailyLimit));
  const assistantDailyLimit = Number.isFinite(rawLimit) ? Math.min(500, Math.max(5, rawLimit)) : 30;
  await writeWorkspaceSettings(workspace.id, {
    confidenceThreshold: threshold,
    assistantDailyLimit,
    analysisFocus: focus as ReturnType<typeof parseWorkspaceSettings>["analysisFocus"],
  });
  refreshSettings();
  return { ok: true };
}

// ---------- Notifications (per user) ----------

export async function saveNotificationPrefsAction(prefs: NotificationPrefs) {
  const { workspace, user } = await requireWorkspace();
  const clean = parseNotificationPrefs(prefs);
  await prisma.membership.updateMany({
    where: { workspaceId: workspace.id, userId: user.id },
    data: { settings: clean as unknown as Prisma.InputJsonValue },
  });
  revalidatePath("/settings");
  return { ok: true };
}

/** Workspace alerts: the "email me when new proposals arrive" switch.
 *  A workspace-level preference (Owner/Admin), deliberately NOT
 *  trial-gated — the trial build left notifications writable so a
 *  view-only workspace can still manage its alerts. */
export async function saveProposalAlertsAction(enabled: boolean) {
  const { workspace, role } = await requireWorkspace();
  if (!can(role, "settings.write")) {
    return { ok: false, error: "Only the Owner or an Admin can change workspace alerts" };
  }
  await writeWorkspaceSettings(workspace.id, { proposalEmailAlerts: enabled === true });
  refreshSettings();
  return { ok: true };
}

// ---------- Security ----------

export async function saveDataRetentionAction(months: number) {
  const { workspace, role } = await requireWorkspace();
  if (!can(role, "settings.write")) return { ok: false, error: "Only the Owner or an Admin can change data retention" };
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) return trial;
  if (![6, 12, 24].includes(months)) return { ok: false, error: "Pick 6, 12 or 24 months" };
  await writeWorkspaceSettings(workspace.id, { dataRetentionMonths: months });
  refreshSettings();
  return { ok: true };
}

export async function revokeSessionAction(sessionId: string) {
  const user = await requireUser();
  const current = await auth.api.getSession({ headers: await headers() });
  if (current?.session.id === sessionId) {
    return { ok: false, error: "That's this device — use Sign out instead" };
  }
  const target = await prisma.session.findFirst({ where: { id: sessionId, userId: user.id } });
  if (!target) return { ok: false, error: "Session not found" };
  await prisma.session.delete({ where: { id: sessionId } });
  revalidatePath("/settings");
  return { ok: true };
}

// ---------- Security: idle auto sign-out ----------

export async function saveIdleTimeoutAction(minutes: number | null) {
  const user = await requireUser();
  if (minutes !== null && ![30, 120, 480, 1440].includes(minutes)) {
    return { ok: false, error: "Pick one of the listed options" };
  }
  await prisma.user.update({ where: { id: user.id }, data: { idleTimeoutMinutes: minutes } });
  revalidatePath("/settings");
  return { ok: true };
}

// ---------- Security: turn off two-factor (code-verified) ----------

/**
 * Disabling 2FA requires a currently-valid authenticator code: the code is
 * checked through the two-factor plugin's own verify endpoint (with the
 * live session it validates the code against the stored secret), and only
 * then is the enrolment removed.
 */
export async function disableTwoFactorAction(code: string) {
  const user = await requireUser();
  const clean = code.trim();
  if (!/^\d{6}$/.test(clean)) {
    return { ok: false, error: "Enter the 6-digit code from your authenticator app" };
  }
  const row = await prisma.twoFactor.findUnique({ where: { userId: user.id } });
  if (!row || !user.twoFactorEnabled) {
    return { ok: false, error: "Two-factor authentication isn't on for this account" };
  }
  try {
    await auth.api.verifyTOTP({ body: { code: clean }, headers: await headers() });
  } catch {
    return { ok: false, error: "That code doesn't match — check it and try again" };
  }
  await prisma.$transaction([
    prisma.twoFactor.delete({ where: { userId: user.id } }),
    prisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: false } }),
  ]);
  revalidatePath("/settings");
  return { ok: true };
}

// ---------- Billing: plan selection + billing email ----------

const PLAN_KEYS = ["starter", "team", "scale", "enterprise"] as const;

export async function saveSelectedPlanAction(plan: string) {
  const { workspace, role } = await requireWorkspace();
  if (!can(role, "settings.write")) {
    return { ok: false, error: "Only the Owner or an Admin can pick the plan" };
  }
  if (!(PLAN_KEYS as readonly string[]).includes(plan)) {
    return { ok: false, error: "Pick one of the listed plans" };
  }
  await writeWorkspaceSettings(workspace.id, {
    selectedPlan: plan as (typeof PLAN_KEYS)[number],
  });
  refreshSettings();
  return { ok: true };
}

export async function saveBillingEmailAction(email: string) {
  const { workspace, role } = await requireWorkspace();
  if (!can(role, "settings.write")) {
    return { ok: false, error: "Only the Owner or an Admin can set the billing email" };
  }
  const clean = email.trim().toLowerCase();
  if (clean && !EMAIL_RE.test(clean)) {
    return { ok: false, error: "That email doesn't look right" };
  }
  await writeWorkspaceSettings(workspace.id, { billingEmail: clean });
  refreshSettings();
  return { ok: true };
}

// ---------- Team: invites ----------

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function inviteMemberAction(email: string, roleRaw: string) {
  const { workspace, user, role } = await requireWorkspace();
  if (!can(role, "team.write")) return { ok: false, error: "Only the Owner or an Admin can invite members" };
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) return trial;
  const clean = email.trim().toLowerCase();
  if (!EMAIL_RE.test(clean)) return { ok: false, error: "That email doesn't look right" };
  const inviteRole = normalizeRole(roleRaw);
  if (inviteRole === "owner") return { ok: false, error: "The Owner role can't be invited — transfer ownership instead" };
  const existingMember = await prisma.membership.findFirst({
    where: { workspaceId: workspace.id, user: { email: clean } },
  });
  if (existingMember) return { ok: false, error: "That person is already a member of this workspace" };
  const existingInvite = await prisma.invite.findFirst({
    where: { workspaceId: workspace.id, email: clean, status: "pending" },
  });
  if (existingInvite) return { ok: false, error: "An invite for that email is already pending" };
  const invite = await prisma.invite.create({
    data: {
      workspaceId: workspace.id,
      email: clean,
      role: inviteRole,
      token: randomUUID(),
      expiresAt: new Date(Date.now() + 7 * 86400000),
      createdById: user.id,
    },
  });
  await audit(workspace.id, "invited", `Invited ${clean} as ${ROLE_LABELS[inviteRole]}`, {
    userId: user.id,
    meta: { inviteId: invite.id, email: clean, role: inviteRole },
  });
  refreshSettings();
  return { ok: true, id: invite.id, token: invite.token };
}

export async function resendInviteAction(inviteId: string) {
  const { workspace, user, role } = await requireWorkspace();
  if (!can(role, "team.write")) return { ok: false, error: "Only the Owner or an Admin can manage invites" };
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) return trial;
  const invite = await prisma.invite.findFirst({
    where: { id: inviteId, workspaceId: workspace.id, status: "pending" },
  });
  if (!invite) return { ok: false, error: "Invite not found" };
  const token = randomUUID();
  await prisma.invite.update({
    where: { id: invite.id },
    data: { token, expiresAt: new Date(Date.now() + 7 * 86400000) },
  });
  await audit(workspace.id, "invite_resent", `Re-sent the invite for ${invite.email}`, {
    userId: user.id,
    meta: { inviteId: invite.id },
  });
  refreshSettings();
  return { ok: true, token };
}

export async function revokeInviteAction(inviteId: string) {
  const { workspace, user, role } = await requireWorkspace();
  if (!can(role, "team.write")) return { ok: false, error: "Only the Owner or an Admin can manage invites" };
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) return trial;
  const invite = await prisma.invite.findFirst({
    where: { id: inviteId, workspaceId: workspace.id, status: "pending" },
  });
  if (!invite) return { ok: false, error: "Invite not found" };
  await prisma.invite.update({ where: { id: invite.id }, data: { status: "revoked" } });
  await audit(workspace.id, "invite_revoked", `Revoked the invite for ${invite.email}`, {
    userId: user.id,
    meta: { inviteId: invite.id },
  });
  refreshSettings();
  return { ok: true };
}

// ---------- Team: roles & removal ----------

export async function changeMemberRoleAction(membershipId: string, roleRaw: string) {
  const { workspace, user, role } = await requireWorkspace();
  if (!can(role, "team.write")) return { ok: false, error: "Only the Owner or an Admin can change roles" };
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) return trial;
  const newRole: RoleKey = normalizeRole(roleRaw);
  const target = await prisma.membership.findFirst({
    where: { id: membershipId, workspaceId: workspace.id },
    include: { user: true },
  });
  if (!target) return { ok: false, error: "Member not found" };
  const targetRole = normalizeRole(target.role);

  // Ownership transfer: only the current Owner, and it demotes them to Admin.
  if (newRole === "owner") {
    if (!can(role, "team.transferOwnership")) {
      return { ok: false, error: "Only the workspace Owner can transfer ownership" };
    }
    if (targetRole === "owner") return { ok: true };
    const self = await prisma.membership.findFirst({
      where: { workspaceId: workspace.id, userId: user.id },
    });
    if (!self) return { ok: false, error: "Your membership was not found" };
    await prisma.$transaction([
      prisma.membership.update({ where: { id: self.id }, data: { role: "admin", roleLabel: null } }),
      prisma.membership.update({ where: { id: target.id }, data: { role: "owner", roleLabel: null } }),
    ]);
    await audit(workspace.id, "ownership_transferred", `Ownership transferred to ${target.user.email}`, {
      userId: user.id,
      meta: { membershipId: target.id },
    });
    refreshSettings();
    return { ok: true, transferred: true };
  }

  if (targetRole === "owner") {
    return { ok: false, error: "The Owner's role can't be changed — transfer ownership instead" };
  }
  if (newRole === targetRole) return { ok: true };
  await prisma.membership.update({ where: { id: target.id }, data: { role: newRole, roleLabel: null } });
  await audit(
    workspace.id,
    "role_changed",
    `${target.user.email} is now ${ROLE_LABELS[newRole]} (was ${ROLE_LABELS[targetRole]})`,
    { userId: user.id, meta: { membershipId: target.id, role: newRole } },
  );
  refreshSettings();
  return { ok: true };
}

export async function removeMemberAction(membershipId: string) {
  const { workspace, user, role } = await requireWorkspace();
  if (!can(role, "team.write")) return { ok: false, error: "Only the Owner or an Admin can remove members" };
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) return trial;
  const target = await prisma.membership.findFirst({
    where: { id: membershipId, workspaceId: workspace.id },
    include: { user: true },
  });
  if (!target) return { ok: false, error: "Member not found" };
  if (normalizeRole(target.role) === "owner") {
    return { ok: false, error: "The Owner can't be removed — transfer ownership first" };
  }
  if (target.userId === user.id) {
    // Leaving a workspace you don't own is fine; the sole-Owner case is
    // already blocked above because the Owner membership can't be removed.
    const owners = await prisma.membership.count({ where: { workspaceId: workspace.id, role: "owner" } });
    if (owners === 0) return { ok: false, error: "This workspace has no Owner" };
  }
  await prisma.membership.delete({ where: { id: target.id } });
  await audit(workspace.id, "member_removed", `Removed ${target.user.email} from the workspace`, {
    userId: user.id,
    meta: { membershipId: target.id },
  });
  refreshSettings();
  return { ok: true };
}

// ---------- Invite acceptance ----------

export async function acceptInviteAction(token: string) {
  const user = await requireUser();
  const invite = await prisma.invite.findUnique({ where: { token }, include: { workspace: true } });
  if (!invite) return { ok: false, error: "This invite link isn't valid" };
  if (invite.status !== "pending") return { ok: false, error: "This invite is no longer active" };
  if (invite.expiresAt.getTime() < Date.now()) return { ok: false, error: "This invite has expired" };
  if (user.email.toLowerCase() !== invite.email.toLowerCase()) {
    return { ok: false, error: `This invite is for ${invite.email} — you're signed in as ${user.email}` };
  }
  const already = await prisma.membership.findFirst({
    where: { workspaceId: invite.workspaceId, userId: user.id },
  });
  if (!already) {
    // A brand-new signup arrives with an auto-created empty starter
    // workspace ("My workspace"). If it's still untouched, joining the team
    // replaces it so the team workspace becomes the user's workspace.
    const others = await prisma.membership.findMany({
      where: { userId: user.id, workspaceId: { not: invite.workspaceId } },
      include: { workspace: true },
    });
    for (const m of others) {
      const [memberCount, dealCount, proposalCount, connectionCount] = await Promise.all([
        prisma.membership.count({ where: { workspaceId: m.workspaceId } }),
        prisma.crmDeal.count({ where: { workspaceId: m.workspaceId } }),
        prisma.proposal.count({ where: { workspaceId: m.workspaceId } }),
        prisma.connection.count({ where: { workspaceId: m.workspaceId } }),
      ]);
      if (memberCount === 1 && dealCount === 0 && proposalCount === 0 && connectionCount === 0) {
        await prisma.workspace.delete({ where: { id: m.workspaceId } });
      }
    }
    await prisma.membership.create({
      data: { userId: user.id, workspaceId: invite.workspaceId, role: invite.role },
    });
  }
  await prisma.invite.update({ where: { id: invite.id }, data: { status: "accepted" } });
  await audit(invite.workspaceId, "invite_accepted", `${invite.email} joined as ${ROLE_LABELS[normalizeRole(invite.role)]}`, {
    userId: user.id,
    meta: { inviteId: invite.id },
  });
  // No refreshSettings() here: revalidating from this action makes Next
  // re-render the invite page (now "already accepted") and wipes the
  // success state before the user can read it. App pages are dynamic, so
  // the new membership is picked up on the next navigation anyway.
  return { ok: true, workspaceName: invite.workspace.name };
}
