import { getDb } from "../../../db";
import { evidenceSources } from "../../../db/schema";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const query = url.searchParams.get("q")?.trim().toLowerCase() ?? "";

    const db = await getDb();
    const rows = await db.select().from(evidenceSources);

    const filtered = query
      ? rows.filter(
          (row) =>
            row.snippet.toLowerCase().includes(query) ||
            row.label.toLowerCase().includes(query) ||
            row.provider.toLowerCase().includes(query),
        )
      : rows;

    return Response.json({ evidence: filtered });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}
