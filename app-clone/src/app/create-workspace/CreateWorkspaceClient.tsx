"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import AuthShell, { authInputCls, authPrimaryBtnCls } from "../../components/auth/AuthShell";
import { createWorkspaceAction } from "../../lib/settings-actions";
import SignOutButton from "../(app)/settings/SignOutButton";

export default function CreateWorkspaceClient({ userEmail }: { userEmail: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    start(async () => {
      const r = await createWorkspaceAction(name);
      if (!r.ok) {
        setError(r.error ?? "Something went wrong");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    });
  };

  return (
    <AuthShell
      title="Create a workspace"
      sub={`You're signed in as ${userEmail}, but you're not part of a workspace right now. Create one to get started — you'll be its Owner.`}
      footer={
        <div className="flex justify-center">
          <SignOutButton />
        </div>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold text-hs-ink">Workspace name</span>
          <input
            id="cw-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Acme Sales"
            autoFocus
            className={authInputCls}
          />
        </label>
        {error && (
          <p className="rounded-[8px] bg-[#F7ECEA] px-3.5 py-2.5 text-[13px] font-medium text-[#9E2B25]">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy || !name.trim()} className={authPrimaryBtnCls}>
          {busy ? "Creating…" : "Create workspace"}
        </button>
      </form>
    </AuthShell>
  );
}
