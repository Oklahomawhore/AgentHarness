# Agent Note: Intel Mac 的 Python 运行时内嵌 Node 22

Status: implemented

[English](2026-12-23-intel-mac-sdk-runtime.md) | 中文

## Problem

在 macOS x64 上，动态加载器会在 SDK 启动前拒绝用 Node 24.24.0 打包的 Python SDK 可执行程序。Mach-O 头部空间不足以容纳注入的段。[Node.js 问题 68460](https://github.com/nodejs/node/issues/68460) 跟踪了这一故障。

## Decision

本机构建默认值和两条发布流水线都为 Intel Mac 可执行程序选择 `node22-macos-x64`，其他四个平台继续使用 Node 24。各平台仍在对应架构上测试可执行程序以及安装后的 wheel。

## Alternatives considered

固定到较早的 Node 24 补丁版本会错过后续安全更新。跳过可执行程序检查可能导致无法启动的 wheel 被发布。

## Consequences

wheel 标签、可执行程序名称和 SDK 启动路径保持不变。修复后的 Node 24 可执行程序通过两项原生冒烟测试后，再将 Intel Mac 切回 Node 24。
