import { desc } from "drizzle-orm";
import { getDb } from "../../../../db";
import { policies } from "../../../../db/schema";

export async function GET() {
  try {
    const db = await getDb();
    const [policy] = await db.select().from(policies).orderBy(desc(policies.id)).limit(1);
    return Response.json({ policy: policy ?? null });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}
