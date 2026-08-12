import { and, desc, eq, ilike, or } from "drizzle-orm";
import { getDb } from "../../../db";
import { evidenceSources } from "../../../db/schema";
import { apiError, requireApiUser } from "../../../lib/auth";

export async function GET(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  try {
    const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    const db = getDb();
    const filters = [eq(evidenceSources.userId, auth.user.id)];
    if (query) {
      const term = `%${query}%`;
      filters.push(or(
        ilike(evidenceSources.snippet, term),
        ilike(evidenceSources.label, term),
        ilike(evidenceSources.provider, term),
      )!);
    }

    const evidence = await db.select().from(evidenceSources)
      .where(and(...filters))
      .orderBy(desc(evidenceSources.createdAt))
      .limit(100);
    return Response.json({ evidence });
  } catch (error) {
    return apiError(error);
  }
}
