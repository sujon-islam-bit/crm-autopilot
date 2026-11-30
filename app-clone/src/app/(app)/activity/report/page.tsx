import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getWeeklyReportData } from "@/lib/weekly-report";
import { money } from "@/lib/constants";
import { I } from "@/components/icons";

export const metadata = { title: "Weekly Report · Vouchso" };

const CARD = "rounded-2xl border border-[#E8E6EE] bg-white shadow-[0_1px_2px_rgba(22,16,50,0.04)]";

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <p className="text-[11.5px] font-medium text-[#6E6E7A]">{label}</p>
      <p className="mt-0.5 text-[19px] leading-tight font-extrabold text-[#16161A]">{value}</p>
      {sub && <p className="mt-0.5 text-[11.5px] leading-snug text-[#6E6E7A]">{sub}</p>}
    </div>
  );
}

async function Inner() {
  await connection();
  const { workspace, role } = await requireWorkspace();
  // Same visibility as History: the report is reached from there.
  if (!can(role, "pages.history")) redirect("/dashboard");
  const r = await getWeeklyReportData(workspace.id);
  const m = (v: number) => money(v, r.currency);

  return (
    <div>
      {/* header */}
      <div className="flex items-center gap-3.5">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F1F1F3] text-[#18181B]">
          <I n="file" size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[24px] leading-tight font-extrabold tracking-[-0.02em] text-[#16161A]">
            Weekly Report
          </h2>
          <p className="text-[13px] text-[#5E5E6A]">
            {r.workspaceName} · Week of {r.weekStartLabel} – {r.weekEndLabel}
          </p>
        </div>
        <Link
          href="/activity"
          className="rounded-[10px] border border-[#E8E6EE] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#16161A] transition hover:bg-[#F6F5F9]"
        >
          ← History
        </Link>
        <a
          href="/api/reports/weekly"
          className="flex items-center gap-1.5 rounded-[10px] bg-[#18181B] px-3.5 py-2 text-[13px] font-semibold text-white transition hover:opacity-90"
        >
          <I n="download" size={14} sw={2.2} />
          Download report
        </a>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-4">
        <section className={`${CARD} px-5 py-4`}>
          <h3 className="flex items-center gap-2 text-[14.5px] font-bold text-[#16161A]">
            <I n="inbox" size={16} className="text-[#5E5E6A]" />
            Proposals
          </h3>
          <div className="mt-3.5 grid grid-cols-2 gap-4">
            <Stat label="Created this week" value={String(r.proposalsCreated)} />
            <Stat label="Approved & applied" value={String(r.proposalsApplied)} />
            <Stat label="Rejected" value={String(r.proposalsRejected)} />
            <Stat label="Waiting now" value={String(r.proposalsPendingNow)} sub="in the Review Queue" />
          </div>
        </section>

        <section className={`${CARD} px-5 py-4`}>
          <h3 className="flex items-center gap-2 text-[14.5px] font-bold text-[#16161A]">
            <I n="trend" size={16} className="text-[#5E5E6A]" />
            Pipeline movement
          </h3>
          <div className="mt-3.5 grid grid-cols-2 gap-4">
            <Stat
              label="Opened"
              value={String(r.openedCount)}
              sub={r.openedCount ? m(r.openedAmount) : undefined}
            />
            <Stat label="Won" value={String(r.wonCount)} sub={r.wonCount ? m(r.wonAmount) : undefined} />
            <Stat label="Lost" value={String(r.lostCount)} sub={r.lostCount ? m(r.lostAmount) : undefined} />
          </div>
        </section>

        <section className={`${CARD} px-5 py-4`}>
          <h3 className="flex items-center gap-2 text-[14.5px] font-bold text-[#16161A]">
            <I n="bars" size={16} className="text-[#5E5E6A]" />
            Forecast snapshot
          </h3>
          <div className="mt-3.5 grid grid-cols-2 gap-4">
            <Stat label="Open pipeline" value={m(r.forecastOpenTotal)} />
            <Stat label="Weighted forecast" value={m(r.forecastWeighted)} sub="win chance applied" />
            <Stat
              label="At risk"
              value={String(r.forecastAtRiskCount)}
              sub={r.forecastAtRiskCount ? `${m(r.forecastAtRiskRevenue)} stalled` : undefined}
            />
          </div>
        </section>

        <section className={`${CARD} px-5 py-4`}>
          <h3 className="flex items-center gap-2 text-[14.5px] font-bold text-[#16161A]">
            <I n="shield" size={16} className="text-[#5E5E6A]" />
            Data health
          </h3>
          <div className="mt-3.5">
            {r.healthNow == null ? (
              <Stat label="Score" value="—" sub="Not scored yet" />
            ) : (
              <Stat
                label="Score"
                value={`${r.healthNow}/100`}
                sub={
                  r.healthDelta != null
                    ? `${r.healthDelta >= 0 ? "+" : "−"}${Math.abs(r.healthDelta)} since the start of the week`
                    : "No snapshot from the start of the week to compare against"
                }
              />
            )}
          </div>
        </section>
      </div>

      <p className="mt-4 text-[11.5px] leading-snug text-[#6E6E7A]">
        Every number comes from your live workspace data — the same rows behind Approvals, Pipeline and Data
        Cleanup. The download is a Markdown file with these exact figures.
      </p>
    </div>
  );
}

export default function WeeklyReportPage() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
