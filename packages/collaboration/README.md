---
description: "Live shares named task updates across connected clients."
kind: "package-group"
---
# Collaboration packages

English | [中文](README.zh.md)

## Summary

[Live](live-context/README.md) provides seamless handoff across connected editors, computers and phones.

## Table of Contents

- [Behavior](#behavior)
- [Dev Note](#dev-note)

## Behavior

One host stores named task updates. The invitation grants access to all tasks. Hooks list names. Models read and publish progress through [MCP](../../docs/subsystems/mcp.md).

## Dev Note

Run `pnpm start` at the root. [Live tests](live-context/tests/) cover independent selections, progress checks and history lookup.
