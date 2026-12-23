# AgentHarness Live

[English](README.md) | 中文

## 换个窗口接着做

在[安装好依赖的源码仓库](../docs/development.zh.md)运行 `pnpm start`。Live 会在后台自动接入本机支持的工具。关掉终端，直接回到任一窗口继续。用 `pnpm start status` 查看状态，用 `pnpm start stop` 停止并断开。仅跨设备需要配对。**持有邀请链接的人可以读写全部共享历史。**

[连接编辑器或手机](../packages/collaboration/live-context/README.zh.md)。一个客户端写入具名任务的进度，另一端按需读取。钩子列出任务名，并检查本轮选中任务的进度。

## 源码入口

[根目录启动命令](../package.json)使用 [Live profile](../packages/collaboration/live-context/cordis.patch.yml)。[Web profile](../packages/bundle/web-app/cordis.patch.yml) 可独立运行。
