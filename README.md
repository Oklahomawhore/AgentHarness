# ![Harness³](assets/harness3.webp)

English | [中文](README.zh.md)

<p align="center"><strong>Seamless handoff across AI tools, teammates and devices.</strong></p>
<p align="center">
  <a href="https://github.com/Oklahomawhore/harness3/actions/workflows/ci.yml"><img alt="CI on main" src="https://github.com/Oklahomawhore/harness3/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="docs/user/guide/index.md"><img alt="Quick start" src="https://img.shields.io/badge/Guide-Quick_start-265DE8"></a>
  <a href="docs/whitepaper.md"><img alt="How it works" src="https://img.shields.io/badge/Design-How_it_works-F05A2A"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/License-MIT-F5BC18"></a>
</p>

**Start in Codex. Pick up in Antigravity.** While a teammate investigates a problem, you can read their latest shared update and draft a notice in your own window. Harness³ shares task updates through a local service called Live. Ordinary conversations stay in their own windows.

![Animated demo of a Codex pilot review and a teammate drafting a notice in Antigravity](assets/handoff.webp)

16-second animated demo · [中文 MP4](assets/handoff.zh.mp4) · [English MP4](assets/handoff.mp4)

<a id="run-from-source"></a>
## Quick start

Use [Node.js and pnpm](docs/development.md) on the computer that will host Live.

```sh
git clone https://github.com/Oklahomawhore/harness3.git
cd harness3
pnpm install
pnpm start
```

Live runs in the background. It discovers **Codex, Antigravity, Claude Code, OpenCode and WorkBuddy** and connects new **DeepSeek Harness** sessions. In Codex, open `/hooks`, check the Live path and trust `UserPromptSubmit` and `Stop` if prompted. Reload open editors if needed.

<a id="run"></a>

Run `pnpm start status` to check Live, `pnpm start` to discover newly installed tools or `pnpm start stop` to disconnect. For a [portable release](https://github.com/Oklahomawhore/harness3/releases), extract a Live archive and run `start.cmd` on Windows or `./start.sh` on macOS or Linux. See the [release guide](docs/public-release.md) for installer commands.

## Try one task in three places

Use the same task name in each window. The pilot and numbers below are fictional.

| Where | What to ask |
| --- | --- |
| Sales · phone | “Create **Qinghe pilot**. Two stores, logistics tickets only. Keep publicity on hold until the customer approves.” |
| FDE · Codex | “Read **Qinghe pilot**. Add the result from our sample. 41 of 50 tickets passed. Flag the other nine for review.” |
| Marketing · Antigravity | “Read **Qinghe pilot**. Can we publish the result? If nothing changed, mark this turn unchanged.” |

The last window can explain **why publication is still on hold** without seeing the sales conversation. You can keep all three windows open.

## What gets shared

- **Discover.** A prompt hook shows active task names. Completed tasks and tasks idle for 30 days remain searchable with `live_list`.
- **Choose.** The agent reads one task with `live_read` or creates one with `live_send`. It can work on several tasks in the same window.
- **Update.** Only explicit task updates enter the shared history. For a selected task, supported stop hooks ask once for missing progress. The agent can report no change.

## Connect a phone or another computer

Local tools need no pairing. On a trusted LAN or VPN, stop the host and run `pnpm start --host 0.0.0.0`. Open the private `open.html` shortcut printed at startup and choose **Connect device**. Keep the host awake. **Anyone with the invitation can read and write all shared tasks.** HTTP traffic is unencrypted.

[Client setup](packages/collaboration/live-context/README.md) · [Task protocol](docs/whitepaper.md) · [Contributing](CONTRIBUTING.md) · [Report an issue](https://github.com/Oklahomawhore/harness3/issues)

## Project and license

**Wangshu Zhu** independently maintains Harness³, formerly AgentHarness. It builds on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) and [Cordis](https://github.com/cordiverse/cordis). Neither the project nor its author is affiliated with or endorsed by DeepSeek or Google. Each tool uses your own model credentials.

[MIT](LICENSE) · [Upstream provenance](UPSTREAM.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Agent instructions](AGENTS.md)
