# Agent Note: 便携版验收的依赖与受支持启动路径

Status: implemented
Archived: 2026-12-23

[English](2026-10-24-portable-acceptance-build-dependencies.md) | 中文

## 问题

干净的冻结安装不会仅因另一个工作区包声明了第三方依赖，就为当前文件解析该导入。根目录评估脚本及 CLI（命令行界面）、Web 测试导入 `zod`；缺少所属清单中的声明会使 Host TypeScript 构建在便携版安装测试之前失败。把构建与打包放在同一个 PowerShell 步骤中，会在原生构建命令失败后继续打包，并用缺失产物的诊断掩盖最初错误。

验收调用方还需要使用已安装版本的认证接口：浏览器通过日志中的启动 URL 访问，MCP 使用生成的客户端配置。Windows 当前支持 Web 运行时，但明确不支持私有本地 MCP 设置。

## 决策

[根目录](../../../../package.json)、[CLI](../../../../apps/cli/package.json) 和 [Web](../../../../apps/web/package.json) 清单以工作区现有的版本范围声明 `zod` 开发依赖。锁文件直接记录每个所属包。[便携版验收](../../../../.github/workflows/agentharness-portable.yml) 将 Windows 构建与打包拆成连续的独立步骤，使编译失败阻止打包。

每个声明的便携目标都有原生验收任务。Linux 与 macOS 共用 runner/target 矩阵；打包命令接收该确切目标，发布服务器选择对应归档。原生 runner 不匹配时，打包会失败，不会提供另一个架构的产物。矩阵中的失败保留其他目标继续执行，诊断产物名称包含目标，避免上传冲突。[GitHub runner 参考](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)说明各个固定标签的原生架构。

POSIX 浏览器验收通过已有便携版命令辅助函数取得认证 URL，只报告 origin。特意设置的 CodeBuddy 同名冲突必须显示冲突及接入指引；消息缺失会使验收失败。MCP 流程加载安装器生成的 Cursor 配置，包括其私有描述文件与 Harness home。打包 smoke 从不含源码的便携目录启动 MCP 检查，避免子进程继承源码检出的 dotenv 查找位置。Windows 检查运行时重启和状态、明确的 MCP 不支持指引，以及 Cursor 配置未变。每条 Windows 验证命令都会在下一条命令替换退出码之前检查原生退出码。

浏览器检查从取得资源起持续负责其清理，并等待全部清理完成。清理失败时保留此前的验收失败，不替换其诊断。

## 考虑过的替代方案

**依赖 hoisting 或本机已有安装。** 两者都不会在干净的 pnpm 检出中建立所属包的依赖声明，且都可能掩盖缺失声明。

**保留单一步骤并手动检查退出码。** 独立步骤复用工作流已有的失败传播，保留最初编译错误，无需增加 shell 逻辑。

**另造 MCP 配置或要求 Windows 设置成功。** 合成配置绕过了安装器的实际结果；要求 Windows MCP 设置成功则与当前支持的平台政策冲突。

## 后果

这些声明支持开发脚本和测试，不会把 schema 验证加入两个应用的运行时依赖清单。干净的冻结安装与 Host 构建仍是验证路径；包源码依赖检查并不扫描全部根目录脚本或应用测试。构建成功之后，安装、浏览器及 MCP 验收才能分别证明各自结果。

Linux 与 macOS 从已安装的便携版产物验证经过认证的浏览器和 MCP 流程。Windows 验证安装与运行时管理，不验证 MCP 连通性或浏览器交互。这些任务不证明跨设备可达、付费模型行为或人工沟通减少。本地源码级检查不能代替针对最终 commit 的工作流执行。
