import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/session";
import { assertWorkspaceWritable } from "@/lib/trial";
import { signState } from "@/lib/oauth-state";
import { hubspotAuthorizeUrl, hubspotConfigured } from "@/lib/hubspot";

export async function GET() {
  const { workspace } = await requireWorkspace();
  const trial = await assertWorkspaceWritable(workspace.id);
  if (!trial.ok) redirect("/connections?error=trial-ended");
  if (!hubspotConfigured()) redirect("/connections?error=hubspot-setup");
  redirect(hubspotAuthorizeUrl(signState(workspace.id)));
}
