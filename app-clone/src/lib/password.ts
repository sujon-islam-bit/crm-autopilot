/**
 * The one password-strength rule set, shared by sign-up, the Profile
 * password forms and the server actions that enforce them: at least 10
 * characters with a capital letter, a small letter and a number.
 * Plain module (no "use client" / "use server") so both sides import it.
 */
export const PASSWORD_RULES: { label: string; test: (pw: string) => boolean }[] = [
  { label: "At least 10 characters", test: (pw) => pw.length >= 10 },
  { label: "A capital letter", test: (pw) => /[A-Z]/.test(pw) },
  { label: "A small letter", test: (pw) => /[a-z]/.test(pw) },
  { label: "A number", test: (pw) => /\d/.test(pw) },
];

export function passwordStrongEnough(pw: string) {
  return PASSWORD_RULES.every((r) => r.test(pw));
}

/** Plain-words explanation of the first unmet rule, for server errors. */
export function passwordProblem(pw: string): string | null {
  const bad = PASSWORD_RULES.find((r) => !r.test(pw));
  if (!bad) return null;
  return `Your new password needs: ${bad.label.charAt(0).toLowerCase() + bad.label.slice(1)}.`;
}
