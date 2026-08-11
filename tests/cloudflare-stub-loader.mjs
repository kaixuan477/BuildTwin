// Enabling the D1 binding (see .openai/hosting.json) makes vinext's built
// server entry statically import `cloudflare:workers` at the top of the
// bundle. Plain Node.js has no idea what that URL scheme means, but this test
// only needs the module graph to load — it never exercises real D1 calls —
// so we stub the specifier out with a loader hook instead of needing a real
// Workers runtime just to render a static page for a smoke test.
export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("cloudflare:")) {
    return { url: `cloudflare-stub:${specifier}`, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("cloudflare-stub:")) {
    return {
      format: "module",
      shortCircuit: true,
      source: "export const env = {}; export default { env };",
    };
  }
  return nextLoad(url, context);
}
