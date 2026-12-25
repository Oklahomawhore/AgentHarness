/** Exercise the native listeners using scoped Cordis dispatch and a local host. */
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { agentEvents, type Agent } from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { ImageBlock } from '@deepseek-ai/dsh-llm/types'
import { afterEach, expect, it } from 'vitest'
import { apply } from '../src/agent.ts'
import { newSecret, remote } from '../src/connection.ts'
import { serve } from '../src/server.ts'
import { request } from '../src/protocol.ts'

const cleanup: Array<() => Promise<void>> = []
afterEach(async () => {
  for (const dispose of cleanup.splice(0)) await dispose()
})

async function native() {
  const ctx = new Context()
  const token = newSecret()
  const host = await serve({
    database: ':memory:', host: '127.0.0.1', port: 0, token, requestTimeoutMs: 5_000,
    refreshMs: 2_000, taskLimit: 12, idleDays: 30,
  })
  const home = mkdtempSync(join(tmpdir(), 'live-native-'))
  cleanup.push(async () => {
    await ctx.fiber.dispose()
    await host.close()
    rmSync(home, { recursive: true, force: true })
  })
  const invitation = join(home, 'invite.txt')
  writeFileSync(invitation, host.origin + '/#' + token)
  apply(ctx, { client: 'Lin · DeepSeek Harness', invitation, requestTimeoutMs: 5000 })
  const signal = new AbortController().signal
  const call = (input: object) => remote({ origin: host.origin, token }, request.parse(input), 5000, signal)
  const events: object[] = []
  function window(origin: string) {
    const session = { header: { id: origin, origin }, snapshotEvents: () => events }
    const agent = { id: session.header.id, ctx, session } as unknown as Agent
    const dispatch = agentEvents(ctx, agent)
    return {
      start(text: string, turn: number, abort = signal, reject = false) {
        const image: ImageBlock = { type: 'image', attachment: {
          attachmentId: 'local-only' as ImageBlock['attachment']['attachmentId'],
          mediaType: 'image/png', bytes: 70, width: 1, height: 1,
        } }
        const messages = [
          createUserMessage({ source: { kind: 'plugin', plugin: 'fixture' }, content: [{ type: 'text', text: 'Private instructions' }] }),
          createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text }, image] }),
        ]
        return dispatch.waterfall('agent/pre-step', { messages, turn, step: 1, signal: abort }, () =>
          Promise.resolve(reject ? { kind: 'reject' as const } : { kind: 'enter' as const, messages }))
      },
      stop(turn: number, abort = signal) {
        return dispatch.serial('agent/turn-stopping', { turn, signal: abort })
      },
    }
  }
  function add(turn: number, content: object[], interrupted = false) {
    events.push({ type: 'assistant/message', data: { turn, interrupted, message: { content } } })
  }
  return { window, add, call, close: host.close, ctx }
}

it('logs only a task directory and never shares native chat text', async () => {
  const { window, add, call } = await native()
  const main = window('user')
  const child = window('subagent')
  const final = { type: 'text', text: 'The bell rings.' }
  await child.start('Subtask', 1)
  add(1, [final])
  await child.stop(1)
  expect(await main.start('Rejected', 1, undefined, true)).toEqual({ kind: 'reject' })
  await main.start(' ', 1)
  expect(await call({ op: 'list' })).toMatchObject({ latest: 0 })
  expect(await main.start('Start here', 2)).toMatchObject({
    kind: 'enter', messages: [{}, {}, { content: [{ text: expect.stringContaining('live_send to start or update') }] }],
  })
  await main.stop(2)
  add(2, [final], true)
  await main.stop(2)
  add(2, [{ type: 'tool-call' }, final])
  await main.stop(2)
  add(2, [{ type: 'reasoning', text: 'Local only' }])
  await main.stop(2)
  expect(await call({ op: 'list' })).toMatchObject({ latest: 0 })
  add(2, [{ type: 'reasoning', text: 'Local only' }, final])
  await main.stop(2)
  await call({ op: 'send', task: 'Opening', text: 'From the phone', client: 'Phone', turn: randomUUID() })
  const step = await main.start('Next', 3)
  expect(step).toMatchObject({ kind: 'enter', messages: [{}, {}, {
    source: { kind: 'plugin', plugin: 'live-context-agent' },
  }] })
  expect(JSON.stringify(step)).toContain('Opening')
  expect(JSON.stringify(step)).not.toContain('From the phone')
  expect(await call({ op: 'read' })).toMatchObject({ messages: [
    { task: 'Opening', text: 'From the phone' },
  ] })
})

it('keeps a local session usable offline and propagates explicit cancellation', async () => {
  const { window, add, close } = await native()
  const main = window('user')
  await close()
  const step = await main.start('Continue', 1)
  expect(JSON.stringify(step)).toContain('Live is unavailable')
  add(1, [{ type: 'text', text: 'This remains in the session.' }])
  await main.stop(1)
  const abort = AbortSignal.abort(new Error('Turn cancelled'))
  await expect(main.start('Cancelled', 2, abort)).rejects.toThrow('Turn cancelled')
  await expect(main.stop(1, abort)).rejects.toThrow('Turn cancelled')
})

it('warns once about missing task progress when a native turn stops', async () => {
  const { window, call, ctx } = await native()
  const main = window('user')
  await call({ op: 'send', task: 'Opening', text: 'Keep the bell', client: 'Phone', turn: randomUUID() })
  const step = await main.start('Next', 1)
  if (step.kind !== 'enter') throw new Error('Expected a task directory')
  const block = step.messages.at(-1)?.content[0]
  if (block?.type !== 'text') throw new Error('Missing directory')
  const ref = /"ref":"([a-f0-9]{16})"/.exec(block.text)?.[1]
  expect(ref).toBeDefined()
  await call({ op: 'read', task: 'Opening', ref, client: 'Lin · DeepSeek Harness' })
  const warnings: string[] = []
  ctx.logger.exporter({ levels: { default: 2 }, export({ type, args }) {
    if (type === 'warn') warnings.push(String(args[0]))
  } })
  await main.stop(1)
  await main.stop(1)
  expect(warnings).toHaveLength(1)
  expect(warnings[0]).toContain('Opening')
})
