# ![Harness³](assets/harness3.webp)

[English](README.md) | 中文

<p align="center"><strong>无感 handoff，让不同 AI 工具、同事和设备接着做同一个任务。</strong></p>
<p align="center">
  <a href="https://github.com/Oklahomawhore/harness3/actions/workflows/ci.yml"><img alt="主分支 CI" src="https://github.com/Oklahomawhore/harness3/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="docs/user/guide/index.zh.md"><img alt="快速上手" src="https://img.shields.io/badge/Guide-Quick_start-265DE8"></a>
  <a href="docs/whitepaper.zh.md"><img alt="工作原理" src="https://img.shields.io/badge/Design-How_it_works-F05A2A"></a>
  <a href="LICENSE"><img alt="MIT 许可证" src="https://img.shields.io/badge/License-MIT-F5BC18"></a>
</p>

**在 Codex 开始，在 Antigravity 接着做。** 同事还在排查问题时，你就可以从自己的窗口读取他分享的最新进展，接着写通知。Harness³ 通过本地服务 Live 共享任务更新，普通对话留在各自的窗口里。

![动画演示：同事在 Codex 核对青禾试点，另一位同事在 Antigravity 读取进展并起草通知](assets/handoff.zh.webp)

16 秒动画演示 · [中文视频](assets/handoff.zh.mp4) · [英文视频](assets/handoff.mp4)

<a id="run-from-source"></a>
## 快速上手

在准备运行 Live 的电脑上安装 [Node.js 和 pnpm](docs/development.zh.md)。

```sh
git clone https://github.com/Oklahomawhore/harness3.git
cd harness3
pnpm install
pnpm start
```

Live 在后台常驻，自动发现 **Codex、Antigravity、Claude Code、OpenCode、WorkBuddy**，并接入新的 **DeepSeek Harness** 会话。在 Codex 打开 `/hooks`，核对 Live 的安装路径，按提示信任 `UserPromptSubmit` 和 `Stop`。已打开的编辑器可能需要重新加载。

<a id="run"></a>

运行 `pnpm start status` 查看状态，安装新工具后用 `pnpm start` 重新发现，运行 `pnpm start stop` 断开连接。若使用[便携版](https://github.com/Oklahomawhore/harness3/releases)，请解压标有 Live 的包，在 Windows 运行 `start.cmd`，在 macOS 或 Linux 运行 `./start.sh`。安装命令见[发行指南](docs/public-release.zh.md)。

## 用三个窗口试一次协作

在每个窗口里提到同一个任务名。下面的试点和数据均为虚构示例。

| 工作场景 | 可以这样说 |
| --- | --- |
| 销售 · 手机 | “创建任务 **青禾试点**。范围是两家门店的物流工单。客户批准前暂停对外宣传。” |
| FDE · Codex | “读取 **青禾试点**，补上抽检结果。50 条工单通过了 41 条，剩下 9 条待复核。” |
| 营销 · Antigravity | “读取 **青禾试点**，现在能对外发布结果吗？如果进度没变，就标记本轮无变化。” |

营销可以直接说清楚**为什么还不能发布**，无需翻看销售的聊天记录。三个窗口可以同时保持打开。

## 哪些内容会共享

- **发现任务**。提问时，钩子只带入活跃任务名。已完成或 30 天没有更新的任务仍可用 `live_list` 搜索。
- **选择任务**。模型用 `live_read` 读取指定任务，或用 `live_send` 创建任务。同一个窗口可以参与多个任务。
- **更新进度**。只有主动提交的任务更新会进入共享记录。选中任务后若缺少进度，支持继续执行的结束钩子会提醒一次。模型也可以说明本轮无变化。

## 连接手机或另一台电脑

本机工具无需配对。在可信局域网或 VPN 内，先停止服务，再运行 `pnpm start --host 0.0.0.0`。打开启动时列出的私有 `open.html` 文件，选择「连接设备」。保持电脑唤醒。**持有邀请链接的人可以读写全部共享任务。** HTTP 流量未经加密。

[客户端接入](packages/collaboration/live-context/README.zh.md) · [任务协议](docs/whitepaper.zh.md) · [参与贡献](CONTRIBUTING.zh.md) · [反馈问题](https://github.com/Oklahomawhore/harness3/issues)

## 项目与许可

Harness³ 原名 AgentHarness，由 **Wangshu Zhu** 独立维护，基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 和 [Cordis](https://github.com/cordiverse/cordis) 构建。项目及作者均不隶属于 DeepSeek 或 Google，也未获得其官方背书。各工具沿用你自己的模型凭据。

[MIT 许可证](LICENSE) · [上游来源](UPSTREAM.zh.md) · [第三方声明](THIRD_PARTY_NOTICES.md) · [Agent 指南](AGENTS.md)
