import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { getCurrentUser } from "../../../../lib/session";
import { can } from "../../../../lib/permissions";
import { getWeeklyReportData, renderWeeklyReportMarkdown } from "../../../../lib/weekly-report";

/**
 * GET /api/reports/weekly — download this week's report as a Markdown
 * file. Same visibility as the History page it is reached from
 * (pages.history). The file is rendered from the exact data function the
 * on-screen report uses, so the two can never disagree.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const membership = await prisma.membership.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: { workspaceId: true, role: true },
  });
  if (!membership) return NextResponse.json({ error: "No workspace" }, { status: 404 });
  if (!can(membership.role, "pages.history")) {
    return NextResponse.json({ error: "Your role can't view reports" }, { status: 403 });
  }
  const data = await getWeeklyReportData(membership.workspaceId);
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(renderWeeklyReportMarkdown(data), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="vouchso-weekly-report-${stamp}.md"`,
      "Cache-Control": "no-store",
    },
  });
}
