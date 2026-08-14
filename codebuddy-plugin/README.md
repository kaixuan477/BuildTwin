# BuildTwin for CodeBuddy

The BuildTwin plugin makes the everyday integration automatic:

- `SessionStart` and `UserPromptSubmit` retrieve relevant product memory,
  promoted safeguards, and any newly approved handoff.
- edit, shell, task, MCP, failure, and stop hooks return an evidence ledger to
  BuildTwin.
- the `/buildtwin:sync` command is a manual fallback when a task was
  approved after the CodeBuddy session began.

The plugin fails open: CodeBuddy continues when BuildTwin is offline. Edit hooks
send paths but strip edit contents. Shell hooks retain only a bounded command
and result preview. The Stop hook adds bounded Git status/diff metadata and a
bounded transcript tail so BuildTwin can review what was actually captured.

## Pair once

Both the CodeBuddy CLI and CodeBuddy IDE load this plugin format. Pair either
surface by creating `~/.codebuddy/buildtwin.json`:

```json
{
  "api_url": "https://YOUR_PROJECT.vercel.app",
  "ingest_token": "THE_SAME_VALUE_AS_BUILDTWIN_INGEST_TOKEN_ON_VERCEL"
}
```

Restrict the file to your user account with:

```bash
chmod 600 ~/.codebuddy/buildtwin.json
```

The plugin also accepts `BUILDTWIN_API_URL` and `BUILDTWIN_INGEST_TOKEN`
environment variables, which is convenient for the CLI. Environment variables
take precedence over the pairing file.

## CodeBuddy CLI

Load the plugin directly while developing:

```bash
codebuddy --plugin-dir ./codebuddy-plugin
```

## CodeBuddy IDE

Open CodeBuddy Settings → Plugins, add this repository folder as a local
marketplace, and install `buildtwin` from the `buildtwin-tools` marketplace.
Restart the agent conversation after changing the pairing file. The IDE's
built-in agent emits the same session, prompt, tool, and stop hooks used by the
CLI.

For distribution, install it through the BuildTwin CodeBuddy marketplace in
this repository.
