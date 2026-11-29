import "server-only";
import { prisma } from "./db";
import { sendMail } from "./mail";
import type { Prisma } from "../generated/prisma/client";

/**
 * Trial system — Sujon's LOCKED decision (2026-11-30 ~03:38), explained to
 * him step by step and confirmed clear:
 *   · 14-day free trial, NO card at signup.
 *   · While trialing, the AI Assistant is capped at 10 messages/day
 *     (the assistant is the main AI cost).
 *   · A warning shows (and one email goes out) when 3 days are left.
 *   · At expiry the workspace goes READ-ONLY: data is kept, sign-in and
 *     viewing keep working, every write stops. Paying (the future Paddle
 *     webhook sets Workspace.paidAt) reactivates everything instantly.
 *
 * State machine (derived, never stored):
 *   paid     — paidAt set. Never read-only.
 *   beta     — no trialEndsAt. Pre-trial workspaces (the demo); unenforced.
 *   trialing — now < trialEndsAt.
 *   expired  — trialEndsAt passed, not paid. READ-ONLY.
 *
 * This module is the single source for the state; every enforcement point
 * (server actions, assistant, shell banner, Settings) goes through it.
 */

export const TRIAL_LENGTH_DAYS = 14;
export const TRIAL_ASSISTANT_DAILY_LIMIT = 10;
export const TRIAL_WARNING_DAYS = 3;

export const TRIAL_ENDED_MESSAGE =
  "Your free trial has ended — your data is safe and stays viewable, but changes are paused. Pick a plan in Settings → Billing to continue.";

export type BillingState = "beta" | "trialing" | "expired" | "paid";

export type TrialInfo = {
  state: BillingState;
  trialStartedAt: Date | null;
  trialEndsAt: Date | null;
  paidAt: Date | null;
  /** Whole days left, rounded up (trialing only; null otherwise). */
  daysLeft: number | null;
  /** False only in the expired state — the read-only switch. */
  writable: boolean;
};

type TrialFields = {
  trialStartedAt: Date | null;
  trialEndsAt: Date | null;
  paidAt: Date | null;
};

/** The dates stamped on every NEW workspace at creation. */
export function newTrialDates(now = new Date()): { trialStartedAt: Date; trialEndsAt: Date } {
  return {
    trialStartedAt: now,
    trialEndsAt: new Date(now.getTime() + TRIAL_LENGTH_DAYS * 86400000),
  };
}

export function trialInfoFor(ws: TrialFields, now = new Date()): TrialInfo {
  const base = {
    trialStartedAt: ws.trialStartedAt,
    trialEndsAt: ws.trialEndsAt,
    paidAt: ws.paidAt,
  };
  if (ws.paidAt) return { ...base, state: "paid", daysLeft: null, writable: true };
  if (!ws.trialEndsAt) return { ...base, state: "beta", daysLeft: null, writable: true };
  if (now.getTime() < ws.trialEndsAt.getTime()) {
    const daysLeft = Math.max(1, Math.ceil((ws.trialEndsAt.getTime() - now.getTime()) / 86400000));
    return { ...base, state: "trialing", daysLeft, writable: true };
  }
  return { ...base, state: "expired", daysLeft: 0, writable: false };
}

const TRIAL_SELECT = { trialStartedAt: true, trialEndsAt: true, paidAt: true } as const;

export async function getTrialInfo(workspaceId: string): Promise<TrialInfo> {
  const ws = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: TRIAL_SELECT });
  if (!ws) return trialInfoFor({ trialStartedAt: null, trialEndsAt: null, paidAt: null });
  return trialInfoFor(ws);
}

/**
 * The write gate every mutating server action checks (alongside the role
 * gate in lib/permissions.ts). Expired trial → refuse with the plain
 * trial-ended message; every other state writes as before.
 */
export async function assertWorkspaceWritable(
  workspaceId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const info = await getTrialInfo(workspaceId);
  if (!info.writable) return { ok: false, error: TRIAL_ENDED_MESSAGE };
  return { ok: true };
}

/** While trialing, the assistant's effective daily cap is min(configured, 10). */
export function effectiveAssistantLimit(configured: number, state: BillingState): number {
  return state === "trialing" ? Math.min(configured, TRIAL_ASSISTANT_DAILY_LIMIT) : configured;
}

/** Display date for trial ends/ended lines — the app's home timezone. */
export function formatTrialDate(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}

/**
 * The one-time "trial ending soon" email: fires when a trialing workspace
 * enters the last TRIAL_WARNING_DAYS days and the settings flag is unset.
 * Goes through lib/mail.ts (the one-setting sender — log channel today,
 * SES at launch) to the workspace Owner, then sets the flag so it can
 * never fire twice. Called from the app shell; failures are swallowed by
 * the caller so a mail hiccup never breaks a page load.
 */
export async function maybeSendTrialWarningEmail(workspaceId: string): Promise<void> {
  const ws = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { name: true, settings: true, ...TRIAL_SELECT },
  });
  if (!ws) return;
  const info = trialInfoFor(ws);
  if (info.state !== "trialing" || info.daysLeft == null || info.daysLeft > TRIAL_WARNING_DAYS) return;
  const raw =
    ws.settings && typeof ws.settings === "object" && !Array.isArray(ws.settings)
      ? (ws.settings as Record<string, unknown>)
      : {};
  if (raw.trialWarningEmailSent === true) return;

  const owner = await prisma.membership.findFirst({
    where: { workspaceId, role: "owner" },
    include: { user: { select: { email: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
  if (!owner) return;

  await sendMail({
    to: owner.user.email,
    subject: `Your Vouchso free trial ends in ${info.daysLeft} day${info.daysLeft === 1 ? "" : "s"}`,
    text: [
      `Hi ${owner.user.name?.trim() || "there"},`,
      ``,
      `Your free trial of Vouchso for "${ws.name}" ends on ${formatTrialDate(info.trialEndsAt!)} — that's ${info.daysLeft} day${info.daysLeft === 1 ? "" : "s"} from now.`,
      ``,
      `Pick a plan in Settings → Billing before then to keep making changes without a pause. Your data stays safe either way — if the trial ends first, your workspace becomes view-only until you pick a plan.`,
      ``,
      `— Vouchso`,
    ].join("\n"),
  });

  await prisma.workspace.update({
    where: { id: workspaceId },
    data: {
      settings: { ...raw, trialWarningEmailSent: true } as Prisma.InputJsonValue,
    },
  });
}
