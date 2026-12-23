# AgentHarness Live

English | [中文](README.zh.md)

## Continue in another window

From a [source checkout with dependencies installed](../docs/development.md), run `pnpm start`. Live connects supported local editors in the background. Close the terminal and continue in either window. Run `pnpm start status` to check the host or `pnpm start stop` to detach. Only other devices need an invitation. **Anyone with the invitation can read and write the full shared history.**

[Connect two editors or a phone](../packages/collaboration/live-context/README.md). Ask a question in one editor, then continue in the other. With hooks enabled, each editor receives recent public turns from the other on its next prompt. You can leave the task unnamed.

## Source

The [root startup command](../package.json) selects the [Live profile](../packages/collaboration/live-context/cordis.patch.yml). The [Web profile](../packages/bundle/web-app/cordis.patch.yml) runs separately.
