---
description: "Live shares public turns and optional named notes across connected clients."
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

One host stores public prompts, final answers and named notes. The invitation grants access to all shared text. Hooks fetch updates at the next prompt. Models can search, read and write through [MCP](../../docs/subsystems/mcp.md).

## Dev Note

Run `pnpm start` from the repository root. The [Live tests](live-context/tests/) cover concurrent windows and interrupted turns.
