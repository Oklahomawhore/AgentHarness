/** Build the same client entries for local discovery and manual installation on a second computer. */
import { accessSync, constants, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { z } from 'zod'

const encode = (value: unknown) => JSON.stringify(value)
const slash = (value: string) => value.replaceAll('\\', '/')

interface Options {
  author: string | undefined
  source: string | undefined
  python: string | undefined
  timeoutMs: number
  startupMs: number
  automatic?: boolean
}

/**
 * Write importable, client-specific files. Existing paths fail closed.
 * @param out - private template output directory.
 * @param invite - path to the invitation the host or another participant supplied.
 * @param options - optional display name, checkout, Python interpreter and host time budgets.
 */
export function setup(out: string, invite: string, options: Options): void {
  for (const [file, data] of templates(out, invite, options)) {
    const path = join(out, file)
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    writeFileSync(path, (typeof data === 'string' ? data : JSON.stringify(data, null, 2)) + '\n', { flag: 'wx', mode: 0o600 })
  }
}

/**
 * Pin the current dsh launcher so editor working directories and PATH changes do not affect it.
 * @param out - private directory holding source.env for a checkout.
 * @param source - checkout root when running from source.
 * @returns executable and argument prefix for the Live profile.
 */
export function launcher(out: string, source?: string) {
  const args = source ? [
    '--env-file=' + slash(join(out, 'source.env')),
    '--import', pathToFileURL(createRequire(join(source, 'package.json')).resolve('tsx/esm')).href,
    slash(join(source, 'apps/cli/src/bin.ts')),
  ] : [slash(z.string().min(1).parse(process.argv[1]))]
  return { command: slash(process.execPath), args: [...args, '--profile', 'live'] }
}

/**
 * Build editor settings that reference the invitation file without copying its secret.
 * @param out - directory for launcher support files.
 * @param invite - private connection file.
 * @param options - editor labels, runtime and time budgets.
 * @returns settings by relative template path.
 */
export function templates(out: string, invite: string, options: Options) {
  const files = new Map<string, unknown>()
  const { source, python, timeoutMs, startupMs } = options
  if (python) accessSync(python, constants.X_OK)
  // The label also appears inside Windows and POSIX command strings.
  const author = z.string().trim().min(1).max(60).regex(/^[\p{L}\p{M}\p{N} ._-]+$/u).optional().parse(options.author)
  const label = (app: string) => author ? author + ' · ' + app : app
  const adapters = new URL('./adapters/', import.meta.resolve('@deepseek-ai/dsh-live-context/package.json'))
  const launch = launcher(out, source)
  if (source) write('source.env', 'TSX_TSCONFIG_PATH=' + encode(slash(join(source, 'tsconfig.json'))))
  function entry(app: string, mode: 'mcp' | 'hook' | 'pipe' = 'mcp') {
    const client = label(app)
    if (python && mode !== 'pipe') {
      return { command: slash(python), args: [
        '-I', '-B', '-S', slash(fileURLToPath(new URL('client.py', adapters))), mode, client, slash(invite), String(timeoutMs),
      ] }
    }
    return { command: launch.command, args: [...launch.args, mode, '--client', client, '--connection', slash(invite)] }
  }
  function write(file: string, data: unknown) { files.set(file, data) }
  const timeout = Math.ceil((startupMs + timeoutMs) / 1000)
  const shell = (words: string[]) => words.map(value => "'" + value.replaceAll("'", "'\\''") + "'").join(' ')
  function windows([command, ...args]: [string, ...string[]]) {
    // A quoted executable alone is a string expression in PowerShell.
    const exe = /^[A-Za-z]:\/[\w./-]+$/u.test(command) ? command : encode(command)
    return [exe, ...args.map(encode)].join(' ')
  }
  function hooks(client: string) {
    function group({ command, args }: ReturnType<typeof entry>) {
      const base = { type: 'command', timeout }
      const words: [string, ...string[]] = [command, ...args]
      const handler = client === 'Claude Code'
        ? { ...base, command, args }
        : { ...base, command: shell(words), ...(client === 'Codex' ? { commandWindows: windows(words) } : {}) }
      return [{ hooks: [handler] }]
    }
    const local = entry(client, 'pipe')
    const text = group(python ? entry(client, 'hook') : local)
    const stop = client === 'WorkBuddy' ? group({ ...local, args: [...local.args, '--workbuddy-transcript'] }) : text
    return { hooks: { UserPromptSubmit: text, Stop: stop } }
  }

  const codex = entry('Codex')
  write('codex/config.toml', [
    '[mcp_servers.live]', 'command = ' + encode(codex.command), 'args = ' + encode(codex.args),
    'startup_timeout_sec = ' + String(Math.ceil(startupMs / 1000)),
  ].join('\n'))
  write('codex/hooks.json', hooks('Codex'))
  write('claude/.mcp.json', { mcpServers: { live: { type: 'stdio', ...entry('Claude Code') } } })
  write('claude/.claude/settings.json', hooks('Claude Code'))
  write('workbuddy/.mcp.json', { mcpServers: { live: { type: 'stdio', ...entry('WorkBuddy') } } })
  write('workbuddy/.workbuddy-plugin/plugin.json', { name: 'agentharness-live', version: '1.0.0' })
  write('workbuddy/hooks/hooks.json', hooks('WorkBuddy'))
  const agy = entry('Antigravity', 'pipe')
  const words: [string, ...string[]] = [agy.command, ...agy.args, '--antigravity']
  const command = process.platform === 'win32' ? windows(words) : shell(words)
  const handler = [{ type: 'command', command, timeout }]
  write('antigravity/hooks.json', { 'agentharness-live': { PreInvocation: handler, Stop: handler } })
  write('antigravity/mcp_config.json', { mcpServers: { live: entry('Antigravity') } })
  const open = entry('OpenCode')
  const plugin = new URL('opencode.mjs', adapters)
  write('opencode/opencode.json', {
    $schema: 'https://opencode.ai/config.json',
    plugin: [[plugin.href, { clientName: label('OpenCode'), invitation: slash(invite), timeoutMs }]],
    mcp: { live: { type: 'local', command: [open.command, ...open.args], enabled: true, timeout: startupMs } },
  })
  write('deepseek/live.patch.yml', [{ insert: [
    { id: 'live-registry', name: '@deepseek-ai/dsh-mcp', config: { maxServers: 1 } },
    { id: 'live-client', name: '@deepseek-ai/dsh-mcp-client', config: {
      serverName: 'live', transport: 'stdio', ...entry('DeepSeek Harness'), failOnStartupError: !options.automatic,
    } },
    { id: 'live-agent', name: '@deepseek-ai/dsh-live-context/agent', config: {
      client: label('DeepSeek Harness'), invitation: slash(invite), requestTimeoutMs: timeoutMs,
    } },
  ] }])
  return files
}
