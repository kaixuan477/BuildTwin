import { desc, eq } from "drizzle-orm";
import { getDb } from "../../../../../db";
import { auditEvents, policies } from "../../../../../db/schema";

function bumpPatchVersion(version: string): string {
  const parts = version.split(".").map((part) => Number.parseInt(part, 10) || 0);
  while (parts.length < 3) parts.push(0);
  parts[2] += 1;
  return parts.join(".");
}

export async function POST() {
  try {
    const db = await getDb();
    const [policy] = await db.select().from(policies).orderBy(desc(policies.id)).limit(1);
    if (!policy) {
      return Response.json({ error: "No policy candidate yet. Call /api/dev/seed first." }, { status: 404 });
    }

    if (policy.status === "promoted") {
      return Response.json({ policy });
    }

    const promotedAt = new Date().toISOString();
    const nextVersion = bumpPatchVersion(policy.version);

    await db
      .update(policies)
      .set({ status: "promoted", version: nextVersion, promotedAt })
      .where(eq(policies.id, policy.id));

    await db.insert(auditEvents).values({
      actor: "human:owner",
      action: "policy.promoted",
      target: `policy:${policy.id}`,
      detail: `Promoted "${policy.title}" to v${nextVersion}`,
    });

    return Response.json({
      policy: { ...policy, status: "promoted", version: nextVersion, promotedAt },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}
