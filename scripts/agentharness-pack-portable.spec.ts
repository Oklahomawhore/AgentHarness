import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parsePortableArguments, portableCommand, validatePortableOutput, verifyPortablePayload } from './agentharness-pack-portable.mjs'

const script = resolve(import.meta.dirname, 'agentharness-pack-portable.mjs')
const temporaryDirectories: string[] = []
afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

async function portableFixture(target = `${process.platform}-${process.arch}`): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'agentharness-portable-test-'))
  temporaryDirectories.push(root)
  for (const path of [
    'lib/bin.js',
    `runtime/${target.startsWith('win32-') ? 'node.exe' : 'node'}`,
    'runtime/NODE_LICENSE',
    'start.sh', 'start.cmd',
    'node_modules/@deepseek-ai/dsh-live-context/lib/index.js',
    'node_modules/@deepseek-ai/dsh-live-context/public/index.html',
    'node_modules/@deepseek-ai/dsh-live-context/cordis.patch.yml',
    'node_modules/@deepseek-ai/dsh-live-context/adapters/opencode.mjs',
    'node_modules/@deepseek-ai/dsh-live-context/adapters/client.py',
  ]) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), '{}')
  }
  return root
}

describe('AgentHarness portable release', () => {
  it('parses an explicit output and safe defaults', () => {
    expect(parsePortableArguments(['--out', '/tmp/agentharness-artifact', '--skip-build'])).toEqual({
      out: resolve('/tmp/agentharness-artifact'), target: `${process.platform}-${process.arch}`, runtimeExecutable: undefined, runtimeLicense: undefined, skipBuild: true, dryRun: false,
    })
    expect(parsePortableArguments([
      '--target', 'win32-x64', '--runtime-executable', '/tmp/node.exe', '--runtime-license', '/tmp/LICENSE',
    ])).toMatchObject({ target: 'win32-x64', runtimeExecutable: resolve('/tmp/node.exe'), runtimeLicense: resolve('/tmp/LICENSE') })
    const crossTarget = process.platform === 'win32' ? 'linux-x64' : 'win32-x64'
    expect(() => parsePortableArguments(['--target', crossTarget])).toThrow('cross-platform packaging requires')
    expect(parsePortableArguments(['--', '--skip-build']).skipBuild).toBe(true)
    expect(() => parsePortableArguments(['--out'])).toThrow('--out needs a directory')
    expect(() => validatePortableOutput(resolve(import.meta.dirname, '..'))).toThrow('repository root')
  })

  it('runs pnpm through its JavaScript entry point on Windows', () => {
    expect(portableCommand('pnpm', ['run', 'build'], 'win32', 'C:\\setup-pnpm\\node_modules\\.bin')).toEqual({
      command: process.execPath,
      args: [resolve('C:\\setup-pnpm\\node_modules\\.bin', '..', 'pnpm', 'bin', 'pnpm.cjs'), 'run', 'build'],
    })
    expect(() => portableCommand('pnpm', ['run', 'build'], 'win32', '')).toThrow('PNPM_HOME is required')
    expect(portableCommand('pnpm', ['run', 'build'], 'linux', undefined)).toEqual({ command: 'pnpm', args: ['run', 'build'] })
  })

  it('requires a launchable profile, mobile assets and both adapters', async () => {
    const fixture = await portableFixture()
    await expect(verifyPortablePayload(fixture)).resolves.toBeUndefined()
    await rm(join(fixture, 'node_modules/@deepseek-ai/dsh-live-context/public/index.html'))
    await expect(verifyPortablePayload(fixture)).rejects.toThrow('public/index.html')
  })

  it.each(['typert.host.js', 'typert.remote-client.js'])('excludes Web RPC output %s', async (file) => {
    const fixture = await portableFixture()
    await writeFile(join(fixture, 'lib', file), '')
    await expect(verifyPortablePayload(fixture)).rejects.toThrow('Web RPC registry')
  })

  it('rejects workspace source and the wrong platform runtime', async () => {
    const fixture = await portableFixture('linux-x64')
    await expect(verifyPortablePayload(fixture, 'win32-x64')).rejects.toThrow('node.exe')
    await mkdir(join(fixture, 'node_modules/@deepseek-ai/dsh-live-context/src'))
    await expect(verifyPortablePayload(fixture, 'linux-x64')).rejects.toThrow('workspace source')
  })

  it('dry-runs without building or writing an artifact', () => {
    const output = execFileSync(process.execPath, [script, '--dry-run'], { encoding: 'utf8' })
    expect(output).toContain('build:lib:host')
    expect(output).toContain('pack Live')
    expect(output).toContain('archive')
  })
})
