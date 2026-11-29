import { Suspense } from "react";
import { connection } from "next/server";
import { requireWorkspace } from "../../../lib/session";
import { getAssistantUsage, latestThreadId, loadThread } from "../../../lib/assistant";
import { parseWorkspaceSettings } from "../../../lib/settings";
import { TRIAL_ASSISTANT_DAILY_LIMIT, trialInfoFor } from "../../../lib/trial";
import AssistantClient from "../../../components/AssistantClient";

export const metadata = { title: "AI Assistant · Vouchso" };

async function AssistantInner() {
  await connection();
  const { user, workspace, role } = await requireWorkspace();
  const ctx = { workspaceId: workspace.id, userId: user.id, userName: user.name ?? "", role };

  // The latest thread opens on arrival; the full thread list lives in the
  // main sidebar (BuilderAI's Chats section), loaded client-side there.
  const threadId = await latestThreadId(ctx);
  const [messages, usage] = await Promise.all([loadThread(ctx, threadId), getAssistantUsage(ctx)]);

  // Trial display state: the cap note shows only when the trial cap is
  // actually what limits the user (configured limit above the cap); the
  // expired state disables the composer with the reason.
  const trial = trialInfoFor(workspace);
  const configured = parseWorkspaceSettings(workspace.settings).assistantDailyLimit;
  const trialCapped = trial.state === "trialing" && configured > TRIAL_ASSISTANT_DAILY_LIMIT;

  return (
    <AssistantClient
      initialThreadId={threadId}
      initialMessages={messages}
      initialLimit={usage.limit}
      initialRemaining={usage.remaining}
      trialCapped={trialCapped}
      trialCap={TRIAL_ASSISTANT_DAILY_LIMIT}
      trialExpired={trial.state === "expired"}
    />
  );
}

export default function AssistantPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-muted">Loading…</div>}>
      <AssistantInner />
    </Suspense>
  );
}
