import { desc, eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { policies } from "../../../../db/schema";
import { apiError, requireApiUser } from "../../../../lib/auth";

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  try {
    const [policy] = await getDb().select().from(policies)
      .where(eq(policies.userId, auth.user.id))
      .orderBy(desc(policies.createdAt))
      .limit(1);
    return Response.json({ policy: policy ?? null });
  } catch (error) {
    return apiError(error);
  }
}
