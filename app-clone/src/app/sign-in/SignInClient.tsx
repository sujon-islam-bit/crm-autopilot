"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "../../lib/auth-client";
import AuthShell, {
  AuthError,
  PasswordField,
  authCodeInputCls,
  authCodeInputInvalidCls,
  authGhostBtnCls,
  authInputCls,
  authInputInvalidCls,
  authLinkCls,
  authPrimaryBtnCls,
} from "../../components/auth/AuthShell";

export default function SignInClient() {
  const router = useRouter();
  const [mode, setMode] = useState<"password" | "otp-email" | "otp-code" | "twofactor">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [tfCode, setTfCode] = useState("");
  const [tfBackup, setTfBackup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const goDashboard = () => {
    router.push("/dashboard");
    router.refresh();
  };

  /** After a first factor succeeds, the server may answer with a two-factor
   *  challenge instead of a session (password sign-in via the plugin,
   *  email-code sign-in via the gate in lib/auth.ts). */
  const handleFirstFactor = (data: unknown) => {
    if (data && typeof data === "object" && "twoFactorRedirect" in data && data.twoFactorRedirect) {
      setTfCode("");
      setTfBackup(false);
      setMode("twofactor");
      return true;
    }
    return false;
  };

  const signInWithPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { data, error } = await authClient.signIn.email({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      setError(
        "That email and password don't match. Check them and try again — or use a sign-in code below.",
      );
      return;
    }
    if (handleFirstFactor(data)) return;
    goDashboard();
  };

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await authClient.emailOtp.sendVerificationOtp({
      email: email.trim(),
      type: "sign-in",
    });
    setBusy(false);
    if (error) {
      setError("Could not send the code — check the email and try again.");
      return;
    }
    setMode("otp-code");
  };

  const verifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { data, error } = await authClient.signIn.emailOtp({ email: email.trim(), otp: code });
    setBusy(false);
    if (error) {
      setError("That code did not match — check it and try again.");
      return;
    }
    if (handleFirstFactor(data)) return;
    goDashboard();
  };

  const verifyTwoFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = tfBackup
      ? await authClient.twoFactor.verifyBackupCode({ code: tfCode.trim() })
      : await authClient.twoFactor.verifyTotp({ code: tfCode.trim() });
    setBusy(false);
    if (error) {
      setError(
        tfBackup
          ? "That backup code doesn't match — check it and try again."
          : "That code doesn't match — check it and try again.",
      );
      return;
    }
    goDashboard();
  };

  const switchMode = (m: typeof mode) => {
    setMode(m);
    setError("");
  };

  return (
    <AuthShell
      title={
        mode === "otp-code" ? "Enter your code" : mode === "twofactor" ? "Two-factor check" : "Welcome back"
      }
      sub={
        mode === "password"
          ? "Sign in with your email and password."
          : mode === "otp-email"
            ? "We'll email you a 6-digit sign-in code."
            : mode === "twofactor"
              ? tfBackup
                ? "Enter one of the backup codes you saved when you turned on two-factor."
                : "Enter the 6-digit code from your authenticator app."
              : `Code sent to ${email}. Enter it below.`
      }
      footer={
        <>
          New to Vouchso?{" "}
          <Link href="/sign-up" className={`${authLinkCls} inline-flex min-h-[44px] items-center px-1`}>
            Create a free account
          </Link>
        </>
      }
    >
      {mode === "password" && (
        <>
          <form onSubmit={signInWithPassword}>
            <label className="mb-1.5 block text-[13px] font-semibold text-hs-ink" htmlFor="si-email">
              Email
            </label>
            <input
              id="si-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              autoComplete="email"
              autoFocus
              aria-invalid={!!error || undefined}
              className={error ? authInputInvalidCls : authInputCls}
            />
            <div className="mt-4 mb-1 flex items-center justify-between">
              <label className="block text-[13px] font-semibold text-hs-ink" htmlFor="si-password">
                Password
              </label>
              <Link
                href="/forgot-password"
                className={`${authLinkCls} inline-flex min-h-[44px] items-center pl-3 text-[12.5px]`}
              >
                Forgot password?
              </Link>
            </div>
            <PasswordField
              id="si-password"
              value={password}
              onChange={setPassword}
              placeholder="Your password"
              autoComplete="current-password"
              invalid={!!error}
            />
            {error && <AuthError>{error}</AuthError>}
            <button disabled={busy} className={`${authPrimaryBtnCls} mt-5`}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3" aria-hidden>
            <span className="h-px flex-1 bg-hs-line" />
            <span className="text-[11.5px] font-semibold tracking-wide text-hs-mute">OR</span>
            <span className="h-px flex-1 bg-hs-line" />
          </div>
          <button type="button" onClick={() => switchMode("otp-email")} className={authGhostBtnCls}>
            Email me a sign-in code
          </button>
          <p className="mt-5 border-t border-hs-line pt-4 text-[12px] leading-relaxed text-hs-mute">
            Demo account: demo@crmautopilot.dev — it has no password, so use the code option
            (the code prints in the server log in this local build).
          </p>
        </>
      )}

      {mode === "otp-email" && (
        <form onSubmit={sendCode}>
          <label className="mb-1.5 block text-[13px] font-semibold text-hs-ink" htmlFor="si-otp-email">
            Email
          </label>
          <input
            id="si-otp-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            autoComplete="email"
            autoFocus
            aria-invalid={!!error || undefined}
            className={error ? authInputInvalidCls : authInputCls}
          />
          {error && <AuthError>{error}</AuthError>}
          <button disabled={busy} className={`${authPrimaryBtnCls} mt-5`}>
            {busy ? "Sending…" : "Send code"}
          </button>
          <button
            type="button"
            onClick={() => switchMode("password")}
            className="mt-2 flex min-h-[44px] w-full items-center justify-center text-center text-[12.5px] font-semibold text-hs-mute transition-colors hover:text-hs-ink"
          >
            Use my password instead
          </button>
        </form>
      )}

      {mode === "otp-code" && (
        <form onSubmit={verifyCode}>
          <input
            inputMode="numeric"
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="6-digit code"
            autoFocus
            aria-invalid={!!error || undefined}
            className={error ? authCodeInputInvalidCls : authCodeInputCls}
          />
          {error && <AuthError>{error}</AuthError>}
          <button disabled={busy || code.length !== 6} className={`${authPrimaryBtnCls} mt-4`}>
            {busy ? "Checking…" : "Sign in"}
          </button>
          <button
            type="button"
            onClick={() => switchMode("otp-email")}
            className="mt-2 flex min-h-[44px] w-full items-center justify-center text-center text-[12.5px] font-semibold text-hs-mute transition-colors hover:text-hs-ink"
          >
            Use a different email
          </button>
        </form>
      )}

      {mode === "twofactor" && (
        <form onSubmit={verifyTwoFactor}>
          <input
            inputMode={tfBackup ? "text" : "numeric"}
            required
            value={tfCode}
            onChange={(e) =>
              setTfCode(tfBackup ? e.target.value : e.target.value.replace(/\D/g, "").slice(0, 6))
            }
            placeholder={tfBackup ? "Backup code" : "6-digit code"}
            autoFocus
            aria-invalid={!!error || undefined}
            className={
              tfBackup
                ? `${error ? authInputInvalidCls : authInputCls} text-center font-mono`
                : error
                  ? authCodeInputInvalidCls
                  : authCodeInputCls
            }
          />
          {error && <AuthError>{error}</AuthError>}
          <button disabled={busy || !tfCode.trim()} className={`${authPrimaryBtnCls} mt-4`}>
            {busy ? "Checking…" : "Verify & sign in"}
          </button>
          <button
            type="button"
            onClick={() => {
              setTfBackup((v) => !v);
              setTfCode("");
              setError("");
            }}
            className="mt-2 flex min-h-[44px] w-full items-center justify-center text-center text-[12.5px] font-semibold text-hs-mute transition-colors hover:text-hs-ink"
          >
            {tfBackup ? "Use my authenticator app instead" : "Use a backup code instead"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
