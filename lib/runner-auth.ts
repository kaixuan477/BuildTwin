import { timingSafeEqual } from "node:crypto";

function sameSecret(actual: string, expected: string) {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

export function requireRunner(request: Request) {
  const expectedToken = process.env.BUILDTWIN_RUNNER_TOKEN?.trim();
  const userId = process.env.BUILDTWIN_RUNNER_USER_ID?.trim();
  const authorization = request.headers.get("authorization") ?? "";
  const actualToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (!expectedToken || !userId) {
    return { response: Response.json({ error: "The BuildTwin runner is not configured." }, { status: 503 }) } as const;
  }
  if (!actualToken || !sameSecret(actualToken, expectedToken)) {
    return { response: Response.json({ error: "Invalid runner credentials." }, { status: 401 }) } as const;
  }
  return { userId } as const;
}
