# AgentHarness · 无感 handoff

[English](README.md) | 中文

**让不同 AI 工具、电脑和手机围绕同一个任务协作。**

给任务取个名字，同事就能从列表找到它，按需读决策、补进度。**普通对话留在原工具里。** Live 只保存主动写入具名任务的更新。

[接入工具和手机](packages/collaboration/live-context/README.zh.md) · [设计白皮书](docs/whitepaper.zh.md) · [参与贡献](CONTRIBUTING.zh.md)

## 从电脑开始

按[开发指南](docs/development.zh.md)准备源码环境，在仓库根目录启动 Live。

```sh
pnpm start
```

Live 自动发现 Codex、Antigravity、Claude Code、OpenCode 和 WorkBuddy，新的 DeepSeek Harness 会话也会接入。可以关闭终端。在 Codex 输入 `/hooks` 核对 Live 路径，信任 `UserPromptSubmit` 获取任务名，信任 `Stop` 启用进度检查。

用 `pnpm start status` 查看状态，用 `pnpm start stop` 停止服务并撤回未经修改的 Live 配置。安装新工具后，再运行一次 `pnpm start` 就会重新扫描。

**只有跨设备才需要配对。** 手机和电脑在同一可信局域网或 VPN 时，先停止本机服务，改用 `pnpm start --host 0.0.0.0`。在电脑上打开启动时列出的私有文件 `open.html`，选择「连接设备」扫码。持有链接即可读写全部共享历史。

## 三个人怎么接着做

| 谁在工作 | 发生了什么 |
|---|---|
| 销售在手机上 | 创建「青禾试点」，写明只看两家门店的物流工单，暂停对外宣传。|
| FDE 在 Codex 里 | 选中「青禾试点」，读取范围，写入复核结果 41/50。|
| 营销在 Antigravity 里 | 按名读取同一个任务，确认宣传仍暂停。没有新进展时可标记「无变化」。|

模型用 `live_send` 创建任务，或用 `live_read` 选定任务。只看到目录不会触发检查。已选任务缺少进度时，支持继续执行的结束钩子最多提醒一次。已完成或 30 天未更新的任务退出默认列表，仍可搜索。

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
