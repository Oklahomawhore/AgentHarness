# AgentHarness · 无感 handoff

[English](README.md) | 中文

**在 Claude 里问第一句，到 Codex 里直接问下一句。** 换工具、换设备、换同事，都能接着做。

启用 Live 钩子后，提问提交时就会保存。即使一个工具突然耗尽额度，另一个窗口也能在你下次提问时看到这个问题。两个窗口可以同时工作，随时切回。

[接入工具和手机](packages/collaboration/live-context/README.zh.md) · [设计白皮书](docs/whitepaper.zh.md) · [参与贡献](CONTRIBUTING.zh.md)

## 从电脑开始

按[开发指南](docs/development.zh.md)准备源码环境，在仓库根目录启动 Live。

```sh
pnpm start
```

Live 在后台常驻，自动发现并配置 Codex、Antigravity、Claude Code、OpenCode 和 WorkBuddy，本项目的 DeepSeek Harness 新会话也会自动接入。可以关掉终端，按需重启编辑器。在 Codex 里输入 `/hooks`，核对 Live 安装路径后，信任 `UserPromptSubmit` 和 `Stop`。**已接入窗口会跨项目共享公开提问与最终回答。** 共享本身无需模型密钥。

用 `pnpm start status` 查看状态，用 `pnpm start stop` 停止服务并撤回未经修改的 Live 配置。安装新工具后，再运行一次 `pnpm start` 就会重新扫描。

**只有跨设备才需要配对。** 手机和电脑在同一可信局域网或 VPN 时，先停止本机服务，改用 `pnpm start --host 0.0.0.0`。在电脑上打开启动时列出的私有文件 `open.html`，选择「连接设备」扫码。持有链接即可读写全部共享历史。

## 三个人怎么接着做

| 谁在工作 | 发生了什么 |
|---|---|
| 销售在手机上 | 客户把验收范围缩到两家门店，只看物流工单，暂停宣传。 |
| FDE 在 Codex 里 | 下一次提问时看到变更，复核出 41/50，把结论写入「青禾家居」。 |
| 营销在 Claude Code 里 | 在新会话中按名称找到笔记，搜索「暂停宣传」核对销售原话。 |

全程可以不建任务。需要整理时，模型或人给笔记取个名字即可。一个窗口可以同时查阅多个任务。Live 保留公开问答、消息和笔记，不采集私有推理、草稿、文件或工具日志。

<a id="run"></a>
## 其他运行方式

从[发布页](https://github.com/Oklahomawhore/AgentHarness/releases)选择标有 Live 的便携包。解压后在 Windows 运行 `start.cmd`，在 macOS 或 Linux 运行 `./start.sh`。安装后直接运行 `agentharness`。详见[接力示例](docs/user/guide/index.zh.md)和[发行说明](docs/public-release.zh.md)。

## 项目与上游

AgentHarness 是由初创公司算法工程师 **Wangshu Zhu** 独立维护的项目。**本项目及作者均不隶属于 DeepSeek，也未获得 DeepSeek 的官方背书。**

项目基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 和 [Cordis](https://github.com/cordiverse/cordis) 构建，保留上游包名与插件架构；[上游来源说明](UPSTREAM.zh.md)记录固定的版本和归属信息。模型访问使用你自己的凭据。

<a id="run-from-source"></a>
## 参与和开发

从源码运行见[开发指南](docs/development.zh.md)。短期主题分支通过 PR（Pull Request）合入唯一开发主线 `main`；发布时为经过验证的提交打版本 tag。[贡献指南](CONTRIBUTING.zh.md)说明具体流程。欢迎提供可复现的上下文交接示例、安装问题报告，以及文档改进。在 [Issue](https://github.com/Oklahomawhore/AgentHarness/issues) 和 [PR](https://github.com/Oklahomawhore/AgentHarness/pulls) 中请移除密钥及私人数据。Agent 应遵守 [AGENTS.md](AGENTS.md)。

## 许可证

[MIT](LICENSE) · AgentHarness 版权所有 © 2026 **Wangshu Zhu**。上游及第三方版权声明见 [Third-Party Notices](THIRD_PARTY_NOTICES.md)。
