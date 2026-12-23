#!/usr/bin/env node
/** Generate a public npm bootstrap package from checksummed portable artifacts. */
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseStageArguments, stagePortableRelease, validateReleaseBaseUrl } from './agentharness-stage-portable-release.mjs'

const root = resolve(import.meta.dirname, '..')
try {
  const options = parseStageArguments(process.argv.slice(2))
  if (!validateReleaseBaseUrl(options.baseUrl).startsWith('https://')) throw new Error('public npm packages require an HTTPS artifact origin')
  const release = await stagePortableRelease(options)
  const output = resolve(release.output, 'npm')
  await mkdir(output)
  const files = ['bin.mjs']
  await cp(resolve(root, 'scripts/agentharness-npx-bin.mjs'), resolve(output, 'bin.mjs'))
  for (const source of Object.values(release.installers)) {
    const name = source.endsWith('.ps1') ? 'install.ps1' : 'install.sh'
    await cp(source, resolve(output, name))
    files.push(name)
  }
  await cp(resolve(root, 'LICENSE'), resolve(output, 'LICENSE'))
  const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))
  const engines = manifest.engines
  await writeFile(resolve(output, 'package.json'), `${JSON.stringify({
    name: '@sandboxbreak/agentharness', version: release.version, type: 'module', license: 'MIT',
    author: 'Wangshu Zhu',
    repository: { type: 'git', url: 'git+https://github.com/Oklahomawhore/AgentHarness.git' },
    description: 'AgentHarness Live · 无感 handoff across editors and phones',
    bin: { 'agentharness': 'bin.mjs' }, files, engines,
    publishConfig: { access: 'public' },
  }, null, 2)}\n`)
  await writeFile(resolve(output, 'README.md'), "# AgentHarness Live · 无感 handoff\n\nRun `npx --yes @sandboxbreak/agentharness` to install the pinned Live release. The installer verifies the SHA-256 digest and includes Node.js. macOS and Linux require curl, tar and sha256sum or shasum. Windows x64 requires PowerShell and tar.\n\nRun `agentharness` to connect installed editors in the background. Use `agentharness status` to check Live and `agentharness stop` to disconnect. For phones, restart with `agentharness start --host 0.0.0.0` only on a trusted LAN or VPN. Treat the invitation file as private. Every connected client can read and write all shared messages and notes.\n")
  process.stdout.write(`Public npm package: ${output}\nRun npm pack in that directory, inspect the tarball, then publish when the HTTPS artifacts are available.\n`)
} catch (error) {
  process.stderr.write(`agentharness-stage-npx: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
}
