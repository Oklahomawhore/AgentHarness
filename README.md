# AgentHarness · Seamless handoff

English | [中文](README.zh.md)

**Ask the first question in Claude and the next one in Codex.** Continue across tools, devices and teammates.

With Live hooks enabled, a question is saved as soon as you submit it. Even if one tool runs out of quota, the next window can see that question on your next prompt. Keep both windows open and switch whenever you like.

[Connect tools and phones](packages/collaboration/live-context/README.md) · [Design paper](docs/whitepaper.md) · [Contribute](CONTRIBUTING.md)

## Start on a computer

Prepare a source checkout with the [development guide](docs/development.md), then start Live from the repository root.

```sh
pnpm start
```

Live runs in the background. It discovers Codex, Antigravity, Claude Code, OpenCode and WorkBuddy, and connects new DeepSeek Harness sessions. You can close this terminal. Reload your editor if needed. In Codex, open `/hooks` and verify the Live installation path before trusting `UserPromptSubmit` and `Stop`. **Connected windows share public prompts and final answers across projects.** Live needs no model key for sharing.

Run `pnpm start status` to check the host or `pnpm start stop` to stop it and remove unchanged Live entries. Running `pnpm start` again checks for newly installed tools.

**Only another device needs an invitation.** For a phone on a trusted LAN or VPN, stop the local host and run `pnpm start --host 0.0.0.0`. Open the private `open.html` shortcut printed at startup and choose **Connect device**. Anyone with the link can read and write the entire history.

## Three people picking up the same work

| Who | What happens |
|---|---|
| Sales on a phone | The customer limits the pilot to logistics tickets in two stores and pauses publicity. |
| An FDE in Codex | The next prompt brings in the change. The engineer verifies 41/50 and saves a note under “Qinghe Home”. |
| Marketing in Claude Code | A new session finds the note by name and searches for “pauses publicity” to check the original wording. |

Tasks are optional. A person or model can name a note at any time. One window can consult several tasks. Live shares public turns, messages and notes. It excludes private reasoning, drafts, files and tool traces.

<a id="run"></a>
## Other ways to run

Choose a Live archive from the [releases page](https://github.com/Oklahomawhore/AgentHarness/releases). Extract it and run `start.cmd` on Windows or `./start.sh` on macOS or Linux. After installation, run `agentharness`. See the [handoff example](docs/user/guide/index.md) and [release guide](docs/public-release.md).

## Project and upstream

AgentHarness is an independent project maintained by **Wangshu Zhu**, an algorithm engineer at a startup. **Neither the project nor its author is affiliated with or endorsed by DeepSeek.**

The project is built on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) and [Cordis](https://github.com/cordiverse/cordis). It retains upstream package names and plugin architecture; [upstream provenance](UPSTREAM.md) records the pinned release and attribution. Model access uses your own credentials.

<a id="run-from-source"></a>
## Contribute and develop

Use the [development guide](docs/development.md) to run from source. Short-lived topic branches merge into the single development line, `main`, through PRs; releases use verified commits with version tags. The [contribution guide](CONTRIBUTING.md) explains the workflow. Reproducible examples of context handoffs, installation reports, and documentation improvements are useful contributions. Remove keys and private data from [issues](https://github.com/Oklahomawhore/AgentHarness/issues) and [pull requests](https://github.com/Oklahomawhore/AgentHarness/pulls). Agents should follow [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE) · AgentHarness copyright © 2026 **Wangshu Zhu**. Upstream and third-party notices are retained in [Third-Party Notices](THIRD_PARTY_NOTICES.md).
