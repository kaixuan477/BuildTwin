import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { decisions } from "../../../../db/schema";
import { apiError, requireApiUser } from "../../../../lib/auth";

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  try {
    const [decision] = await getDb().select().from(decisions)
      .where(and(eq(decisions.userId, auth.user.id)))
      .orderBy(desc(decisions.createdAt))
      .limit(1);
    return Response.json({ decision: decision ?? null });
  } catch (error) {
    return apiError(error);
  }
}
