import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { register } from "node:module";
import test from "node:test";

register("./cloudflare-stub-loader.mjs", import.meta.url);

const projectRoot = new URL("../", import.meta.url);

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("server-renders the BuildTwin command center", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>BuildTwin — From conversation to verified build<\/title>/i);
  assert.match(html, /Catch the decision before it becomes code\./);
  assert.match(html, /Who can change a shared workspace\?/);
  assert.match(html, /Agent run sheet/);
  assert.match(html, /SYNTHETIC DEMO/);
  assert.match(html, /b86585d5/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape|react-loading-skeleton/i);
});

test("keeps product truth and the frontend scaffold explicit", async () => {
  const [client, page, layout, packageJson, product] = await Promise.all([
    readFile(new URL("../app/buildtwin-console.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../PRODUCT.md", import.meta.url), "utf8"),
  ]);

  assert.match(page, /<BuildTwinConsole \/>/);
  assert.match(client, /type Surface = "live" \| "connections" \| "agents" \| "safeguards" \| "overlay"/);
  assert.match(client, /Demo connection/);
  assert.match(client, /Demo adapter/);
  assert.match(client, /HUMAN CHECKPOINT/);
  assert.match(client, /role="switch"/);
  assert.match(layout, /FINISH: unreviewed and undocumented is unfinished/);
  assert.match(packageJson, /"name": "buildtwin-console"/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  assert.match(product, /self-improvement is visible and portable/i);

  await assert.rejects(access(new URL("app/_sites-preview/SkeletonPreview.tsx", projectRoot)));
  await assert.rejects(access(new URL("index.html", projectRoot)));
});
