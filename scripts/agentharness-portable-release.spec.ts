import { execFileSync, spawn } from 'node:child_process'
import { appendFile, lstat, mkdir, mkdtemp, readFile, readlink, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createLanReleaseServer, detectLanAddress, parseLanArguments } from './agentharness-serve-lan-release.mjs'
import {
  inspectPortableArchive,
  parseStageArguments,
  portableTarget,
  renderInstallScript,
  renderPowerShellInstallScript,
  stagePortableRelease,
  validateReleaseBaseUrl,
} from './agentharness-stage-portable-release.mjs'

const temporaryDirectories: string[] = []
const runningServers: ReturnType<typeof createServer>[] = []

afterEach(async () => {
  await Promise.all(runningServers.splice(0).map(server => new Promise<void>((resolvePromise) => {
    server.close(() => { resolvePromise() })
  })))
  await Promise.all(temporaryDirectories.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

async function temporaryDirectory(prefix = 'agentharness release test '): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), prefix))
  temporaryDirectories.push(directory)
  return directory
}

function installerEnvironment(home: string): NodeJS.ProcessEnv {
  return { HOME: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' }
}

async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolvePromise, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolvePromise)
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('test server did not receive a TCP port')
  await new Promise<void>((resolvePromise) => {
    server.close(() => { resolvePromise() })
  })
  return address.port
}

async function portableArchive(root: string, version = '1.2.3', platform = process.platform, arch = process.arch): Promise<string> {
  const payload = join(root, 'payload')
  await mkdir(join(payload, 'runtime'), { recursive: true })
  const runtimeName = platform === 'win32' ? 'node.exe' : 'node'
  if (platform === 'win32') await writeFile(join(payload, 'runtime', runtimeName), 'fake PE runtime', { mode: 0o755 })
  else if (platform !== process.platform) await writeFile(join(payload, 'runtime', runtimeName), 'fake POSIX runtime', { mode: 0o755 })
  else await symlink(process.execPath, join(payload, 'runtime', runtimeName))
  await mkdir(join(payload, 'lib'))
  await writeFile(join(payload, 'lib', 'bin.js'), 'console.log(JSON.stringify(process.argv.slice(2)))')
  await writeFile(join(payload, 'agentharness-portable.json'), `${JSON.stringify({
    formatVersion: 2, profile: 'live',
    product: 'AgentHarness',
    version,
    platform,
    arch,
    entry: 'lib/bin.js',
    runtime: { node: `runtime/${runtimeName}` },
  })}\n`)
  const archive = join(root, `agentharness-${platform}-${arch}.tgz`)
  execFileSync('tar', ['-czf', archive, '-C', payload, '.'])
  return archive
}

async function listen(server: ReturnType<typeof createServer>, port: number): Promise<void> {
  runningServers.push(server)
  await new Promise<void>((resolvePromise, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolvePromise)
  })
}

async function runCommand(
  command: string, args: readonly string[], env: NodeJS.ProcessEnv,
): Promise<{ status: number; stdout: string; stderr: string }> {
  const child = spawn(command, [...args], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk })
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk })
  const status = await new Promise<number>((resolvePromise, reject) => {
    child.once('error', reject)
    child.once('close', (code) => { resolvePromise(code ?? 1) })
  })
  return { status, stdout, stderr }
}

describe('AgentHarness portable release staging', () => {
  // Match the Windows coverage lane's process-case budget; the child owns its earlier deadline.
  it.skipIf(process.platform !== 'win32')('PowerShell archive paths accept tar roots and reject escapes', () => {
    const cases = [
      { member: '.', rejected: false },
      { member: './', rejected: false },
      { member: './runtime/node.exe', rejected: false },
      { member: 'lib/.cache/file.js', rejected: false },
      { member: 'lib/..cache/file.js', rejected: false },
      { member: 'lib/file..js', rejected: false },
      { member: '目录/文件.js', rejected: false },
      { member: '..', rejected: true },
      { member: '../outside', rejected: true },
      { member: './lib/../../outside', rejected: true },
      { member: 'lib/..', rejected: true },
      { member: 'lib\\..\\outside', rejected: true },
      { member: '/outside', rejected: true },
      { member: '\\outside', rejected: true },
      { member: 'C:\\outside', rejected: true },
      { member: 'C:outside', rejected: true },
      { member: '\\\\server\\share', rejected: true },
    ]
    const installer = renderPowerShellInstallScript({
      baseUrl: 'https://downloads.example.test/agentharness', version: '1.2.3',
      artifacts: { 'win32-x64': { file: 'agentharness-win32-x64.tgz', sha256: 'c'.repeat(64), size: 42 } },
    })
    const start = installer.indexOf('  foreach ($Member in $Members) {')
    const end = installer.indexOf('  $Payload = ', start)
    expect(start).toBeGreaterThan(0)
    expect(end).toBeGreaterThan(start)
    const encoded = Buffer.from(JSON.stringify(cases)).toString('base64')
    const script = [
      '$ErrorActionPreference = "Stop"',
      '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)',
      `$Cases = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}')) | ConvertFrom-Json`,
      '$Results = foreach ($Case in $Cases) {',
      '  $Members = @($Case.member)',
      '  $Rejected = $false',
      '  try {',
      installer.slice(start, end),
      '  } catch {',
      '    if ($_.Exception.Message -ne "archive contains an unsafe path: $($Case.member)") { throw }',
      '    $Rejected = $true',
      '  }',
      '  [pscustomobject]@{ member = $Case.member; rejected = $Rejected }',
      '}',
      'ConvertTo-Json -InputObject @($Results) -Compress',
    ].join('\n')
    const output = execFileSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8', timeout: 30_000,
    })
    expect(JSON.parse(output) as unknown).toEqual(cases)
  }, 90_000)

  it('accepts HTTPS and explicit private LAN HTTP only', () => {
    expect(validateReleaseBaseUrl('https://downloads.example.test/agentharness/')).toBe('https://downloads.example.test/agentharness')
    expect(validateReleaseBaseUrl('http://192.168.8.4:4177/token')).toBe('http://192.168.8.4:4177/token')
    expect(() => validateReleaseBaseUrl('http://example.com/agentharness')).toThrow('HTTPS')
    expect(() => validateReleaseBaseUrl('https://user:secret@example.com/agentharness')).toThrow('credentials')
    expect(portableTarget('darwin', 'arm64')).toBe('darwin-arm64')
    expect(portableTarget('win32', 'x64')).toBe('win32-x64')
    expect(() => portableTarget('win32', 'arm64')).toThrow('unsupported portable target')
    expect(() => renderInstallScript({
      baseUrl: 'https://downloads.example.test/agentharness',
      version: '../bad',
      artifacts: { 'darwin-arm64': { file: 'agentharness-darwin-arm64.tgz', sha256: 'a'.repeat(64), size: 42 } },
    })).toThrow('invalid portable version')
  })

  it('rejects archives without the Live release marker', async () => {
    const fixture = await temporaryDirectory()
    const payload = join(fixture, 'payload')
    const archive = join(fixture, 'unsupported.tgz')
    await mkdir(payload)
    await writeFile(join(payload, 'agentharness-portable.json'), JSON.stringify({
      product: 'AgentHarness', version: '1.2.3', platform: 'linux', arch: 'x64', runtime: { node: 'runtime/node' },
    }))
    execFileSync('tar', ['-czf', archive, '-C', payload, '.'])
    await expect(inspectPortableArchive(archive)).rejects.toThrow('not an AgentHarness Live archive')
  })

  it('stages separate shell and PowerShell installers for one cross-platform release', async () => {
    const fixture = await temporaryDirectory('agentharness cross platform release ')
    const posixArchive = await portableArchive(join(fixture, 'posix'), '1.2.3', 'linux', 'x64')
    const windowsArchive = await portableArchive(join(fixture, 'windows'), '1.2.3', 'win32', 'x64')
    const site = join(fixture, 'site')
    const staged = await stagePortableRelease({
      artifacts: [posixArchive, windowsArchive],
      out: site,
      baseUrl: 'https://downloads.example.test/agentharness',
    })
    expect(staged.installers).toEqual({
      shell: join(site, 'install.sh'),
      powershell: join(site, 'install.ps1'),
    })
    expect(await readFile(join(site, 'install.sh'), 'utf8')).not.toContain('win32-x64)')
    expect(staged.manifest).toMatchObject({ formatVersion: 4, profile: 'live' })
    for (const name of ['install.sh', 'install.ps1']) {
      expect(await readFile(join(site, name), 'utf8')).toContain('--profile live')
    }
    expect(staged.manifest.artifacts).toHaveProperty('linux-x64')
    expect(staged.manifest.artifacts).toHaveProperty('win32-x64')
  })

  it.skipIf(process.platform === 'win32')('stages and installs twice through the exact POSIX curl pipe without Git, pnpm, or system Node', async () => {
    const fixture = await temporaryDirectory()
    const archive = await portableArchive(fixture)
    const inspection = await inspectPortableArchive(archive)
    expect(inspection.target).toBe(`${process.platform}-${process.arch}`)
    const port = await freePort()
    const token = 'abcdefghijklmnop'
    const site = join(fixture, 'site')
    const baseUrl = `http://127.0.0.1:${port}/${token}`
    const staged = await stagePortableRelease({ artifacts: [archive], out: site, baseUrl })
    await listen(createLanReleaseServer(staged.output, token), port)
    const home = join(fixture, 'home with spaces')
    const data = join(home, 'data with spaces')
    const bin = join(home, 'bin with spaces')
    await mkdir(home, { recursive: true })
    const env = {
      ...installerEnvironment(home),
      XDG_DATA_HOME: data,
      AGENTHARNESS_BIN_DIR: bin,
    }
    const command = `curl -fsSL ${baseUrl}/install.sh | sh`
    const first = await runCommand('sh', ['-c', command], env)
    expect(first.status).toBe(0)
    expect(first.stderr).toContain('trusted-LAN HTTP')
    expect(first.stdout).toContain('Installed AgentHarness 1.2.3')
    const cli = await runCommand(join(bin, 'agentharness'), ['setup', '--out', 'with spaces'], env)
    expect(JSON.parse(cli.stdout)).toEqual(['--profile', 'live', 'setup', '--out', 'with spaces'])
    const currentBefore = await readlink(join(data, 'agentharness', 'current'))
    const second = await runCommand('sh', ['-c', command], env)
    expect(second.status).toBe(0)
    expect(second.stdout).toContain('Installed AgentHarness 1.2.3')
    expect(await readlink(join(data, 'agentharness', 'current'))).toBe(currentBefore)
    expect((await lstat(join(bin, 'agentharness'))).mode & 0o111).not.toBe(0)

    const upgradeRoot = join(fixture, 'upgrade')
    const upgradeArchive = await portableArchive(upgradeRoot, '1.2.4')
    const upgradePort = await freePort()
    const upgradeToken = 'ponmlkjihgfedcba'
    const upgradeSite = join(fixture, 'upgrade-site')
    const upgradeBaseUrl = `http://127.0.0.1:${upgradePort}/${upgradeToken}`
    const upgrade = await stagePortableRelease({
      artifacts: [upgradeArchive],
      out: upgradeSite,
      baseUrl: upgradeBaseUrl,
    })
    await listen(createLanReleaseServer(upgrade.output, upgradeToken), upgradePort)
    const upgraded = await runCommand('sh', ['-c', `curl -fsSL ${upgradeBaseUrl}/install.sh | sh`], env)
    expect(upgraded.status).toBe(0)
    expect(upgraded.stdout).toContain('Installed AgentHarness 1.2.4')
    expect(await readlink(join(data, 'agentharness', 'current'))).toContain('versions/1.2.4-')
  })

  it.skipIf(process.platform === 'win32')('leaves the active POSIX version untouched when the archive checksum is wrong', async () => {
    const fixture = await temporaryDirectory('agentharness release negative ')
    const archive = await portableArchive(fixture)
    const port = await freePort()
    const token = 'abcdefghijklmnop'
    const site = join(fixture, 'site')
    const baseUrl = `http://127.0.0.1:${port}/${token}`
    // Each installer scenario owns its listener and artifact root; checksum failure and successful
    // upgrade are independent observations.
    /* jscpd:ignore-start */
    const staged = await stagePortableRelease({ artifacts: [archive], out: site, baseUrl })
    /* jscpd:ignore-end */
    await listen(createLanReleaseServer(staged.output, token), port)
    const home = join(fixture, 'home')
    const env = installerEnvironment(home)
    const command = `curl -fsSL ${baseUrl}/install.sh | sh`
    expect((await runCommand('sh', ['-c', command], env)).status).toBe(0)
    const currentPath = join(home, '.local', 'share', 'agentharness', 'current')
    const currentBefore = await readlink(currentPath)
    const artifactPath = join(site, 'releases', staged.version, staged.manifest.artifacts[`${process.platform}-${process.arch}`]!.file)
    await appendFile(artifactPath, 'corrupt')
    const result = await runCommand('sh', ['-c', command], env)
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('checksum mismatch')
    expect(await readlink(currentPath)).toBe(currentBefore)
  })

  it('refuses to replace a staging directory it does not own', async () => {
    const fixture = await temporaryDirectory('agentharness release ownership ')
    const archive = await portableArchive(fixture)
    const output = join(fixture, 'existing')
    await mkdir(output)
    await writeFile(join(output, 'keep.txt'), 'user data')
    await expect(stagePortableRelease({
      artifacts: [archive],
      out: output,
      baseUrl: 'http://127.0.0.1:4177/abcdefghijkl',
    })).rejects.toThrow('unowned release output')
    expect(await readFile(join(output, 'keep.txt'), 'utf8')).toBe('user data')
  })
  it('detects private LAN addresses and rejects path traversal', async () => {
    expect(detectLanAddress({
      lo0: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '', internal: true, cidr: '127.0.0.1/8' }],
      en0: [{ address: '192.168.9.7', netmask: '255.255.255.0', family: 'IPv4', mac: '', internal: false, cidr: '192.168.9.7/24' }],
    })).toBe('192.168.9.7')
    expect(parseLanArguments(['--', '--port', '4999', '--token', 'abcdefghijkl'])).toMatchObject({ port: 4999, token: 'abcdefghijkl' })
    expect(parseStageArguments([
      '--', '--artifact', '/tmp/agentharness.tgz', '--base-url', 'http://127.0.0.1:4999/abcdefghijkl',
    ])).toMatchObject({
      artifacts: [resolve('/tmp/agentharness.tgz')],
      baseUrl: 'http://127.0.0.1:4999/abcdefghijkl',
    })
    const fixture = await temporaryDirectory('agentharness server test ')
    await writeFile(join(fixture, 'install.sh'), 'ok')
    const port = await freePort()
    await listen(createLanReleaseServer(fixture, 'abcdefghijkl'), port)
    expect(await (await fetch(`http://127.0.0.1:${port}/abcdefghijkl/install.sh`)).text()).toBe('ok')
    expect((await fetch(`http://127.0.0.1:${port}/abcdefghijkl/%2e%2e/package.json`)).status).toBe(404)
  })
})
