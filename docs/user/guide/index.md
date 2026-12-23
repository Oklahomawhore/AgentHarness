# Use AgentHarness Live

English | [中文](index.zh.md)

Share a named task across tools. Live saves explicit task updates. Your questions and model replies stay in their own editors.

## 1. Start Live

Run `agentharness`, or use `start.cmd` on Windows and `./start.sh` on macOS or Linux from a portable archive. From a [source checkout](../../development.md), run `pnpm start`.

The terminal lists detected editors. Reload them if necessary. In Codex, open `/hooks`, verify the installation path and trust `UserPromptSubmit` and `Stop`. Only task names appear automatically. Use the Live tools for details.

## 2. Manage the background process

Use `agentharness status` to check it. Run `agentharness` again to find newly installed tools. Use `agentharness stop` to stop sharing and remove unchanged Live entries. In a checkout, use `pnpm start status` and `pnpm start stop`. The [Live guide](../../../packages/collaboration/live-context/README.md) covers conflicts and manual settings.

## 3. Pair a phone or another computer

On a trusted LAN or VPN, stop the current host and run `agentharness start --host 0.0.0.0` or `pnpm start --host 0.0.0.0`. Open the private `open.html` shortcut, choose **Connect device** and scan the QR code. Keep the computer awake. HTTP traffic is unencrypted. **Anyone with the invitation can read and write the entire history.**

## 4. Check a handoff

Post an update to “Qinghe pilot” from the phone. In another editor, ask the agent to read that task. It can post progress with `live_send` or report `unchanged`. A normal chat does neither.

To run the local Harness chat app from a source checkout, use `pnpm dsh web`. Follow [Your first plugin](../develop/basic/index.md) to add a plugin to the app. See the [architecture](../../architecture.md) and [design paper](../../whitepaper.md) for technical details.
