// Tenant-membership safeguard used by the verification route and the
// Safeguards surface: before any workspace read or mutation, resolve the
// authenticated user's active membership for that workspace, and reject
// absent, disabled, or cross-tenant membership.

export type MembershipStatus = "active" | "disabled" | "absent";
export type MembershipRole = "owner" | "editor" | "viewer";
export type WorkspaceAction = "read" | "mutate";

export type WorkspaceMembership = {
  requestedWorkspaceId: string;
  membershipWorkspaceId: string;
  status: MembershipStatus;
  role: MembershipRole;
  action: WorkspaceAction;
};

export function canAccessWorkspace(membership: WorkspaceMembership): boolean {
  if (membership.status !== "active") return false;
  if (membership.requestedWorkspaceId !== membership.membershipWorkspaceId) return false;
  if (membership.action === "mutate" && membership.role === "viewer") return false;
  return true;
}
