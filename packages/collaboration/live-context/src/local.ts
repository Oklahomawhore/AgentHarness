/** Local-only entry points. Editor commands read a private file shared with the background host. */
import { rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { inspect, start, stop, withLaunchLock } from './background.ts'
import type { Config } from './index.ts'
import { launcher, templates } from './setup.ts'

const permissions = { mode: 0o600, dirMode: 0o700 }
type Command = { kind: 'stop' } | { kind: 'status' }
  | { kind: 'start'; host?: string; port?: string; model?: string; modelUrl?: string }

function details(directory: string, origin: string) {
  return 'Live ' + origin + '\nLocal browser: ' + pathToFileURL(join(directory, 'open.html')).href +
    '\nPrivate invitation: ' + join(directory, 'invite.txt') +
    '\nConnected clients can read and write every shared message and note.\n'
}

/**
 * Keep the private browser shortcut and editor credential off the public HTTP listener.
 * @param directory - private Live directory.
 * @param origin - IPv4 listener origin.
 * @param token - URL-safe invitation secret.
 * @returns startup information without secrets.
 */
export async function publish(directory: string, origin: string, token: string) {
  const link = origin + '/#' + token
  await writeFileAtomic(join(directory, 'invite.txt'), link + '\n', permissions)
  await writeFileAtomic(join(directory, 'open.html'),
    '<!doctype html><meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0;url=' +
    link + '"><title>Live</title>\n', permissions)
  return details(directory, origin)
}

/**
 * Serialize process changes with editor settings so stop cannot race an unfinished installation.
 * @param config - resolved Live profile settings.
 * @param action - local management command with validated listen options.
 * @returns host and per-editor results for the invoking terminal.
 */
export async function manage(config: Config, action: Command): Promise<string> {
  const { directory, requestTimeoutMs, startupTimeoutMs } = config
  if (action.kind === 'status') {
    const current = await inspect(directory, requestTimeoutMs)
    if (!current) return 'Live stopped.\n'
    const { codexReminder } = await import('./clients.ts')
    return details(directory, current.origin) + 'PID ' + String(current.pid) + ' on ' + current.host + '\n' +
      codexReminder({ directory, home: homedir(), env: process.env })
  }
  return withLaunchLock(directory, startupTimeoutMs, async () => {
    let files = new Map<string, unknown>()
    const { syncClients } = await import('./clients.ts')
    const native = join(directory, 'native.patch.yml')
    let result: string
    if (action.kind === 'stop') {
      await stop(directory, requestTimeoutMs)
      rmSync(native, { force: true })
      rmSync(join(directory, 'open.html'), { force: true })
      result = 'Live stopped.\n'
    } else {
      const bin = process.argv[1]
      const source = bin?.replaceAll('\\', '/').endsWith('/apps/cli/src/bin.ts') ? resolve(dirname(bin), '../../..') : undefined
      files = templates(directory, join(directory, 'invite.txt'), {
        source, author: undefined, python: undefined, timeoutMs: requestTimeoutMs, startupMs: startupTimeoutMs, automatic: true,
      })
      const launch = launcher(directory, source)
      const env = files.get('source.env')
      if (typeof env === 'string') await writeFileAtomic(join(directory, 'source.env'), env + '\n', permissions)
      launch.args.push('serve', '--host', action.host ?? config.host, '--port', action.port ?? String(config.port))
      if (action.model) launch.args.push('--model', action.model)
      if (action.modelUrl) launch.args.push('--model-url', action.modelUrl)
      const current = await start(directory, launch, startupTimeoutMs)
      const changeHost = action.host !== undefined && action.host !== current.host
      const changePort = Number(action.port) > 0 && Number(action.port) !== Number(new URL(current.origin).port || 80)
      if (!current.started && (changeHost || changePort || action.model)) {
        throw new Error('Live is already running at ' + current.origin + '. Run stop before changing listening or model options.')
      }
      await writeFileAtomic(native, JSON.stringify(files.get('deepseek/live.patch.yml')) + '\n', permissions)
      result = details(directory, current.origin) + (current.started ? 'Started' : 'Already running') +
        ' (PID ' + String(current.pid) + ').\nDeepSeek Harness: configured for new sessions\n' +
        'Public prompts and final answers are shared across projects. Reload editors if needed.\n'
    }
    const statuses = await syncClients({ home: homedir(), env: process.env, directory, templates: files, remove: action.kind === 'stop' })
    return result + statuses.join('\n') + '\n'
  })
}
