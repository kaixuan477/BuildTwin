import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../../../../../db";
import { auditEvents, policies } from "../../../../../db/schema";
import { apiError, requireApiUser } from "../../../../../lib/auth";

function bumpPatchVersion(version: string) {
  const parts = version.split(".").map((part) => Number.parseInt(part, 10) || 0);
  while (parts.length < 3) parts.push(0);
  parts[2] += 1;
  return parts.join(".");
}

export async function POST() {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  try {
    const db = getDb();
    const [policy] = await db.select().from(policies)
      .where(eq(policies.userId, auth.user.id))
      .orderBy(desc(policies.createdAt))
      .limit(1);
    if (!policy) return Response.json({ error: "No policy candidate exists for this account." }, { status: 404 });
    if (policy.status === "promoted") return Response.json({ policy });

    const promotedAt = new Date();
    const nextVersion = bumpPatchVersion(policy.version);
    await db.transaction(async (tx) => {
      await tx.update(policies)
        .set({ status: "promoted", version: nextVersion, promotedAt })
        .where(and(eq(policies.id, policy.id), eq(policies.userId, auth.user.id)));
      await tx.insert(auditEvents).values({
        userId: auth.user.id,
        actor: `human:${auth.user.email ?? auth.user.id}`,
        action: "policy.promoted",
        target: `policy:${policy.id}`,
        detail: `Promoted "${policy.title}" to v${nextVersion}`,
      });
    });

    return Response.json({ policy: { ...policy, status: "promoted", version: nextVersion, promotedAt } });
  } catch (error) {
    return apiError(error);
  }
}
