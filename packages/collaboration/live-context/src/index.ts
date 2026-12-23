/** Standalone Live profile. The dsh launcher owns startup, signals and process exit. */
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { isIPv4 } from 'node:net'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { exitOnStdinEnd, parseCmdline } from '@deepseek-ai/dsh-cmdline'
import s from '@deepseek-ai/schemastery'
import { Command } from 'commander'
import { connection, newSecret, remote } from './connection.ts'
import { clientName } from './protocol.ts'
import { setup } from './setup.ts'

/** Cordis name for the Live application. */
export const name = 'live-context'
/** Only the profile launcher supplies arguments. */
export const inject = ['cmdlineArgs']

/** Deployment settings supplied by the Live profile patch. */
export interface Config {
  /** Absolute directory for the invitation, message database and default client templates. */
  directory: string
  /** IPv4 listen address. Use loopback for a host limited to this computer. */
  host: string
  /** Default HTTP port for the conversation, invitation and mobile page. */
  port: number
  /** Maximum UTF-16 code units of recent message text injected per prompt. */
  contextChars: number
  /** Time in milliseconds for a client exchange or an incoming HTTP request body. */
  requestTimeoutMs: number
  /** Time in milliseconds allowed for an editor to start its local bridge. */
  startupTimeoutMs: number
  /** Maximum milliseconds for a mobile model turn including tool calls. */
  modelTimeoutMs: number
  /** Maximum number of provider requests within one mobile turn. */
  maxModelCalls: number
  /** Milliseconds between conversation checks while the browser tab is visible. */
  refreshMs: number
  /** Full Chat Completions URL used when the operator enables mobile chat. */
  modelUrl: string
  /** Provider model identifier selected by --model default. */
  modelName: string
}

const duration = () => s.natural().min(1).max(2_147_483_647).required()

/** Require explicit deployment values even when mounted outside the default profile. */
export const Config: s<Config> = s.object({
  directory: s.string().required(), host: s.string().required(), port: s.natural().min(1).max(65535).required(),
  contextChars: s.natural().min(1).required(), requestTimeoutMs: duration(), startupTimeoutMs: duration(), modelTimeoutMs: duration(),
  maxModelCalls: s.natural().min(1).required(), refreshMs: duration(), modelUrl: s.string().required(), modelName: s.string().required(),
})

interface ListenOptions { host?: string; port?: string; model?: string; modelUrl?: string }

type Action =
  | ({ kind: 'serve' } & ListenOptions)
  | ({ kind: 'start' } & ListenOptions)
  | { kind: 'status' }
  | { kind: 'stop' }
  | { kind: 'setup'; name?: string; source?: string; out?: string; connection?: string; python?: string }
  | { kind: 'pipe'; client: string; connection?: string; workbuddyTranscript?: boolean; antigravity?: boolean }
  | { kind: 'mcp'; client: string; connection?: string }

/**
 * Bind one host or client mode and release all acquired resources on disposal.
 * @param ctx - launcher services and lifetime.
 * @param config - validated profile settings.
 * @returns once the selected mode is ready or has requested a bounded exit.
 */
export async function apply(ctx: Context, config: Config): Promise<void> {
  let action: Action | undefined
  const program = new Command().name('dsh --profile live').description('Share work with connected editors and phones.')
  for (const kind of ['start', 'serve'] as const) {
    program.command(kind, { isDefault: kind === 'start' })
      .description(kind === 'start'
        ? 'Start Live in the background and connect installed editors. Public prompts and answers are shared.'
        : 'Run a foreground host without configuring editors.')
      .option('--host <ipv4>', 'listen address, use 0.0.0.0 only on a trusted LAN or VPN')
      .option('--port <port>', 'HTTP port, 0 selects a free port')
      .option('--model <name>', 'enable mobile chat with this model and DSH_LIVE_API_KEY')
      .option('--model-url <url>', 'full Chat Completions endpoint')
      .action((options: ListenOptions) => { action = { kind, ...options } })
  }
  program.command('status').description('Check the local host.').action(() => { action = { kind: 'status' } })
  program.command('stop').description('Stop Live and remove unchanged automatic editor entries.')
    .action(() => { action = { kind: 'stop' } })
  program.command('mcp').description('Run an authenticated stdio bridge.')
    .requiredOption('--client <name>', 'client display name')
    .option('--connection <path>', 'private invitation text file')
    .action((options: Omit<Extract<Action, { kind: 'mcp' }>, 'kind'>) => { action = { kind: 'mcp', ...options } })
  program.command('pipe').description('Read one JSON command or public hook event from standard input.')
    .option('--antigravity', 'handle native Antigravity PreInvocation and Stop events')
    .option('--workbuddy-transcript', 'read the matching local WorkBuddy transcript for a Stop without text')
    .requiredOption('--client <name>', 'client display name')
    .option('--connection <path>', 'private invitation text file')
    .action((options: Omit<Extract<Action, { kind: 'pipe' }>, 'kind'>) => { action = { kind: 'pipe', ...options } })
  program.command('setup').description('Write isolated client templates. Existing files are never overwritten.')
    .option('--source <dir>', 'use a source checkout instead of installed dsh')
    .option('--name <name>', 'prefix desktop labels with a display name')
    .option('--python <file>', 'use a Python 3 executable for desktop hooks and MCP')
    .option('--out <dir>', 'template destination')
    .option('--connection <path>', 'private invitation text file')
    .action((options: Omit<Extract<Action, { kind: 'setup' }>, 'kind'>) => { action = { kind: 'setup', ...options } })
  parseCmdline(ctx, program)
  if (!action) return
  const ready = ctx.get('appReady')
  const exit = ctx.get('appExit')
  if (!ready || !exit) throw new Error('Live requires dsh application lifecycle services')
  if (!isAbsolute(config.directory)) throw new Error('Live requires an absolute storage directory')
  const invite = join(config.directory, 'invite.txt')
  const selected: Action = action
  if (selected.kind === 'stop' || selected.kind === 'status' || selected.kind === 'start' || selected.kind === 'serve') {
    const { manage, publish } = await import('./local.ts')
    const options: ListenOptions = selected.kind === 'serve' || selected.kind === 'start' ? selected : {}
    const host = options.host ?? config.host
    const port = options.port === undefined ? config.port : Number(options.port)
    if (!isIPv4(host) || !Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid Live host or port')
    if (options.modelUrl && !options.model) throw new Error('Set --model to enable a Live model endpoint')
    if (selected.kind !== 'serve') {
      const message = await manage(config, selected)
      ctx.effect(() => ready.onReady(() => {
        process.stdout.write(message)
        exit(0)
      }), 'live: finish local command')
      return
    }
    mkdirSync(config.directory, { recursive: true, mode: 0o700 })
    const { serve } = await import('./server.ts')
    const { reserve } = await import('./background.ts')
    const token = existsSync(invite) ? connection(invite).token : newSecret()
    const control = await reserve(config.directory, config.requestTimeoutMs, () => { exit(0) })
    const listener = serve({
      host, port, token, database: join(config.directory, 'history.sqlite'), contextChars: config.contextChars,
      requestTimeoutMs: config.requestTimeoutMs, refreshMs: config.refreshMs,
      ...(selected.model ? { model: {
        name: selected.model === 'default' ? config.modelName : selected.model,
        key: process.env.DSH_LIVE_API_KEY, url: selected.modelUrl ?? config.modelUrl, timeoutMs: config.modelTimeoutMs,
        maxCalls: config.maxModelCalls,
      } } : {}),
    })
    ctx.effect(() => async () => {
      try { await (await listener).close() } finally { await control.close() }
    }, 'live: release listener, history and local control')
    const server = await listener
    const message = await publish(config.directory, server.origin, token)
    ctx.effect(() => ready.onReady(() => {
      control.ready(server.origin, host)
      process.stdout.write(message)
    }), 'live: announce listener')
    return
  }
  const path = selected.connection ? resolve(selected.connection) : invite
  if (selected.kind === 'setup') {
    const out = selected.out ? resolve(selected.out) : join(config.directory, 'clients')
    setup(out, path, {
      author: selected.name,
      source: selected.source && resolve(selected.source),
      python: selected.python && resolve(selected.python),
      timeoutMs: config.requestTimeoutMs, startupMs: config.startupTimeoutMs,
    })
    ctx.effect(() => ready.onReady(() => {
      process.stdout.write('Client templates: ' + out + '\n')
      exit(0)
    }), 'live: finish setup')
    return
  }
  const client = clientName.parse(selected.client)
  const lifetime = new AbortController()
  ctx.effect(() => () => { lifetime.abort() }, 'live: cancel pending requests')
  const target = connection(path)
  if (selected.kind === 'pipe') {
    const { exchange, antigravity } = await import('./pipe.ts')
    const value: unknown = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, ''))
    const run = (input: Parameters<typeof remote>[1]) => remote(target, input, config.requestTimeoutMs, lifetime.signal)
    const result = selected.antigravity
      ? await antigravity(client, value, run, homedir())
      : await exchange(client, value, run, selected.workbuddyTranscript ? homedir() : undefined)
    ctx.effect(() => ready.onReady(() => {
      process.stdout.write(JSON.stringify(result) + '\n')
      exit(0)
    }), 'live: deliver command result')
    return
  }
  const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js')
  const { tools } = await import('./mcp.ts')
  const server = tools(client, (input, signal) => remote(target, input, config.requestTimeoutMs,
    AbortSignal.any([signal, lifetime.signal])))
  exitOnStdinEnd(ctx, 'live: stdio EOF')
  ctx.effect(() => () => server.close(), 'live: close MCP')
  await server.connect(new StdioServerTransport())
}
