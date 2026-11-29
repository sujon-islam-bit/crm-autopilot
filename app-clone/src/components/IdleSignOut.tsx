"use client";

import { useEffect, useRef } from "react";
import { authClient } from "../lib/auth-client";

const STORAGE_KEY = "vouchso:lastActivityAt";
const CHECK_EVERY_MS = 5000;

/**
 * Idle auto sign-out (Settings → Security). When the user picked a timeout,
 * this watches for activity anywhere in the app shell; once the last
 * activity is older than the timeout, it signs the user out for real
 * (Better Auth sign-out revokes the session) and returns to /sign-in.
 *
 * The last-activity timestamp lives in localStorage so activity in any tab
 * counts, and a tab left open past the deadline signs out on its next check.
 */
export default function IdleSignOut({ minutes }: { minutes: number | null }) {
  const firedRef = useRef(false);

  useEffect(() => {
    if (minutes == null || minutes <= 0) return;
    firedRef.current = false;
    const limitMs = minutes * 60_000;

    const markActive = () => {
      try {
        localStorage.setItem(STORAGE_KEY, String(Date.now()));
      } catch {
        /* storage unavailable — the in-tab fallback below still applies */
      }
    };
    if (!localStorage.getItem(STORAGE_KEY)) markActive();

    const events: (keyof WindowEventMap)[] = ["pointerdown", "keydown", "mousemove", "touchstart", "scroll"];
    let lastWrite = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastWrite < 1000) return; // mousemove fires constantly
      lastWrite = now;
      markActive();
    };
    for (const ev of events) window.addEventListener(ev, onActivity, { passive: true });

    const timer = window.setInterval(async () => {
      if (firedRef.current) return;
      let last = Number(localStorage.getItem(STORAGE_KEY) ?? 0);
      if (!last) {
        markActive();
        last = Date.now();
      }
      if (Date.now() - last >= limitMs) {
        firedRef.current = true;
        try {
          await authClient.signOut();
        } catch {
          /* even if the call hiccups, the redirect below ends the session UI */
        }
        window.location.assign("/sign-in");
      }
    }, CHECK_EVERY_MS);

    return () => {
      for (const ev of events) window.removeEventListener(ev, onActivity);
      window.clearInterval(timer);
    };
  }, [minutes]);

  return null;
}
