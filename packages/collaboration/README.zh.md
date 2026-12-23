---
description: "Live 在已连接的客户端之间共享具名任务进度。"
kind: "package-group"
---
# 协作包

[English](README.md) | 中文

## 概述

[Live](live-context/README.zh.md) 支持编辑器、电脑和手机之间的无感 handoff。

## 目录

- [行为](#behavior)
- [开发备注](#dev-note)

<a id="behavior"></a>

## 行为

一台主机保存具名任务进度。连接后可读写全部任务。钩子列出任务名，模型用 [MCP](../../docs/subsystems/mcp.zh.md) 按需读取和写入。

<a id="dev-note"></a>

## 开发备注

在仓库根目录运行 `pnpm start`。[Live 测试](live-context/tests/)覆盖并发选择、进度检查与历史检索。
