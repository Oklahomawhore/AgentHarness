/** Local process control for one Live directory. Public invitations never authorize these requests. */
import { spawn } from 'node:child_process'
import { timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { isIPv4 } from 'node:net'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { newSecret, secret } from './connection.ts'

const loopback = '127.0.0.1'
const descriptor = z.object({
  port: z.int().min(1).max(65535),
  token: secret,
  status: z.object({
    pid: z.int().positive(),
    host: z.string().refine(isIPv4),
    origin: z.string().refine((value) => {
      if (!URL.canParse(value)) return false
      const url = new URL(value)
      return isIPv4(url.hostname) && value === 'http://' + url.hostname + ':' + (url.port || '80')
    }),
  }),
})

// SQLite releases a file lock even if its owner crashes. No command signals a PID from disk.
function tryLock(directory: string, kind: 'launch' | 'host') {
  const lock = new DatabaseSync(join(directory, kind + '.lock'))
  try {
    lock.exec('BEGIN IMMEDIATE')
    return lock
  } catch (error) {
    lock.close()
    if ((error as { errcode?: number }).errcode !== 5) throw error // SQLITE_BUSY
    return undefined
  }
}

async function acquire(directory: string, kind: 'launch' | 'host', deadline: number) {
  for (;;) {
    const lock = tryLock(directory, kind)
    if (lock) return lock
    if (Date.now() >= deadline) throw new Error('Live ' + kind + ' is already in use')
    await delay(50)
  }
}

/**
 * Serialize launch and editor registration with shutdown across local CLI processes.
 * @param directory - private Live directory to create or reuse.
 * @param timeoutMs - maximum wait for a previous operation to finish.
 * @param operation - start or stop the host and update the associated editor registrations.
 * @returns the operation's result after releasing the lock.
 */
export async function withLaunchLock<T>(directory: string, timeoutMs: number, operation: () => Promise<T>): Promise<T> {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const lock = await acquire(directory, 'launch', Date.now() + timeoutMs)
  try {
    return await operation()
  } finally {
    lock.close()
  }
}

function read(directory: string) {
  let json: string
  try {
    json = readFileSync(join(directory, 'control.json'), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  // A crashed host can leave a descriptor whose port has been reused by another program.
  const stale = tryLock(directory, 'host')
  if (stale) {
    stale.close()
    return undefined
  }
  return descriptor.parse(JSON.parse(json))
}

async function contact(directory: string, method: 'GET' | 'POST', timeoutMs: number) {
  const target = read(directory)
  if (!target) return undefined
  return new Promise<typeof target.status | undefined>((resolve, reject) => {
    const client = request({
      host: loopback, port: target.port, method, agent: false,
      headers: { Authorization: 'Bearer ' + target.token },
      signal: AbortSignal.timeout(timeoutMs),
    }, (response) => {
      response.resume()
      if (response.statusCode === 204) resolve(target.status)
      else reject(new Error('Live management request rejected'))
    })
    client.once('error', (error) => {
      if ((error as NodeJS.ErrnoException).code === 'ECONNREFUSED') resolve(undefined)
      else reject(error)
    })
    client.end()
  })
}

/**
 * Claim the directory before opening the shared log. Publish discovery on launcher readiness
 * and close the control listener only after the public listener and log are closed.
 * @param directory - private Live directory created by the launcher.
 * @param timeoutMs - management request timeout.
 * @param exit - request disposal through the owning launcher.
 * @returns publication and disposal operations for this host.
 */
export async function reserve(directory: string, timeoutMs: number, exit: () => void) {
  const lock = await acquire(directory, 'host', Date.now())
  const file = join(directory, 'control.json')
  const token = newSecret()
  const expected = Buffer.from('Bearer ' + token)
  let stopping = false
  const server = createServer({ requestTimeout: timeoutMs }, (req, res) => {
    const supplied = Buffer.from(req.headers.authorization ?? '')
    if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied) || req.headers.origin) {
      res.writeHead(403).end()
      return
    }
    if (req.url !== '/' || (req.method !== 'GET' && req.method !== 'POST')) {
      res.writeHead(404).end()
      return
    }
    if (req.method === 'POST' && !stopping) {
      stopping = true
      res.once('close', exit)
    }
    res.writeHead(204).end()
  })
  try {
    rmSync(file, { force: true })
    await once(server.listen(0, loopback), 'listening')
  } catch (error) {
    lock.close()
    throw error
  }

  let closing: Promise<void> | undefined
  async function dispose() {
    try {
      const stopped = new Promise<void>((resolve) => { server.close(() => { resolve() }) })
      server.closeAllConnections()
      await stopped
      rmSync(file, { force: true })
    } finally {
      lock.close()
    }
  }
  return {
    ready(origin: string, host: string) {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Live control listener is unavailable')
      const info = { port: address.port, token, status: { pid: process.pid, origin, host } }
      const temporary = file + '.' + newSecret()
      writeFileSync(temporary, JSON.stringify(info) + '\n', { flag: 'wx', mode: 0o600 })
      try {
        renameSync(temporary, file)
      } finally {
        rmSync(temporary, { force: true })
      }
    },
    close: () => closing ??= dispose(),
  }
}

/**
 * Check the local host, including when the invitation is usable on other devices.
 * @param directory - private Live directory.
 * @param timeoutMs - maximum time to wait for a reply.
 * @returns verified host details, or undefined when the host is offline.
 */
export function inspect(directory: string, timeoutMs: number) {
  return contact(directory, 'GET', timeoutMs)
}

/**
 * Under withLaunchLock, request normal shutdown and wait for release of the shared log and listening ports.
 * @param directory - private Live directory.
 * @param timeoutMs - maximum time to wait for termination.
 * @returns whether a running host acknowledged the request.
 */
export async function stop(directory: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  if (!await contact(directory, 'POST', timeoutMs)) return false
  const released = await acquire(directory, 'host', deadline)
  released.close()
  return true
}

function environment(args: readonly string[]) {
  const names = [
    'PATH', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'SystemRoot', 'ComSpec', 'PATHEXT',
    'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP', 'TMPDIR', 'XDG_CONFIG_HOME', 'LANG', 'LC_ALL',
    'DSH_HOME', 'DSH_TELEMETRY_DISABLED', 'TSX_TSCONFIG_PATH', 'NODE_EXTRA_CA_CERTS',
  ]
  if (args.some(arg => arg === '--model' || arg.startsWith('--model='))) names.push('DSH_LIVE_API_KEY')
  return Object.fromEntries(names.map(name => [name, process.env[name]]))
}

/**
 * Under withLaunchLock, reuse the active host or detach the same dsh profile and wait for readiness.
 * @param directory - private Live directory shared with the child.
 * @param launch - executable and complete arguments for dsh --profile live serve.
 * @param timeoutMs - startup budget for this launcher.
 * @returns host details and whether this invocation started it.
 */
export async function start(directory: string, launch: { command: string; args: readonly string[] }, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs
  const current = await inspect(directory, timeoutMs)
  if (current) return { ...current, started: false }
  const child = spawn(launch.command, launch.args, {
    env: environment(launch.args), detached: true, windowsHide: true, stdio: 'ignore',
  })
  let failure: Error | undefined
  child.on('error', (error) => { failure = error })
  const closed = new Promise<void>((resolve) => {
    child.once('close', (code) => {
      failure ??= new Error('Live exited during startup (' + String(code) + '). Run serve for details.')
      resolve()
    })
  })
  try {
    while (Date.now() < deadline) {
      const status = await inspect(directory, Math.max(1, deadline - Date.now()))
      if (failure) throw failure
      if (status && status.pid === child.pid) {
        child.unref()
        return { ...status, started: true }
      }
      await Promise.race([closed, delay(Math.min(100, Math.max(1, deadline - Date.now())))])
    }
    throw new Error('Live startup timed out')
  } catch (error) {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      if (child.kill('SIGKILL')) await closed
      else child.unref()
    }
    throw error
  }
}
