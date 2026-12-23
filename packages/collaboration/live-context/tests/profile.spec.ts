/** Mount the profile against local launcher services and isolated standard streams. */
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PassThrough } from 'node:stream'
import { Context } from '@deepseek-ai/cordis'
import { internals, provideCmdline } from '@deepseek-ai/dsh-cmdline'
import { afterEach, expect, it, vi } from 'vitest'
import * as background from '../src/background.ts'
import * as clients from '../src/clients.ts'
import { apply, Config } from '../src/index.ts'
import { connection, newSecret, remote } from '../src/connection.ts'
import { request } from '../src/protocol.ts'

const streams = { input: new PassThrough(), output: new PassThrough() }
let input = ''
vi.mock('node:fs', async (load) => {
  const original = await load<typeof import('node:fs')>()
  return { ...original, readFileSync: (...args: Parameters<typeof original.readFileSync>) =>
    args[0] === 0 ? input : original.readFileSync(...args) }
})
vi.mock('@modelcontextprotocol/sdk/server/stdio.js', async (load) => {
  const original = await load<typeof import('@modelcontextprotocol/sdk/server/stdio.js')>()
  return { ...original, StdioServerTransport: class extends original.StdioServerTransport {
    constructor() { super(streams.input, streams.output) }
  } }
})

const stdin = internals.stdin
const clean: Array<() => void | Promise<void>> = []
afterEach(async () => {
  internals.stdin = stdin
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  for (const close of clean.splice(0).reverse()) await close()
})

function config(): Config {
  const directory = mkdtempSync(join(tmpdir(), "live user's profile "))
  clean.push(() => { rmSync(directory, { recursive: true, force: true }) })
  return Config({
    directory, host: '127.0.0.1', port: 43127, requestTimeoutMs: 5000, startupTimeoutMs: 60000, refreshMs: 500,
    taskLimit: 12, modelTimeoutMs: 3000, idleDays: 30, modelUrl: 'http://127.0.0.1:1', modelName: 'local',
  })
}

async function launch(values: Config, args: string[], ready = true) {
  const ctx = new Context()
  const close = async () => { await ctx.fiber.dispose() }
  clean.push(close)
  const exits: number[] = []
  const lines: string[] = []
  const listeners = new Set<() => void>()
  let started = false
  const listener = (fn: () => void) => {
    if (started) fn()
    else listeners.add(fn)
    return () => { listeners.delete(fn) }
  }
  provideCmdline(ctx, { args, exit: (code) => { exits.push(code) }, ...(ready ? { ready: { onReady: listener } } : {}) })
  const output = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => { lines.push(String(chunk)); return true })
  try {
    await apply(ctx, values)
    started = true
    for (const fn of listeners) fn()
  } finally { output.mockRestore() }
  return { close, exits, output: lines.join('') }
}

it('rejects invalid launch settings before accepting any work', async () => {
  const values = config()
  expect(() => Config(Object.assign({}, values, { refreshMs: 0 }))).toThrow()
  expect((await launch(values, ['--help'])).exits).toEqual([0])
  await expect(launch(values, ['serve'], false)).rejects.toThrow('lifecycle')
  await expect(launch(Object.assign({}, values, { directory: 'relative' }), ['serve'])).rejects.toThrow('absolute')
  await expect(launch(values, ['serve', '--host', 'localhost'])).rejects.toThrow('host or port')
  await expect(launch(values, ['serve', '--port', '1.5'])).rejects.toThrow('host or port')
  await expect(launch(values, ['serve', '--port', '-1'])).rejects.toThrow('host or port')
  await expect(launch(values, ['serve', '--port', '65536'])).rejects.toThrow('host or port')
  await expect(launch(values, ['serve', '--model-url', values.modelUrl])).rejects.toThrow('Set --model')
})

it('reports a running foreground host and exits when the local control listener requests shutdown', async () => {
  const values = config()
  vi.stubEnv('CODEX_HOME', join(values.directory, 'codex'))
  vi.spyOn(clients, 'syncClients').mockResolvedValue([])
  expect((await launch(values, ['status'])).output).toBe('Live stopped.\n')
  const foreground = await launch(values, ['serve', '--port', '0'])
  const current = await launch(values, ['status'])
  expect(current.output).toContain('PID ' + String(process.pid))
  expect(current.exits).toEqual([0])
  const stopping = launch(values, ['stop'])
  try {
    await vi.waitFor(() => { expect(foreground.exits).toEqual([0]) })
  } finally {
    await foreground.close()
  }
  expect((await stopping).output.trim()).toBe('Live stopped.')
  expect(clients.syncClients).toHaveBeenCalledWith(expect.objectContaining({ remove: true }))
})

it('starts from the checkout and reuses an installed host only with compatible settings', async () => {
  const values = config()
  const sync = vi.spyOn(clients, 'syncClients').mockResolvedValue(['WorkBuddy: configured'])
  const running = { host: values.host, origin: 'http://127.0.0.1:80', pid: 13, started: false }
  const backgroundStart = vi.spyOn(background, 'start').mockResolvedValue(running)
    .mockResolvedValueOnce({ ...running, started: true })
  const argv = process.argv
  try {
    process.argv = [process.execPath, resolve('apps/cli/src/bin.ts')]
    const boot = await launch(values, ['start', '--port', '80', '--model', 'test', '--model-url', values.modelUrl])
    expect(boot.output).toContain('Started (PID 13)')
    expect(boot.output).toContain('WorkBuddy: configured')
  } finally {
    process.argv = argv
  }
  expect(backgroundStart.mock.calls[0]?.[1].args.slice(-4)).toEqual(['--model', 'test', '--model-url', values.modelUrl])
  expect(readFileSync(join(values.directory, 'source.env'), 'utf8')).toContain('TSX_TSCONFIG_PATH')
  expect(readFileSync(join(values.directory, 'native.patch.yml'), 'utf8')).toContain('live-context/agent')
  expect((await launch(values, [])).output).toContain('Already running')
  expect((await launch(values, ['start', '--host', running.host, '--port', '80'])).exits).toEqual([0])
  await expect(launch(values, ['start', '--host', '0.0.0.0'])).rejects.toThrow('already running')
  await expect(launch(values, ['start', '--port', '81'])).rejects.toThrow('already running')
  await expect(launch(values, ['start', '--model', 'other'])).rejects.toThrow('already running')
  expect(sync).toHaveBeenCalledTimes(3)
})

it('announces the invitation path and preserves the secret when the host reopens', async () => {
  const values = config()
  const file = join(values.directory, 'invite.txt')
  const host = await launch(values, ['serve', '--port', '0'])
  const { token } = connection(file)
  expect(host.output).toContain(file)
  expect(host.output).not.toContain(token)
  await host.close()
  const port = Number(new URL(connection(file).origin).port)
  const reopened = await launch(Object.assign({}, values, { port }), ['serve', '--host', '127.0.0.1', '--model', 'default'])
  expect(connection(file).token).toBe(token)
  await reopened.close()
  const override = await launch(values, ['serve', '--port', '0', '--model', 'other', '--model-url', values.modelUrl])
  await override.close()
})

function invitedClient() {
  const values = config()
  const file = join(values.directory, 'invite.txt')
  const token = newSecret()
  writeFileSync(file, 'http://127.0.0.1:43127/#' + token)
  return { values, file, token }
}

it('pins the installed CLI and preserves existing client templates', async () => {
  const { values, token } = invitedClient()
  const defaults = await launch(values, ['setup'])
  expect(defaults.exits).toEqual([0])
  const settings = join(values.directory, 'clients', 'claude', '.claude', 'settings.json')
  const installed = readFileSync(settings, 'utf8')
  expect(installed).not.toContain(token)
  const settingsFile = JSON.parse(installed) as {
    hooks: { UserPromptSubmit: [{ hooks: [{ command: string; args: string[] }] }] }
  }
  const handler = settingsFile.hooks.UserPromptSubmit[0].hooks[0]
  expect(handler.command).toBe(process.execPath.replaceAll('\\', '/'))
  expect(handler.args.slice(0, 4)).toEqual([process.argv[1]?.replaceAll('\\', '/'), '--profile', 'live', 'pipe'])
  await expect(launch(values, ['setup'])).rejects.toThrow('EEXIST')
  expect(readFileSync(settings, 'utf8')).toBe(installed)
})

it('generates source checkout commands without embedding the invitation secret', async () => {
  const { values, file, token } = invitedClient()
  const out = join(values.directory, 'checkout')
  await launch(values, ['setup', '--source', resolve('.'), '--out', out, '--connection', file])
  const codex = readFileSync(join(out, 'codex/hooks.json'), 'utf8')
  expect(codex).toContain('commandWindows')
  expect(codex).not.toContain(token)
  expect(readFileSync(join(out, 'source.env'), 'utf8')).toContain('TSX_TSCONFIG_PATH')
  expect(readFileSync(join(out, 'opencode/opencode.json'), 'utf8')).toContain('opencode.mjs')
  expect(readFileSync(join(out, 'workbuddy/hooks/hooks.json'), 'utf8')).toContain('UserPromptSubmit')
  expect(readFileSync(join(out, 'deepseek/live.patch.yml'), 'utf8')).toContain('dsh-live-context/agent')
})

it('validates the interpreter and author before writing Python adapter commands', async () => {
  const { values, token } = invitedClient()
  const light = join(values.directory, 'light')
  await expect(launch(values, ['setup', '--out', light, '--python', join(light, 'missing')])).rejects.toThrow('ENOENT')
  await expect(launch(values, ['setup', '--out', light, '--name', '%PATH%'])).rejects.toThrow()
  await launch(values, ['setup', '--out', light, '--name', '小林', '--python', process.execPath])
  const script = readFileSync(join(light, 'claude/.claude/settings.json'), 'utf8')
  expect(script).toContain('adapters/client.py')
  expect(script).toContain('小林 · Claude Code')
  expect(script).not.toContain(token)
  const mcp = readFileSync(join(light, 'codex/config.toml'), 'utf8')
  expect(mcp).toMatch(/adapters\/client\.py",\s*"mcp",\s*"小林 · Codex"/)
  expect(mcp).not.toContain(token)
  const buddy = readFileSync(join(light, 'workbuddy/hooks/hooks.json'), 'utf8')
  expect(buddy).toContain('client.py')
  expect(buddy).toContain("'hook'")
  expect(buddy).toContain('小林 · WorkBuddy')
  expect(buddy).not.toContain('transcript')
  expect(readFileSync(join(light, 'opencode/opencode.json'), 'utf8')).toContain('小林 · OpenCode')
  expect(readFileSync(join(light, 'deepseek/live.patch.yml'), 'utf8')).toContain('小林 · DeepSeek Harness')
})

it('reads a single UTF-8 command and returns only its JSON result', async () => {
  const values = config()
  await launch(values, ['serve', '--port', '0'])
  input = '\uFEFF{"op":"send","task":"Story","text":"Keep the opening"}'
  const result = await launch(values, ['pipe', '--client', 'Shell'])
  expect(result.exits).toEqual([0])
  expect(JSON.parse(result.output)).toEqual({ seq: 1 })
  input = JSON.stringify({ hook_event_name: 'Stop', session_id: 'wb', last_assistant_message: '' })
  const empty = await launch(values, ['pipe', '--client', '小林 · WorkBuddy'])
  expect(JSON.parse(empty.output)).toEqual({})
  input = JSON.stringify({ conversationId: 'e6ccf8a0-5a89-46f6-896c-7aef76b0fe01', hookEventName: 'PreInvocation', invocationNum: 0 })
  const ag = await launch(values, ['pipe', '--client', 'Antigravity', '--antigravity'])
  expect(ag.output).toContain('Story')
  expect(ag.output).not.toContain('Keep the opening')
  const target = connection(join(values.directory, 'invite.txt'))
  expect(await remote(target, request.parse({ op: 'read' }), 5000, new AbortController().signal))
    .toMatchObject({ messages: [{ text: 'Keep the opening', client: 'Shell' }] })
})

it('keeps stdio open until the MCP client disconnects', async () => {
  const values = config()
  await launch(values, ['serve', '--port', '0'])
  internals.stdin = streams.input
  const mcp = await launch(values, ['mcp', '--client', 'Desktop'])
  const reply = once(streams.output, 'data')
  streams.input.write(JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'live_read', arguments: { task: 'Story' } },
  }) + '\n')
  expect(String((await reply)[0])).toContain('messages')
  expect(mcp.exits).toEqual([])
  const ended = once(streams.input, 'end')
  streams.input.end()
  await ended
  expect(mcp.exits).toEqual([0])
})

it('rejects invitation URLs containing credentials, extra paths or a query', () => {
  const file = join(config().directory, 'connector.txt')
  for (const url of ['ftp://bad/', 'http://name@local/', 'https://:password@local/', 'http://local/file', 'http://local/?token=x']) {
    writeFileSync(file, url + '#' + newSecret())
    expect(() => connection(file)).toThrow('Invalid Live invitation')
  }
})
