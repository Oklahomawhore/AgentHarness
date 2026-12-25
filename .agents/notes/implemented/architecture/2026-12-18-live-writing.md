# Agent Note: Share named task progress across connected clients

Status: implemented

English | [中文](2026-12-18-live-writing.zh.md)

## Problem

One assistant can work on several tasks. A new prompt can be unrelated to any of them. Copying conversations across clients exposes unrelated material, and an agent may forget to record the outcome of work it did select.

## Decision

The source command `pnpm start` and the portable launcher select `dsh --profile live`. The default command starts or reuses a background host. A per-directory lock serializes startup and removal. The launcher checks a private loopback endpoint for readiness and shutdown. A shared invitation cannot stop the host.

Discovery uses local settings directories and PATH. Live adds user-level MCP entries and hooks or a plugin. The receipt stores only Live entries. Stop removes entries that still match it. The full CLI reads a separate overlay for new Harness sessions. The private browser shortcut uses the same invitation as local editors. Only another device needs pairing.

Prompt hooks request a directory of names and a temporary reference. Even an empty directory includes guidance to resume matching work, create a task for new substantive work or skip private and casual conversations. Without that guidance, the first task depends on the model discovering the write tool on its own. They send event identifiers and omit prompts, replies and transcript paths. A client can inspect the directory without selecting any task.

The standalone [Live profile](../../../../packages/collaboration/live-context/README.md) runs one host with one SQLite log. A shared invitation authorizes every read and write. Client labels identify contributions for readers. They convey no privileges.

The model chooses a name. `live_send` creates or updates a task. `live_read` with the current reference selects a task for this turn. A window can select several tasks. A successful write with the same reference or an explicit `unchanged` acknowledgement settles that task. Acknowledgements add no records.

A normal stop with outstanding selections can request one continuation on Codex, Claude Code and Antigravity. Other windows cannot satisfy the check with their own updates. A failed write leaves the selection pending. The host discards selections on restart.

The directory prioritizes tasks recently selected in this window and limits the number of names. Completed and idle tasks remain available through paginated `live_list` searches. A fresh progress update returns a task to active use.

## Alternatives considered

Binding a window to one task would prevent parallel work. Checking every turn would interrupt ordinary conversation. A connection grants access once and each model decides when to participate.

## Consequences

The host must remain reachable. Protect invitations, use a trusted LAN or encrypted VPN and treat shared text as untrusted. A provider can process task data its model receives. An agent can omit a task or ignore a reminder. Quota exhaustion can prevent an update. Only committed progress is available to other clients.

[Protocol tests](../../../../packages/collaboration/live-context/tests/live.spec.ts) cover concurrent selections, acknowledgements and reminders. [Profile tests](../../../../apps/cli/tests/profiles/live/live.expected.e2e.ts) exercise the generated settings and native session logging.

[Handoff tests](../../../../packages/collaboration/live-context/tests/handoff.spec.ts) cover directory order, pagination, inactivity and restart. Search matches literal name fragments.
