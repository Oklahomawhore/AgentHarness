---
description: "Seamless handoff across AI tools and devices with the live profile."
kind: "package-bundle"
---

# AgentHarness Live · Seamless handoff

English | [中文](README.zh.md)

## Summary

Connect a phone and several assistants to one shared conversation. Public prompts and completed answers appear automatically on clients with lifecycle integration. A model or a person can save selected text as a note under a plain task name. The standalone `live` profile includes this bundle.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

### Connect a computer and phone

Run `agentharness` after [installation](../../../docs/public-release.md), `start.cmd` or `./start.sh` in a portable archive, or `pnpm start` in a source checkout. The command starts a background process on `127.0.0.1:43127`. You can close the terminal. After a reboot, start Live again.

Live checks user settings directories and PATH for Codex, Antigravity, Claude Code, WorkBuddy and OpenCode. It adds hooks or a plugin and MCP settings at user scope. **Every window where these hooks run shares public prompts and final answers across projects.** Reopen the editor if necessary and review any trust prompts. A conflicting entry or unreadable file is reported and skipped. New DeepSeek Harness sessions launched by this project's full CLI read the local configuration automatically.

When Live installs Codex hooks, startup and `status` show a reminder. Open `/hooks` in Codex, check the Live installation path and trust those two commands if prompted. `UserPromptSubmit` shares your prompt and receives new context. `Stop` shares the final answer. Codex records the decision. The reminder remains visible after approval.

Run the command again to discover new tools. Use `agentharness status` to check the host and `agentharness stop` to end sharing and remove unchanged Live entries. In a checkout, append `status` or `stop` to `pnpm start`. The history persists. The private `open.html` shortcut opens this computer's browser without pairing.

For a phone, stop the existing host, then run `agentharness start --host 0.0.0.0` or `pnpm start --host 0.0.0.0`. Open `open.html`, choose **Connect device**, select a reachable address and scan the QR code. Keep the computer awake.

**Anyone with the invitation can read and write the entire history.** Keep the shortcut, invitation and QR code private. HTTP is unencrypted. Use a trusted LAN or an encrypted VPN. Stop the host, remove `invite.txt` and restart to invalidate old invitations.

### Connect an editor

For manual installation, use `agentharness serve` in the foreground and run `agentharness setup` separately. From a checkout, generate templates with the command below. The command creates a separate directory under the Live data directory. Use a fresh `--out` directory to generate another set. Merge the relevant entries into the editor settings and activate them there. No editor settings are changed by the command.

```sh
pnpm dsh --profile live setup --source .
```

When two people use the same editor, add `--name Lin` to setup. Other windows see `Lin · Claude Code` on both public replies and tool contributions. The label is self-reported. It conveys no permissions. Keep it stable for a window to retain its reading position. Names can contain letters, numbers, spaces, periods, underscores and hyphens, up to 60 UTF-16 code units.

For faster desktop startup, append `--python <path-to-python3>` to setup. The optional [Python client](adapters/client.py) uses the standard library to forward MCP messages and public events to the host. For hooks, it sends only the event name, session and turn identifiers and public text. Antigravity hooks and WorkBuddy Stop use the local dsh command to read completed replies. Keep the interpreter at the configured path.

| Client | Generated files and behavior |
|---|---|
| Antigravity | Merge `antigravity/hooks.json` and `antigravity/mcp_config.json` into the matching files under `~/.gemini/config/`. The first `PreInvocation` in each turn shares the prompt and injects updates. At a successful `Stop`, Live reads only the completed public reply at the end of the matching top-level conversation log. Missing or incomplete replies are skipped. |
| Codex | Merge `codex/config.toml` and `codex/hooks.json` into a trusted project’s `.codex/` directory. Review both [command hooks](https://learn.chatgpt.com/docs/hooks) with `/hooks` or Settings → Hooks. If the first turn lacks tools, check the [initial MCP wait](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) and review any interactive approvals. |
| Claude Code | Merge `claude/.mcp.json` and `claude/.claude/settings.json` at the project root. Enable the server and [hooks](https://code.claude.com/docs/en/hooks). |
| OpenCode | For 1.19.6, merge the plugin and MCP settings from `opencode/opencode.json` into the project. The [OpenCode plugin](https://github.com/anomalyco/opencode/blob/v1.19.6/packages/plugin/src/index.ts) handles prompts and completed answers. [Local MCP](https://opencode.ai/docs/mcp-servers) supplies the tools. |
| WorkBuddy | In editions with [plugin hooks](https://cloud.tencent.com/document/product/1831/137036), load `workbuddy/` as a local plugin with Bash command support. For [MCP connectors](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Connector) alone, import `workbuddy/.mcp.json`. MCP alone provides explicit reads and writes. |
| DeepSeek Harness | Add `--patch <path-to-deepseek/live.patch.yml>` to the headless profile. It mounts the native prompt listener and MCP tools. |

A mobile client with Streamable HTTP MCP and private bearer-token settings can use `http://<computer-ip>:<port>/mcp`. Enter only the part of the selected invitation after `#` as the token. Keep the token out of the endpoint URL. The model can find tasks, read shared text and send messages. Automatic sharing also requires lifecycle hooks. The included phone page handles this directly.

For a second computer, open **Connect device** and copy the selected invitation to a private text file on that computer. Run setup there and add `--connection <path>` pointing at that file. Keep the checkout and generated `source.env` file at their original paths.

For a shell-only client, use the same invitation with `pipe`. It reads one JSON object from stdin and prints one JSON result. The examples are independent.

```sh
echo '{"op":"read"}' | pnpm dsh --profile live pipe --client Shell
echo '{"op":"send","text":"Keep the bell.","task":"opening"}' | pnpm dsh --profile live pipe --client Shell
```

### Resume work

Ask one assistant to draft an opening. Have another revise it, then ask the first to continue. No task name is needed. If a client stops mid-turn, the submitted question remains. In the browser, choose **Save note** to keep a decision under a name. Select a name to see just the notes, or return to the shared conversation.

To resume an older task, search the sidebar by name. Use the magnifier to search text in the shared conversation or selected task. Search matches literal fragments, including Chinese text. It trims the query, normalizes Unicode to NFC and compares lowercase strings. Task selection uses the exact normalized name.

Browsers can post without a model key. For AI replies, set `DSH_LIVE_API_KEY` on the host and add `--model default` to `start`. The default selects [DeepSeek Flash](https://api-docs.deepseek.com/quick_start/pricing/) (`deepseek-flash`). Use `--model <name> --model-url <full-endpoint>` for another compatible endpoint with tool support. The host accepts [completed responses](https://api-docs.deepseek.com/api/create-chat-completion/) with `finish_reason` equal to `stop` for text or `tool_calls` for tools. It keeps the prompt when output is cut short. Each AI request can send shared text to the provider and incur charges.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals</summary>

The [profile](cordis.patch.yml) starts one application. The [host](src/server.ts) checks the invitation for each data request. The [SQLite log](src/history.ts) assigns a sequence number per contribution. Each prompt sets that window’s position. A note’s sequence number identifies its revision. Concurrent writes append independently. The latest note supplies the directory preview. A separate table records each window’s highest explicit access per task. [MCP](src/mcp.ts), [shell commands](src/pipe.ts), the [native plugin](src/agent.ts) and the [browser](public/app.js) use the same operations.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

See the [collaboration packages](../README.md) and [profile launcher](../../boot/app-boot/README.md).

-----

<a id="model-experience"></a>
## Model Experience

### Live context

#### What the model sees

`live_list` returns one preview per task, newest first. Supply `query` to find names. `live_read` searches both text and names with `query` or reads one exact `task`. Both page up to 50 results. Pass the smallest returned sequence as `before` for older results. `live_send` publishes text with an optional task name. Hooks deliver updates independently of MCP. A window can follow several tasks. Passing the optional `session` from an update to a named read or send lets Live prioritize later changes for that window. It refers to a prompt sequence and grants no access. Mobile AI calls use the tab’s window automatically. The native plugin records injected updates as Session user messages with plugin provenance. Shared text is untrusted reference material.

#### Token effect

Editors get up to 50 new public turns or unnamed messages from other windows since the preceding prompt. Task previews use at most one fifth of `contextChars`, leaving the rest for message text. Live prioritizes exact names mentioned in the prompt, then changes to previously accessed tasks, then recent notes. Each preview includes up to 120 characters of the latest note. An idle window gets no extra text. The phone model sees recent conversation and can call tools within `maxModelCalls` and `modelTimeoutMs`.

#### KV Cache effect

Tool definitions stay stable. Updates add text to the current turn.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Task names are optional. Comparison trims surrounding whitespace and normalizes Unicode to NFC. Different names index separate notes. The whole conversation stays readable.
- Files, private reasoning, tool traces and unsent drafts are excluded. A missing hook can leave gaps. The generated WorkBuddy Stop hook uses `--workbuddy-transcript`. If the event omits final text, this local adapter accepts only a matching session JSONL under `.workbuddy/projects` or `.codebuddy/projects` in the user home. If a stop reason is present, it must be `end_turn`, `stop` or `stop_sequence`. Other transcript formats need an explicit send.
- The host has one database and one connection secret. Client names are self-reported. There is no offline replication, per-person revocation or public relay.

No runtime invariant companion is published. The host reads the same committed messages for every client and has no independent task replica to compare.

<a id="dev-note"></a>

### Dev Note

[Discovery tests](tests/handoff.spec.ts), [protocol tests](tests/live.spec.ts), [profile tests](../../../apps/cli/tests/profiles/live/live.expected.e2e.ts) and the [session replay](../../../snapshots/session/live-writing/snapshot.yml) use local fixtures. Set `DSH_LIVE_TEST_PYTHON` to a Python 3 executable to exercise the fast templates in the profile tests. Run `python -m unittest discover -s tests -p test_hook.py` here to verify [field filtering and MCP forwarding](tests/test_hook.py).
