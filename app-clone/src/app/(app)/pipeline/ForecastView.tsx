"use client";

import { I } from "@/components/icons";
import { money, moneyShort } from "@/lib/constants";
import { healthChipClass, type HealthFlag } from "@/lib/health";
import type { ForecastData } from "@/lib/forecast";

const STAGE_PILL: Record<string, string> = {
  New: "bg-canvas text-muted",
  Discovery: "bg-violet-tint text-violet",
  Contacted: "bg-primary-tint text-primary",
  "Meeting booked": "bg-amber-tint text-amber",
  "Proposal sent": "bg-primary-tint text-primary",
  Negotiation: "bg-purple-tint text-purple",
  Won: "bg-green-tint text-green",
  Lost: "bg-[#fdecec] text-red",
};

export default function ForecastView({ forecast, currency }: { forecast: ForecastData; currency: string }) {
  const f = forecast;
  const maxPeriod = Math.max(0, ...f.periods.map((p) => p.weighted));

  const kpis: { key: string; label: string; icon: "trend" | "calendar" | "trophy" | "alert"; tile: string; value: string; sub: string }[] = [
    {
      key: "weighted",
      label: "Weighted Pipeline",
      icon: "trend",
      tile: "bg-primary-tint text-primary",
      value: money(f.weightedPipeline, currency),
      sub: `of ${moneyShort(f.openTotal, currency)} open · win chance applied`,
    },
    {
      key: "month",
      label: "Expected to Close This Month",
      icon: "calendar",
      tile: "bg-green-tint text-green",
      value: money(f.expectedThisMonth, currency),
      sub: f.thisMonthName,
    },
    {
      key: "best",
      label: "Best Case",
      icon: "trophy",
      tile: "bg-violet-tint text-violet",
      value: money(f.openTotal, currency),
      sub: `${f.openDeals} open ${f.openDeals === 1 ? "deal" : "deals"}, if every one closes`,
    },
    {
      key: "risk",
      label: "At-Risk Revenue",
      icon: "alert",
      tile: "bg-amber-tint text-amber",
      value: money(f.atRiskRevenue, currency),
      sub: `${f.atRiskCount} stalled ${f.atRiskCount === 1 ? "deal" : "deals"} flagged by the AI`,
    },
  ];

  return (
    <div>
      {/* One-line summary — computed from the same rows as everything below */}
      <div className="card mt-4 flex items-start gap-3 px-5 py-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-tint text-primary">
          <I n="trend" size={17} sw={2} />
        </span>
        <div className="min-w-0">
          <p className="text-[14.5px] font-bold">Forecast summary</p>
          <p className="mt-0.5 text-[13px] leading-snug text-muted">{f.summary}</p>
        </div>
      </div>

      {/* KPI cards */}
      <div className="mt-4 grid grid-cols-4 gap-4">
        {kpis.map((k) => (
          <div key={k.key} className="card flex items-start gap-3 px-4 py-4">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${k.tile}`}>
              <I n={k.icon} size={17} sw={2} />
            </span>
            <div className="min-w-0">
              <p className="text-[12px] font-semibold whitespace-nowrap text-muted">{k.label}</p>
              <p className="mt-0.5 text-[24px] leading-none font-extrabold">{k.value}</p>
              <p className="mt-1 text-[11.5px] font-semibold text-faint">{k.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {/* By period + how it works */}
      <div className="mt-4 grid grid-cols-3 gap-4">
        <section className="card col-span-2 px-5 py-4">
          <h2 className="flex items-center gap-2 text-[14.5px] font-bold">
            <I n="bars" size={16} className="text-muted" />
            Expected Revenue by Close Date
          </h2>
          <div className="mt-4 space-y-5">
            {f.periods.map((p) => (
              <div key={p.key}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[13px] font-bold">
                    {p.label} <span className="ml-1 text-[11.5px] font-semibold text-faint">{p.note}</span>
                  </p>
                  <p className="text-[13px] font-bold tabular-nums">
                    {money(p.weighted, currency)}
                    <span className="ml-2 text-[11.5px] font-semibold text-faint">
                      of {moneyShort(p.gross, currency)} · {p.deals} {p.deals === 1 ? "deal" : "deals"}
                    </span>
                  </p>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-canvas">
                  <div
                    className="h-full rounded-full bg-[#2b6bf0]"
                    style={{
                      width: p.weighted > 0 && maxPeriod > 0 ? `${Math.max(1.5, (p.weighted / maxPeriod) * 100)}%` : "0%",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[11.5px] leading-snug text-faint">
            Bars show the weighted (expected) value — each deal counted at its win chance, not its full amount.
          </p>
        </section>

        <section className="card px-5 py-4">
          <h2 className="flex items-center gap-2 text-[14.5px] font-bold">
            <I n="info" size={16} className="text-muted" />
            How This Forecast Works
          </h2>
          <p className="mt-2.5 text-[12px] leading-snug text-muted">
            Every deal&rsquo;s win chance comes from its stage — nothing is guessed per deal:
          </p>
          <ul className="mt-2.5 space-y-1.5">
            {f.basis.map((b) => (
              <li key={b.stage} className="flex items-center justify-between text-[12.5px]">
                <span className="font-medium text-ink2">{b.stage}</span>
                <span className="font-bold tabular-nums">{b.pct}%</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] leading-snug text-muted">
            A deal flagged <span className="font-semibold text-ink2">at risk</span> (stalled — going cold, no reply, or a
            promise due) counts at <span className="font-semibold text-ink2">half</span> its stage chance. Deals past their
            close date count toward this month; deals with no close date count as Later.
          </p>
        </section>
      </div>

      {/* Per-deal forecast table */}
      <section className="card mt-4 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1060px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-[11px] font-bold tracking-[0.04em] text-faint uppercase">
                <th className="px-5 py-3">Deal</th>
                <th className="px-3 py-3">Amount</th>
                <th className="px-3 py-3">Stage</th>
                <th className="px-3 py-3">Close Date</th>
                <th className="px-3 py-3">Win %</th>
                <th className="px-3 py-3">Weighted Value</th>
                <th className="px-3 py-3">Risk</th>
              </tr>
            </thead>
            <tbody>
              {f.rows.map((r) => (
                <tr key={r.id} className="border-b border-line/50 transition last:border-0 hover:bg-canvas/60">
                  <td className="px-5 py-3">
                    <p className="text-[13px] font-bold">{r.name}</p>
                    {r.company && r.company !== r.name && <p className="text-[11.5px] text-faint">{r.company}</p>}
                  </td>
                  <td className="px-3 py-3 text-[13px] font-semibold tabular-nums">{r.amount != null ? money(r.amount, currency) : "—"}</td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <span className={`rounded-full px-2.5 py-[3px] text-[11px] font-semibold ${STAGE_PILL[r.stage] ?? "bg-canvas text-muted"}`}>
                      {r.stage}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-[12.5px] whitespace-nowrap text-muted">{r.closeDateLabel ?? "No date set"}</td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <span className="text-[13px] font-bold tabular-nums">{r.winPct}%</span>
                    {r.atRisk && (
                      <span className="block text-[11px] font-semibold text-faint">
                        stage {r.basePct}% · halved — at risk
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-[13px] font-semibold tabular-nums">{r.amount != null ? money(r.weighted, currency) : "—"}</td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {r.atRisk && r.riskFlag ? (
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[11px] font-semibold ${healthChipClass(r.riskFlag as HealthFlag)}`}>
                        <I n="alert" size={11} sw={2.2} />
                        {r.riskLabel}
                      </span>
                    ) : (
                      <span className="text-faint">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {f.rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-[13px] text-muted">
                    No open deals yet — connect your CRM and your forecast will appear here.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {f.rows.length > 0 && (
          <p className="border-t border-line/60 px-5 py-2.5 text-[11.5px] text-faint">
            Showing {f.rows.length} open deals · weighted total {money(f.weightedPipeline, currency)} · sorted by weighted value
          </p>
        )}
      </section>
    </div>
  );
}
