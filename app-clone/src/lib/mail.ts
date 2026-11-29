import "server-only";

/**
 * The app's one mail sender. Every transactional email (auth codes today,
 * new-device sign-in alerts, later invites and invoices) goes through this
 * single function, so swapping the dev channel for SES at launch is a
 * one-place change — the sender is one setting, not scattered call sites.
 *
 * Today the channel prints to the server log, exactly like the sign-in
 * codes in lib/auth.ts, so flows can be tested end to end before SES is
 * connected.
 */
export async function sendMail(input: { to: string; subject: string; text: string }) {
  console.log(`[mail] to=${input.to} subject="${input.subject}"\n${input.text}`);
}
