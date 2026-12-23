# Agent Note: 项目更名为 Harness³

Status: implemented

[English](2026-12-23-harness3-project-name.md) | 中文

## Problem

仓库、安装命令、网站与手机端需要统一名称。终端输入上标不方便，现有编辑器接入也依赖已保存的标识。

## Decision

文档和界面使用 Harness³，GitHub 仓库、新安装命令与便携包产品标识使用 `harness3`，本机服务仍叫 Live。保留 npm 包名、发布工作流文件名、归档文件名与编辑器配置键。中英文首页共享品牌图，展示同一个虚构试点。

## Alternatives considered

更换 npm 包名需要重新发布和配置所有权。修改已保存的钩子标识会让旧注册与新注册共存，导致重复调用。

## Consequences

已发布版本保留原有命令。发布新版本前，需核对 npm 可信发布配置中的仓库名。打包测试检查安装命令、源码链接和 Live 配置。
