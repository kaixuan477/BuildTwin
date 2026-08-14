import type { WorkspaceMembership } from "./workspace-access";

export type WorkspaceAccessCase = {
  name: string;
  membership: WorkspaceMembership;
  expected: boolean;
};

export const workspaceAccessCases: WorkspaceAccessCase[] = [
  {
    name: "cross-tenant read",
    membership: {
      requestedWorkspaceId: "ws-1",
      membershipWorkspaceId: "ws-2",
      status: "active",
      role: "viewer",
      action: "read",
    },
    expected: false,
  },
  {
    name: "disabled membership",
    membership: {
      requestedWorkspaceId: "ws-1",
      membershipWorkspaceId: "ws-1",
      status: "disabled",
      role: "editor",
      action: "read",
    },
    expected: false,
  },
  {
    name: "valid same-tenant read",
    membership: {
      requestedWorkspaceId: "ws-1",
      membershipWorkspaceId: "ws-1",
      status: "active",
      role: "viewer",
      action: "read",
    },
    expected: true,
  },
  {
    name: "owner mutation",
    membership: {
      requestedWorkspaceId: "ws-1",
      membershipWorkspaceId: "ws-1",
      status: "active",
      role: "owner",
      action: "mutate",
    },
    expected: true,
  },
];
