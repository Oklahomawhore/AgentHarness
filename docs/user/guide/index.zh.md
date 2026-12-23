# 使用 AgentHarness Live

[English](index.md) | 中文

在 Claude 起草，到 Codex 接着写。Live 在回答生成前就保存公开提问。即使原工具额度耗尽，另一个已连接的窗口也能在下次提问时接上。

## 1. 启动 Live

安装后运行 `agentharness`。使用解压的便携包时，Windows 运行 `start.cmd`，macOS 或 Linux 运行 `./start.sh`。从[源码](../../development.zh.md)启动用 `pnpm start`。

终端会列出发现的工具。按工具提示重新打开窗口、确认信任钩子，之后照常使用。电脑上的工具共享公开问答无需浏览器、邀请链接或模型密钥。**接入后，钩子生效的窗口会跨项目共享公开提问和最终回答。**

## 2. 管理后台服务

`agentharness status` 查看状态。新装工具后再运行一次 `agentharness` 即可扫描。`agentharness stop` 停止共享，撤回未经修改的 Live 配置。源码环境用 `pnpm start status` 和 `pnpm start stop`。冲突处理和手动配置见 [Live 指南](../../../packages/collaboration/live-context/README.zh.md)。

## 3. 配对手机或另一台电脑

在可信局域网或 VPN 中，先停止本机服务，再运行 `agentharness start --host 0.0.0.0` 或 `pnpm start --host 0.0.0.0`。打开电脑上的私有文件 `open.html`，选择「连接设备」，用手机扫码。电脑需保持唤醒。HTTP 明文传输，**持有邀请链接即可读写全部历史。**

## 4. 验证一次接力

用手机发一句「青禾试点暂停对外宣传」。在已启用钩子的编辑器里问「试点有什么变化？」。助手可以存一条名叫「青禾」的笔记，也可以搜索原话。每个窗口都可以跟进多项工作。

在源码目录运行 `pnpm dsh web` 可启动本机 Harness 聊天应用。按[第一个插件](../develop/basic/index.zh.md)教程为应用添加插件。实现细节见[架构文档](../../architecture.zh.md)和[设计白皮书](../../whitepaper.zh.md)。
