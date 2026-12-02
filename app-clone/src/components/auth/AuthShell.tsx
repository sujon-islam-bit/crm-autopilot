"use client";

import { useState } from "react";
import { LogoMark } from "../icons";

/*
  Shared chrome for the public auth pages (sign-in / sign-up /
  forgot-password / create-workspace), in the approved Vouchso marketing
  language (HubSpot-clone v3): warm off-white ground (#fcfcfa), neutral ink
  text, the S3 logo, orange #FF5C35 primary buttons, Jakarta headings over
  Inter body. No blue, violet or pink on these surfaces.

  Layout (2026-12-03 redesign, presentation only): split screen on desktop —
  form column on the left, a dark product panel on the right carrying the
  locked headline and a CSS-built approvals mock in the app's own style.
  Below the desktop breakpoint the panel, the logo row and the headline all
  go away (Sujon's order): just the form card, centred, like a normal app
  login screen.
*/

const authInputBase =
  "w-full rounded-[8px] bg-white px-3.5 py-3 text-[14px] text-hs-ink placeholder:text-hs-mute/70 focus:outline-none focus:ring-2 focus:ring-hs-tint transition-[border-color,box-shadow] duration-200 ease-out";

export const authInputCls = `${authInputBase} border border-hs-line focus:border-hs-brand`;

/** Same field, error state: red border instead of the neutral line. */
export const authInputInvalidCls = `${authInputBase} border border-red focus:border-red`;

export const authCodeInputCls =
  "w-full rounded-[8px] border border-hs-line bg-white px-3.5 py-3 text-center text-[18px] font-bold tracking-[0.3em] text-hs-ink placeholder:text-hs-mute/60 focus:border-hs-brand focus:outline-none focus:ring-2 focus:ring-hs-tint transition-[border-color,box-shadow] duration-200 ease-out";

export const authCodeInputInvalidCls = `${authCodeInputCls} border-red focus:border-red`;

export const authPrimaryBtnCls =
  "w-full rounded-[8px] bg-hs-brand py-3 font-jakarta text-[15px] font-bold text-white transition-all duration-200 hover:bg-hs-brand-dark hover:shadow-[0_8px_20px_-8px_rgba(255,92,53,0.65)] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:shadow-none";

export const authGhostBtnCls =
  "w-full rounded-[8px] border-2 border-hs-brand bg-white py-[10px] font-jakarta text-[15px] font-bold text-hs-brand-dark transition-all duration-200 hover:bg-hs-tint hover:shadow-[0_6px_16px_-8px_rgba(255,92,53,0.45)] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:shadow-none";

/** Text link on the auth pages. The colours come from the scoped
 *  `.auth-scope a.auth-link` rule in globals.css (ink, orange hover) —
 *  Tailwind text-* utilities lose to the global unlayered `a {}` rule. */
export const authLinkCls = "auth-link font-semibold";

/** Inline error banner — replaces raw red text on the auth pages. */
export function AuthError({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="alert"
      className="auth-rise mt-3 flex items-start gap-2 rounded-[10px] border border-red/25 bg-[#fdf2f2] px-3.5 py-2.5 text-[12.5px] leading-snug font-medium text-red"
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="mt-px shrink-0"
        aria-hidden
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5" />
        <path d="M12 16.5v.01" />
      </svg>
      <span>{children}</span>
    </p>
  );
}

export function StepIndicator({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="mb-6 flex items-center gap-1.5" aria-label="Progress">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center gap-1.5 last:flex-none">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                done
                  ? "bg-hs-brand text-white"
                  : active
                    ? "bg-hs-brand text-white"
                    : "bg-hs-mist text-hs-mute"
              }`}
            >
              {done ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              ) : (
                i + 1
              )}
            </span>
            <span
              className={`hidden text-[11.5px] font-semibold whitespace-nowrap sm:block ${
                active ? "text-hs-ink" : "text-hs-mute"
              }`}
            >
              {label}
            </span>
            {i < steps.length - 1 && <span className="mx-1 h-px flex-1 bg-hs-line" />}
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- product visual: a CSS-built approvals mock, app-styled ---------- */

function ApprovalRow({
  initials,
  title,
  change,
  last,
}: {
  initials: string;
  title: string;
  change: string;
  last?: boolean;
}) {
  return (
    <div className={`flex items-center gap-3 px-4 py-3 ${last ? "" : "border-b border-hs-line"}`}>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-hs-mist text-[11px] font-bold text-hs-ink">
        {initials}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-semibold text-hs-ink">{title}</span>
        <span className="block truncate text-[11.5px] text-hs-mute">{change}</span>
      </span>
      <span className="shrink-0 rounded-full bg-hs-brand px-2.5 py-1 text-[11px] font-bold text-white shadow-[0_2px_8px_rgba(255,92,53,0.35)]">
        Approve
      </span>
      <span className="shrink-0 rounded-full border border-hs-line px-2.5 py-1 text-[11px] font-semibold text-hs-mute">
        Skip
      </span>
    </div>
  );
}

function ProductMock() {
  return (
    <div className="relative pt-[76px]" aria-hidden>
      {/* pipeline card, tucked behind — offset far enough that its label
          and score stay fully readable above the approvals card */}
      <div className="absolute top-0 right-3 w-[228px] rotate-2 rounded-[14px] border border-white/10 bg-white/[0.06] p-4 shadow-[0_24px_44px_-16px_rgba(0,0,0,0.5)] backdrop-blur-sm">
        <div className="text-[11px] font-semibold tracking-wide text-white/60 uppercase">
          Pipeline health
        </div>
        <div className="mt-1 font-jakarta text-[22px] font-extrabold text-white">
          98<span className="text-[13px] font-bold text-white/50"> / 100</span>
        </div>
        <div className="mt-3 flex h-11 items-end gap-1.5">
          {[38, 55, 44, 66, 58, 78, 92].map((h, i) => (
            <span
              key={i}
              className="flex-1 rounded-t-[3px] bg-white/25"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
      </div>

      {/* approvals card, in front */}
      <div className="relative mr-12 rounded-[16px] bg-white shadow-[0_30px_60px_-20px_rgba(0,0,0,0.55)] ring-1 ring-black/5">
        <div className="flex items-center justify-between border-b border-hs-line px-4 py-3">
          <span className="font-jakarta text-[13.5px] font-bold text-hs-ink">Approvals</span>
          <span className="rounded-full bg-hs-tint px-2.5 py-0.5 text-[11px] font-bold text-hs-brand-dark">
            3 waiting
          </span>
        </div>
        <ApprovalRow initials="AC" title="Acme Corp · $48,000" change="Move stage → Negotiation" />
        <ApprovalRow initials="NT" title="Northwind Traders" change="Update close date → 18 Dec" />
        <ApprovalRow initials="GX" title="Globex · new contact" change="Add Priya Shah, VP Sales" last />
        <div className="flex items-center gap-2 rounded-b-[16px] bg-hs-mist px-4 py-2.5 text-[11.5px] font-medium text-hs-mute">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M20 6 9 17l-5-5" />
          </svg>
          Every change waits for a human yes.
        </div>
      </div>
    </div>
  );
}

const DEFAULT_PANEL_POINTS = [
  "AI reads your email and calendar, then drafts every CRM update for you",
  "You approve each change — nothing is ever applied silently",
  "Works on top of HubSpot and Salesforce",
];

export default function AuthShell({
  title,
  sub,
  steps,
  step,
  badge,
  panelPoints,
  children,
  footer,
}: {
  title: string;
  sub?: string;
  steps?: string[];
  step?: number;
  /** Small pill shown above the card title (e.g. the sign-up trial offer). */
  badge?: string;
  /** Checklist shown in the desktop product panel. */
  panelPoints?: string[];
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const points = panelPoints ?? DEFAULT_PANEL_POINTS;
  return (
    <div className="auth-scope grid min-h-screen grid-cols-[minmax(0,1fr)] bg-hs-paper lg:grid-cols-2">
      {/* ------- form column ------- */}
      <div className="flex min-w-0 flex-col px-5 py-7 sm:px-10 lg:px-12 lg:py-9 xl:px-16">
        {/* logo + wordmark — desktop only; below lg the form card stands alone */}
        <div className="auth-rise hidden items-center gap-2.5 lg:flex lg:justify-start">
          <LogoMark size={40} />
          <div className="leading-tight">
            <div className="font-jakarta text-[22px] font-extrabold tracking-tight text-hs-ink">Vouchso</div>
            <div className="text-[11px] font-medium text-hs-mute">CRM Autopilot</div>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center py-8 lg:py-10">
          <div className="w-[420px] max-w-full">
            <div className="auth-rise auth-rise-1 rounded-[16px] border border-hs-line bg-white p-6 shadow-[0_1px_2px_rgba(23,19,31,0.05),0_18px_44px_-14px_rgba(23,19,31,0.14)] sm:p-8">
              {steps && step !== undefined && <StepIndicator steps={steps} current={step} />}
              {badge && (
                <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-hs-line bg-hs-mist px-3.5 py-1.5 font-jakarta text-[12.5px] font-bold text-hs-ink">
                  <span className="h-2 w-2 rounded-full bg-hs-brand" aria-hidden />
                  {badge}
                </span>
              )}
              <h1 className="font-jakarta text-[24px] font-extrabold tracking-tight text-hs-ink">{title}</h1>
              {sub && <p className="mt-1.5 text-[13.5px] leading-relaxed text-hs-mute">{sub}</p>}
              <div className="mt-5">{children}</div>
            </div>

            {footer && <div className="auth-rise auth-rise-2 mt-5 text-center text-[13px] text-hs-mute">{footer}</div>}
          </div>
        </div>
      </div>

      {/* ------- product panel (desktop) ------- */}
      <aside className="relative hidden overflow-hidden bg-hs-dark lg:flex lg:flex-col lg:justify-center lg:gap-12 lg:px-12 lg:py-14 xl:px-16">
        {/* soft brand glow + orbit rings, echoing the S3 mark */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(560px 380px at 85% 8%, rgba(255,92,53,0.20), transparent 65%), radial-gradient(700px 500px at 0% 100%, rgba(255,92,53,0.10), transparent 60%)",
          }}
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full border border-white/[0.07]"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -top-10 -right-10 h-44 w-44 rounded-full border border-white/[0.07]"
          aria-hidden
        />

        <div className="auth-rise relative max-w-[520px]">
          <p className="font-jakarta text-[12.5px] font-bold tracking-[0.16em] text-hs-brand uppercase">
            Vouchso — CRM Autopilot
          </p>
          <h2 className="mt-4 font-jakarta text-[40px] leading-[1.12] font-extrabold tracking-tight text-white xl:text-[44px]">
            Your CRM, updated.
            <br />
            <span className="text-hs-brand">Nothing applied without your yes.</span>
          </h2>
        </div>

        <div className="auth-rise auth-rise-1 relative max-w-[520px]">
          <ProductMock />
        </div>

        <ul className="relative max-w-[520px] space-y-3">
          {points.map((point, i) => (
            <li
              key={point}
              className="auth-rise flex items-start gap-3 text-[14px] leading-relaxed text-white/75"
              style={{ animationDelay: `${180 + i * 50}ms` }}
            >
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-hs-brand/20 text-hs-brand">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              {point}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

/* ---------- password field + strength hints (shared) ---------- */

export function PasswordField({
  id,
  value,
  onChange,
  placeholder,
  autoComplete,
  autoFocus,
  invalid,
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  autoComplete: string;
  autoFocus?: boolean;
  invalid?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? "text" : "password"}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        aria-invalid={invalid || undefined}
        className={`${invalid ? authInputInvalidCls : authInputCls} pr-12`}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute top-1/2 right-0.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-hs-mute transition-colors hover:text-hs-ink"
      >
        {show ? (
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3 3l18 18" />
            <path d="M10.6 5.1A9.8 9.8 0 0 1 12 5c7 0 10 7 10 7a13.2 13.2 0 0 1-2.9 3.5M6.6 6.9A12.9 12.9 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 4.4-1.1" />
            <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
          </svg>
        ) : (
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M2 12s3 7 10 7 10-7 10-7-3-7-10-7-10 7-10 7Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  );
}

// The rule set itself lives in lib/password (shared with the server
// actions); re-exported here so existing auth-page imports keep working.
export { PASSWORD_RULES, passwordStrongEnough } from "../../lib/password";
import { PASSWORD_RULES } from "../../lib/password";

export function PasswordHints({ password }: { password: string }) {
  const met = PASSWORD_RULES.filter((r) => r.test(password)).length;
  const strength = password.length === 0 ? "" : met <= 2 ? "Weak" : met === 3 ? "Fair" : "Strong";
  const barColor = met <= 2 ? "bg-red" : met === 3 ? "bg-amber-bright" : "bg-hs-green";
  return (
    <div className="mt-3">
      <div className="flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hs-mist">
          <div
            className={`h-full rounded-full transition-all ${barColor}`}
            style={{ width: `${(met / PASSWORD_RULES.length) * 100}%` }}
          />
        </div>
        {strength && <span className="text-[11.5px] font-semibold text-hs-mute">{strength}</span>}
      </div>
      <ul className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1">
        {PASSWORD_RULES.map((r) => {
          const ok = r.test(password);
          return (
            <li key={r.label} className={`flex items-center gap-1.5 text-[12px] ${ok ? "font-medium text-hs-green" : "text-hs-mute"}`}>
              {ok ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              ) : (
                <span className="inline-block h-[5px] w-[5px] rounded-full bg-current" />
              )}
              {r.label}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
