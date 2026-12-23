# Agent Note: Recipient-specific context backends for collaboration scopes

Status: rejected — per-recipient backends require task permissions beyond the trusted connection.

English | [中文](2026-10-02-scope-context-backends.zh.md)

## Problem

A window may work on several tasks. Selecting recipients and a task before publishing can delay sharing or lose the last prompt when a tool runs out of quota.

## Proposal

Choose a context backend for each recipient and generate a separate projection under per-task grants. That requires participant registration and authorization state. For connections that already share all public turns, [Live](../../implemented/architecture/2026-12-18-live-writing.md) records the prompt immediately and lets the model consult named notes as needed.

## Alternatives considered

Live records public turns when they arrive. Each reader can look up relevant messages, including the last unanswered question when no model created a task.
