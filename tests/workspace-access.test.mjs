import assert from "node:assert/strict";
import test from "node:test";
import { canAccessWorkspace } from "../lib/workspace-access.ts";
import { workspaceAccessCases } from "../lib/workspace-access.cases.ts";

for (const testCase of workspaceAccessCases) {
  test(testCase.name, () => {
    assert.equal(canAccessWorkspace(testCase.membership), testCase.expected);
  });
}
