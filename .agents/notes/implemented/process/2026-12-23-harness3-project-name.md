# Agent Note: Name the project Harness³

Status: implemented

English | [中文](2026-12-23-harness3-project-name.zh.md)

## Problem

The repository, installed launcher, website and mobile client need one name. A literal superscript is inconvenient in terminal commands, and existing editor registrations use saved identifiers.

## Decision

Use Harness³ in prose and interfaces, `harness3` for the GitHub repository, new launcher and portable product identifier, and Live for the local service. Keep the npm package, release workflow filename, archive filenames and editor keys stable. The English and Chinese landing pages share a wordmark and show the same fictional pilot.

## Alternatives considered

Renaming the npm package would require a separate publication and ownership setup. Changing saved hook identifiers would let the previous registrations coexist with new ones and duplicate calls.

## Consequences

Existing releases keep their original commands. Before publishing a new version, verify the npm trusted publisher against the renamed repository. The packaging tests check the installer command, source link and Live profile.
