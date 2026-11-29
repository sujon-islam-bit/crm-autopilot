import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "./db";
import { sendMail } from "./mail";

/** A device is identified by its user-agent string (hashed for storage). */
export function deviceKeyFor(userAgent: string | null | undefined) {
  return createHash("sha256").update(userAgent?.trim() || "unknown").digest("hex");
}

/**
 * Record one COMPLETED sign-in in the Access Logs (Settings → Security).
 *
 * New-device rule: the user already has at least one recorded sign-in and
 * this device fingerprint has never been seen for them. A first-ever
 * sign-in is never flagged (there is nothing to compare against). When a
 * sign-in is flagged, a new-device alert is dispatched through the app's
 * mail sender and the row records that the alert was handed to it.
 *
 * Never throws — a logging failure must not break a sign-in.
 */
export async function recordSignIn(
  userId: string,
  email: string,
  info: { ipAddress: string | null; userAgent: string | null },
) {
  try {
    const deviceKey = deviceKeyFor(info.userAgent);
    const [priorCount, seenBefore] = await Promise.all([
      prisma.signInLog.count({ where: { userId } }),
      prisma.signInLog.findFirst({ where: { userId, deviceKey }, select: { id: true } }),
    ]);
    const isNewDevice = priorCount > 0 && !seenBefore;
    let alertDispatched = false;
    if (isNewDevice) {
      await sendMail({
        to: email,
        subject: "New sign-in to your Vouchso account",
        text: [
          "We noticed a sign-in to your Vouchso account from a device we haven't seen before.",
          "",
          `Device: ${info.userAgent ?? "Unknown device"}`,
          `IP address: ${info.ipAddress ?? "Unknown"}`,
          `Time: ${new Date().toUTCString()}`,
          "",
          "If this was you, no action is needed. If it wasn't, change your password and turn on two-factor authentication in Settings → Security.",
        ].join("\n"),
      });
      alertDispatched = true;
    }
    await prisma.signInLog.create({
      data: {
        userId,
        ipAddress: info.ipAddress,
        userAgent: info.userAgent,
        deviceKey,
        isNewDevice,
        alertDispatched,
      },
    });
  } catch (err) {
    console.error("[signin-log] failed to record sign-in", err);
  }
}
