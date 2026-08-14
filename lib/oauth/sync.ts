import { and, eq } from "drizzle-orm";
import { getDb } from "../../db";
import { evidenceSources, oauthConnections } from "../../db/schema";
import { getConnectionAccessToken } from "./client";
import type { OAuthProvider } from "./types";

type EvidenceInput = { externalId: string; label: string; uri: string; snippet: string };

function cleanText(value: unknown, max = 1800) {
  if (!value) return "";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

async function googleEvidence(accessToken: string): Promise<EvidenceInput[]> {
  const listUrl = new URL("https://www.googleapis.com/drive/v3/files");
  listUrl.searchParams.set("q", "trashed = false");
  listUrl.searchParams.set("orderBy", "modifiedTime desc");
  listUrl.searchParams.set("pageSize", "10");
  listUrl.searchParams.set("fields", "files(id,name,mimeType,webViewLink,modifiedTime,description)");
  const response = await fetch(listUrl, { headers: { authorization: `Bearer ${accessToken}` }, cache: "no-store" });
  if (!response.ok) throw new Error(`Google Drive sync failed (${response.status})`);
  const payload = await response.json() as { files?: Array<Record<string, unknown>> };

  return Promise.all((payload.files ?? []).map(async (file) => {
    let content = cleanText(file.description);
    if (file.mimeType === "application/vnd.google-apps.document") {
      const exported = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(String(file.id))}/export?mimeType=text%2Fplain`, {
        headers: { authorization: `Bearer ${accessToken}` }, cache: "no-store",
      });
      if (exported.ok) content = cleanText(await exported.text());
    }
    return {
      externalId: String(file.id),
      label: String(file.name || "Google Drive file"),
      uri: String(file.webViewLink || `https://drive.google.com/open?id=${encodeURIComponent(String(file.id))}`),
      snippet: content || `${String(file.mimeType || "Drive file")} · modified ${String(file.modifiedTime || "recently")}`,
    };
  }));
}

type AtlassianResource = { id: string; name?: string; url?: string; scopes?: string[] };

async function atlassianEvidence(accessToken: string): Promise<{ items: EvidenceInput[]; resources: AtlassianResource[] }> {
  const resourcesResponse = await fetch("https://api.atlassian.com/oauth/token/accessible-resources", {
    headers: { authorization: `Bearer ${accessToken}` }, cache: "no-store",
  });
  if (!resourcesResponse.ok) throw new Error(`Atlassian resources request failed (${resourcesResponse.status})`);
  const resources = await resourcesResponse.json() as AtlassianResource[];
  const items: EvidenceInput[] = [];

  for (const resource of resources.slice(0, 3)) {
    const headers = { authorization: `Bearer ${accessToken}`, accept: "application/json" };
    const scopes = resource.scopes ?? [];
    if (scopes.some((scope) => scope.includes("jira"))) {
      const endpoint = new URL(`https://api.atlassian.com/ex/jira/${encodeURIComponent(resource.id)}/rest/api/3/search/jql`);
      endpoint.searchParams.set("jql", "order by updated DESC");
      endpoint.searchParams.set("maxResults", "5");
      endpoint.searchParams.set("fields", "summary,description,status,updated");
      const response = await fetch(endpoint, { headers, cache: "no-store" });
      if (response.ok) {
        const result = await response.json() as { issues?: Array<{ id: string; key: string; fields?: Record<string, unknown> }> };
        for (const issue of result.issues ?? []) {
          const fields = issue.fields ?? {};
          items.push({
            externalId: `${resource.id}:jira:${issue.id}`,
            label: `${issue.key}: ${String(fields.summary || "Jira issue")}`,
            uri: `${resource.url || "https://atlassian.net"}/browse/${encodeURIComponent(issue.key)}`,
            snippet: cleanText(fields.description) || `${cleanText(fields.status)} · updated ${String(fields.updated || "recently")}`,
          });
        }
      }
    }
    if (scopes.some((scope) => scope.includes("confluence"))) {
      const endpoint = new URL(`https://api.atlassian.com/ex/confluence/${encodeURIComponent(resource.id)}/wiki/rest/api/search`);
      endpoint.searchParams.set("cql", "type in (page, blogpost) order by lastmodified desc");
      endpoint.searchParams.set("limit", "5");
      endpoint.searchParams.set("expand", "content.body.view,content.version");
      const response = await fetch(endpoint, { headers, cache: "no-store" });
      if (response.ok) {
        const result = await response.json() as { results?: Array<Record<string, unknown>> };
        for (const entry of result.results ?? []) {
          const content = (entry.content ?? entry) as Record<string, unknown>;
          const body = content.body as { view?: { value?: string } } | undefined;
          const links = content._links as { webui?: string } | undefined;
          items.push({
            externalId: `${resource.id}:confluence:${String(content.id || entry.id)}`,
            label: String(content.title || entry.title || "Confluence page"),
            uri: `${resource.url || "https://atlassian.net/wiki"}${links?.webui || ""}`,
            snippet: cleanText(body?.view?.value) || cleanText(entry.excerpt) || "Confluence content",
          });
        }
      }
    }
  }
  return { items: items.slice(0, 15), resources };
}

export async function syncOAuthEvidence(userId: string, provider: OAuthProvider) {
  const { connection, accessToken } = await getConnectionAccessToken(userId, provider);
  const atlassian = provider === "atlassian" ? await atlassianEvidence(accessToken) : null;
  const evidence = provider === "google" ? await googleEvidence(accessToken) : atlassian!.items;
  const db = getDb();

  await db.transaction(async (tx) => {
    for (const item of evidence) {
      await tx.insert(evidenceSources).values({
        userId,
        oauthConnectionId: connection.id,
        provider,
        externalId: item.externalId,
        label: item.label,
        uri: item.uri,
        snippet: item.snippet,
        isStale: false,
      }).onConflictDoUpdate({
        target: [evidenceSources.userId, evidenceSources.provider, evidenceSources.externalId],
        set: { label: item.label, uri: item.uri, snippet: item.snippet, isStale: false, oauthConnectionId: connection.id },
      });
    }
    await tx.update(oauthConnections).set({
      lastSyncedAt: new Date(),
      updatedAt: new Date(),
      ...(atlassian ? { metadataJson: { accessibleResources: atlassian.resources } } : {}),
    }).where(and(eq(oauthConnections.id, connection.id), eq(oauthConnections.userId, userId)));
  });
  return evidence.length;
}
