/**
 * Lead score — how strong a contact looks, 0–100, shown on Deals &
 * Contacts. Like the deal insight (lib/insight.ts), the score is NOT a
 * model guess: it is a transparent, reproducible formula over the
 * contact's real record and their company's real deals, and every rule
 * that fires is returned as a reason line so the UI can show its working.
 *
 *   Profile completeness (max 40)
 *     work email on file                                   +15
 *     job title on file                                    +10
 *     senior title (VP / Chief / C-level / Founder / Head /
 *       Director / Partner / President)                    +5
 *     company on file                                      +5
 *     industry on file                                     +5
 *   Account opportunity (max 35)
 *     company has an open deal                             +10
 *     largest open deal at the company  ≥$100k +10 ·
 *       $50–99.9k +7 · $10–49.9k +4 · under $10k +2
 *     furthest open-deal stage  Negotiation +10 · Proposal
 *       sent +8 · Meeting booked +5 · Contacted +3 ·
 *       Discovery +2 · New +1
 *   Engagement (max 25)
 *     a company deal had activity in the last 14 days      +10
 *       (15–30 days ago                                    +5)
 *     mentioned in a captured email / meeting / call       +5 each, max +10
 *     an AI proposal references this contact               +5
 *
 * Bands: Hot ≥ 70 · Warm 40–69 · Cold < 40. A contact with no signals
 * scores 0 — the formula never invents engagement.
 */

export type LeadBand = "Hot" | "Warm" | "Cold";

export type LeadScoreReason = { text: string; points: number };

export type LeadScoreResult = {
  score: number;
  band: LeadBand;
  reasons: LeadScoreReason[];
};

export type LeadScoreInput = {
  email: string | null;
  title: string | null;
  company: string | null;
  industry: string | null;
  /** Open deals at the contact's company (terminal stages excluded). */
  openDeals: { amount: number | null; stage: string; lastActivityAt: Date }[];
  /** Captured emails/meetings/calls whose text mentions this contact. */
  captureMentions: number;
  /** Any proposal (pending or decided) references this contact. */
  hasProposalRef: boolean;
  now: Date;
};

/** The point rules, in plain words — rendered by the "How scores work"
 *  note on Deals & Contacts so the formula is never a black box. */
export const LEAD_SCORE_RULES: string[] = [
  "Work email on file: +15 · Job title: +10 · Senior title (VP, Chief, C-level, Founder, Head, Director, Partner, President): +5",
  "Company on file: +5 · Industry on file: +5",
  "Their company has an open deal: +10 · Largest open deal: $100k+ +10, $50k+ +7, $10k+ +4, under $10k +2",
  "Furthest open-deal stage: Negotiation +10, Proposal sent +8, Meeting booked +5, Contacted +3, Discovery +2, New +1",
  "A company deal had activity in the last 14 days: +10 (15–30 days: +5)",
  "Mentioned in a captured email, meeting or call: +5 each, up to +10 · An AI proposal references them: +5",
  "Bands: Hot 70–100 · Warm 40–69 · Cold under 40",
];

const SENIOR_TITLE =
  /\b(vp|vice president|chief|c[a-z]o|founder|head|director|partner|president|owner)\b/i;

const STAGE_POINTS: Record<string, number> = {
  Negotiation: 10,
  "Proposal sent": 8,
  "Meeting booked": 5,
  Contacted: 3,
  Discovery: 2,
  New: 1,
};

export function leadBand(score: number): LeadBand {
  return score >= 70 ? "Hot" : score >= 40 ? "Warm" : "Cold";
}

export function computeLeadScore(input: LeadScoreInput): LeadScoreResult {
  const reasons: LeadScoreReason[] = [];
  let score = 0;
  const add = (text: string, points: number) => {
    reasons.push({ text, points });
    score += points;
  };

  // ---- profile completeness ----
  if (input.email) add("Work email on file", 15);
  if (input.title) add("Job title on file", 10);
  if (input.title && SENIOR_TITLE.test(input.title)) add(`Senior title (${input.title})`, 5);
  if (input.company) add("Company on file", 5);
  if (input.industry) add("Industry on file", 5);

  // ---- account opportunity ----
  const open = input.openDeals;
  if (open.length > 0) {
    add(`Company has ${open.length} open ${open.length === 1 ? "deal" : "deals"}`, 10);
    const maxAmount = Math.max(...open.map((d) => d.amount ?? 0));
    if (maxAmount > 0) {
      const pts = maxAmount >= 100_000 ? 10 : maxAmount >= 50_000 ? 7 : maxAmount >= 10_000 ? 4 : 2;
      add(`Largest open deal is $${Math.round(maxAmount).toLocaleString("en-US")}`, pts);
    }
    let bestStage: string | null = null;
    let bestPts = 0;
    for (const d of open) {
      const p = STAGE_POINTS[d.stage] ?? 0;
      if (p > bestPts) {
        bestPts = p;
        bestStage = d.stage;
      }
    }
    if (bestStage && bestPts > 0) add(`Furthest deal stage: ${bestStage}`, bestPts);
  }

  // ---- engagement ----
  if (open.length > 0) {
    const last = Math.max(...open.map((d) => d.lastActivityAt.getTime()));
    const days = Math.floor((input.now.getTime() - last) / 86_400_000);
    if (days <= 14) add("Company deal active in the last 14 days", 10);
    else if (days <= 30) add("Company deal active in the last 30 days", 5);
  }
  if (input.captureMentions > 0) {
    const pts = Math.min(10, input.captureMentions * 5);
    add(
      `Mentioned in ${input.captureMentions} captured ${input.captureMentions === 1 ? "item" : "items"}`,
      pts,
    );
  }
  if (input.hasProposalRef) add("Referenced by an AI proposal", 5);

  score = Math.max(0, Math.min(100, score));
  return { score, band: leadBand(score), reasons };
}
