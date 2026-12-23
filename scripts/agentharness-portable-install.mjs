#!/usr/bin/env node
/** Install the final archive over loopback with the platform's published installer and run the installed shim. */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { createLanReleaseServer } from './agentharness-serve-lan-release.mjs'
import { stagePortableRelease } from './agentharness-stage-portable-release.mjs'

const home = await mkdtemp(join(tmpdir(), 'Live installation '))
const site = join(home, 'site')
const bin = join(home, 'bin')
const install = join(home, 'app')
const token = 'installer-test'
const server = createLanReleaseServer(site, token)
const run = promisify(execFile)
const windows = process.platform === 'win32'
const env = {
  ...process.env,
  HOME: home, DSH_HOME: join(home, 'dsh'), USERPROFILE: home,
  AGENTHARNESS_BIN_DIR: bin, AGENTHARNESS_INSTALL_ROOT: install,
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseUrl = 'http://127.0.0.1:' + server.address().port + '/' + token
  await stagePortableRelease({ baseUrl, out: site, artifacts: [process.argv[2]] })
  await mkdir(env.DSH_HOME)
  const options = { env, cwd: home, windowsHide: true, timeout: 480000 }
  const check = windows
    ? await run('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', [
      '$ErrorActionPreference = "Stop"',
      '$ProgressPreference = "SilentlyContinue"',
      'Invoke-RestMethod ' + baseUrl + '/install.ps1 | Invoke-Expression',
      '& (Join-Path $env:AGENTHARNESS_BIN_DIR "agentharness.cmd") status',
      'exit $LASTEXITCODE',
    ].join('\n')], options)
    : await run('sh', ['-ec', 'curl -fsSL ' + baseUrl + '/install.sh | sh\n"$AGENTHARNESS_BIN_DIR/agentharness" status'], options)
  assert.match(check.stdout, /Live stopped/u)
  const { stdout } = await run(process.execPath, [
    join(import.meta.dirname, 'agentharness-portable-live-e2e.mjs'), join(install, 'current'),
  ], options)
  process.stdout.write(stdout)
} finally {
  await server[Symbol.asyncDispose]()
  await rm(home, { recursive: true, force: true })
}
