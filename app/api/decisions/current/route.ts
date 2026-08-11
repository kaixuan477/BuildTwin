import { desc } from "drizzle-orm";
import { getDb } from "../../../../db";
import { decisions } from "../../../../db/schema";

export async function GET() {
  try {
    const db = await getDb();
    const [decision] = await db
      .select()
      .from(decisions)
      .orderBy(desc(decisions.id))
      .limit(1);

    if (!decision) {
      return Response.json({ decision: null });
    }

    return Response.json({
      decision: {
        ...decision,
        options: JSON.parse(decision.optionsJson) as string[],
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}
