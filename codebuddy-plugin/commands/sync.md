---
description: Fetch the latest human-approved BuildTwin handoff and product safeguards
disable-model-invocation: true
allowed-tools: Bash(buildtwin-context:*)
---

BuildTwin context returned by the local plugin adapter:

!`buildtwin-context`

If an approved handoff appears above, first inspect the repository and explain the intended scope. Then implement only that scope, run relevant checks, and end with a factual result summary. If no handoff is waiting, tell the user there is no approved BuildTwin task instead of inventing one.
