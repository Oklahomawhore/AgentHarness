/** Exercise the generated connection files with real dsh processes and the MCP client SDK. */
import { randomUUID } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { startMockLlmServer } from '@deepseek-ai/dsh-llm-mock-server'
import { resolveExampleLaunch } from '@deepseek-ai/dsh-loader-smoke'
import { execa } from 'execa'
import { parse } from 'smol-toml'
import { expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../../../../', import.meta.url))
const python = process.env.DSH_LIVE_TEST_PYTHON

interface Launch {
  command: string
  args: string[]
}

interface Reply {
  messages: Array<{ text: string }>
  hookSpecificOutput: { additionalContext: string }
}

function makeLauncher(cwd: string, home: string) {
  const env = {
    DSH_HOME: home, DSH_TELEMETRY_DISABLED: '1', DSH_LIVE_API_KEY: '',
    HOME: cwd, USERPROFILE: cwd, XDG_CONFIG_HOME: join(cwd, '.config'),
    CLAUDE_CONFIG_DIR: join(cwd, '.claude'), CODEX_HOME: join(cwd, '.codex'),
  }
  return (args: string[], profile = 'live', extra: Record<string, string> = {}) => {
    const command = resolveExampleLaunch({
      srcBin: join(root, 'apps/cli/src/bin.ts'), configArgs: ['--profile', profile, ...args],
      env: { ...env, ...extra }, tsconfigPath: join(root, 'tsconfig.json'), sourceImport: 'tsx/esm',
    })
    return execa(command.command, command.args, {
      cwd, env: command.env, input: '', timeout: args[0] === 'serve' ? 300_000 : 175_000, reject: false, windowsHide: true,
    })
  }
}

it('shares untagged turns and optional notes through generated client configurations', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'live expected '))
  const home = join(cwd, '.dsh')
  const launch = makeLauncher(cwd, home)
  const env = { DSH_HOME: home, DSH_TELEMETRY_DISABLED: '1' }
  let folder = join(home, 'live', 'clients')
  const text = (file: string) => readFile(join(folder, file), 'utf8')
  const json = async <T>(file: string) => JSON.parse(await text(file)) as T
  const stdio = async (file: string) => (await json<{ mcpServers: { live: Launch } }>(file)).mcpServers.live
  const connected: Client[] = []
  async function connect(name: string, entry: Launch) {
    const client = new Client({ name, version: '1' })
    connected.push(client)
    await client.connect(new StdioClientTransport({ ...entry, cwd, env }))
    expect((await client.listTools()).tools.map(tool => tool.name).sort()).toEqual(['live_list', 'live_read', 'live_send'])
    return async (tool: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name: tool, arguments: args })
      expect(result.isError, JSON.stringify(result.content)).not.toBe(true)
      const content = result.content as [{ text: string }]
      return JSON.parse(content[0].text) as Reply
    }
  }
  async function invokeHook(entry: Launch, file: string, event: string, fields: Record<string, string>) {
    type Handler = { type: string; command: string; args?: string[]; commandWindows?: string }
    const template = await json<{ hooks: Record<string, [{ hooks: [Handler] }]> }>(file)
    const handler = template.hooks[event]?.[0].hooks[0]
    if (!handler) throw new Error('Missing ' + event)
    expect(handler.type).toBe('command')
    const mode = entry.args[0] === '-I' ? 'hook' : 'pipe'
    const args = entry.args.map((arg) => {
      if (arg.startsWith('--env-file=')) return '--env-file=' + join(folder, 'source.env').replaceAll('\\', '/')
      return arg === 'mcp' ? mode : arg
    })
    if (file.startsWith('workbuddy/') && event === 'Stop') args.push('--workbuddy-transcript')
    const words = [entry.command, ...args]
    if (file.startsWith('claude/')) {
      expect(handler).toMatchObject({ command: entry.command, args })
    } else {
      expect(handler.command).toBe(words.map(word => "'" + word.replaceAll("'", "'\\''") + "'").join(' '))
      if (file.startsWith('codex/')) {
        const exe = /^[A-Za-z]:\/[\w./-]+$/u.test(entry.command) ? entry.command : JSON.stringify(entry.command)
        expect(handler.commandWindows).toBe([exe, ...args.map(arg => JSON.stringify(arg))].join(' '))
      }
    }
    const input = JSON.stringify({ hook_event_name: event, session_id: 'window', ...fields })
    const { stdout } = await execa(entry.command, args, { cwd, env, input, timeout: 75_000, windowsHide: true })
    return JSON.parse(stdout) as Reply
  }

  const host = launch(['serve', '--port', '0'])
  try {
    const started = await host.stdout?.[Symbol.asyncIterator]().next()
    if (!started || started.done) throw new Error((await host).stderr)
    const setup = await launch(['setup', '--source', root])
    expect(setup.exitCode, setup.stderr).toBe(0)
    const localBuddy = await stdio('workbuddy/.mcp.json')
    if (python) {
      folder = join(home, 'live', 'fast')
      const fast = await launch(['setup', '--source', root, '--python', python, '--out', folder])
      expect(fast.exitCode, fast.stderr).toBe(0)
    }
    const codex = parse(await text('codex/config.toml')).mcp_servers as unknown as { live: Launch }
    type OpenCode = { mcp: { live: { command: [string, ...string[]] } } }
    const oc = (await json<OpenCode>('opencode/opencode.json')).mcp.live
    const claude = await stdio('claude/.mcp.json')
    const buddy = await stdio('workbuddy/.mcp.json')
    await connect('Codex', codex.live)
    await connect('Claude Code', claude)
    const c = await connect('OpenCode', { command: oc.command[0], args: oc.command.slice(1) })
    const d = await connect('WorkBuddy', buddy)
    const patch = await json<[{ insert: [unknown, { config: Launch }] }]>('deepseek/live.patch.yml')
    const e = await connect('DeepSeek Harness', patch[0].insert[1].config)
    const first = await invokeHook(codex.live, 'codex/hooks.json', 'UserPromptSubmit', { turn_id: 'one', prompt: 'Choose a sound' })
    expect(first).toEqual({})
    await invokeHook(codex.live, 'codex/hooks.json', 'Stop', { turn_id: 'one', last_assistant_message: 'A bell' })
    const claudeHooks = 'claude/.claude/settings.json'
    const other = await invokeHook(claude, claudeHooks, 'UserPromptSubmit', { prompt: 'Review' })
    expect(other.hookSpecificOutput.additionalContext).toContain('A bell')
    await invokeHook(claude, claudeHooks, 'Stop', { last_assistant_message: 'A bell in the snow' })

    const task = 'Shared opening'
    await c('live_send', { task, text: 'Keep the door shut' })
    expect(await d('live_list', { query: 'opening' })).toMatchObject({ tasks: [{ task, preview: 'Keep the door shut' }] })
    expect(await e('live_read', { query: 'bell' })).toMatchObject({ messages: [{ text: 'A bell' }, { text: 'A bell in the snow' }] })
    const buddyHooks = 'workbuddy/hooks/hooks.json'
    await invokeHook(buddy, buddyHooks, 'UserPromptSubmit', { prompt: 'Who is there?' })
    await invokeHook(localBuddy, buddyHooks, 'Stop', { last_assistant_message: 'A customer is waiting' })
    expect((await e('live_read', { task })).messages.map(row => row.text)).toEqual(['Keep the door shut'])
    await e('live_send', { text: 'Turn a page' })
    const next = await invokeHook(codex.live, 'codex/hooks.json', 'UserPromptSubmit', { turn_id: 'two', prompt: 'Polish' })
    const context = next.hookSpecificOutput.additionalContext
    expect(context).toContain('A bell in the snow')
    expect(context).toContain('Keep the door shut')
    expect(context).toContain('A customer is waiting')
    expect(context).toContain('Turn a page')
    expect(context).not.toContain('Choose a sound')
    const history = await d('live_read')
    expect(history.messages.map(row => row.text)).toEqual([
      'Choose a sound', 'A bell', 'Review', 'A bell in the snow', 'Keep the door shut',
      'Who is there?', 'A customer is waiting',
      'Turn a page', 'Polish',
    ])
  } finally {
    await Promise.allSettled(connected.map(client => client.close()))
    host.kill()
    await host
    await rm(cwd, { recursive: true, force: true })
  }
}, 300_000)

it('logs the latest shared draft in a native session and publishes only the final public answer', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'live native '))
  const home = join(cwd, 'home')
  const sessions = join(home, 'sessions')
  const apiKey = 'fixture-only-key'
  const model = await startMockLlmServer({
    sequence: ['reasoning_success'], apiKey, reasoningText: 'Private editorial notes', successText: 'The bell rings twice.',
  })
  const launch = makeLauncher(cwd, home)
  try {
    const started = await launch(['start', '--port', '0'])
    expect(started.exitCode, started.stderr).toBe(0)
    expect(started.stdout).toContain('DeepSeek Harness: configured')
    const invite = new URL((await readFile(join(home, 'live', 'invite.txt'), 'utf8')).trim())
    async function post(payload: object) {
      const response = await fetch(invite.origin + '/api', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + invite.hash.slice(1) },
        body: JSON.stringify(payload),
      })
      expect(response.status).toBe(200)
      return await response.json() as unknown
    }
    await post({ op: 'send', client: 'Phone', turn: randomUUID(), text: 'A draft from the phone' })
    const persistence = join(cwd, 'session.patch.yml')
    await writeFile(persistence, JSON.stringify([{
      id: 'session-persistence-jsonl', config: { root: sessions, compression: 'none' },
    }]))
    const result = await launch(['--patch', persistence, 'Finish the draft'], 'headless', {
      DEEPSEEK_API_KEY: apiKey, DEEPSEEK_BASE_URL: model.baseURL,
    })
    expect(result.exitCode, result.stderr).toBe(0)
    expect(result.stdout).toContain('The bell rings twice.')
    expect(JSON.stringify(model.requests[0]?.body)).toContain('A draft from the phone')
    const files = (await readdir(sessions, { recursive: true })).filter(file => file.endsWith('.jsonl'))
    expect(files).toHaveLength(1)
    const log = await readFile(join(sessions, String(files[0])), 'utf8')
    const injection = log.split('\n').find(line => line.includes('live-context-agent'))
    expect(injection).toContain('A draft from the phone')
    expect(injection).not.toContain(invite.hash.slice(1))
    const history = await post({ op: 'read' })
    expect(history).toMatchObject({ messages: [
      { client: 'Phone', text: 'A draft from the phone' },
      { role: 'user', text: 'Finish the draft' },
      { client: 'DeepSeek Harness', role: 'assistant', text: 'The bell rings twice.' },
    ] })
    expect(JSON.stringify(history)).not.toContain('Private editorial notes')
  } finally {
    const stopped = await launch(['stop'])
    await model.close()
    expect(stopped.exitCode, stopped.stderr).toBe(0)
    await rm(cwd, { recursive: true, force: true })
  }
}, 300_000)
