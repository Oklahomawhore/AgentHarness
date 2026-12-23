# AgentHarness · Seamless handoff

English | [中文](README.zh.md)

**Share task progress across AI tools, computers and phones.**

Name a task once. A teammate can pick it from the directory, read the latest decisions and add a progress update. **Ordinary chats stay in their original tools.** Live stores only updates explicitly posted to a named task.

[Connect tools and phones](packages/collaboration/live-context/README.md) · [Design paper](docs/whitepaper.md) · [Contribute](CONTRIBUTING.md)

## Start on a computer

Prepare a source checkout with the [development guide](docs/development.md), then start Live from the repository root.

```sh
pnpm start
```

Live discovers Codex, Antigravity, Claude Code, OpenCode and WorkBuddy and connects new DeepSeek Harness sessions. You can close this terminal. In Codex, use `/hooks` to check the Live path and trust `UserPromptSubmit` for task names and `Stop` for progress checks.

Run `pnpm start status` to check the host or `pnpm start stop` to stop it and remove unchanged Live entries. Running `pnpm start` again checks for newly installed tools.

**Only another device needs an invitation.** For a phone on a trusted LAN or VPN, stop the local host and run `pnpm start --host 0.0.0.0`. Open the private `open.html` shortcut printed at startup and choose **Connect device**. Anyone with the link can read and write the entire history.

## Three people picking up the same work

| Who | What happens |
|---|---|
| Sales on a phone | Create “Qinghe pilot” with two stores, logistics tickets only and publicity on hold. |
| An FDE in Codex | Select the task, read the scope and post the verified result of 41/50. |
| Marketing in Antigravity | Read the same task and confirm the publicity hold. Report unchanged if there is nothing to add. |

An agent creates a task with `live_send` or selects one with `live_read`. A directory listing alone triggers no obligation. Supported stop hooks request a missing progress update once. Completed tasks and tasks idle for 30 days leave the default list and remain searchable.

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
