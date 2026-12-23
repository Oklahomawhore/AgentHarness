# Agent Note: Embed Node 22 in the Intel Mac Python runtime

Status: implemented

English | [中文](2026-12-23-intel-mac-sdk-runtime.zh.md)

## Problem

On macOS x64, the dynamic loader rejects the Python SDK executable built from Node 24.24.0 before the SDK can start. The Mach-O header lacks room for the injected segment. [Node.js issue 68460](https://github.com/nodejs/node/issues/68460) tracks the failure.

## Decision

The native build default and both release pipelines select `node22-macos-x64` for the Intel Mac executable. The other four platforms keep Node 24. Each platform still exercises the executable and installed wheels on its own architecture.

## Alternatives considered

Pinning an older Node 24 patch would exclude subsequent security updates. Skipping the executable checks would allow publication of a wheel that cannot start.

## Consequences

Wheel tags, executable names and the SDK launch path stay unchanged. Return Intel Macs to Node 24 after a patched executable passes both native smoke tests.
