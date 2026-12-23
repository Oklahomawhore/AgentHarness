# Harness³ Live releases

English | [中文](public-release.zh.md)

This reference covers the Live installer, portable archives and npm bootstrap for [Oklahomawhore/harness3](https://github.com/Oklahomawhore/harness3).

## User installation

`npx --yes @sandboxbreak/agentharness` downloads the archive pinned by that npm version and checks its SHA-256 digest before installation. Running npx requires Node.js. macOS and Linux also require curl, tar and either sha256sum or shasum. Windows x64 requires PowerShell and tar. The archive includes Node.js, the `dsh --profile live` runtime, mobile page and client adapters. A direct download can run from the extracted directory with `./start.sh` or `start.cmd`.

The Harness³ installer provides `harness3`. Earlier AgentHarness releases use `agentharness`. Run `harness3` to start the background host on `127.0.0.1:43127` and configure installed editors. Use `harness3 status` to check the host and `harness3 stop` to remove unchanged entries and stop sharing. For other devices on a trusted LAN or VPN, restart with `harness3 start --host 0.0.0.0` and open the private browser shortcut. Anyone with the invitation can read and write the shared history. See the [Live guide](../packages/collaboration/live-context/README.md) for client settings.

## Automatic releases

The [release workflow](../.github/workflows/agentharness-release.yml) publishes stable `vMAJOR.MINOR.PATCH` tags. It checks that the tagged commit is reachable from `main`. Follow the [branch workflow](development.md#agentharness-branch-workflow) to tag the exact reviewed and verified commit. The tag supplies the archive and npm version on each run.

The [portable workflow](../.github/workflows/agentharness-portable.yml) builds on macOS arm64/x64, Linux arm64/x64 and Windows x64. Each runner installs its own archive over loopback, verifies access to the mobile page and reads a note from another client using a generated MCP command. After all five pass, the release job uploads the archives, installers, npm tarball, manifest and SHA256SUMS to a draft GitHub Release, publishes it and checks the asset names.

If the published Release is missing assets, dispatch the same workflow manually with the successful tag run ID as `repair_run_id` and its stable tag as `repair_tag`. The repair job verifies that the release is public, checks out its tag and uses that version’s staging scripts to process the five original archives. It recreates the npm bootstrap and checksums, uploads only absent files and verifies the asset names. Manual dispatch does not rebuild the runtime or publish a new version.

The npm bootstrap’s installers download archives from `https://github.com/Oklahomawhore/harness3/releases/download/v<version>/`. To reproduce staging locally, supply a Live archive from `pnpm run pack:agentharness-portable`.

```sh
pnpm run stage:agentharness-npx -- \
  --artifact dist/agentharness-portable/agentharness-darwin-arm64.tgz \
  --out dist/agentharness-public-release \
  --base-url https://github.com/Oklahomawhore/harness3 --github
```

Repeat `--artifact` for other targets. Local builds can set `AGENTHARNESS_RELEASE_VERSION` without changing workspace package versions. Omit `--github` for static hosting. To share an installer over trusted LAN HTTP, use `pnpm run serve:agentharness-portable`. Share the private Live invitation separately.

## npm authentication

Automatic GitHub Releases use the workflow's `GITHUB_TOKEN`, without a personal token. The npm user `sandboxbreak` owns the `@sandboxbreak` scope. Before the first npm release after the rename, verify that the package’s [Trusted Publisher](https://docs.npmjs.com/trusted-publishers/) authorizes `Oklahomawhore/harness3` and `agentharness-release.yml` to publish `@sandboxbreak/agentharness` directly. The npm job has `id-token: write` and does not receive `NPM_TOKEN`; set the repository variable `AGENTHARNESS_NPM_PUBLISH` to `true` to enable it on tag runs.

The npm job downloads the exact released tarball after GitHub publication, checks SHA256SUMS and publishes with provenance and the `latest` tag. An existing version passes only when its registry integrity matches the released tarball. npm failure does not delete the GitHub Release; rerun the failed job after correcting authentication. Newly published versions may take several minutes to become installable while npm scans them. See [npm Trusted Publishing documentation](https://docs.npmjs.com/trusted-publishers/) for authentication rules.

## Source disclosure

The root `.env` is local-only; `.env.example` contains no API key. This public repository starts with fresh Git history. When exporting another source checkout, revoke any exposed credentials; removing a file from its current index does not remove past commits, tags or other refs. Export source without old Git metadata:

```sh
pnpm run export:agentharness-public
```

The exporter creates a new `dist/agentharness-public-source` directory from tracked and non-ignored working-tree files, preserving internal symlinks, excluding environment files and Git metadata, and rejecting recognized credentials and exact local secret values. It refuses an existing output directory. Inspect the adjacent audit JSON and initialize a new repository inside the export; do not push the original repository's branches, tags or mirror. The heuristic scanner is not a comprehensive secret audit, and this export intentionally discards upstream Git history while preserving license and attribution files.

Internal acceptance repository URLs are explicit environment variables. The optional Azure provider workflow uses the repository variable `DSH_PI_AI_OPENAI_BASE_URL`. Upstream issue, community, release and documentation links still identify upstream; configure your fork's support channels and release workflows after the GitHub repository is created. Review recorded diagnostics, browser snapshots, Agent Notes and screenshots for personal or business information before making the repository public.
