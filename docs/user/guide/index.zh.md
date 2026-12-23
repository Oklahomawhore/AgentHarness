# 使用 AgentHarness Live

[English](index.md) | 中文

用同一个任务名连接不同工具。Live 保存主动提交的任务进度，普通问答留在各自的编辑器中。

## 1. 启动 Live

安装后运行 `agentharness`。使用解压的便携包时，Windows 运行 `start.cmd`，macOS 或 Linux 运行 `./start.sh`。从[源码](../../development.zh.md)启动用 `pnpm start`。

终端会列出检测到的工具。必要时重新打开编辑器。在 Codex 的 `/hooks` 核对安装路径，信任 `UserPromptSubmit` 和 `Stop`。默认只显示任务名，详情由模型调用 Live 工具读取。

## 2. 管理后台服务

`agentharness status` 查看状态。新装工具后再运行一次 `agentharness` 即可扫描。`agentharness stop` 停止共享，撤回未经修改的 Live 配置。源码环境用 `pnpm start status` 和 `pnpm start stop`。冲突处理和手动配置见 [Live 指南](../../../packages/collaboration/live-context/README.zh.md)。

## 3. 配对手机或另一台电脑

在可信局域网或 VPN 中，先停止本机服务，再运行 `agentharness start --host 0.0.0.0` 或 `pnpm start --host 0.0.0.0`。打开电脑上的私有文件 `open.html`，选择「连接设备」，用手机扫码。电脑需保持唤醒。HTTP 明文传输，**持有邀请链接即可读写全部历史。**

## 4. 验证一次接力

从手机向「青禾试点」写入一条更新。在另一编辑器中让模型读取这个任务。模型可用 `live_send` 提交进度或标记 `unchanged`。普通聊天无需执行这些操作。

在源码目录运行 `pnpm dsh web` 可启动本机 Harness 聊天应用。按[第一个插件](../develop/basic/index.zh.md)教程为应用添加插件。实现细节见[架构文档](../../architecture.zh.md)和[设计白皮书](../../whitepaper.zh.md)。
