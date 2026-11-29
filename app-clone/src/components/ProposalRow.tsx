"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { I } from "./icons";
import type { ProposalView } from "../lib/view";
import { confidenceTone } from "../lib/view";
import { approveAction, rejectAction } from "../lib/actions";

export function ConfidencePill({ value }: { value: number | null }) {
  if (value == null) return null;
  const tone = confidenceTone(value);
  const cls =
    tone === "green"
      ? "bg-green-tint text-green"
      : tone === "amber"
        ? "bg-amber-tint text-amber"
        : "bg-canvas text-muted";
  return (
    <span className={`inline-flex w-[42px] shrink-0 items-center justify-center rounded-full px-2 py-[3px] text-[12px] font-bold ${cls}`}>
      {value}%
    </span>
  );
}

export default function ProposalRow({
  view,
  first = false,
  selected = false,
  onSelect,
  wrap = false,
  menu = false,
  canDecide = true,
  onError,
}: {
  view: ProposalView;
  first?: boolean;
  selected?: boolean;
  onSelect: (v: ProposalView) => void;
  /** Wrap long titles/source lines instead of truncating (Approvals page). */
  wrap?: boolean;
  /** Render the ⋮ as a dropdown menu (Review details / Ignore) instead of a
   *  plain select button (Approvals page). The dashboard keeps the plain
   *  button so its approved behaviour is unchanged. */
  menu?: boolean;
  /** False for roles without proposals.decide on this row (Viewer, or a
   *  Sales Rep outside their own deals): the write actions (Approve /
   *  Ignore) are not rendered at all — read actions (Preview / Review)
   *  stay. The server enforces the same rule; this is the UI mirror. */
  canDecide?: boolean;
  /** Surfaces a refused action's message (role gate, trial-ended) in the
   *  page-level banner — a refusal is never silent. */
  onError?: (msg: string | null) => void;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);

  const approve = (e: React.MouseEvent) => {
    e.stopPropagation();
    start(async () => {
      const r = await approveAction(view.id);
      if (!r.ok) onError?.((r as { error?: string }).error ?? "That didn't go through — try again");
      else onError?.(null);
      router.refresh();
    });
  };
  const ignore = (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuPos(null);
    start(async () => {
      const r = await rejectAction(view.id);
      if (!r.ok) onError?.((r as { error?: string }).error ?? "That didn't go through — try again");
      else onError?.(null);
      router.refresh();
    });
  };
  const toggleMenu = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (menuPos) {
      setMenuPos(null);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const MENU_H = 92;
    const top = r.bottom + MENU_H + 6 > window.innerHeight ? r.top - MENU_H - 4 : r.bottom + 4;
    setMenuPos({ top, right: Math.max(8, window.innerWidth - r.right) });
  };

  return (
    <div
      onClick={() => onSelect(view)}
      className={`relative flex cursor-pointer items-center gap-3 px-4 py-[13px] transition-colors hover:bg-[#FBFAFD] ${
        selected ? "bg-[#F6F5F9]" : ""
      }`}
    >
      {first && <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-primary" />}
      <ConfidencePill value={view.confidence} />
      <div className="min-w-0 flex-1">
        <div className={wrap ? "text-[14px] leading-snug font-semibold text-ink" : "truncate text-[14px] font-semibold text-ink"}>
          {view.title}
        </div>
        <div className={wrap ? "mt-0.5 text-[12px] leading-snug text-muted" : "mt-0.5 truncate text-[12px] text-muted"}>
          {view.sourceLine ?? view.subline ?? view.reason}
        </div>
      </div>
      {/* Fixed action column (Sujon, 2026-11-30): every row reserves the
          same three slots — primary 84px / secondary 76px / kebab 28px —
          so the Approve buttons are identical in size and line up in one
          column no matter which secondary action a row carries. */}
      <div className="grid shrink-0 grid-cols-[84px_76px_28px] items-center gap-2" onClick={(e) => e.stopPropagation()}>
        {canDecide && view.cta !== "review" && (
          <button onClick={approve} disabled={busy} className="btn-primary w-full py-[7px] text-[12.5px] disabled:opacity-60">
            Approve
          </button>
        )}
        {view.cta === "approve-preview" && (
          <button onClick={() => onSelect(view)} className="btn-outline w-full py-[7px] text-[12.5px]">
            Preview
          </button>
        )}
        {canDecide && view.cta === "approve-ignore" && (
          <button onClick={ignore} disabled={busy} className="btn-outline w-full py-[7px] text-[12.5px] disabled:opacity-60">
            Ignore
          </button>
        )}
        {view.cta === "review" && (
          <button onClick={() => onSelect(view)} className="btn-outline w-full py-[7px] text-[12.5px] font-semibold text-primary">
            Review
          </button>
        )}
        {menu ? (
          <button
            onClick={toggleMenu}
            className="col-start-3 flex h-8 w-7 items-center justify-center rounded-lg text-faint hover:bg-canvas hover:text-ink2"
            aria-label="More options"
            aria-expanded={menuPos !== null}
          >
            <I n="dots" size={16} />
          </button>
        ) : (
          <button
            onClick={() => onSelect(view)}
            className="col-start-3 flex h-8 w-7 items-center justify-center rounded-lg text-faint hover:bg-canvas hover:text-ink2"
            aria-label="More options"
          >
            <I n="dots" size={16} />
          </button>
        )}
      </div>
      {menu && menuPos && (
        <>
          <span className="fixed inset-0 z-30 cursor-default" onClick={(e) => { e.stopPropagation(); setMenuPos(null); }} />
          <span
            className="fixed z-40 block w-44 rounded-xl border border-line bg-white p-1 shadow-[0_16px_40px_-12px_rgba(22,16,50,0.3)]"
            style={{ top: menuPos.top, right: menuPos.right }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={(e) => { e.stopPropagation(); setMenuPos(null); onSelect(view); }}
              className="flex w-full items-center rounded-lg px-3 py-2 text-left text-[13px] font-medium text-ink2 hover:bg-canvas"
            >
              Review details
            </button>
            {canDecide && (
              <button
                onClick={ignore}
                disabled={busy}
                className="flex w-full items-center rounded-lg px-3 py-2 text-left text-[13px] font-medium text-ink2 hover:bg-canvas disabled:opacity-60"
              >
                Ignore
              </button>
            )}
          </span>
        </>
      )}
    </div>
  );
}
