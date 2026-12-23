#!/usr/bin/env node
/** Build a source-free, relocatable AgentHarness directory and tar archive. */

import { spawnSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { chmod, cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const HOST_TARGET = `${process.platform}-${process.arch}`
const DEFAULT_OUTPUT = join(root, 'dist', 'agentharness-portable', HOST_TARGET)
const SUPPORTED_TARGETS = new Set(['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64', 'win32-x64'])

/** Parse portable-pack flags without accepting ambiguous positional input. */
export function parsePortableArguments(args) {
  let out = DEFAULT_OUTPUT
  let target = HOST_TARGET
  let runtimeExecutable
  let runtimeLicense
  let skipBuild = false
  let dryRun = false
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === '--') continue
    else if (argument === '--skip-build') skipBuild = true
    else if (argument === '--dry-run') dryRun = true
    else if (argument === '--target') {
      const value = args[index + 1]
      if (value === undefined || value.startsWith('--')) throw new Error('--target needs a platform-architecture value')
      target = value
      index += 1
    } else if (argument?.startsWith('--target=')) {
      target = argument.slice('--target='.length)
    } else if (argument === '--runtime-executable') {
      const value = args[index + 1]
      if (value === undefined || value.startsWith('--')) throw new Error('--runtime-executable needs a file')
      runtimeExecutable = resolve(value)
      index += 1
    } else if (argument === '--runtime-license') {
      const value = args[index + 1]
      if (value === undefined || value.startsWith('--')) throw new Error('--runtime-license needs a file')
      runtimeLicense = resolve(value)
      index += 1
    } else if (argument === '--out') {
      const value = args[index + 1]
      if (value === undefined || value.startsWith('--')) throw new Error('--out needs a directory')
      out = resolve(value)
      index += 1
    } else if (argument?.startsWith('--out=')) {
      const value = argument.slice('--out='.length)
      if (value === '') throw new Error('--out needs a directory')
      out = resolve(value)
    } else {
      throw new Error(`unknown argument ${JSON.stringify(argument)}`)
    }
  }
  if (!SUPPORTED_TARGETS.has(target)) throw new Error(`unsupported portable target ${JSON.stringify(target)}`)
  if (target !== HOST_TARGET && (runtimeExecutable === undefined || runtimeLicense === undefined)) {
    throw new Error('cross-platform packaging requires --runtime-executable and --runtime-license')
  }
  return { out, target, runtimeExecutable, runtimeLicense, skipBuild, dryRun }
}

/** Refuse an output path that could clear the repository or one of its ancestors. */
export function validatePortableOutput(output) {
  const normalized = resolve(output)
  if (normalized === root || root.startsWith(`${normalized}${sep}`)) {
    throw new Error(`portable output cannot contain the repository root: ${normalized}`)
  }
  return normalized
}

/** Resolve the pnpm JavaScript entry point on Windows, where pnpm.CMD cannot be spawned directly. */
export function portableCommand(command, args, platform = process.platform, pnpmHome = process.env.PNPM_HOME) {
  if (command !== 'pnpm' || platform !== 'win32') return { command, args }
  if (!pnpmHome) throw new Error('PNPM_HOME is required to run pnpm while packing on Windows')
  return { command: process.execPath, args: [resolve(pnpmHome, '..', 'pnpm', 'bin', 'pnpm.cjs'), ...args] }
}

function runChecked(command, args, dryRun) {
  if (dryRun) {
    process.stdout.write(`${[command, ...args].map(value => JSON.stringify(value)).join(' ')}\n`)
    return
  }
  const invocation = command === 'pnpm' && /pnpm\.[cm]?js$/u.test(process.env.npm_execpath ?? '')
    ? { command: process.execPath, args: [process.env.npm_execpath, ...args] }
    : portableCommand(command, args)
  const result = spawnSync(invocation.command, invocation.args, { cwd: root, stdio: 'inherit' })
  if (result.error !== undefined || result.status !== 0) {
    const detail = result.error === undefined ? `exit code ${String(result.status)}` : result.error.message
    throw new Error(`${command} ${args.join(' ')} failed: ${detail}`, { cause: result.error })
  }
}

const cli = join(root, 'apps', 'cli')
const live = 'node_modules/@deepseek-ai/dsh-live-context'
// The launcher imports these packages directly or through its profile loader.
const imports = [
  'commander',
  '@deepseek-ai/cordis',
  '@deepseek-ai/cordis-plugin-hmr',
  '@deepseek-ai/cordis-plugin-timer',
  '@deepseek-ai/dsh-app-boot',
  '@deepseek-ai/dsh-cmdline',
  '@deepseek-ai/dsh-home-paths',
  '@deepseek-ai/dsh-http-proxy',
  '@deepseek-ai/dsh-launch-environment',
  '@deepseek-ai/dsh-live-context',
]

function manifest(directory) {
  return JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
}

// Resolve against the installed lockfile. Hoist a single copy of shared peers
// and keep conflicting versions under the requesting package.
async function copyLiveRuntime(output) {
  const installed = new Map()
  async function copy(name, sourceParent, targetParent) {
    const require = createRequire(join(sourceParent, 'package.json'))
    const path = require.resolve.paths(name).map(dir => join(dir, name)).find(dir => existsSync(join(dir, 'package.json')))
    if (!path) throw new Error(`missing Live dependency ${name} at ${sourceParent}`)
    const source = realpathSync(path)
    const pkg = manifest(source)
    const shared = join(output, 'node_modules', name)
    const destination = installed.has(shared) && installed.get(shared) !== source
      ? join(targetParent, 'node_modules', name)
      : shared
    if (installed.has(destination)) return
    installed.set(destination, source)
    if (name.startsWith('@deepseek-ai/')) {
      await mkdir(destination, { recursive: true })
      await cp(join(source, 'package.json'), join(destination, 'package.json'))
      await cp(join(source, 'lib'), join(destination, 'lib'), { recursive: true, filter: runtimeFile })
      if (name === '@deepseek-ai/dsh-live-context') {
        for (const asset of ['adapters', 'public', 'cordis.patch.yml']) {
          await cp(join(source, asset), join(destination, asset), { recursive: true, filter: runtimeFile })
        }
      }
    } else {
      await cp(source, destination, { recursive: true, filter: path => basename(path) !== 'node_modules' })
    }
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })) {
      if (pkg.peerDependenciesMeta?.[dep]?.optional && !(dep in (pkg.dependencies ?? {}))) continue
      await copy(dep, source, destination)
    }
  }
  const { name, version, type, license, bin, dependencies } = manifest(cli)
  const published = Object.fromEntries(imports.map(dep => [dep, dependencies[dep]]))
  await writeFile(join(output, 'package.json'), JSON.stringify({ name, version, type, license, bin, dependencies: published }, null, 2) + '\n')
  await cp(join(root, 'LICENSE'), join(output, 'LICENSE'))
  await cp(join(cli, 'lib'), join(output, 'lib'), { recursive: true, filter: runtimeFile })
  for (const dep of imports) await copy(dep, cli, output)
}

// The mobile page uses Live HTTP. The Harness Web RPC registry is generated separately.
const webRpc = /^typert\.(?:host|remote-client)\.js$/u

function runtimeFile(path) {
  if (webRpc.test(basename(path))) return false
  return !/(?:\.d\.ts|\.tsbuildinfo|\.map|\.pyc|__pycache__)$/u.test(path)
}

/** Reject incomplete, linked or source-bearing payloads before creating a portable archive. */
export async function verifyPortablePayload(output, target = HOST_TARGET) {
  const runtime = target.startsWith('win32-') ? 'node.exe' : 'node'
  for (const path of [
    'lib/bin.js', 'start.sh', 'start.cmd', 'runtime/NODE_LICENSE', 'runtime/' + runtime,
    live + '/lib/index.js', live + '/public/index.html', live + '/cordis.patch.yml',
    live + '/adapters/opencode.mjs', live + '/adapters/client.py',
  ]) {
    if (!existsSync(join(output, path))) throw new Error('portable payload is missing ' + path)
  }
  for (const file of await readdir(output, { recursive: true, withFileTypes: true })) {
    const path = relative(output, join(file.parentPath, file.name)).split(sep).join('/')
    if (webRpc.test(file.name)) throw new Error('portable payload contains a Web RPC registry: ' + path)
    if (file.isSymbolicLink()) throw new Error('portable payload contains a link: ' + path)
    if (file.name === '.git' || /^(?:node_modules\/@deepseek-ai\/[^/]+\/)?src$/u.test(path)) {
      throw new Error('portable payload contains workspace source: ' + path)
    }
  }
}

async function writeLaunchers(output, options) {
  const [platform, arch] = options.target.split('-')
  const runtimeName = platform === 'win32' ? 'node.exe' : 'node'
  const executable = options.runtimeExecutable ?? process.execPath
  const license = options.runtimeLicense ?? [
    join(dirname(executable), 'LICENSE'),
    resolve(dirname(executable), '..', 'LICENSE'),
  ].find(existsSync)
  if (!license) throw new Error(`cannot locate the Node.js LICENSE beside ${executable}`)
  await mkdir(join(output, 'runtime'), { recursive: true })
  await cp(executable, join(output, 'runtime', runtimeName))
  await cp(license, join(output, 'runtime', 'NODE_LICENSE'))
  await chmod(join(output, 'runtime', runtimeName), 0o755)
  await writeFile(join(output, 'start.sh'), '#!/bin/sh\nroot=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)\nexec "$root/runtime/node" "$root/lib/bin.js" --profile live "$@"\n', { mode: 0o755 })
  await writeFile(join(output, 'start.cmd'), '@echo off\r\n"%~dp0runtime\\node.exe" "%~dp0lib\\bin.js" --profile live %*\r\n')
  await writeFile(join(output, 'agentharness-portable.json'), JSON.stringify({
    formatVersion: 2,
    product: 'AgentHarness',
    profile: 'live',
    version: process.env.AGENTHARNESS_RELEASE_VERSION ?? manifest(cli).version,
    platform,
    arch,
    entry: 'lib/bin.js',
    runtime: { node: 'runtime/' + runtimeName },
  }, null, 2) + '\n')
}

/** Build and archive one portable runtime, with native execution smoke on the host target. */
export async function buildPortable(options) {
  if (process.env.AGENTHARNESS_RELEASE_VERSION !== undefined && !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(process.env.AGENTHARNESS_RELEASE_VERSION)) {
    throw new Error('AGENTHARNESS_RELEASE_VERSION must be a semantic version')
  }
  const output = validatePortableOutput(options.out)
  const archive = resolve(dirname(output), `agentharness-${options.target}.tgz`)
  if (!options.skipBuild) runChecked('pnpm', ['run', 'build:lib:host'], options.dryRun)
  if (options.dryRun) {
    process.stdout.write('pack Live from ' + cli + '\narchive ' + archive + '\n')
    return { output, archive }
  }
  if (existsSync(output)) {
    const marker = join(output, 'agentharness-portable.json')
    if (lstatSync(output).isSymbolicLink() || !existsSync(marker) || JSON.parse(readFileSync(marker, 'utf8')).profile !== 'live') {
      throw new Error('refusing to replace unowned portable directory: ' + output)
    }
    await rm(output, { recursive: true })
  }
  await mkdir(output, { recursive: true })
  await writeLaunchers(output, options)
  await copyLiveRuntime(output)
  await verifyPortablePayload(output, options.target)
  if (options.target === HOST_TARGET) {
    runChecked(process.execPath, [join(import.meta.dirname, 'agentharness-portable-live-e2e.mjs'), output], false)
  }
  await rm(archive, { force: true })
  runChecked('tar', ['-czf', archive, '-C', output, '.'], false)
  process.stdout.write(`AgentHarness portable directory: ${output}\n`)
  process.stdout.write(`AgentHarness portable archive: ${archive}\n`)
  return { output, archive }
}

const invokedPath = process.argv[1]
if (invokedPath !== undefined && import.meta.url === pathToFileURL(resolve(invokedPath)).href) {
  buildPortable(parsePortableArguments(process.argv.slice(2))).catch((error) => {
    process.stderr.write(`agentharness-pack-portable: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}
