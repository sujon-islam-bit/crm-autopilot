import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "../../lib/session";
import { prisma } from "../../lib/db";
import CreateWorkspaceClient from "./CreateWorkspaceClient";

export const metadata = { title: "Create a workspace · Vouchso" };

async function Gate() {
  await connection();
  const user = await requireUser();
  // Already in a workspace? This screen is only for users who have none.
  const membership = await prisma.membership.findFirst({
    where: { userId: user.id },
    select: { id: true },
  });
  if (membership) redirect("/dashboard");
  return <CreateWorkspaceClient userEmail={user.email} />;
}

export default function CreateWorkspacePage() {
  return (
    <Suspense fallback={null}>
      <Gate />
    </Suspense>
  );
}
