/**
 * Timezone choices offered in Settings → Profile. The stored value is an
 * IANA name; the server accepts any zone Intl recognises, this list is
 * just the picker. Grouped roughly west → east.
 */
export const COMMON_TIMEZONES: { value: string; label: string }[] = [
  { value: "Pacific/Auckland", label: "Auckland (UTC+12)" },
  { value: "Australia/Sydney", label: "Sydney (UTC+10)" },
  { value: "Asia/Tokyo", label: "Tokyo (UTC+9)" },
  { value: "Asia/Shanghai", label: "Shanghai (UTC+8)" },
  { value: "Asia/Singapore", label: "Singapore (UTC+8)" },
  { value: "Asia/Dhaka", label: "Dhaka (UTC+6)" },
  { value: "Asia/Kolkata", label: "Kolkata (UTC+5:30)" },
  { value: "Asia/Karachi", label: "Karachi (UTC+5)" },
  { value: "Asia/Dubai", label: "Dubai (UTC+4)" },
  { value: "Europe/Istanbul", label: "Istanbul (UTC+3)" },
  { value: "Africa/Cairo", label: "Cairo (UTC+2)" },
  { value: "Europe/Paris", label: "Paris / Berlin (UTC+1)" },
  { value: "Europe/London", label: "London (UTC+0)" },
  { value: "UTC", label: "UTC" },
  { value: "America/Sao_Paulo", label: "São Paulo (UTC−3)" },
  { value: "America/New_York", label: "New York (UTC−5)" },
  { value: "America/Chicago", label: "Chicago (UTC−6)" },
  { value: "America/Denver", label: "Denver (UTC−7)" },
  { value: "America/Los_Angeles", label: "Los Angeles (UTC−8)" },
  { value: "Pacific/Honolulu", label: "Honolulu (UTC−10)" },
];

export function isValidTimezone(v: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: v });
    return true;
  } catch {
    return false;
  }
}

/** "2:45 PM" in the given zone, right now (or at `at`). */
export function timeInZone(tz: string, at: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: tz,
  }).format(at);
}
