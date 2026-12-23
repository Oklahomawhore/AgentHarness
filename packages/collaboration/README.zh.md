---
description: "Live 在已连接的客户端之间共享公开问答与可选的具名笔记。"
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

一台主机保存公开问题、最终回答和具名笔记。邀请链接授予全部共享文本的访问权。钩子在下次提问时获取更新。模型可以通过 [MCP](../../docs/subsystems/mcp.zh.md) 搜索、读取和写入。

<a id="dev-note"></a>

## 开发备注

在仓库根目录运行 `pnpm start`。[Live 测试](live-context/tests/)覆盖窗口并发和未完成的问答。
