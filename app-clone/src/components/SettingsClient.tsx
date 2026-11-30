"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { I } from "./icons";
import { MiniAvatar } from "./QueueRow";
import { COMPANY_SIZES, CURRENCY_OPTIONS, INDUSTRIES, fmtDate, timeAgo } from "../lib/constants";
import type { SettingsData } from "../lib/settings";
import {
  can,
  PERMISSION_MATRIX_ROWS,
  ROLE_KEYS,
  ROLE_LABELS,
  type RoleKey,
} from "../lib/permissions";
import {
  saveProfileNameAction,
  saveProfilePhotoAction,
  removeProfilePhotoAction,
  saveJobRoleAction,
  savePhoneAction,
  saveTimezoneAction,
  changePasswordAction,
  setProfilePasswordAction,
  signOutOtherSessionsAction,
  requestEmailChangeAction,
  confirmEmailChangeAction,
  deleteAccountAction,
  saveWorkspaceNameAction,
  saveCompanyDetailsAction,
  saveWorkspaceLogoAction,
  removeWorkspaceLogoAction,
  saveCurrencyAction,
  leaveWorkspaceAction,
  deleteWorkspaceAction,
  saveAiPreferencesAction,
  saveNotificationPrefsAction,
  saveProposalAlertsAction,
  saveDataRetentionAction,
  revokeSessionAction,
  saveIdleTimeoutAction,
  disableTwoFactorAction,
  saveSelectedPlanAction,
  saveBillingEmailAction,
  inviteMemberAction,
  resendInviteAction,
  revokeInviteAction,
  changeMemberRoleAction,
  removeMemberAction,
} from "../lib/settings-actions";
import { authClient } from "../lib/auth-client";
import { PASSWORD_RULES, passwordStrongEnough, passwordProblem } from "../lib/password";
import { COMMON_TIMEZONES, timeInZone } from "../lib/timezones";
import { SIGNUP_ROLES } from "../lib/signup-roles";
import SignOutButton from "../app/(app)/settings/SignOutButton";

type SectionKey = "profile" | "workspace" | "ai" | "notifications" | "security" | "billing";

const SECTIONS: { key: SectionKey; label: string; icon: string }[] = [
  { key: "profile", label: "Profile", icon: "user" },
  { key: "workspace", label: "Workspace", icon: "building" },
  { key: "ai", label: "AI Preferences", icon: "sparkle" },
  { key: "notifications", label: "Notifications", icon: "bell" },
  { key: "security", label: "Security", icon: "shield" },
  { key: "billing", label: "Billing", icon: "card" },
];

function initials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function BigMonogram({ name, size = 72 }: { name: string; size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full font-bold text-[#18181B]"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.34,
        background: "#F1F1F3",
      }}
    >
      {initials(name || "?")}
    </span>
  );
}

function Toggle({
  on,
  onChange,
  disabled,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-[24px] w-[44px] shrink-0 rounded-full transition-colors ${
        on ? "bg-violet" : "bg-[#C9C8D3]"
      } ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
    >
      <span
        className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow transition-all ${
          on ? "left-[23px]" : "left-[3px]"
        }`}
      />
    </button>
  );
}

function CheckRow({
  label,
  sub,
  checked,
  onChange,
}: {
  label: string;
  sub: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      onClick={() => onChange(!checked)}
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className="flex w-full items-start gap-3 py-2.5 text-left"
    >
      <span
        className={`mt-[1px] flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-[5px] transition-colors ${
          checked ? "bg-violet text-white" : "border border-[#DEDCE6] bg-white text-transparent"
        }`}
      >
        <I n="check" size={12} sw={3.2} />
      </span>
      <span className="min-w-0">
        <span className="block text-[13.5px] font-semibold text-ink">{label}</span>
        <span className="mt-0.5 block text-[12px] leading-snug text-muted">{sub}</span>
      </span>
    </button>
  );
}

function CardHeader({
  icon,
  title,
  sub,
  right,
}: {
  icon: string;
  title: string;
  sub: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-violet-tint text-violet">
        <I n={icon} size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[16.5px] font-bold text-ink">{title}</h2>
        <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{sub}</p>
      </div>
      {right}
    </div>
  );
}

const inputCls =
  "w-full rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-[13.5px] text-ink outline-none transition-colors focus:border-violet disabled:bg-canvas disabled:text-muted";
const selectCls =
  "appearance-none rounded-[10px] border border-line bg-white py-2 pr-9 pl-3.5 text-[13px] font-semibold text-ink2 outline-none transition-colors hover:border-[#DEDCE6] focus:border-violet disabled:opacity-60";

export default function SettingsClient({
  data,
  userName,
  userEmail,
}: {
  data: SettingsData;
  userName: string;
  userEmail: string;
}) {
  const router = useRouter();
  const [section, setSection] = useState<SectionKey>("profile");
  const [busy, start] = useTransition();
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selfRole = data.selfRole;
  const canSettings = can(selfRole, "settings.write");
  const canTeam = can(selfRole, "team.write");
  const canBilling = can(selfRole, "billing.view");
  const selfMember = data.members.find((m) => m.isSelf);

  // Deep links from the trial banners ("/settings#billing") open the
  // matching section directly; plain visits keep the Profile default.
  useEffect(() => {
    const h = window.location.hash.replace("#", "");
    if (h === "billing" || h === "workspace" || h === "security" || h === "profile") {
      setSection(h);
    }
  }, []);

  useEffect(() => {
    if (savedAt == null) return;
    const t = setTimeout(() => setSavedAt(null), 2600);
    return () => clearTimeout(t);
  }, [savedAt]);

  /** Run a save action; flash the saved pill on success, show errors inline. */
  const save = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) {
        setError(r.error ?? "Something went wrong");
        return;
      }
      setSavedAt(Date.now());
      after?.();
      router.refresh();
    });
  };

  // ---- local field state (initialised from server data) ----
  const [wsName, setWsName] = useState(data.workspace.name);
  const [companyName, setCompanyName] = useState(data.workspace.settings.companyName);
  const [location, setLocation] = useState(data.workspace.settings.location);
  const [website, setWebsite] = useState(data.workspace.settings.website);
  const [industry, setIndustry] = useState(data.workspace.settings.industry);
  const [companySize, setCompanySize] = useState(data.workspace.settings.companySize);
  const [currency, setCurrency] = useState<string>(data.workspace.settings.currency);
  const [threshold, setThreshold] = useState(data.workspace.settings.confidenceThreshold);
  const [assistantLimit, setAssistantLimit] = useState(data.workspace.settings.assistantDailyLimit);
  const [focus, setFocus] = useState(data.workspace.settings.analysisFocus);
  const [prefs, setPrefs] = useState(data.notifications);
  const [wsAlerts, setWsAlerts] = useState(data.workspace.settings.proposalEmailAlerts);
  const [retention, setRetention] = useState(data.workspace.settings.dataRetentionMonths);
  const [copied, setCopied] = useState<string | null>(null);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000);
    } catch {
      setError("Copy failed — select the text and copy it manually");
    }
  };

  const inviteLink = (token: string) =>
    typeof window !== "undefined" ? `${window.location.origin}/invite/${token}` : `/invite/${token}`;

  return (
    <div className="px-7 pt-5 pb-7">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-extrabold tracking-tight">Settings</h1>
          <p className="mt-1 text-[13.5px] text-muted">
            Manage your account, workspace, and Vouchso preferences.
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-green-tint px-3 py-1.5 text-[12px] font-bold text-green">
          <I n="checkCircle" size={14} />
          {savedAt ? "Saved" : "All changes are saved automatically"}
        </span>
      </div>

      {error && (
        <div className="mt-4 rounded-[10px] bg-[#F7ECEA] px-4 py-2.5 text-[13px] font-medium text-red">
          {error}
        </div>
      )}

      {/* Section tabs — top navigation (SAMPLE 2026-11-30, Sujon's verdict pending;
          the left-list original is backed up in hidden_files/settings-nav-variants/) */}
      <nav aria-label="Settings sections" className="mt-6">
        <ul className="flex flex-wrap items-center gap-2">
          {SECTIONS.map((s) => {
            const active = section === s.key;
            return (
              <li key={s.key}>
                <button
                  onClick={() => setSection(s.key)}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? "bg-[#16161A] text-white shadow-[0_6px_18px_rgba(22,22,26,.28)]"
                      : "border border-[#DEDCE6] bg-white text-[#43434D] hover:bg-[#F6F5F9]"
                  }`}
                >
                  <I n={s.icon} size={15} />
                  {s.label}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Active section only — full width under the tab row */}
      <div className="mt-5 min-w-0">
          {section === "profile" && (
            <ProfileSection
              data={data}
              userName={userName}
              userEmail={userEmail}
              selfRole={selfRole}
              busy={busy}
              save={save}
            />
          )}

          {section === "workspace" && (
            <WorkspaceSection
              data={data}
              wsName={wsName}
              setWsName={setWsName}
              companyName={companyName}
              setCompanyName={setCompanyName}
              location={location}
              setLocation={setLocation}
              website={website}
              setWebsite={setWebsite}
              industry={industry}
              setIndustry={setIndustry}
              companySize={companySize}
              setCompanySize={setCompanySize}
              currency={currency}
              setCurrency={setCurrency}
              canSettings={canSettings}
              canTeam={canTeam}
              selfRole={selfRole}
              busy={busy}
              save={save}
              copyText={copyText}
              copied={copied}
              inviteLink={inviteLink}
            />
          )}

          {section === "ai" && (
            <div className="card p-6">
              <CardHeader
                icon="sparkle"
                title="AI Preferences"
                sub="Configure how Vouchso's AI works for your business."
              />
              {!canSettings && (
                <p className="mt-3 rounded-[10px] bg-canvas px-3.5 py-2.5 text-[12.5px] font-medium text-ink2">
                  Only the Owner or an Admin can change AI preferences — you're seeing the current setup.
                </p>
              )}
              <div className="mt-4 divide-y divide-line/70">
                <div className="flex items-center gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-bold text-ink">Confidence Threshold</div>
                    <p className="mt-0.5 text-[12.5px] leading-snug text-muted">
                      Set the minimum confidence for AI suggestions. Suggestions below it get a
                      “Below threshold” marker in Approvals — nothing is hidden or blocked.
                    </p>
                  </div>
                  <span className="relative shrink-0">
                    <select
                      aria-label="Confidence threshold"
                      value={threshold}
                      disabled={!canSettings || busy}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setThreshold(v);
                        save(() => saveAiPreferencesAction({ confidenceThreshold: v, analysisFocus: focus, assistantDailyLimit: assistantLimit }));
                      }}
                      className={selectCls}
                    >
                      {[50, 60, 70, 80, 90].map((v) => (
                        <option key={v} value={v}>
                          {v}%
                        </option>
                      ))}
                    </select>
                    <I n="chevD" size={13} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
                  </span>
                </div>
                <div className="flex items-center gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-bold text-ink">Assistant Daily Limit</div>
                    <p className="mt-0.5 text-[12.5px] leading-snug text-muted">
                      How many messages each person can send to the AI Assistant per day
                      (5–500). The counter resets at midnight; changes apply immediately.
                    </p>
                    {data.workspace.trial.state === "trialing" && (
                      <p className="mt-1.5 inline-flex rounded-full bg-[#FDF0D7] px-2.5 py-[3px] text-[11.5px] font-bold text-[#8A5F00]">
                        On trial — capped at 10/day
                      </p>
                    )}
                  </div>
                  <span className="flex shrink-0 items-center gap-2">
                    <input
                      aria-label="Assistant daily limit"
                      type="number"
                      min={5}
                      max={500}
                      step={1}
                      value={assistantLimit}
                      disabled={!canSettings || busy}
                      onChange={(e) => setAssistantLimit(Number(e.target.value))}
                      onBlur={() => {
                        const v = Math.min(500, Math.max(5, Math.round(assistantLimit) || 30));
                        setAssistantLimit(v);
                        if (v !== data.workspace.settings.assistantDailyLimit) {
                          save(() =>
                            saveAiPreferencesAction({
                              confidenceThreshold: threshold,
                              analysisFocus: focus,
                              assistantDailyLimit: v,
                            }),
                          );
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      }}
                      className={`${inputCls} w-[96px] text-center font-semibold`}
                    />
                    <span className="text-[12.5px] text-muted">/ day</span>
                  </span>
                </div>
                <div className="flex items-center gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-bold text-ink">Auto-Apply Suggestions</div>
                    <p className="mt-0.5 text-[12.5px] leading-snug text-muted">
                      Off by design — every change needs a person's approval first. That approval
                      step is Vouchso's core trust rule, so auto-apply can't be switched on.
                    </p>
                  </div>
                  <Toggle on={false} onChange={() => {}} disabled label="Auto-Apply Suggestions" />
                </div>
                <div className="flex items-center gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-bold text-ink">Analysis Focus</div>
                    <p className="mt-0.5 text-[12.5px] leading-snug text-muted">
                      Choose what to prioritize in AI analysis.
                    </p>
                  </div>
                  <span className="relative shrink-0">
                    <select
                      aria-label="Analysis focus"
                      value={focus}
                      disabled={!canSettings || busy}
                      onChange={(e) => {
                        const v = e.target.value as typeof focus;
                        setFocus(v);
                        save(() => saveAiPreferencesAction({ confidenceThreshold: threshold, analysisFocus: v, assistantDailyLimit: assistantLimit }));
                      }}
                      className={selectCls}
                    >
                      <option value="balanced">Balanced</option>
                      <option value="deals">Deal intelligence</option>
                      <option value="quality">Data quality</option>
                      <option value="enrichment">Contact enrichment</option>
                      <option value="followups">Follow-up suggestions</option>
                    </select>
                    <I n="chevD" size={13} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
                  </span>
                </div>
              </div>
            </div>
          )}

          {section === "notifications" && (
            <>
            <div className="card p-6">
              <CardHeader
                icon="bell"
                title="Notifications"
                sub="Stay informed about important updates."
              />
              <div className="mt-3 flex gap-8">
                <div className="min-w-0 flex-1 divide-y divide-line/60">
                  <CheckRow
                    label="Email notifications"
                    sub="Get updates via email"
                    checked={prefs.emailNotifications}
                    onChange={(v) => {
                      const next = { ...prefs, emailNotifications: v };
                      setPrefs(next);
                      save(() => saveNotificationPrefsAction(next));
                    }}
                  />
                  <CheckRow
                    label="Slack notifications"
                    sub={data.slackConnected ? "Receive alerts in Slack" : "Needs a Slack connection"}
                    checked={prefs.slackNotifications}
                    onChange={(v) => {
                      const next = { ...prefs, slackNotifications: v };
                      setPrefs(next);
                      save(() => saveNotificationPrefsAction(next));
                    }}
                  />
                  <CheckRow
                    label="Approval reminders"
                    sub="Get notified about pending reviews"
                    checked={prefs.approvalReminders}
                    onChange={(v) => {
                      const next = { ...prefs, approvalReminders: v };
                      setPrefs(next);
                      save(() => saveNotificationPrefsAction(next));
                    }}
                  />
                  <CheckRow
                    label="Sync alerts"
                    sub="Know about sync issues"
                    checked={prefs.syncAlerts}
                    onChange={(v) => {
                      const next = { ...prefs, syncAlerts: v };
                      setPrefs(next);
                      save(() => saveNotificationPrefsAction(next));
                    }}
                  />
                </div>
                <div className="w-[240px] shrink-0">
                  <label className="block text-[13px] font-bold text-ink" htmlFor="notif-frequency">
                    Notification Frequency
                  </label>
                  <span className="relative mt-2 block">
                    <select
                      id="notif-frequency"
                      value={prefs.frequency}
                      disabled={busy}
                      onChange={(e) => {
                        const next = { ...prefs, frequency: e.target.value as typeof prefs.frequency };
                        setPrefs(next);
                        save(() => saveNotificationPrefsAction(next));
                      }}
                      className={`${selectCls} w-full`}
                    >
                      <option value="instant">Instant</option>
                      <option value="daily">Daily digest</option>
                      <option value="weekly">Weekly</option>
                    </select>
                    <I n="chevD" size={13} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
                  </span>
                  <div className="mt-4 flex gap-2.5 rounded-[12px] bg-violet-soft px-3.5 py-3">
                    <I n="info" size={16} className="mt-[1px] shrink-0 text-violet" />
                    <p className="text-[12px] leading-relaxed text-ink2">
                      You'll receive important notifications even if all channels are disabled.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="card mt-4 p-6">
              <CardHeader
                icon="mail"
                title="Workspace Alerts"
                sub="Alerts for the whole workspace — these go to the workspace Owner."
              />
              <div className="mt-3 divide-y divide-line/60">
                {canSettings ? (
                  <CheckRow
                    label="Email me when new proposals arrive"
                    sub="One summary email to the Owner each time a scan creates new proposals"
                    checked={wsAlerts}
                    onChange={(v) => {
                      setWsAlerts(v);
                      save(() => saveProposalAlertsAction(v));
                    }}
                  />
                ) : (
                  <div className="flex w-full items-start gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold text-ink">Email me when new proposals arrive</p>
                      <p className="mt-0.5 text-[12px] leading-snug text-muted">
                        Currently {wsAlerts ? "on" : "off"} — only the Owner or an Admin can change workspace
                        alerts.
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-[3px] text-[11.5px] font-bold ${
                        wsAlerts ? "bg-green-tint text-green" : "bg-canvas text-muted"
                      }`}
                    >
                      {wsAlerts ? "On" : "Off"}
                    </span>
                  </div>
                )}
              </div>
              {data.workspace.settings.proposalAlertsLastNotifiedAt && (
                <p className="mt-2 text-[12px] text-muted">
                  Last alert sent{" "}
                  {new Date(data.workspace.settings.proposalAlertsLastNotifiedAt).toLocaleString("en-US", {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}{" "}
                  · {data.workspace.settings.proposalAlertsLastCount}{" "}
                  {data.workspace.settings.proposalAlertsLastCount === 1 ? "proposal" : "proposals"}
                </p>
              )}
            </div>
            </>
          )}

          {section === "security" && (
            <SecuritySection
              data={data}
              retention={retention}
              setRetention={setRetention}
              canSettings={canSettings}
              busy={busy}
              save={save}
            />
          )}

          {section === "billing" && (
            <div className="card p-6">
              <CardHeader icon="card" title="Billing" sub="Manage your plan, usage and invoices." />
              {canBilling ? (
                <BillingOwner data={data} busy={busy} save={save} />
              ) : (
                <p className="mt-4 rounded-[10px] bg-canvas px-3.5 py-3 text-[13px] leading-relaxed font-medium text-ink2">
                  Billing is managed by the workspace Owner. If you need a plan change, ask them —
                  this workspace is on the Beta plan, free while in beta.
                </p>
              )}
            </div>
          )}
      </div>
    </div>
  );
}

// ---------------- Profile ----------------

type SaveFn = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => void;

/** Live rule checklist for the Profile password forms (app palette). */
function PasswordRuleHints({ password }: { password: string }) {
  if (!password) return null;
  return (
    <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
      {PASSWORD_RULES.map((r) => {
        const ok = r.test(password);
        return (
          <li
            key={r.label}
            className={`flex items-center gap-1.5 text-[12px] ${ok ? "font-semibold text-green" : "text-muted"}`}
          >
            {ok ? <I n="check" size={12} sw={3} /> : <span className="inline-block h-[5px] w-[5px] rounded-full bg-current" />}
            {r.label}
          </li>
        );
      })}
    </ul>
  );
}

function ProfileSection({
  data,
  userName,
  userEmail,
  selfRole,
  busy,
  save,
}: {
  data: SettingsData;
  userName: string;
  userEmail: string;
  selfRole: RoleKey;
  busy: boolean;
  save: SaveFn;
}) {
  const router = useRouter();
  const profile = data.profile;
  const selfMember = data.members.find((m) => m.isSelf);

  const [profileName, setProfileName] = useState(userName);
  const [editingProfile, setEditingProfile] = useState(false);

  // ---- photo ----
  const fileRef = useRef<HTMLInputElement>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const onPhotoFile = (f: File | undefined) => {
    setPhotoError(null);
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) {
      setPhotoError("Pick a JPG, PNG or WebP photo.");
      return;
    }
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const max = 256;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setPhotoError("Couldn't read that photo — try another one.");
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      save(() => saveProfilePhotoAction(canvas.toDataURL("image/jpeg", 0.85)));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setPhotoError("Couldn't read that photo — try another one.");
    };
    img.src = url;
  };

  // ---- job title / phone / timezone ----
  const [jobRole, setJobRole] = useState(profile.jobRole);
  const [phone, setPhone] = useState(profile.phone);
  const [editingPhone, setEditingPhone] = useState(false);
  const [timezone, setTimezone] = useState(profile.timezone);
  const [, setClockTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setClockTick((v) => v + 1), 30000);
    return () => clearInterval(t);
  }, []);
  // If the saved zone isn't one of the common picks, still offer it.
  const tzOptions =
    timezone && !COMMON_TIMEZONES.some((t) => t.value === timezone)
      ? [{ value: timezone, label: timezone }, ...COMMON_TIMEZONES]
      : COMMON_TIMEZONES;

  // ---- password ----
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwDone, setPwDone] = useState<string | null>(null);
  const [pwBusy, setPwBusy] = useState(false);
  const submitPassword = async () => {
    setPwError(null);
    setPwDone(null);
    if (!passwordStrongEnough(newPw)) {
      setPwError(passwordProblem(newPw));
      return;
    }
    setPwBusy(true);
    const r = profile.hasPassword
      ? await changePasswordAction(currentPw, newPw)
      : await setProfilePasswordAction(newPw);
    setPwBusy(false);
    if (!r.ok) {
      setPwError(r.error ?? "Something went wrong");
      return;
    }
    setPwDone(
      profile.hasPassword
        ? "Your password has been changed."
        : "Password set — you can now sign in with your email and a password too.",
    );
    setCurrentPw("");
    setNewPw("");
    setPwOpen(false);
    router.refresh();
  };

  // ---- change email ----
  const [emailOpen, setEmailOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailStep, setEmailStep] = useState<"enter" | "code">("enter");
  const [emailCode, setEmailCode] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailDone, setEmailDone] = useState<string | null>(null);
  const sendEmailCode = async () => {
    setEmailError(null);
    setEmailBusy(true);
    const r = await requestEmailChangeAction(newEmail);
    setEmailBusy(false);
    if (!r.ok) {
      setEmailError(r.error ?? "Something went wrong");
      return;
    }
    setEmailStep("code");
  };
  const confirmEmail = async () => {
    setEmailError(null);
    setEmailBusy(true);
    const r = await confirmEmailChangeAction(emailCode);
    setEmailBusy(false);
    if (!r.ok) {
      setEmailError(r.error ?? "Something went wrong");
      return;
    }
    setEmailDone(`Your email is now ${r.email ?? newEmail} — use it next time you sign in.`);
    setEmailOpen(false);
    setEmailStep("enter");
    setNewEmail("");
    setEmailCode("");
    router.refresh();
  };

  // ---- sessions ----
  const activeSessions = data.sessions.filter((s) => new Date(s.expiresAt).getTime() > Date.now());
  const otherSessions = activeSessions.filter((s) => !s.current);

  // ---- delete account ----
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTyped, setDeleteTyped] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteArmed = deleteTyped.trim().toLowerCase() === userEmail.toLowerCase();
  const doDelete = async () => {
    setDeleteError(null);
    setDeleting(true);
    const r = await deleteAccountAction(deleteTyped);
    if (!r.ok) {
      setDeleting(false);
      setDeleteError(r.error ?? "Something went wrong");
      return;
    }
    try {
      await authClient.signOut();
    } catch {
      /* the session rows are already gone with the account */
    }
    window.location.href = "/sign-in";
  };

  const rowLabel = "w-[190px] shrink-0 text-[13.5px] font-medium text-ink2";

  return (
    <div className="flex flex-col gap-5">
      <div className="card p-6">
        <CardHeader
          icon="user"
          title="Profile"
          sub="Your personal information and account settings."
          right={
            <button
              onClick={() => setEditingProfile((v) => !v)}
              className="btn-outline flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-semibold"
            >
              <I n="pencil" size={13} />
              {editingProfile ? "Done" : "Edit Profile"}
            </button>
          }
        />
        <div className="mt-5 flex items-center gap-4">
          {profile.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.image}
              alt={profileName || userEmail}
              className="h-[72px] w-[72px] shrink-0 rounded-full object-cover"
            />
          ) : (
            <BigMonogram name={profileName || userEmail} />
          )}
          <div className="min-w-0">
            {editingProfile ? (
              <input
                aria-label="Your name"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                onBlur={() => {
                  if (profileName.trim() && profileName.trim() !== userName) {
                    save(() => saveProfileNameAction(profileName));
                  }
                }}
                className={`${inputCls} max-w-[320px] font-semibold`}
              />
            ) : (
              <div className="text-[17px] font-bold text-ink">{profileName || userEmail.split("@")[0]}</div>
            )}
            <div className="mt-0.5 text-[13px] text-muted">{userEmail}</div>
            <span className="mt-1.5 inline-flex rounded-full bg-violet-tint px-2.5 py-[3px] text-[11.5px] font-bold text-violet">
              {selfMember?.roleLabel ?? ROLE_LABELS[selfRole]}
            </span>
          </div>
        </div>
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            aria-label="Upload a profile photo"
            onChange={(e) => {
              onPhotoFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="btn-outline px-3 py-1.5 text-[12px] font-semibold disabled:opacity-60"
          >
            {profile.image ? "Change photo" : "Upload photo"}
          </button>
          {profile.image && (
            <button
              onClick={() => save(() => removeProfilePhotoAction())}
              disabled={busy}
              className="rounded-[8px] bg-[#F7ECEA] px-3 py-1.5 text-[12px] font-bold text-red disabled:opacity-60"
            >
              Remove photo
            </button>
          )}
          <span className="text-[12px] text-faint">A square photo looks best — it's resized for you.</span>
          {photoError && <span className="text-[12px] font-medium text-red">{photoError}</span>}
        </div>

        <div className="mt-5 divide-y divide-line/70 border-t border-line/70">
          {/* Email + change email */}
          <div className="py-3.5">
            <div className="flex items-center gap-3">
              <I n="mail" size={16} className="shrink-0 text-muted" />
              <span className={rowLabel}>Email</span>
              <span className="flex-1 text-[13.5px] font-semibold text-ink">{userEmail}</span>
              <span className="text-[12px] text-faint">Your sign-in ID</span>
              <button
                onClick={() => {
                  setEmailOpen((v) => !v);
                  setEmailError(null);
                  setEmailDone(null);
                }}
                className="text-[12.5px] font-semibold text-violet hover:underline"
              >
                Change
              </button>
            </div>
            {emailDone && <p className="mt-2 pl-[218px] text-[12.5px] font-medium text-green">{emailDone}</p>}
            {emailOpen && (
              <div className="mt-3 ml-[218px] max-w-[430px]">
                {emailStep === "enter" ? (
                  <>
                    <label className="block text-[12.5px] font-semibold text-ink2" htmlFor="profile-new-email">
                      New email address
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        id="profile-new-email"
                        type="email"
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="you@company.com"
                        className={inputCls}
                      />
                      <button
                        onClick={sendEmailCode}
                        disabled={emailBusy || !newEmail.trim()}
                        className="btn-primary shrink-0 px-3.5 py-2 text-[12.5px] font-semibold disabled:opacity-60"
                      >
                        Send code
                      </button>
                    </div>
                    <p className="mt-1.5 text-[12px] leading-snug text-muted">
                      We'll send a 6-digit code to the new address — your email only changes once you enter it.
                    </p>
                  </>
                ) : (
                  <>
                    <label className="block text-[12.5px] font-semibold text-ink2" htmlFor="profile-email-code">
                      Code sent to {newEmail.trim().toLowerCase()}
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        id="profile-email-code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={emailCode}
                        onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="6-digit code"
                        className={`${inputCls} max-w-[160px] tracking-[0.2em]`}
                      />
                      <button
                        onClick={confirmEmail}
                        disabled={emailBusy || emailCode.length !== 6}
                        className="btn-primary shrink-0 px-3.5 py-2 text-[12.5px] font-semibold disabled:opacity-60"
                      >
                        Confirm new email
                      </button>
                      <button
                        onClick={() => {
                          setEmailStep("enter");
                          setEmailCode("");
                          setEmailError(null);
                        }}
                        className="shrink-0 px-2 py-2 text-[12.5px] font-semibold text-muted hover:text-ink"
                      >
                        Start over
                      </button>
                    </div>
                    <p className="mt-1.5 text-[12px] leading-snug text-muted">
                      The code expires in 10 minutes and works once.
                    </p>
                  </>
                )}
                {emailError && <p className="mt-2 text-[12.5px] font-medium text-red">{emailError}</p>}
              </div>
            )}
          </div>

          {/* Job title */}
          <div className="flex items-center gap-3 py-3.5">
            <I n="briefcase" size={16} className="shrink-0 text-muted" />
            <span className={rowLabel}>Job title</span>
            <span className="flex-1 text-[13.5px] font-semibold text-ink">
              {jobRole || <span className="font-medium text-faint">Not set</span>}
            </span>
            <span className="relative shrink-0">
              <select
                aria-label="Job title"
                value={jobRole}
                disabled={busy}
                onChange={(e) => {
                  const v = e.target.value;
                  setJobRole(v);
                  save(() => saveJobRoleAction(v));
                }}
                className={selectCls}
              >
                <option value="">Not set</option>
                {SIGNUP_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <I n="chevD" size={13} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
            </span>
          </div>

          {/* Phone */}
          <div className="flex items-center gap-3 py-3.5">
            <I n="phone" size={16} className="shrink-0 text-muted" />
            <span className={rowLabel}>Phone number</span>
            {editingPhone ? (
              <input
                aria-label="Phone number"
                value={phone}
                autoFocus
                onChange={(e) => setPhone(e.target.value)}
                onBlur={() => {
                  setEditingPhone(false);
                  if (phone.trim() !== profile.phone) {
                    save(() => savePhoneAction(phone), undefined);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
                placeholder="+880 1XXX-XXXXXX"
                className={`${inputCls} max-w-[260px]`}
              />
            ) : (
              <>
                <span className="flex-1 text-[13.5px] font-semibold text-ink">
                  {phone || <span className="font-medium text-faint">Not added</span>}
                </span>
                <button
                  onClick={() => setEditingPhone(true)}
                  className="text-[12.5px] font-semibold text-violet hover:underline"
                >
                  {phone ? "Edit" : "Add"}
                </button>
              </>
            )}
          </div>

          {/* Timezone */}
          <div className="flex items-center gap-3 py-3.5">
            <I n="clock" size={16} className="shrink-0 text-muted" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium text-ink2">Timezone</span>
              <span className="mt-0.5 block text-[12px] text-muted">
                {timezone
                  ? `Your local time now: ${timeInZone(timezone)} — the dashboard greeting follows this zone`
                  : "Not set — times follow your device for now"}
              </span>
            </span>
            <span className="relative shrink-0">
              <select
                aria-label="Timezone"
                value={timezone}
                disabled={busy}
                onChange={(e) => {
                  const v = e.target.value;
                  setTimezone(v);
                  save(() => saveTimezoneAction(v));
                }}
                className={selectCls}
              >
                <option value="">Not set</option>
                {tzOptions.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <I n="chevD" size={13} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
            </span>
          </div>

          {/* Sign-in method — the account's REAL method */}
          <div className="flex items-center gap-3 py-3.5">
            <I n="lock" size={16} className="shrink-0 text-muted" />
            <span className={rowLabel}>Sign-in method</span>
            <span className="flex-1 text-[13.5px] font-semibold text-ink">
              {profile.hasPassword ? "Email + password" : "Email code"}
            </span>
            <span className="text-right text-[12px] leading-snug text-faint">
              {profile.hasPassword
                ? "A one-time email code works as a backup"
                : "Set a password below to sign in with one too"}
            </span>
          </div>

          {/* Password */}
          <div className="py-3.5">
            <div className="flex items-center gap-3">
              <I n="lock" size={16} className="shrink-0 text-muted" />
              <span className={rowLabel}>Password</span>
              <span className="flex-1 text-[13.5px] font-semibold text-ink">
                {profile.hasPassword ? "••••••••••" : <span className="font-medium text-faint">Not set</span>}
              </span>
              <button
                onClick={() => {
                  setPwOpen((v) => !v);
                  setPwError(null);
                  setPwDone(null);
                }}
                className="text-[12.5px] font-semibold text-violet hover:underline"
              >
                {profile.hasPassword ? "Change password" : "Set a password"}
              </button>
            </div>
            {pwDone && <p className="mt-2 pl-[218px] text-[12.5px] font-medium text-green">{pwDone}</p>}
            {pwOpen && (
              <div className="mt-3 ml-[218px] max-w-[430px]">
                {profile.hasPassword && (
                  <>
                    <label className="block text-[12.5px] font-semibold text-ink2" htmlFor="profile-current-password">
                      Current password
                    </label>
                    <input
                      id="profile-current-password"
                      type="password"
                      autoComplete="current-password"
                      value={currentPw}
                      onChange={(e) => setCurrentPw(e.target.value)}
                      className={`${inputCls} mt-1.5`}
                    />
                  </>
                )}
                <label className="mt-3 block text-[12.5px] font-semibold text-ink2" htmlFor="profile-new-password">
                  {profile.hasPassword ? "New password" : "Your password"}
                </label>
                <input
                  id="profile-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className={`${inputCls} mt-1.5`}
                />
                <PasswordRuleHints password={newPw} />
                {pwError && <p className="mt-2 text-[12.5px] font-medium text-red">{pwError}</p>}
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={submitPassword}
                    disabled={pwBusy || !newPw || (profile.hasPassword && !currentPw)}
                    className="btn-primary px-3.5 py-2 text-[12.5px] font-semibold disabled:opacity-60"
                  >
                    {profile.hasPassword ? "Save new password" : "Set password"}
                  </button>
                  <button
                    onClick={() => setPwOpen(false)}
                    className="px-2 py-2 text-[12.5px] font-semibold text-muted hover:text-ink"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Two-factor (unchanged) */}
          <div className="flex items-center gap-3 py-3.5">
            <I n="shield" size={16} className="shrink-0 text-muted" />
            <span className={rowLabel}>Two-Factor Authentication</span>
            <span className="flex-1 text-[13.5px] font-semibold text-ink">Email code verification</span>
            <span className="inline-flex rounded-full bg-green-tint px-2.5 py-[3px] text-[11.5px] font-bold text-green">
              On
            </span>
          </div>
        </div>
        <div className="mt-4 flex justify-end border-t border-line/70 pt-4">
          <SignOutButton />
        </div>
      </div>

      {/* Sessions */}
      <div className="card p-6">
        <CardHeader
          icon="monitor"
          title="Signed-in sessions"
          sub="Every device currently signed in as you."
        />
        <div className="mt-3 divide-y divide-line/70">
          {activeSessions.length === 0 && (
            <p className="py-4 text-[13px] text-muted">No active sessions on record.</p>
          )}
          {activeSessions.map((s) => (
            <div key={s.id} className="py-3.5">
              <div className="flex items-center gap-2">
                <I n="monitor" size={15} className="shrink-0 text-muted" />
                <span className="flex-1 text-[13px] font-semibold text-ink">
                  Signed in {fmtDate(s.createdAt)} · {timeAgo(s.createdAt)}
                </span>
                {s.current && (
                  <span className="inline-flex rounded-full bg-green-tint px-2 py-[2px] text-[10.5px] font-bold text-green">
                    This device
                  </span>
                )}
              </div>
              <p className="mt-1.5 pl-[23px] text-[12px] leading-relaxed break-words text-muted">
                {s.userAgent ?? "Unknown device"}
                {s.ipAddress ? ` · IP ${s.ipAddress}` : ""} · Expires {fmtDate(s.expiresAt)}
              </p>
              {!s.current && (
                <button
                  disabled={busy}
                  onClick={() => save(() => revokeSessionAction(s.id))}
                  className="mt-2 ml-[23px] rounded-[8px] bg-[#F7ECEA] px-3 py-1.5 text-[12px] font-bold text-red disabled:opacity-60"
                >
                  Revoke session
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-line/70 pt-4">
          <p className="text-[12.5px] text-muted">
            {otherSessions.length === 0
              ? "No other devices are signed in."
              : `${otherSessions.length} other device${otherSessions.length === 1 ? "" : "s"} signed in.`}
          </p>
          <button
            disabled={busy || otherSessions.length === 0}
            onClick={() => save(() => signOutOtherSessionsAction())}
            className="btn-outline px-3.5 py-2 text-[12.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
          >
            Sign out all other sessions
          </button>
        </div>
      </div>

      {/* Danger zone */}
      <div className="card border-[#D8B4AE] p-6">
        <CardHeader
          icon="alert"
          title="Delete account"
          sub="This is permanent — read what happens before you go ahead."
        />
        <p className="mt-3 max-w-[640px] text-[13px] leading-relaxed text-ink2">
          Deleting your account removes you, your sign-ins and your memberships for good. A workspace
          that only you belong to is deleted with all of its data. In workspaces you share with other
          people, their data stays — you just lose access. This can't be undone.
        </p>
        {!deleteOpen ? (
          <button
            onClick={() => setDeleteOpen(true)}
            className="mt-4 rounded-[10px] bg-[#9E2B25] px-4 py-2.5 text-[13px] font-bold text-white transition-colors hover:bg-[#86231F]"
          >
            Delete my account
          </button>
        ) : (
          <div className="mt-4 max-w-[430px]">
            <label className="block text-[12.5px] font-semibold text-ink2" htmlFor="profile-delete-confirm">
              Type your email address ({userEmail}) to confirm
            </label>
            <input
              id="profile-delete-confirm"
              type="email"
              autoComplete="off"
              value={deleteTyped}
              onChange={(e) => setDeleteTyped(e.target.value)}
              placeholder={userEmail}
              className={`${inputCls} mt-1.5`}
            />
            {deleteError && <p className="mt-2 text-[12.5px] font-medium text-red">{deleteError}</p>}
            <div className="mt-3 flex gap-2">
              <button
                onClick={doDelete}
                disabled={!deleteArmed || deleting}
                className="rounded-[10px] bg-[#9E2B25] px-4 py-2.5 text-[13px] font-bold text-white transition-colors hover:bg-[#86231F] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {deleting ? "Deleting…" : "Yes, delete my account"}
              </button>
              <button
                onClick={() => {
                  setDeleteOpen(false);
                  setDeleteTyped("");
                  setDeleteError(null);
                }}
                className="px-2 py-2 text-[12.5px] font-semibold text-muted hover:text-ink"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------- Workspace + Team ----------------

function WorkspaceSection({
  data,
  wsName,
  setWsName,
  companyName,
  setCompanyName,
  location,
  setLocation,
  website,
  setWebsite,
  industry,
  setIndustry,
  companySize,
  setCompanySize,
  currency,
  setCurrency,
  canSettings,
  canTeam,
  selfRole,
  busy,
  save,
  copyText,
  copied,
  inviteLink,
}: {
  data: SettingsData;
  wsName: string;
  setWsName: (v: string) => void;
  companyName: string;
  setCompanyName: (v: string) => void;
  location: string;
  setLocation: (v: string) => void;
  website: string;
  setWebsite: (v: string) => void;
  industry: string;
  setIndustry: (v: string) => void;
  companySize: string;
  setCompanySize: (v: string) => void;
  currency: string;
  setCurrency: (v: string) => void;
  canSettings: boolean;
  canTeam: boolean;
  selfRole: RoleKey;
  busy: boolean;
  save: SaveFn;
  copyText: (key: string, text: string) => void;
  copied: string | null;
  inviteLink: (token: string) => string;
}) {
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<RoleKey>("rep");
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [transfer, setTransfer] = useState<{ membershipId: string; name: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTyped, setDeleteTyped] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const members = data.members;
  const stack = members.slice(0, 4);
  const isOwner = selfRole === "owner";
  const logo = data.workspace.settings.logo;

  // ---- logo (same client-resize pattern as the profile photo) ----
  const logoRef = useRef<HTMLInputElement>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const onLogoFile = (f: File | undefined) => {
    setLogoError(null);
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) {
      setLogoError("Pick a JPG, PNG or WebP image.");
      return;
    }
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const max = 256;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setLogoError("Couldn't read that image — try another one.");
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      save(() => saveWorkspaceLogoAction(canvas.toDataURL("image/jpeg", 0.85)));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setLogoError("Couldn't read that image — try another one.");
    };
    img.src = url;
  };

  // Company details save as one bundle (any field's blur commits all five).
  const detailsDirty =
    companyName !== data.workspace.settings.companyName ||
    location !== data.workspace.settings.location ||
    website !== data.workspace.settings.website ||
    industry !== data.workspace.settings.industry ||
    companySize !== data.workspace.settings.companySize;
  const saveDetails = () => {
    if (detailsDirty) {
      save(() => saveCompanyDetailsAction({ companyName, location, website, industry, companySize }));
    }
  };

  const doLeaveWorkspace = async () => {
    setLeaveError(null);
    setLeaveBusy(true);
    const r = await leaveWorkspaceAction();
    if (!r.ok) {
      setLeaveBusy(false);
      setLeaveError(r.error ?? "Something went wrong");
      return;
    }
    // Full navigation: the shell re-resolves the user's workspace — the next
    // one they belong to, or the create-workspace screen when none is left.
    window.location.assign("/dashboard");
  };

  const doDeleteWorkspace = async () => {
    setDeleteError(null);
    setDeleteBusy(true);
    const r = await deleteWorkspaceAction(deleteTyped);
    if (!r.ok) {
      setDeleteBusy(false);
      setDeleteError(r.error ?? "Something went wrong");
      return;
    }
    // Full navigation: the shell re-resolves the user's workspace — the next
    // one they belong to, or the create-workspace screen when none is left.
    window.location.assign("/dashboard");
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="card p-6">
        <CardHeader
          icon="building2"
          title="Workspace"
          sub="Manage your organization and team."
          right={
            <a
              href="#team"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById("settings-team")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className="btn-outline flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-semibold"
            >
              Manage Workspace <I n="arrowR" size={13} />
            </a>
          }
        />
        <div className="mt-5 flex items-start gap-8">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logo}
                alt={`${wsName} logo`}
                className="h-[64px] w-[64px] shrink-0 rounded-[16px] object-cover"
              />
            ) : (
              <span className="flex h-[64px] w-[64px] shrink-0 items-center justify-center rounded-[16px] bg-violet text-[24px] font-extrabold text-white">
                {initials(wsName || "W")}
              </span>
            )}
            <div className="min-w-0">
              {canSettings ? (
                <input
                  aria-label="Workspace name"
                  value={wsName}
                  onChange={(e) => setWsName(e.target.value)}
                  onBlur={() => {
                    if (wsName.trim() && wsName.trim() !== data.workspace.name) {
                      save(() => saveWorkspaceNameAction(wsName));
                    }
                  }}
                  className="w-full max-w-[300px] rounded-[10px] border border-line bg-white px-3 py-2 text-[17px] font-bold text-ink outline-none focus:border-violet"
                />
              ) : (
                <div className="text-[17px] font-bold text-ink">{wsName}</div>
              )}
              <div className="mt-1.5 flex items-center gap-2">
                <span className="inline-flex rounded-full bg-violet-tint px-2.5 py-[3px] text-[11.5px] font-bold text-violet">
                  Beta Plan
                </span>
                <span className="text-[12px] text-muted">Free while in beta</span>
              </div>
              {canSettings && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    ref={logoRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    aria-label="Upload a workspace logo"
                    onChange={(e) => {
                      onLogoFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  <button
                    onClick={() => logoRef.current?.click()}
                    className="btn-outline flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold"
                  >
                    <I n="upload" size={13} />
                    {logo ? "Change logo" : "Upload logo"}
                  </button>
                  {logo && (
                    <button
                      onClick={() => save(() => removeWorkspaceLogoAction())}
                      className="text-[12px] font-semibold text-red hover:underline"
                    >
                      Remove logo
                    </button>
                  )}
                  {logoError && <span className="text-[12px] font-medium text-red">{logoError}</span>}
                </div>
              )}
            </div>
          </div>
          <div className="shrink-0">
            <div className="text-[12.5px] font-bold text-ink">Team Members</div>
            <div className="mt-2 flex items-center">
              {stack.map((m, i) => (
                <span key={m.membershipId} style={{ marginLeft: i === 0 ? 0 : -8 }}>
                  <MiniAvatar name={m.name} size={30} />
                </span>
              ))}
              {members.length > 4 && (
                <span className="ml-1.5 text-[12px] font-bold text-muted">+{members.length - 4}</span>
              )}
              {data.invites.length > 0 && (
                <span className="ml-2 rounded-full bg-amber-tint px-2 py-[2px] text-[11px] font-bold text-amber">
                  {data.invites.length} pending
                </span>
              )}
            </div>
            {canTeam && (
              <button
                onClick={() =>
                  document.getElementById("settings-team")?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
                className="mt-2.5 flex items-center gap-1 text-[12.5px] font-semibold text-violet hover:underline"
              >
                Invite Member <I n="arrowR" size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-x-8 gap-y-4 border-t border-line/70 pt-5">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-muted" htmlFor="company-name">
              <I n="building" size={13} /> Company name
            </label>
            <input
              id="company-name"
              value={companyName}
              disabled={!canSettings}
              onChange={(e) => setCompanyName(e.target.value)}
              onBlur={saveDetails}
              placeholder="e.g. Acme Corporation"
              className={inputCls}
            />
          </div>
          <div>
            <span className="mb-1.5 block text-[12px] font-semibold text-muted">Workspace ID</span>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-[10px] bg-canvas px-3.5 py-2.5 text-[12.5px] text-ink2">
                {data.workspace.id}
              </code>
              <button
                onClick={() => copyText("wsid", data.workspace.id)}
                className="btn-outline flex shrink-0 items-center gap-1.5 px-3 py-2 text-[12px] font-semibold"
              >
                <I n="copy" size={13} />
                {copied === "wsid" ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-muted" htmlFor="company-location">
              <I n="info" size={13} /> Location
            </label>
            <input
              id="company-location"
              value={location}
              disabled={!canSettings}
              onChange={(e) => setLocation(e.target.value)}
              onBlur={saveDetails}
              placeholder="e.g. New York, USA"
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-muted" htmlFor="company-website">
              <I n="external" size={13} /> Website
            </label>
            <input
              id="company-website"
              value={website}
              disabled={!canSettings}
              onChange={(e) => setWebsite(e.target.value)}
              onBlur={saveDetails}
              placeholder="e.g. acme.com"
              className={inputCls}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[12px] font-semibold text-muted" htmlFor="company-industry">
              Industry
            </label>
            <span className="relative block">
              <select
                id="company-industry"
                aria-label="Industry"
                value={industry}
                disabled={!canSettings}
                onChange={(e) => {
                  const v = e.target.value;
                  setIndustry(v);
                  save(() => saveCompanyDetailsAction({ companyName, location, website, industry: v, companySize }));
                }}
                className={selectCls + " w-full"}
              >
                <option value="">Not set</option>
                {INDUSTRIES.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
              <I n="chevD" size={13} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
            </span>
          </div>
          <div>
            <label className="mb-1.5 block text-[12px] font-semibold text-muted" htmlFor="company-size">
              Company size
            </label>
            <span className="relative block">
              <select
                id="company-size"
                aria-label="Company size"
                value={companySize}
                disabled={!canSettings}
                onChange={(e) => {
                  const v = e.target.value;
                  setCompanySize(v);
                  save(() => saveCompanyDetailsAction({ companyName, location, website, industry, companySize: v }));
                }}
                className={selectCls + " w-full"}
              >
                <option value="">Not set</option>
                {COMPANY_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s} people
                  </option>
                ))}
              </select>
              <I n="chevD" size={13} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
            </span>
          </div>
          <div>
            <label className="mb-1.5 block text-[12px] font-semibold text-muted" htmlFor="display-currency">
              Display currency
            </label>
            <span className="relative block">
              <select
                id="display-currency"
                aria-label="Display currency"
                value={currency}
                disabled={!canSettings}
                onChange={(e) => {
                  const v = e.target.value;
                  setCurrency(v);
                  save(() => saveCurrencyAction(v));
                }}
                className={selectCls + " w-full"}
              >
                {CURRENCY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
              <I n="chevD" size={13} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
            </span>
            <p className="mt-1.5 text-[11.5px] leading-snug text-faint">
              Changes the currency symbol on Dashboard, Pipeline and Deals. Amounts stay the same — nothing is converted.
            </p>
          </div>
        </div>
        {!canSettings && (
          <p className="mt-3 text-[12px] text-faint">Only the Owner or an Admin can edit workspace details.</p>
        )}
        {canSettings && (
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line/70 pt-4">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-bold text-ink">Export workspace data</div>
              <p className="mt-0.5 text-[12px] leading-snug text-muted">
                One JSON file with everything in this workspace — deals, contacts, proposals, members and history. Connection passwords and tokens are never included.
              </p>
            </div>
            <a
              href="/api/settings/export"
              download
              className="btn-outline flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-semibold"
            >
              <I n="download" size={13} /> Export workspace data
            </a>
          </div>
        )}
      </div>

      {/* Team members */}
      <div className="card p-6" id="settings-team">
        <CardHeader
          icon="users"
          title="Team Members"
          sub={`${members.length} member${members.length === 1 ? "" : "s"}${data.invites.length ? ` · ${data.invites.length} invite${data.invites.length === 1 ? "" : "s"} pending (seat${data.invites.length === 1 ? "" : "s"} reserved)` : ""}`}
        />
        {canTeam ? (
          <form
            className="mt-4 flex flex-wrap items-end gap-2.5 rounded-[12px] bg-canvas px-4 py-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!inviteEmail.trim()) return;
              save(() => inviteMemberAction(inviteEmail, inviteRole), () => setInviteEmail(""));
            }}
          >
            <label className="min-w-[220px] flex-1">
              <span className="mb-1.5 block text-[12px] font-semibold text-muted">Invite by email</span>
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@company.com"
                className={inputCls}
              />
            </label>
            <label>
              <span className="mb-1.5 block text-[12px] font-semibold text-muted">Role</span>
              <span className="relative block">
                <select
                  aria-label="Invite role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as RoleKey)}
                  className={selectCls}
                >
                  {ROLE_KEYS.filter((r) => r !== "owner").map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <I n="chevD" size={13} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
              </span>
            </label>
            <button type="submit" disabled={busy} className="btn-violet flex items-center gap-1.5 px-4 py-2.5 text-[13px] disabled:opacity-60">
              <I n="send" size={14} /> Invite Member
            </button>
          </form>
        ) : (
          <p className="mt-3 rounded-[10px] bg-canvas px-3.5 py-2.5 text-[12.5px] font-medium text-ink2">
            Only the Owner or an Admin can invite members and change roles.
          </p>
        )}

        {transfer && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-[10px] bg-amber-tint px-4 py-3">
            <span className="flex-1 text-[13px] font-medium text-ink">
              Make <strong>{transfer.name}</strong> the workspace Owner? You will become an Admin.
            </span>
            <button
              disabled={busy}
              onClick={() =>
                save(() => changeMemberRoleAction(transfer.membershipId, "owner"), () => setTransfer(null))
              }
              className="rounded-[8px] bg-amber-bright px-3.5 py-1.5 text-[12.5px] font-bold text-white disabled:opacity-60"
            >
              Transfer ownership
            </button>
            <button onClick={() => setTransfer(null)} className="text-[12.5px] font-semibold text-ink2 hover:underline">
              Cancel
            </button>
          </div>
        )}

        <div className="mt-2 divide-y divide-line/60">
          {members.map((m) => {
            const isOwnerRow = m.role === "owner";
            const selectDisabled = !canTeam || isOwnerRow || busy;
            return (
              <div key={m.membershipId} className="flex flex-wrap items-center gap-3 py-3">
                <MiniAvatar name={m.name} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold text-ink">
                    {m.name}
                    {m.isSelf && <span className="ml-1.5 text-[11.5px] font-bold text-faint">(you)</span>}
                  </div>
                  <div className="text-[12px] text-muted">
                    {m.email} · Joined {fmtDate(m.joinedAt)} ·{" "}
                    {m.lastActiveAt ? `Last active ${timeAgo(m.lastActiveAt)}` : "No sign-in recorded"}
                  </div>
                </div>
                <span className="relative shrink-0">
                  <select
                    aria-label={`Role for ${m.email}`}
                    value={m.role}
                    disabled={selectDisabled}
                    title={isOwnerRow ? "The Owner's role changes only through an ownership transfer" : undefined}
                    onChange={(e) => {
                      const v = e.target.value as RoleKey;
                      if (v === "owner") {
                        setTransfer({ membershipId: m.membershipId, name: m.name });
                        return;
                      }
                      save(() => changeMemberRoleAction(m.membershipId, v));
                    }}
                    className={selectCls}
                  >
                    {ROLE_KEYS.filter((r) => r !== "owner" || selfRole === "owner" || isOwnerRow).map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                  <I n="chevD" size={13} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
                </span>
                {canTeam && !isOwnerRow &&
                  (removingId === m.membershipId ? (
                    <span className="flex shrink-0 items-center gap-2">
                      <button
                        disabled={busy}
                        onClick={() => save(() => removeMemberAction(m.membershipId), () => setRemovingId(null))}
                        className="rounded-[8px] bg-[#F7ECEA] px-3 py-1.5 text-[12.5px] font-bold text-red disabled:opacity-60"
                      >
                        Confirm remove
                      </button>
                      <button onClick={() => setRemovingId(null)} className="text-[12.5px] font-semibold text-ink2 hover:underline">
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      onClick={() => setRemovingId(m.membershipId)}
                      className="shrink-0 text-[12.5px] font-semibold text-red hover:underline"
                    >
                      Remove
                    </button>
                  ))}
              </div>
            );
          })}

          {data.invites.map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-tint text-amber">
                <I n="mail" size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
                  {inv.email}
                  <span className="inline-flex rounded-full bg-amber-tint px-2 py-[2px] text-[10.5px] font-bold text-amber">
                    Pending
                  </span>
                </div>
                <div className="text-[12px] text-muted">
                  Invited as {ROLE_LABELS[inv.role]} · Expires {fmtDate(inv.expiresAt)}
                </div>
              </div>
              {canTeam && (
                <span className="flex shrink-0 items-center gap-2">
                  <button
                    onClick={() => copyText(`inv-${inv.id}`, inviteLink(inv.token))}
                    className="btn-outline flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold"
                  >
                    <I n="copy" size={12} />
                    {copied === `inv-${inv.id}` ? "Link copied" : "Copy invite link"}
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => save(() => resendInviteAction(inv.id))}
                    className="text-[12.5px] font-semibold text-violet hover:underline disabled:opacity-60"
                  >
                    Resend
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => save(() => revokeInviteAction(inv.id))}
                    className="text-[12.5px] font-semibold text-red hover:underline disabled:opacity-60"
                  >
                    Revoke
                  </button>
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Roles & permissions matrix */}
      <div className="card p-6">
        <CardHeader
          icon="shield"
          title="Roles & Permissions"
          sub="What each role can do in this workspace. Enforced by the server on every action — not just hidden buttons."
        />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-line text-muted">
                <th className="py-2 pr-3 font-semibold">Capability</th>
                {ROLE_KEYS.map((r) => (
                  <th key={r} className="px-2 py-2 font-semibold whitespace-nowrap">
                    {ROLE_LABELS[r]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSION_MATRIX_ROWS.map((row) => (
                <tr key={row.label} className="border-b border-line/60 last:border-0">
                  <td className="py-2.5 pr-3 font-medium text-ink2">{row.label}</td>
                  {ROLE_KEYS.map((r) => (
                    <td
                      key={r}
                      className={`px-2 py-2.5 whitespace-nowrap ${
                        row.access[r] === "✓"
                          ? "font-bold text-green"
                          : row.access[r] === "—"
                            ? "text-faint"
                            : "font-semibold text-ink2"
                      }`}
                    >
                      {row.access[r]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Your membership: leave (non-owners) */}
      <div className="card p-6">
        <CardHeader
          icon="user"
          title="Your membership"
          sub={
            isOwner
              ? "You're the Owner of this workspace."
              : "Leave this workspace whenever you like — your past work stays with the team."
          }
        />
        {isOwner ? (
          <p className="mt-3 rounded-[10px] bg-canvas px-3.5 py-2.5 text-[12.5px] font-medium text-ink2">
            The Owner can't leave while they own the workspace — transfer ownership to another member
            first (Team Members above), then the leave option appears here.
          </p>
        ) : leaving ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-[10px] bg-[#F7ECEA] px-4 py-3">
            <span className="flex-1 text-[13px] font-medium text-ink">
              Leave <strong>{data.workspace.name}</strong>? You'll lose access right away. Your past
              work and activity stay with the workspace.
            </span>
            <button
              disabled={leaveBusy}
              onClick={doLeaveWorkspace}
              className="rounded-[8px] bg-[#9E2B25] px-3.5 py-1.5 text-[12.5px] font-bold text-white disabled:opacity-60"
            >
              {leaveBusy ? "Leaving…" : "Yes, leave"}
            </button>
            <button onClick={() => setLeaving(false)} className="text-[12.5px] font-semibold text-ink2 hover:underline">
              Cancel
            </button>
            {leaveError && <span className="w-full text-[12.5px] font-medium text-red">{leaveError}</span>}
          </div>
        ) : (
          <div className="mt-3">
            <button
              onClick={() => setLeaving(true)}
              className="btn-outline px-3.5 py-2 text-[12.5px] font-semibold text-red"
            >
              Leave workspace
            </button>
          </div>
        )}
      </div>

      {/* Danger zone: delete workspace (Owner only) */}
      {isOwner && (
        <div className="rounded-[14px] border border-[#D8B4AE] bg-[#F7ECEA]/40 p-6">
          <CardHeader
            icon="alert"
            title="Delete workspace"
            sub="This is permanent — read what happens before you go ahead."
          />
          <p className="mt-3 text-[13px] leading-relaxed text-ink2">
            Deleting <strong>{data.workspace.name}</strong> permanently removes the workspace and{" "}
            <strong>all of its data</strong> — deals, contacts, proposals, connections, history and
            every member's access. There is no undo. If you belong to another workspace you'll land
            in it; otherwise you'll be asked to create a new one.
          </p>
          {!deleteOpen ? (
            <button
              onClick={() => setDeleteOpen(true)}
              className="mt-4 rounded-[8px] bg-[#9E2B25] px-4 py-2 text-[13px] font-bold text-white"
            >
              Delete this workspace
            </button>
          ) : (
            <div className="mt-4">
              <label className="block max-w-[420px]">
                <span className="mb-1.5 block text-[12px] font-semibold text-muted">
                  Type the workspace name ({data.workspace.name}) to confirm
                </span>
                <input
                  value={deleteTyped}
                  onChange={(e) => setDeleteTyped(e.target.value)}
                  placeholder={data.workspace.name}
                  className={inputCls}
                  aria-label="Type the workspace name to confirm deletion"
                />
              </label>
              {deleteError && (
                <p className="mt-2 text-[12.5px] font-medium text-red">{deleteError}</p>
              )}
              <div className="mt-3 flex items-center gap-3">
                <button
                  disabled={deleteBusy || deleteTyped.trim() !== data.workspace.name}
                  onClick={doDeleteWorkspace}
                  className="rounded-[8px] bg-[#9E2B25] px-4 py-2 text-[13px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {deleteBusy ? "Deleting…" : "Yes, delete this workspace"}
                </button>
                <button
                  onClick={() => {
                    setDeleteOpen(false);
                    setDeleteTyped("");
                    setDeleteError(null);
                  }}
                  className="text-[12.5px] font-semibold text-ink2 hover:underline"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------- Security ----------------

function SecuritySection({
  data,
  retention,
  setRetention,
  canSettings,
  busy,
  save,
}: {
  data: SettingsData;
  retention: number;
  setRetention: (v: number) => void;
  canSettings: boolean;
  busy: boolean;
  save: SaveFn;
}) {
  const [panelOpen, setPanelOpen] = useState(false);
  const activeSessions = data.sessions.filter((s) => new Date(s.expiresAt).getTime() > Date.now());
  const otherSessions = activeSessions.filter((s) => !s.current).length;

  // ---- Two-factor (TOTP) enrolment state ----
  const router = useRouter();
  const twoFactorOn = data.profile.twoFactorEnabled;
  const [tfOpen, setTfOpen] = useState(false);
  const [tfPassword, setTfPassword] = useState("");
  const [tfSecret, setTfSecret] = useState<string | null>(null);
  const [tfUri, setTfUri] = useState<string | null>(null);
  const [tfBackupCodes, setTfBackupCodes] = useState<string[]>([]);
  const [tfCode, setTfCode] = useState("");
  const [tfBusy, setTfBusy] = useState(false);
  const [tfError, setTfError] = useState("");
  const [tfDisableOpen, setTfDisableOpen] = useState(false);
  const [tfDisableCode, setTfDisableCode] = useState("");

  const startTfSetup = async () => {
    setTfBusy(true);
    setTfError("");
    const { data: res, error } = await authClient.twoFactor.enable({
      password: tfPassword,
    });
    setTfBusy(false);
    if (error || !res || res.method !== "totp") {
      setTfError(
        data.profile.hasPassword
          ? "That password didn't match — check it and try again."
          : "Could not start setup — try again.",
      );
      return;
    }
    const m = res.totpURI.match(/secret=([A-Z2-7]+)/i);
    setTfSecret(m ? m[1] : null);
    setTfUri(res.totpURI);
    setTfBackupCodes(res.backupCodes ?? []);
  };

  const confirmTfSetup = async () => {
    setTfBusy(true);
    setTfError("");
    const { error } = await authClient.twoFactor.verifyTotp({ code: tfCode.trim() });
    setTfBusy(false);
    if (error) {
      setTfError("That code doesn't match — check it and try again.");
      return;
    }
    setTfOpen(false);
    setTfSecret(null);
    setTfUri(null);
    setTfBackupCodes([]);
    setTfCode("");
    router.refresh();
  };

  // ---- Idle auto sign-out ----
  const [idle, setIdle] = useState<string>(
    data.profile.idleTimeoutMinutes == null ? "never" : String(data.profile.idleTimeoutMinutes),
  );

  return (
    <div className="card p-6">
      <CardHeader icon="shield" title="Security" sub="Keep your workspace secure." />
      <div className="mt-3 divide-y divide-line/70">
        <div className="py-3.5">
          <div className="flex items-center gap-3">
            <I n="lock" size={16} className="shrink-0 text-muted" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium text-ink2">Two-Factor Authentication</span>
              <span className="mt-0.5 block text-[12px] text-muted">
                A 6-digit code from an authenticator app, asked after your password or sign-in code
              </span>
            </span>
            <span
              className={`inline-flex shrink-0 rounded-full px-2 py-[2px] text-[10.5px] font-bold ${
                twoFactorOn ? "bg-green-tint text-green" : "bg-canvas text-muted"
              }`}
            >
              {twoFactorOn ? "On" : "Off"}
            </span>
            {twoFactorOn ? (
              <button
                onClick={() => {
                  setTfDisableOpen((v) => !v);
                  setTfError("");
                }}
                className="shrink-0 text-[12.5px] font-semibold text-violet hover:underline"
              >
                Turn off
              </button>
            ) : (
              <button
                onClick={() => {
                  setTfOpen((v) => !v);
                  setTfError("");
                }}
                className="shrink-0 text-[12.5px] font-semibold text-violet hover:underline"
              >
                Turn on
              </button>
            )}
          </div>

          {!twoFactorOn && tfOpen && (
            <div className="mt-3 ml-7 rounded-[12px] bg-canvas px-4 py-3.5">
              {!tfSecret ? (
                <>
                  <p className="text-[12.5px] leading-relaxed text-ink2">
                    You'll add Vouchso to an authenticator app (Google Authenticator, Authy, 1Password…)
                    with a setup key, then confirm with a code from the app.
                  </p>
                  {data.profile.hasPassword && (
                    <input
                      type="password"
                      value={tfPassword}
                      onChange={(e) => setTfPassword(e.target.value)}
                      placeholder="Your password"
                      autoComplete="current-password"
                      className={`${inputCls} mt-3`}
                    />
                  )}
                  {tfError && <p className="mt-2 text-[12.5px] font-medium text-red">{tfError}</p>}
                  <button
                    disabled={tfBusy || (data.profile.hasPassword && !tfPassword)}
                    onClick={startTfSetup}
                    className="btn-violet mt-3 px-4 py-2 text-[12.5px] disabled:opacity-60"
                  >
                    {tfBusy ? "Starting…" : "Set up authenticator"}
                  </button>
                </>
              ) : (
                <>
                  <p className="text-[12.5px] leading-relaxed text-ink2">
                    In your authenticator app, choose "Enter a setup key" and paste this key:
                  </p>
                  <p className="mt-2 rounded-[8px] bg-white px-3 py-2 font-mono text-[13px] font-bold tracking-wider break-all text-ink select-all">
                    {tfSecret}
                  </p>
                  {tfUri && (
                    <p className="mt-1.5 font-mono text-[11px] break-all text-muted select-all">{tfUri}</p>
                  )}
                  {tfBackupCodes.length > 0 && (
                    <div className="mt-3">
                      <p className="text-[12.5px] leading-relaxed font-semibold text-ink2">
                        Save these backup codes somewhere safe
                      </p>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                        Each one signs you in once if you lose your authenticator. They won't be shown again.
                      </p>
                      <p className="mt-2 rounded-[8px] bg-white px-3 py-2 font-mono text-[12.5px] leading-relaxed text-ink select-all">
                        {tfBackupCodes.join("   ")}
                      </p>
                    </div>
                  )}
                  <label className="mt-3 block text-[12.5px] font-semibold text-ink2" htmlFor="tf-confirm-code">
                    Enter the 6-digit code from the app to confirm
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      id="tf-confirm-code"
                      inputMode="numeric"
                      value={tfCode}
                      onChange={(e) => setTfCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="123456"
                      className="w-[140px] rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-center text-[14px] font-bold tracking-[0.25em] text-ink outline-none focus:border-violet"
                    />
                    <button
                      disabled={tfBusy || tfCode.length !== 6}
                      onClick={confirmTfSetup}
                      className="btn-violet px-4 py-2.5 text-[12.5px] disabled:opacity-60"
                    >
                      {tfBusy ? "Checking…" : "Confirm & turn on"}
                    </button>
                  </div>
                  {tfError && <p className="mt-2 text-[12.5px] font-medium text-red">{tfError}</p>}
                </>
              )}
            </div>
          )}

          {twoFactorOn && tfDisableOpen && (
            <div className="mt-3 ml-7 rounded-[12px] bg-canvas px-4 py-3.5">
              <p className="text-[12.5px] leading-relaxed text-ink2">
                Enter a current code from your authenticator app to turn two-factor off.
              </p>
              <div className="mt-2 flex items-center gap-2">
                <input
                  inputMode="numeric"
                  value={tfDisableCode}
                  onChange={(e) => setTfDisableCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="123456"
                  aria-label="Authenticator code to turn off two-factor"
                  className="w-[140px] rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-center text-[14px] font-bold tracking-[0.25em] text-ink outline-none focus:border-violet"
                />
                <button
                  disabled={busy || tfDisableCode.length !== 6}
                  onClick={() =>
                    save(
                      () => disableTwoFactorAction(tfDisableCode),
                      () => {
                        setTfDisableOpen(false);
                        setTfDisableCode("");
                      },
                    )
                  }
                  className="rounded-[10px] bg-[#F7ECEA] px-4 py-2.5 text-[12.5px] font-bold text-red disabled:opacity-60"
                >
                  Turn off two-factor
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="flex items-center gap-3 py-3.5">
          <I n="lock" size={16} className="shrink-0 text-muted" />
          <span className="flex-1 text-[13.5px] font-medium text-ink2">Connected Accounts</span>
          <span className="text-[13px] text-muted">
            {data.connectionCount} app{data.connectionCount === 1 ? "" : "s"} connected
          </span>
          <a href="/connections" className="flex items-center gap-1 text-[12.5px] font-semibold text-violet hover:underline">
            Manage <I n="arrowR" size={13} />
          </a>
        </div>
        <div className="flex items-center gap-3 py-3.5">
          <I n="shield" size={16} className="shrink-0 text-muted" />
          <span className="flex-1 text-[13.5px] font-medium text-ink2">Access Logs</span>
          <span className="text-[13px] text-muted">View sign-in history</span>
          <button
            onClick={() => setPanelOpen(true)}
            className="flex items-center gap-1 text-[12.5px] font-semibold text-violet hover:underline"
          >
            View <I n="arrowR" size={13} />
          </button>
        </div>
        <div className="flex items-center gap-3 py-3.5">
          <I n="monitor" size={16} className="shrink-0 text-muted" />
          <span className="flex-1 text-[13.5px] font-medium text-ink2">Active Sessions</span>
          <span className="text-[13px] text-muted">
            {activeSessions.length} active session{activeSessions.length === 1 ? "" : "s"}
          </span>
          <button
            onClick={() => setPanelOpen(true)}
            className="flex items-center gap-1 text-[12.5px] font-semibold text-violet hover:underline"
          >
            Manage <I n="arrowR" size={13} />
          </button>
        </div>
        <div className="flex items-center gap-3 py-3.5">
          <I n="bell" size={16} className="shrink-0 text-muted" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-medium text-ink2">New-Device Sign-In Alerts</span>
            <span className="mt-0.5 block text-[12px] text-muted">
              We email you when a sign-in comes from a device we haven't seen before
            </span>
          </span>
          <span className="inline-flex shrink-0 rounded-full bg-green-tint px-2 py-[2px] text-[10.5px] font-bold text-green">
            On
          </span>
        </div>
        <div className="flex items-center gap-3 py-3.5">
          <I n="monitor" size={16} className="shrink-0 text-muted" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-medium text-ink2">Sign Out Everywhere</span>
            <span className="mt-0.5 block text-[12px] text-muted">
              {otherSessions > 0
                ? `Signs out your ${otherSessions} other active session${otherSessions === 1 ? "" : "s"} — this device stays signed in`
                : "No other active sessions — this is your only device"}
            </span>
          </span>
          <button
            disabled={busy || otherSessions === 0}
            onClick={() => save(() => signOutOtherSessionsAction())}
            className="shrink-0 rounded-[8px] bg-[#F7ECEA] px-3 py-1.5 text-[12px] font-bold text-red disabled:opacity-50"
          >
            Sign out all other devices
          </button>
        </div>
        <div className="flex items-center gap-3 py-3.5">
          <I n="clock" size={16} className="shrink-0 text-muted" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-medium text-ink2">Idle Auto Sign-Out</span>
            <span className="mt-0.5 block text-[12px] text-muted">
              Sign me out after this long with no activity
            </span>
          </span>
          <span className="relative shrink-0">
            <select
              aria-label="Idle auto sign-out"
              value={idle}
              disabled={busy}
              onChange={(e) => {
                const v = e.target.value;
                setIdle(v);
                save(() => saveIdleTimeoutAction(v === "never" ? null : Number(v)));
              }}
              className={selectCls}
            >
              <option value="never">Never</option>
              <option value="30">30 minutes</option>
              <option value="120">2 hours</option>
              <option value="480">8 hours</option>
              <option value="1440">24 hours</option>
            </select>
            <I n="chevD" size={13} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
          </span>
        </div>
        <div className="flex items-center gap-3 py-3.5">
          <I n="database" size={16} className="shrink-0 text-muted" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-medium text-ink2">Data Retention</span>
            <span className="mt-0.5 block text-[12px] text-muted">How long activity history is kept</span>
          </span>
          <span className="relative shrink-0">
            <select
              aria-label="Data retention"
              value={retention}
              disabled={!canSettings || busy}
              onChange={(e) => {
                const v = Number(e.target.value);
                setRetention(v);
                save(() => saveDataRetentionAction(v));
              }}
              className={selectCls}
            >
              {[6, 12, 24].map((m) => (
                <option key={m} value={m}>
                  Keep data for {m} months
                </option>
              ))}
            </select>
            <I n="chevD" size={13} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
          </span>
        </div>
      </div>

      {canSettings && (
        <div className="mt-6 border-t border-line/70 pt-5">
          <h3 className="text-[13.5px] font-bold text-ink">Team Two-Factor Status</h3>
          <p className="mt-0.5 text-[12px] text-muted">
            Who on the team has two-factor authentication on. Only the Owner and Admins see this.
          </p>
          <div className="mt-3 divide-y divide-line/60">
            {data.members.map((m) => (
              <div key={m.membershipId} className="flex items-center gap-3 py-2.5">
                <MiniAvatar name={m.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-ink">
                    {m.name}
                    {m.isSelf ? " (you)" : ""}
                  </span>
                  <span className="block truncate text-[12px] text-muted">{m.email}</span>
                </span>
                <span
                  className={`inline-flex shrink-0 rounded-full px-2 py-[2px] text-[10.5px] font-bold ${
                    m.twoFactorEnabled ? "bg-green-tint text-green" : "bg-canvas text-muted"
                  }`}
                >
                  2FA {m.twoFactorEnabled ? "On" : "Off"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {panelOpen && (
        <div className="fixed inset-0 z-40">
          <div className="absolute inset-0 bg-[#16161A]/30" onClick={() => setPanelOpen(false)} />
          <aside className="absolute top-0 right-0 flex h-full w-[420px] max-w-[92vw] flex-col bg-white shadow-[-16px_0_40px_-12px_rgba(22,16,50,0.3)]" data-sessions-panel>
            <div className="flex items-start gap-3 border-b border-line px-5 py-4">
              <div className="min-w-0 flex-1">
                <h3 className="text-[15.5px] font-bold text-ink">Sessions &amp; sign-ins</h3>
                <p className="mt-0.5 text-[12.5px] text-muted">
                  Every device signed in as you. Revoking a session signs that device out.
                </p>
              </div>
              <button onClick={() => setPanelOpen(false)} className="shrink-0 text-faint hover:text-ink" aria-label="Close sessions panel">
                <I n="x" size={16} />
              </button>
            </div>
            <div className="flex-1 divide-y divide-line/60 overflow-y-auto px-5">
              {data.sessions.length === 0 && (
                <p className="py-6 text-[13px] text-muted">No sessions on record.</p>
              )}
              {data.sessions.map((s) => (
                <div key={s.id} className="py-3.5">
                  <div className="flex items-center gap-2">
                    <I n="monitor" size={15} className="shrink-0 text-muted" />
                    <span className="flex-1 text-[13px] font-semibold text-ink">
                      {fmtDate(s.createdAt)}
                    </span>
                    {s.current && (
                      <span className="inline-flex rounded-full bg-green-tint px-2 py-[2px] text-[10.5px] font-bold text-green">
                        This device
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed break-words text-muted">
                    {s.userAgent ?? "Unknown device"}
                    {s.ipAddress ? ` · IP ${s.ipAddress}` : ""} · Expires {fmtDate(s.expiresAt)} (
                    {timeAgo(s.createdAt)} sign-in)
                  </p>
                  {!s.current && (
                    <button
                      disabled={busy}
                      onClick={() => save(() => revokeSessionAction(s.id))}
                      className="mt-2 rounded-[8px] bg-[#F7ECEA] px-3 py-1.5 text-[12px] font-bold text-red disabled:opacity-60"
                    >
                      Revoke session
                    </button>
                  )}
                </div>
              ))}

              <div className="py-4">
                <h4 className="text-[13px] font-bold text-ink">Access log</h4>
                <p className="mt-0.5 text-[12px] text-muted">
                  Your recent completed sign-ins. A sign-in from a device we haven't seen before is
                  flagged, and an alert email is dispatched to you.
                </p>
                {data.accessLogs.length === 0 && (
                  <p className="py-4 text-[13px] text-muted">No sign-ins recorded yet.</p>
                )}
                <div className="divide-y divide-line/60">
                  {data.accessLogs.map((l) => (
                    <div key={l.id} className="py-3">
                      <div className="flex items-center gap-2">
                        <I n="shield" size={14} className="shrink-0 text-muted" />
                        <span className="flex-1 text-[12.5px] font-semibold text-ink">
                          {fmtDate(l.createdAt)}
                        </span>
                        {l.isNewDevice && (
                          <span className="inline-flex rounded-full bg-[#FDF0D7] px-2 py-[2px] text-[10.5px] font-bold text-[#B97F10]">
                            New device
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed break-words text-muted">
                        {l.userAgent ?? "Unknown device"}
                        {l.ipAddress ? ` · IP ${l.ipAddress}` : ""}
                        {l.isNewDevice && l.alertDispatched ? " · Alert email dispatched" : ""}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

// ---------------- Billing ----------------

/** Trial end dates render in the app's home timezone (Asia/Dhaka). */
function formatTrialDateClient(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(iso));
}

const PLAN_TIERS: {
  key: "starter" | "team" | "scale" | "enterprise";
  name: string;
  price: string;
  seats: number | null;
}[] = [
  { key: "starter", name: "Starter", price: "$39/mo", seats: 5 },
  { key: "team", name: "Team", price: "$99/mo", seats: 15 },
  { key: "scale", name: "Scale", price: "$199/mo", seats: 50 },
  { key: "enterprise", name: "Enterprise", price: "Custom", seats: null },
];

function BillingOwner({ data, busy, save }: { data: SettingsData; busy: boolean; save: SaveFn }) {
  const [showInvoices, setShowInvoices] = useState(false);
  const [plan, setPlan] = useState<string>(data.workspace.settings.selectedPlan ?? "");
  const [billingEmail, setBillingEmail] = useState(data.workspace.settings.billingEmail);
  const { memberCount, pendingInvites, seatsUsed } = data.billing;
  const pickedTier = PLAN_TIERS.find((t) => t.key === plan);

  return (
    <div className="mt-4">
      <div className="flex gap-8">
        <div className="w-[260px] shrink-0 rounded-[14px] bg-canvas px-5 py-4">
          <div className="text-[12px] font-semibold text-muted">Current Plan</div>
          <div className="mt-1 text-[20px] font-extrabold text-ink">
            {data.workspace.trial.state === "trialing"
              ? "Free Trial"
              : data.workspace.trial.state === "expired"
                ? "Trial Ended"
                : "Beta"}
          </div>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
            Free while in beta — at launch, plans are flat per workspace: Starter $39 · Team $99 ·
            Scale $199 a month. No per-seat charges, ever.
          </p>
          {data.workspace.trial.state === "trialing" && data.workspace.trial.trialEndsAt && (
            <p className="mt-2.5 rounded-[10px] bg-[#FDF0D7] px-3 py-2 text-[12.5px] font-semibold text-[#8A5F00]">
              Free trial — {data.workspace.trial.daysLeft} day
              {data.workspace.trial.daysLeft === 1 ? "" : "s"} left (ends{" "}
              {formatTrialDateClient(data.workspace.trial.trialEndsAt)})
            </p>
          )}
          {data.workspace.trial.state === "expired" && data.workspace.trial.trialEndsAt && (
            <p className="mt-2.5 rounded-[10px] bg-[#F7ECEA] px-3 py-2 text-[12.5px] font-semibold text-red">
              Trial ended {formatTrialDateClient(data.workspace.trial.trialEndsAt)} — this
              workspace is view-only until a plan is picked.
            </p>
          )}
          <button
            disabled
            title="Available at launch"
            className="btn-violet mt-4 w-full px-4 py-2.5 text-[13px] disabled:cursor-not-allowed disabled:opacity-60"
          >
            Upgrade Plan — at launch
          </button>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-bold text-ink">Usage This Month</div>
          <div className="mt-3 flex flex-col gap-3.5">
            <div className="flex items-baseline justify-between border-b border-line/60 pb-3">
              <span className="text-[13px] font-medium text-ink2">Sync Operations</span>
              <span className="text-[16px] font-extrabold text-ink">{data.billing.syncOps}</span>
            </div>
            <div className="flex items-baseline justify-between border-b border-line/60 pb-3">
              <span className="text-[13px] font-medium text-ink2">AI Analyses</span>
              <span className="text-[16px] font-extrabold text-ink">{data.billing.analysesCount}</span>
            </div>
          </div>
          <button
            onClick={() => setShowInvoices((v) => !v)}
            className="mt-4 flex items-center gap-1 text-[12.5px] font-semibold text-violet hover:underline"
          >
            View Invoices <I n="arrowR" size={13} />
          </button>
          {showInvoices && (
            <p className="mt-2.5 rounded-[10px] bg-canvas px-3.5 py-2.5 text-[12.5px] font-medium text-ink2">
              No invoices yet — billing starts at launch.
            </p>
          )}
        </div>
      </div>

      <div className="mt-7 border-t border-line/70 pt-5">
        <h3 className="text-[13.5px] font-bold text-ink">Plan &amp; Seats</h3>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
          <span className="font-semibold text-ink2">
            {seatsUsed} seat{seatsUsed === 1 ? "" : "s"} in use
          </span>{" "}
          — {memberCount} member{memberCount === 1 ? "" : "s"} + {pendingInvites} pending invite
          {pendingInvites === 1 ? "" : "s"} (seats are reserved for pending invites).
          {pickedTier?.seats
            ? ` Your pick, ${pickedTier.name}, includes up to ${pickedTier.seats} seats.`
            : ""}
        </p>
        <div className="mt-3.5 grid grid-cols-2 gap-3 max-[900px]:grid-cols-1">
          {PLAN_TIERS.map((t) => {
            const selected = plan === t.key;
            return (
              <button
                key={t.key}
                disabled={busy}
                onClick={() => {
                  setPlan(t.key);
                  save(() => saveSelectedPlanAction(t.key));
                }}
                aria-pressed={selected}
                className={`rounded-[12px] border px-4 py-3.5 text-left transition-colors disabled:opacity-60 ${
                  selected
                    ? "border-violet bg-violet-soft"
                    : "border-line bg-white hover:border-[#DEDCE6]"
                }`}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-[13.5px] font-bold text-ink">{t.name}</span>
                  <span className="text-[13px] font-extrabold text-ink">{t.price}</span>
                </span>
                <span className="mt-1 block text-[12px] text-muted">
                  Flat per workspace{t.seats ? ` · up to ${t.seats} seats` : " · unlimited seats, talk to us"}
                </span>
                {selected && (
                  <span className="mt-1.5 inline-flex rounded-full bg-green-tint px-2 py-[2px] text-[10.5px] font-bold text-green">
                    Your pick for launch
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-muted">
          Picking a plan only saves your choice — billing starts at launch and nothing is charged
          now. Your workspace stays on the free Beta plan until then.
        </p>
      </div>

      <div className="mt-7 border-t border-line/70 pt-5">
        <h3 className="text-[13.5px] font-bold text-ink">Billing Email</h3>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
          Invoices will be sent to this email when billing starts at launch.
        </p>
        <div className="mt-3 flex max-w-[480px] items-center gap-2">
          <input
            type="email"
            value={billingEmail}
            onChange={(e) => setBillingEmail(e.target.value)}
            placeholder="billing@company.com"
            aria-label="Billing email"
            className={inputCls}
          />
          <button
            disabled={busy || billingEmail.trim() === data.workspace.settings.billingEmail}
            onClick={() => save(() => saveBillingEmailAction(billingEmail))}
            className="btn-violet shrink-0 px-4 py-2.5 text-[12.5px] disabled:opacity-60"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
