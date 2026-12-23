# AgentHarness Live

English | [中文](README.zh.md)

## Continue in another window

From a [source checkout with dependencies installed](../docs/development.md), run `pnpm start`. Live connects supported local editors in the background. Close the terminal and continue in either window. Run `pnpm start status` to check the host or `pnpm start stop` to detach. Only other devices need an invitation. **Anyone with the invitation can read and write the full shared history.**

[Connect two editors or a phone](../packages/collaboration/live-context/README.md). One client posts a named task update and the next reads it on demand. Hooks list task names and check progress for selected work.

## Source

The [root startup command](../package.json) selects the [Live profile](../packages/collaboration/live-context/cordis.patch.yml). The [Web profile](../packages/bundle/web-app/cordis.patch.yml) runs separately.
