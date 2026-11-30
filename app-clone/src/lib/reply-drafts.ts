import "server-only";
import { prisma } from "./db";
import { audit } from "./audit";
import { askAiJson } from "./ai";
import { categoryFor } from "./category";
import type { Prisma } from "../generated/prisma/client";

/**
 * Email reply drafts — for every unprocessed INCOMING EMAIL capture the
 * engine produces a reply DRAFT as a followup_draft proposal, so a human
 * can read the original email (Source Evidence), edit the draft (Edit
 * Before Approval) and approve it. Approval is the record itself: the
 * reply is saved as ready, and actual sending starts when the CRM email
 * connection goes live at launch — nothing is ever sent from here.
 *
 * Draft text comes from the same LLM path the engine uses
 * (askAiJson / gemini-3.5-flash-lite). When the AI does not answer — no
 * key, a hiccup, anything — a deterministic template takes over, so a
 * scan NEVER blocks on the model. One draft per capture, ever: captures
 * that already carry a reply draft are skipped (and reported back as
 * "covered" so the engine's own LLM pass won't draft a second one).
 */

type CaptureLike = {
  id: string;
  kind: string;
  source: string;
  title: string;
  fromLabel: string | null;
  body: string;
  snippet: string;
  occurredAt: Date;
};

export function parseSender(fromLabel: string | null): { name: string; email: string } {
  const raw = (fromLabel ?? "").trim();
  const angled = raw.match(/<([^>\s]+@[^>\s]+)>/);
  const email = angled ? angled[1] : /^\S+@\S+$/.test(raw) ? raw : "";
  let name = raw
    .replace(/<[^>]*>/, "")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/,\s*$/, "")
    .trim();
  if (!name && email) {
    name = email
      .split("@")[0]
      .replace(/[._-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim();
  }
  return { name, email };
}

function templateDraft(capture: CaptureLike, senderName: string): { subject: string; body: string } {
  const firstName = senderName.split(" ")[0] || "there";
  const subject = /^re:/i.test(capture.title) ? capture.title : `Re: ${capture.title}`;
  const body = [
    `Hi ${firstName},`,
    ``,
    `Thanks for your email about "${capture.title}" — I've noted the details and will come back to you shortly with a full response.`,
    ``,
    `If anything is urgent in the meantime, just reply to this email and I'll pick it up right away.`,
    ``,
    `Best regards`,
  ].join("\n");
  return { subject, body };
}

async function draftFor(capture: CaptureLike, sender: { name: string; email: string }) {
  const ai = (await askAiJson(
    `Write a reply to this incoming business email. Return JSON {"subject": "...", "body": "..."} only. ` +
      `The reply is from the recipient's sales rep — warm, specific to what the sender asked, under 120 words, no placeholders, sign off as "Best regards". ` +
      `Subject should start with "Re:".\n\nFrom: ${capture.fromLabel ?? sender.name}\nTitle: ${capture.title}\n\n${(capture.body || capture.snippet || "").slice(0, 1500)}`,
  )) as { subject?: string; body?: string } | null;
  const fromAi =
    ai && typeof ai.subject === "string" && ai.subject.trim() && typeof ai.body === "string" && ai.body.trim()
      ? { subject: ai.subject.trim(), body: ai.body.trim() }
      : null;
  return fromAi ?? templateDraft(capture, sender.name);
}

export type ReplyDraftResult = {
  created: { id: string; title: string }[];
  /** Capture ids that carry a reply draft after this call (pre-existing
   *  or just created) — the engine skips its own followup_draft items
   *  for these so an email never gets two drafts. */
  coveredCaptureIds: Set<string>;
};

export async function generateEmailReplyDrafts(
  workspaceId: string,
  captures: CaptureLike[],
): Promise<ReplyDraftResult> {
  const covered = new Set<string>();
  const created: { id: string; title: string }[] = [];
  const emails = captures.filter((c) => c.kind === "email");
  if (!emails.length) return { created, coveredCaptureIds: covered };

  // One draft per capture, ever — find the ones that already exist.
  const existing = await prisma.proposal.findMany({
    where: { workspaceId, type: "followup_draft", captureId: { in: emails.map((c) => c.id) } },
    select: { captureId: true, detail: true },
  });
  for (const p of existing) {
    const d = (p.detail ?? {}) as Record<string, unknown>;
    if (p.captureId && d.replyDraft === true) covered.add(p.captureId);
  }

  for (const capture of emails.slice(0, 10)) {
    if (covered.has(capture.id)) continue;
    try {
      const sender = parseSender(capture.fromLabel);
      // Enrich the recipient from the workspace's contacts when the
      // sender is a known contact (real name/company beats the header).
      const contact = sender.email
        ? await prisma.crmContact.findFirst({
            where: { workspaceId, email: sender.email },
            select: { name: true, company: true },
          })
        : null;
      const toName = contact?.name || sender.name || "there";
      const { subject, body } = await draftFor(capture, { name: toName, email: sender.email });
      const title = `Reply draft: ${toName === "there" ? capture.title : toName}`.slice(0, 200);
      const proposal = await prisma.proposal.create({
        data: {
          workspaceId,
          type: "followup_draft",
          category: categoryFor("followup_draft"),
          title,
          detail: {
            toName,
            toEmail: sender.email,
            subject,
            draftBody: body,
            replyDraft: true,
            inReplyTo: capture.title,
            description: `Reply draft for ${toName}'s email "${capture.title}" — drafted from the incoming email. Approving saves it as ready; sending starts when your CRM is connected.`,
            subline: "Email reply draft",
          } as Prisma.InputJsonValue,
          reason: `An incoming email from ${toName} is waiting on a reply — this draft answers it. Nothing is sent until you approve it.`,
          // Same source mapping the engine uses for email captures.
          source: "gmail",
          confidence: 80,
          captureId: capture.id,
          status: "pending",
        },
      });
      covered.add(capture.id);
      created.push({ id: proposal.id, title: proposal.title });
      await audit(workspaceId, "proposed", `AI proposed: ${proposal.title}`, {
        meta: { proposalId: proposal.id, type: proposal.type },
      });
    } catch {
      // A single bad capture must never block the rest of the scan.
    }
  }
  return { created, coveredCaptureIds: covered };
}
