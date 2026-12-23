# Use AgentHarness Live

English | [中文](index.zh.md)

Start a draft in Claude and continue in Codex. Live records each public prompt before the answer arrives. Another connected window can pick it up on the next prompt, even if the original tool runs out of quota.

## 1. Start Live

Run `agentharness`, or use `start.cmd` on Windows and `./start.sh` on macOS or Linux from a portable archive. From a [source checkout](../../development.md), run `pnpm start`.

The terminal lists detected editors. Reopen them if needed and review any trust prompts. Work in the editors as usual. No browser, invitation or model key is required to share public turns on this computer. **Every connected window shares public questions and answers across projects.**

## 2. Manage the background process

Use `agentharness status` to check it. Run `agentharness` again to find newly installed tools. Use `agentharness stop` to stop sharing and remove unchanged Live entries. In a checkout, use `pnpm start status` and `pnpm start stop`. The [Live guide](../../../packages/collaboration/live-context/README.md) covers conflicts and manual settings.

## 3. Pair a phone or another computer

On a trusted LAN or VPN, stop the current host and run `agentharness start --host 0.0.0.0` or `pnpm start --host 0.0.0.0`. Open the private `open.html` shortcut, choose **Connect device** and scan the QR code. Keep the computer awake. HTTP traffic is unencrypted. **Anyone with the invitation can read and write the entire history.**

## 4. Check a handoff

Post “The customer paused publicity for the Qinghe pilot” from your phone. In an editor with hooks enabled, ask “What changed about the pilot?” An assistant can save a note called “Qinghe” or search the original wording. Each connected window can follow multiple tasks.

To run the local Harness chat app from a source checkout, use `pnpm dsh web`. Follow [Your first plugin](../develop/basic/index.md) to add a plugin to the app. See the [architecture](../../architecture.md) and [design paper](../../whitepaper.md) for technical details.
