"use client";

import { I } from "@/components/icons";
import { money } from "@/lib/constants";
import type { WinLossData } from "@/lib/winloss";

const days = (v: number | null) => (v == null ? "—" : `${v} ${v === 1 ? "day" : "days"}`);

export default function WinLossView({ data, currency }: { data: WinLossData; currency: string }) {
  const d = data;

  const kpis: { key: string; label: string; icon: "trophy" | "x" | "trend" | "clock"; tile: string; value: string; sub: string }[] = [
    {
      key: "won",
      label: "Deals Won",
      icon: "trophy",
      tile: "bg-green-tint text-green",
      value: String(d.wonCount),
      sub: `${money(d.wonAmount, currency)} closed won`,
    },
    {
      key: "lost",
      label: "Deals Lost",
      icon: "x",
      tile: "bg-[#fdecec] text-red",
      value: String(d.lostCount),
      sub: `${money(d.lostAmount, currency)} closed lost`,
    },
    {
      key: "rate",
      label: "Win Rate",
      icon: "trend",
      tile: "bg-primary-tint text-primary",
      value: d.winRatePct == null ? "—" : `${d.winRatePct}%`,
      sub: `of ${d.closedCount} closed ${d.closedCount === 1 ? "deal" : "deals"}`,
    },
    {
      key: "cycle",
      label: "Avg Days Open — Won",
      icon: "clock",
      tile: "bg-violet-tint text-violet",
      value: d.avgDaysOpenWon == null ? "—" : String(d.avgDaysOpenWon),
      sub:
        d.avgDaysOpenLost == null
          ? "lost average not available yet"
          : `lost deals averaged ${d.avgDaysOpenLost} days`,
    },
  ];

  return (
    <div>
      {/* One-line summary — computed from the same rows as everything below */}
      <div className="card mt-4 flex items-start gap-3 px-5 py-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-tint text-primary">
          <I n="trophy" size={17} sw={2} />
        </span>
        <div className="min-w-0">
          <p className="text-[14.5px] font-bold">Win/Loss summary</p>
          <p className="mt-0.5 text-[13px] leading-snug text-muted">{d.summary}</p>
          {d.smallSample && d.closedCount > 0 && (
            <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-amber-tint px-2.5 py-[3px] text-[11.5px] font-bold text-amber">
              <I n="info" size={11} sw={2.2} />
              Small sample — patterns sharpen as more deals close
            </p>
          )}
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

      {/* Patterns */}
      <div className="mt-4 grid grid-cols-3 gap-4">
        <section className="card col-span-2 px-5 py-4">
          <h2 className="flex items-center gap-2 text-[14.5px] font-bold">
            <I n="bars" size={16} className="text-muted" />
            Patterns in Closed Deals
          </h2>
          <dl className="mt-3.5 space-y-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-[13px] font-medium text-ink2">Average deal size — won vs lost</dt>
              <dd className="text-[13px] font-bold tabular-nums">
                {d.avgAmountWon == null ? "—" : money(d.avgAmountWon, currency)}
                <span className="mx-1.5 font-semibold text-faint">vs</span>
                {d.avgAmountLost == null ? "—" : money(d.avgAmountLost, currency)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-[13px] font-medium text-ink2">Average days open — won vs lost</dt>
              <dd className="text-[13px] font-bold tabular-nums">
                {days(d.avgDaysOpenWon)}
                <span className="mx-1.5 font-semibold text-faint">vs</span>
                {days(d.avgDaysOpenLost)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-[13px] font-medium text-ink2">Average days in final stage — won vs lost</dt>
              <dd className="text-[13px] font-bold tabular-nums">
                {days(d.avgDaysInFinalStageWon)}
                <span className="mx-1.5 font-semibold text-faint">vs</span>
                {days(d.avgDaysInFinalStageLost)}
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-[11.5px] leading-snug text-faint">
            Day averages are based on the {d.daysOpenBase} closed {d.daysOpenBase === 1 ? "deal" : "deals"} with a
            recorded closing move; deals closed outside Vouchso&rsquo;s proposals are counted in the totals but left
            out of the day averages rather than guessed.
          </p>
        </section>

        <section className="card px-5 py-4">
          <h2 className="flex items-center gap-2 text-[14.5px] font-bold">
            <I n="alert" size={16} className="text-muted" />
            Where Deals Were Lost
          </h2>
          {d.lostFromStages.length > 0 ? (
            <ul className="mt-3 space-y-2.5">
              {d.lostFromStages.map((s) => (
                <li key={s.stage} className="flex items-center justify-between text-[12.5px]">
                  <span className="font-medium text-ink2">Lost from {s.stage}</span>
                  <span className="font-bold tabular-nums">
                    {s.count} {s.count === 1 ? "deal" : "deals"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2.5 text-[12px] leading-snug text-muted">
              No lost deals with a recorded final stage yet.
            </p>
          )}
          <p className="mt-3 text-[12px] leading-snug text-muted">
            The stage a deal was in when it was marked lost, from its applied stage moves. Vouchso doesn&rsquo;t
            record a loss reason, so none is shown — nothing here is guessed.
          </p>
        </section>
      </div>

      {/* Per-deal table */}
      <section className="card mt-4 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-[11px] font-bold tracking-[0.04em] text-faint uppercase">
                <th className="px-5 py-3">Deal</th>
                <th className="px-3 py-3">Outcome</th>
                <th className="px-3 py-3">Amount</th>
                <th className="px-3 py-3">Closed</th>
                <th className="px-3 py-3">Days Open</th>
                <th className="px-3 py-3">Final Stage</th>
                <th className="px-3 py-3">Days in Final Stage</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.id} className="border-b border-line/50 transition last:border-0 hover:bg-canvas/60">
                  <td className="px-5 py-3">
                    <p className="text-[13px] font-bold">{r.name}</p>
                    {r.company && r.company !== r.name && <p className="text-[11.5px] text-faint">{r.company}</p>}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <span
                      className={`rounded-full px-2.5 py-[3px] text-[11px] font-semibold ${
                        r.outcome === "Won" ? "bg-green-tint text-green" : "bg-[#fdecec] text-red"
                      }`}
                    >
                      {r.outcome}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-[13px] font-semibold tabular-nums">
                    {r.amount != null ? money(r.amount, currency) : "—"}
                  </td>
                  <td className="px-3 py-3 text-[12.5px] whitespace-nowrap text-muted">{r.closedLabel ?? "—"}</td>
                  <td className="px-3 py-3 text-[13px] font-semibold tabular-nums">{r.daysOpen ?? "—"}</td>
                  <td className="px-3 py-3 text-[12.5px] whitespace-nowrap text-muted">{r.finalStage ?? "—"}</td>
                  <td className="px-3 py-3 text-[13px] font-semibold tabular-nums">{r.daysInFinalStage ?? "—"}</td>
                </tr>
              ))}
              {d.rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-[13px] text-muted">
                    No closed deals yet — won and lost deals will appear here with the patterns behind them.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {d.rows.length > 0 && (
          <p className="border-t border-line/60 px-5 py-2.5 text-[11.5px] text-faint">
            Showing {d.rows.length} closed {d.rows.length === 1 ? "deal" : "deals"} · newest close first
          </p>
        )}
      </section>
    </div>
  );
}
