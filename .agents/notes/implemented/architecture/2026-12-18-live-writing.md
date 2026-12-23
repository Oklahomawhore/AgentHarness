# Agent Note: Share public turns across connected clients

Status: implemented

English | [中文](2026-12-18-live-writing.zh.md)

## Problem

Writers switch assistants, ask questions in parallel and work with other people on phones and computers. A provider can run out of quota before answering. An assistant needs to see new public text on the next prompt even when nobody has named a task.

## Decision

The source command `pnpm start` and the portable launcher select `dsh --profile live`. The default command starts or reuses a background host. A per-directory lock serializes startup and removal. The launcher checks a private loopback endpoint for readiness and shutdown. A shared invitation cannot stop the host.

Discovery uses local settings directories and PATH. Live adds user-level MCP entries and hooks or a plugin. The receipt stores only Live entries. Stop removes entries that still match it. The full CLI reads a separate overlay for new Harness sessions. The private browser shortcut uses the same invitation as local editors. Only another device needs pairing.

Codex ephemeral sessions can send a `null` transcript path and supply the public reply directly in the stop event. Antigravity reports the conversation ID and termination status at stop. The local command uses the top-level ID to locate its transcript and shares only the public content of a completed final response. Child sessions, cancellations and errors publish no answer.

The standalone [Live profile](../../../../packages/collaboration/live-context/README.md) runs one host with one SQLite log. A shared invitation authorizes every read and write. Client labels identify contributions for readers. They convey no privileges.

The host saves prompts before generation and appends completed answers separately. A stable turn key deduplicates retries. Each window receives recent contributions from other windows since its previous prompt. Native Harness sessions log the injected reference with plugin provenance. Local hooks and plugins supply the same updates to other supported editors independently of tool selection.

The model can read older text or send a contribution. Supplying a task string when sending also indexes the text as a note. The host trims the string and normalizes it to NFC. A note remains visible in the shared conversation. No model call is needed to route a prompt.

A window may need several tasks. A directory of the latest notes and literal text search let the model recover a task without binding it. To keep long notes from displacing unanswered questions, each prompt includes bounded previews. Explicit named reads and sends can echo the prompt sequence to prioritize that window’s updates. The host never guesses a window from a display name shared by multiple sessions.

## Alternatives considered

A single active editor prevents parallel revisions. Per-task grants require an owner before anyone can share work. A connection grants access once, including when several windows work on unnamed tasks. Live stores new contributions separately and leaves previous files untouched. Microsoft’s [Freehand study](https://arxiv.org/abs/2612.02442) evaluates model control of a single agent’s tools and history. We apply that principle to optional notes. The effect on collaboration needs separate evaluation.

## Consequences

The host must remain reachable. Protect the invitation and use a trusted LAN or an encrypted VPN. Treat shared text as untrusted input. Activating an editor integration shares public turns in all covered windows. A missing hook can leave gaps. When a model receives shared text, its provider can process that text. The adapters exclude private reasoning, tool traces and unsent drafts.

[Protocol tests](../../../../packages/collaboration/live-context/tests/live.spec.ts) cover concurrent updates, quota failures and optional notes. [Profile tests](../../../../apps/cli/tests/profiles/live/live.expected.e2e.ts) exercise the generated settings and native session logging.

[Handoff tests](../../../../packages/collaboration/live-context/tests/handoff.spec.ts) check cross-window discovery, pagination and restart. Literal search scans candidate messages and cannot infer synonyms.
