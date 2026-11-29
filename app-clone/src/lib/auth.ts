import "server-only";
import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { emailOTP, twoFactor } from "better-auth/plugins";
import { createAuthMiddleware } from "better-auth/api";
import { prisma } from "./db";
import { recordSignIn } from "./signin-log";
import { newTrialDates } from "./trial";

const TWO_FACTOR_COOKIE_MAX_AGE = 600; // seconds — same as the plugin's own gate

/**
 * Whether this user's sign-in must pass the TOTP gate: 2FA is switched on
 * AND a verified authenticator enrolment exists. (An enrolment that was
 * started but never confirmed with a code does not gate anything.)
 */
async function twoFactorGateApplies(
  ctx: { context: { adapter: { findOne: (q: never) => Promise<unknown> } } },
  userId: string,
  twoFactorEnabled: boolean | undefined,
) {
  if (!twoFactorEnabled) return false;
  const row = (await ctx.context.adapter.findOne({
    model: "twoFactor",
    where: [{ field: "userId", value: userId }],
  } as never)) as { verified?: boolean } | null;
  return Boolean(row) && row?.verified !== false;
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:3200",
  // Daily login is email + password (locked auth spec). Accounts are still
  // CREATED through the email-code flow (sign-up verifies the email with a
  // one-time code first, then the user sets a password via /set-password);
  // the email code also stays as a sign-in fallback and drives the
  // forgot-password reset.
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  plugins: [
    emailOTP({
      async sendVerificationOTP({ email, otp, type }) {
        // Production plugs a real sender (SES) in here. In dev the code prints
        // in the server log so the flow can be tested end to end.
        console.log(`[auth] verification code for ${email} (${type}): ${otp}`);
      },
    }),
    // TOTP two-factor (Settings → Security). The plugin natively gates the
    // password sign-in (/sign-in/email) and provides enrolment, TOTP and
    // backup-code verification plus backup codes. allowPasswordless lets
    // code-only accounts (no password) enrol and manage 2FA too; accounts
    // WITH a password must still enter it to enable/disable.
    twoFactor({ issuer: "Vouchso", allowPasswordless: true }),
  ],
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      const path = ctx.path ?? "";

      // --- Gate the email-code sign-in behind TOTP, exactly like the
      // plugin gates the password sign-in (the plugin's own hook only
      // matches /sign-in/email). Same mechanism: the just-created session
      // is deleted, a short-lived challenge is stored, and a signed
      // two_factor cookie carries the challenge id; /two-factor/verify-totp
      // (or verify-backup-code) then completes the sign-in.
      if (path === "/sign-in/email-otp") {
        const data = ctx.context.newSession;
        if (data && (await twoFactorGateApplies(ctx as never, data.user.id, data.user.twoFactorEnabled))) {
          await ctx.context.internalAdapter.deleteSession(data.session.token);
          ctx.context.setNewSession(null);
          const sessionCookie = ctx.context.authCookies.sessionToken;
          ctx.setCookie(sessionCookie.name, "", { ...sessionCookie.attributes, maxAge: 0 });
          const identifier = `2fa-${randomBytes(15).toString("base64url")}`;
          const expiresAt = new Date(Date.now() + TWO_FACTOR_COOKIE_MAX_AGE * 1000);
          await ctx.context.internalAdapter.createVerificationValue({
            value: data.user.id,
            identifier,
            expiresAt,
          });
          await ctx.context.internalAdapter.createVerificationValue({
            value: "0",
            identifier: `2fa-attempts-${identifier}`,
            expiresAt,
          });
          const twoFactorCookie = ctx.context.createAuthCookie("two_factor", {
            maxAge: TWO_FACTOR_COOKIE_MAX_AGE,
          });
          await ctx.setSignedCookie(twoFactorCookie.name, identifier, ctx.context.secret, twoFactorCookie.attributes);
          return ctx.json({ twoFactorRedirect: true, twoFactorMethods: ["totp"] });
        }
      }

      // --- Access Logs + new-device alerts: record COMPLETED sign-ins.
      const isFirstFactor = path === "/sign-in/email" || path === "/sign-in/email-otp";
      const isSecondFactor = path === "/two-factor/verify-totp" || path === "/two-factor/verify-backup-code";
      if (!isFirstFactor && !isSecondFactor) return;
      const data = ctx.context.newSession;
      if (!data?.user) return;
      if (isFirstFactor) {
        // A first-factor sign-in that still has to pass the TOTP gate is
        // not complete yet — the verify step records it instead.
        if (await twoFactorGateApplies(ctx as never, data.user.id, data.user.twoFactorEnabled)) return;
      } else {
        // A verify call that arrived WITH a live session is an enrolment
        // confirmation (or a settings check), not a sign-in completion.
        const cookieHeader = ctx.headers?.get("cookie") ?? "";
        const sessionCookieName = ctx.context.authCookies.sessionToken.name;
        if (cookieHeader.includes(`${sessionCookieName}=`)) return;
      }
      const forwarded = ctx.headers?.get("x-forwarded-for");
      await recordSignIn(data.user.id, data.user.email, {
        ipAddress: forwarded?.split(",")[0]?.trim() || ctx.headers?.get("x-real-ip") || null,
        userAgent: ctx.headers?.get("user-agent") ?? null,
      });
    }),
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          const ws = await prisma.workspace.create({
            data: { name: "My workspace", plan: "trial", ...newTrialDates() },
          });
          await prisma.membership.create({
            data: { userId: user.id, workspaceId: ws.id, role: "owner" },
          });
        },
      },
    },
  },
});
