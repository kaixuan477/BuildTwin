export const oauthProviders = ["google", "atlassian"] as const;
export type OAuthProvider = (typeof oauthProviders)[number];

export function parseOAuthProvider(value: string): OAuthProvider | null {
  return oauthProviders.includes(value as OAuthProvider) ? value as OAuthProvider : null;
}

export const providerLabels: Record<OAuthProvider, string> = {
  google: "Google Workspace",
  atlassian: "Atlassian",
};
