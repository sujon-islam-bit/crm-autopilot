import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/session";
import { assertWorkspaceWritable } from "@/lib/trial";
import { signState } from "@/lib/oauth-state";
import { salesforceAuthorizeUrl, salesforceConfigured } from "@/lib/salesforce";

export async function GET() {
  const { workspace } = await requireWorkspace();
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) redirect("/connections?error=trial-ended");
  if (!salesforceConfigured()) redirect("/connections?error=salesforce-setup");
  redirect(salesforceAuthorizeUrl(signState(workspace.id)));
}
