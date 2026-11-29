"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { I } from "./icons";
import { timeAgo } from "../lib/constants";
import { confidenceTone, type ProposalView, type IconKind } from "../lib/view";
import { approveAction, rejectAction } from "../lib/actions";

export const TILE_STYLES: Record<IconKind, string> = {
  building: "bg-[#F1F1F3] text-primary",
  building2: "bg-[#F1F1F3] text-primary",
  userPlus: "bg-green-tint text-green",
  calendar: "bg-violet-tint text-violet",
  mail: "bg-[#F1EFF6] text-[#5E5E6A]",
  shield: "bg-green-tint text-green",
  users: "bg-violet-tint text-violet",
  mailOpen: "bg-[#F1F1F3] text-primary",
};

export function BarsPill({ value }: { value: number | null }) {
  if (value == null) return null;
  const tone = confidenceTone(value);
  const cls =
    tone === "green" || value >= 70
      ? "bg-green-tint text-green"
      : tone === "amber"
        ? "bg-amber-tint text-amber"
        : "bg-canvas text-muted";
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-[5px] text-[12.5px] font-bold ${cls}`}
    >
      <I n="bars" size={12} sw={2.6} />
      {value}%
    </span>
  );
}

export function MiniAvatar({ name, size = 28 }: { name: string; size?: number }) {
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-[#18181B] ring-2 ring-white"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        background: "#F1F1F3",
      }}
    >
      {initials}
    </span>
  );
}

export function RowCheckbox({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
        checked ? "border-violet bg-violet text-white" : "border-[#DEDCE6] bg-white hover:border-violet"
      }`}
    >
      {checked && <I n="check" size={12} sw={3} />}
    </button>
  );
}

export default function QueueRow({
  view,
  selected,
  checked,
  onSelect,
  onToggleCheck,
  canSelect = true,
  canDecide = true,
  onError,
}: {
  view: ProposalView;
  selected: boolean;
  checked: boolean;
  onSelect: (v: ProposalView) => void;
  onToggleCheck: (id: string) => void;
  /** False for roles with no bulk actions (Viewer): the select checkbox
   *  is not rendered — there is nothing they could do with a selection. */
  canSelect?: boolean;
  /** False for roles without approval rights (Viewer): the per-row
   *  Approve button is not rendered — the same gate the detail panel
   *  uses (ApprovalPanel's canDecide). The server enforces it too. */
  canDecide?: boolean;
  /** Surfaces a refused action's message (role gate, trial-ended) in the
   *  page-level banner — a refusal is never silent. */
  onError?: (msg: string | null) => void;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();

  // Direct per-row approve (Sujon, 2026-11-30): runs the exact same
  // server action as the detail panel's Approve — same apply, batch /
  // audit records and Undo behaviour, just without opening the panel.
  const approve = (e: React.MouseEvent) => {
    e.stopPropagation();
    start(async () => {
      const r = await approveAction(view.id);
      if (!r.ok) onError?.((r as { error?: string }).error ?? "That didn't go through — try again");
      else onError?.(null);
      router.refresh();
    });
  };
  const reject = (e: React.MouseEvent) => {
    e.stopPropagation();
    start(async () => {
      const r = await rejectAction(view.id);
      if (!r.ok) onError?.((r as { error?: string }).error ?? "That didn't go through — try again");
      else onError?.(null);
      router.refresh();
    });
  };

  return (
    <div
      onClick={() => onSelect(view)}
      data-proposal-row={view.id}
      className={`flex cursor-pointer items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-[#FBFAFD] ${
        selected ? "bg-violet-soft hover:bg-violet-soft" : ""
      }`}
    >
      {canSelect && (
        <RowCheckbox checked={checked} onToggle={() => onToggleCheck(view.id)} label={`Select: ${view.title}`} />
      )}
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] ${TILE_STYLES[view.iconKind]}`}>
        <I n={view.iconKind === "mailOpen" ? "mail" : view.iconKind} size={19} sw={1.9} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[14.5px] leading-snug font-semibold text-ink">{view.title}</div>
        <div className="mt-0.5 text-[12.5px] leading-snug text-muted">
          {view.subline ?? view.sourceLine ?? view.reason}
        </div>
      </div>
      <BarsPill value={view.confidence} />
      {view.belowThreshold && (
        <span className="inline-flex shrink-0 items-center rounded-full bg-amber-tint px-2.5 py-[5px] text-[11.5px] font-bold whitespace-nowrap text-amber">
          Below threshold
        </span>
      )}
      <span className="flex shrink-0 items-center gap-1 text-[12px] whitespace-nowrap text-faint">
        <I n="clock" size={13} />
        {timeAgo(view.createdAt)}
      </span>
      {view.avatars.length > 0 && (
        <span className="flex shrink-0 -space-x-2">
          {view.avatars.slice(0, 2).map((name, i) => (
            <MiniAvatar key={i} name={name} />
          ))}
        </span>
      )}
      {canDecide && view.status === "pending" && (
        <button
          onClick={approve}
          disabled={busy}
          className="btn-primary w-[84px] shrink-0 py-[7px] text-[12.5px] disabled:opacity-60"
        >
          Approve
        </button>
      )}
      {canDecide && view.status === "pending" && (
        <button
          onClick={reject}
          disabled={busy}
          className="w-[76px] shrink-0 rounded-[10px] bg-[#F7ECEA] py-[7px] text-[12.5px] font-semibold text-red transition-colors hover:bg-[#F1E0DC] disabled:opacity-60"
        >
          Reject
        </button>
      )}
      <span
        className="flex shrink-0 overflow-hidden rounded-[9px] border border-line bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={() => onSelect(view)}
          className="px-3.5 py-[7px] text-[13px] font-medium text-ink2 transition-colors hover:bg-canvas"
        >
          View Details
        </button>
        <button
          onClick={() => onSelect(view)}
          aria-label="More detail options"
          className="border-l border-line px-2 text-muted transition-colors hover:bg-canvas"
        >
          <I n="chevD" size={13} />
        </button>
      </span>
    </div>
  );
}
