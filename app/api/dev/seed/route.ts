import { apiError, requireApiUser } from "../../../../lib/auth";
import { ensureDemoWorkspace } from "../../../../lib/seed-demo";

export async function POST() {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  try {
    const groups = await ensureDemoWorkspace(auth.user.id);
    return Response.json({ seeded: groups.length > 0, groups });
  } catch (error) {
    return apiError(error);
  }
}
