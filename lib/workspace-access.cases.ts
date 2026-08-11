// Shared test cases, imported by both the standalone test file (tests/
// workspace-access.test.mjs, run via `node --test`) and the verification API
// route (app/api/agent-runs/current/verify/route.ts), so both check exactly
// the same scenarios instead of drifting apart.
import type { WorkspaceMembership } from "./workspace-access";

export type WorkspaceAccessCase = {
  name: string;
  membership: WorkspaceMembership;
  expected: boolean;
};

export const workspaceAccessCases: WorkspaceAccessCase[] = [
  {
    name: "cross-tenant read is rejected",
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
    name: "disabled membership is rejected",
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
    name: "valid same-tenant read is allowed",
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
    name: "owner-only mutation is allowed",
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
