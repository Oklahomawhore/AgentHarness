/** Local control uses real loopback listeners and file locks. Process creation stays isolated. */
import type { SpawnOptions } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { ClientRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { inspect, reserve, start, stop, withLaunchLock } from '../src/background.ts'
import { newSecret } from '../src/connection.ts'

type Launch = (command: string, args: readonly string[], options: SpawnOptions) => Child
const spawn = vi.hoisted(() => vi.fn<Launch>())
vi.mock('node:child_process', () => ({ spawn }))

const host = '0.0.0.0'
const origin = 'http://127.0.0.1:54321'
const status = { origin, host, pid: process.pid }
const timeout = 5_000
const launch = { command: 'node', args: ['dsh', '--profile', 'live', 'serve'] }

let directory: string
const cleanups: Array<() => Promise<void>> = []
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'dsh-live-background-'))
  vi.stubEnv('DSH_HOME', directory)
})
afterEach(async () => {
  vi.unstubAllEnvs()
  spawn.mockReset()
  for (const close of cleanups.splice(0)) await close()
  rmSync(directory, { recursive: true, force: true })
})

async function hold(exit: () => void = vi.fn()) {
  const control = await reserve(directory, timeout, exit)
  cleanups.push(control.close)
  return control
}

function listener() {
  const descriptor: unknown = JSON.parse(readFileSync(join(directory, 'control.json'), 'utf8'))
  const { port, token } = z.object({ port: z.number(), token: z.string() }).parse(descriptor)
  const url = 'http://127.0.0.1:' + String(port)
  const headers = { Authorization: 'Bearer ' + token }
  return { url, headers }
}

class Child extends EventEmitter {
  pid = process.pid
  exitCode: number | null = null
  signalCode = null
  unref = vi.fn()
  kill = vi.fn(() => this.emit('close', null))
}

it('publishes only after readiness, owns the directory until close and waits for disposal before returning', async () => {
  const exiting = Promise.withResolvers<undefined>()
  const exit = vi.fn(() => { exiting.resolve(undefined) })
  const control = await hold(exit)
  expect(await inspect(directory, timeout)).toBeUndefined()
  await expect(hold()).rejects.toThrow('already in use')
  control.ready(origin, host)
  expect(await inspect(directory, timeout)).toEqual(status)
  const finished = vi.fn()
  const stopping = stop(directory, timeout).then((result) => {
    finished()
    return result
  })
  await exiting.promise
  const { url, headers } = listener()
  expect((await fetch(url, { method: 'POST', headers })).status).toBe(204)
  expect(finished).not.toHaveBeenCalled()
  expect(exit).toHaveBeenCalledOnce()
  await Promise.all([control.close(), control.close()])
  expect(await stopping).toBe(true)
  expect(existsSync(join(directory, 'control.json'))).toBe(false)
  expect(await stop(directory, timeout)).toBe(false)
  expect(() => { control.ready(origin, host) }).toThrow('unavailable')
  await hold()
})

it('acknowledges stop before immediate disposal and accepts an explicit default port', async () => {
  const control = await hold(() => { void control.close() })
  const local = 'http://127.0.0.1:80'
  control.ready(local, '127.0.0.1')
  expect(await inspect(directory, timeout)).toEqual({ ...status, origin: local, host: '127.0.0.1' })
  expect(await stop(directory, timeout)).toBe(true)
  expect(await inspect(directory, timeout)).toBeUndefined()
})

it('rejects invitations, browser requests and unrecognized operations on the management listener', async () => {
  const exit = vi.fn()
  const control = await hold(exit)
  control.ready(origin, host)
  const { url, headers } = listener()
  expect((await fetch(url, { method: 'POST' })).status).toBe(403)
  expect((await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + newSecret() } })).status).toBe(403)
  expect((await fetch(url, { method: 'POST', headers: { ...headers, Origin: origin } })).status).toBe(403)
  expect((await fetch(url, { method: 'DELETE', headers })).status).toBe(404)
  expect((await fetch(url + '/other', { method: 'POST', headers })).status).toBe(404)
  expect(exit).not.toHaveBeenCalled()
})

it('ignores stale state and requires a valid listener even when a host still holds its lock', async () => {
  const file = join(directory, 'control.json')
  const exit = vi.fn()
  const control = await hold(exit)
  control.ready(origin, host)
  const saved = readFileSync(file, 'utf8')
  writeFileSync(file, saved.replace(/"token":"[^"]+"/, '"token":"' + newSecret() + '"'))
  await expect(stop(directory, timeout)).rejects.toThrow('rejected')
  writeFileSync(file, saved.replace(origin, 'invalid'))
  await expect(inspect(directory, timeout)).rejects.toThrow(z.ZodError)
  writeFileSync(file, saved.replace('127.0.0.1', 'localhost'))
  await expect(inspect(directory, timeout)).rejects.toThrow(z.ZodError)
  expect(exit).not.toHaveBeenCalled()
  await control.close()
  writeFileSync(file, saved)
  expect(await inspect(directory, timeout)).toBeUndefined()
  expect(await stop(directory, timeout)).toBe(false)
  await hold()
  expect(existsSync(file)).toBe(false)
})

it('serializes concurrent starts through registration and only forwards the model secret on demand', async () => {
  vi.stubEnv('DSH_LIVE_API_KEY', 'isolated-test')
  vi.stubEnv('DEEPSEEK_API_KEY', 'unrelated')
  vi.stubEnv('TSX_TSCONFIG_PATH', join(directory, 'tsconfig.json'))
  const control = await hold()
  const child = new Child()
  spawn.mockImplementation(() => {
    control.ready(origin, host)
    return child
  })
  const run = () => withLaunchLock(directory, timeout, () => start(directory, launch, timeout))
  expect(await Promise.all([run(), run()])).toEqual([{ ...status, started: true }, { ...status, started: false }])
  expect(spawn).toHaveBeenCalledOnce()
  expect(spawn).toHaveBeenCalledWith(launch.command, launch.args, expect.objectContaining({
    detached: true, windowsHide: true, stdio: 'ignore',
  }))
  const env = spawn.mock.calls[0]?.[2].env
  expect(env).toMatchObject({ DSH_HOME: directory, TSX_TSCONFIG_PATH: join(directory, 'tsconfig.json') })
  expect(env).not.toHaveProperty('DSH_LIVE_API_KEY')
  expect(env).not.toHaveProperty('DEEPSEEK_API_KEY')
  expect(child.unref).toHaveBeenCalledOnce()
  expect(child.kill).not.toHaveBeenCalled()
  await withLaunchLock(directory, timeout, async () => {
    await expect(withLaunchLock(directory, 1, run)).rejects.toThrow('already in use')
  })
})

it('surfaces spawn errors and early exits while releasing the launch lock', async () => {
  const run = () => withLaunchLock(directory, timeout, () => start(directory, {
    ...launch, args: [...launch.args, '--model', 'test'],
  }, timeout))
  vi.stubEnv('DSH_LIVE_API_KEY', 'isolated-test')
  const child = new Child()
  spawn.mockImplementationOnce(() => {
    queueMicrotask(() => {
      child.emit('error', new Error('executable not found'))
      child.exitCode = 1
      child.emit('close', 1)
    })
    return child
  })
  await expect(run()).rejects.toThrow('executable not found')
  expect(spawn.mock.calls[0]?.[2].env?.DSH_LIVE_API_KEY).toBe('isolated-test')
  spawn.mockImplementationOnce(() => {
    queueMicrotask(() => { child.emit('close', 1) })
    return child
  })
  await expect(run()).rejects.toThrow('exited during startup (1)')
  expect(child.kill).not.toHaveBeenCalled()
})

it('only terminates its own unready child on timeout', async () => {
  const child = new Child()
  spawn.mockReturnValue(child)
  await expect(start(directory, launch, 30)).rejects.toThrow('startup timed out')
  expect(child.kill).toHaveBeenCalledWith('SIGKILL')
})

it('reports corrupt locks and releases ownership when the control file cannot be replaced', async () => {
  writeFileSync(join(directory, 'launch.lock'), 'damaged SQLite database')
  await expect(withLaunchLock(directory, timeout, async () => {})).rejects.toThrow(/database/i)
  const file = join(directory, 'control.json')
  mkdirSync(file)
  await expect(inspect(directory, timeout)).rejects.toThrow()
  await expect(hold()).rejects.toThrow()
  rmSync(file, { recursive: true })
  const control = await hold()
  control.ready(origin, host)
  expect(await inspect(directory, timeout)).toEqual(status)
})

it('distinguishes an offline listener from an interrupted management request', async () => {
  const control = await hold()
  control.ready(origin, host)
  const end = vi.spyOn(ClientRequest.prototype, 'end')
  try {
    for (const code of ['ECONNREFUSED', 'ECONNRESET']) {
      const failure = Object.assign(new Error(code), { code })
      end.mockImplementationOnce(function (this: ClientRequest) { return this.destroy(failure) })
      if (code === 'ECONNREFUSED') expect(await inspect(directory, timeout)).toBeUndefined()
      else await expect(inspect(directory, timeout)).rejects.toBe(failure)
    }
  } finally {
    end.mockRestore()
  }
})

it('stops tracking a timed-out child when the operating system declines termination', async () => {
  const child = new Child()
  child.kill.mockReturnValue(false)
  spawn.mockReturnValue(child)
  await expect(start(directory, launch, 30)).rejects.toThrow('startup timed out')
  expect(child.unref).toHaveBeenCalledOnce()
})
