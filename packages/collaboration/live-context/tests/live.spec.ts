/** A real host, two independent MCP transports, editor hooks and an isolated Chat Completions fixture. */
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { afterEach, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { hook, newSecret, remote } from '../src/connection.ts'
import { serve, type HostOptions } from '../src/server.ts'
import { History } from '../src/history.ts'
import { Writer } from '../src/model.ts'
import { LiveError, request } from '../src/protocol.ts'
import { antigravity, exchange } from '../src/pipe.ts'

vi.mock('node:os', async load => ({
  ...await load<typeof import('node:os')>(),
  networkInterfaces: () => ({
    offline: undefined,
    loopback: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
    lan: [{ family: 'IPv4', address: '192.0.2.10', internal: false }, { family: 'IPv6', address: '::1', internal: false }],
    duplicate: [{ family: 'IPv4', address: '192.0.2.10', internal: false }],
  }),
}))

const closers: Array<() => void | Promise<void>> = []
afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close()
})

async function start(options: Partial<HostOptions> = {}) {
  const token = newSecret()
  const server = await serve({
    host: '127.0.0.1', port: 0, token, database: ':memory:', taskLimit: 12, idleDays: 30, refreshMs: 2_000,
    requestTimeoutMs: 5_000, ...options,
  })
  closers.push(server.close)
  const target = { origin: server.origin, token }
  const call = (input: unknown) => remote(target, request.parse(input), 5000, new AbortController().signal)
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
  const send = (data: unknown, route = '/api', auth: Record<string, string> = headers) => fetch(server.origin + route, {
    method: 'POST', headers: auth, body: JSON.stringify(data),
  })
  const editor = (client: string, value: unknown) => hook(client, value, call)
  async function connect(name: string) {
    const client = new Client({ name, version: '1' })
    closers.push(() => client.close())
    const url = new URL(server.origin + '/mcp')
    url.searchParams.set('client', name)
    const transport = new StreamableHTTPClientTransport(url, { requestInit: { headers } })
    // The SDK getter returns undefined without a session, while Transport marks the property optional.
    await client.connect(transport as Parameters<typeof client.connect>[0])
    return client
  }
  return { ...server, call, editor, connect, send, headers, token }
}

const task = '雪夜 · 书店'
const sendText = (text: string) => ({ op: 'send', client: '移动端', task, turn: randomUUID(), text })
const submit = (id: string, prompt: string) => ({ hook_event_name: 'UserPromptSubmit', session_id: id, prompt })
const stop = (id: string, text: string) => ({ hook_event_name: 'Stop', session_id: id, last_assistant_message: text })

it('requires one invitation across the entire connection, with no per-task grants', async () => {
  const host = await start()
  for (const route of ['/api', '/mcp', '/pair', '/hook']) {
    expect((await host.send({}, route, {})).status).toBe(401)
    expect((await host.send({}, route, { ...host.headers, Origin: 'https://foreign.invalid' })).status).toBe(403)
  }
  expect((await host.send({ ...sendText('test'), task: ' ' })).status).toBe(400)
  expect((await host.send({ ...sendText('test'), task: 'two\nlines' })).status).toBe(400)
  expect((await host.send({ ...sendText('test'), secret: 'extra' })).status).toBe(400)
  expect((await host.send({ op: 'ask', task, client: 'phone', turn: randomUUID(), prompt: 'test' })).status).toBe(409)
  expect((await host.send({}, '/missing')).status).toBe(404)
  const pair = await (await host.send({}, '/pair')).json() as { links: [{ link: string; qr: string }] }
  expect(pair.links[0].link).toBe(host.origin + '/#' + host.token)
  expect(pair.links[0].qr).toContain('<svg')
  for (const path of ['/', '/app.css', '/app.js', '/copy.js']) {
    const response = await fetch(host.origin + path)
    expect(response.status).toBe(200)
    expect(await response.text()).not.toContain(host.token)
  }
})

it('sends no prompt, answer or synthetic request to Live and leaves ordinary chats alone', async () => {
  const host = await start()
  const run = vi.fn(host.call)
  expect(await hook('Codex', submit('w', 'This is an app-generated request for a suggested next user message.'), run)).toEqual({})
  expect(run).not.toHaveBeenCalled()
  const first = await hook('Codex', submit('w', 'private question'), run)
  const context = first.hookSpecificOutput?.additionalContext
  expect(directory(context)).toMatchObject({ tasks: [], more: 0 })
  expect(context).toContain('live_send to start or update')
  expect(context).not.toContain('private question')
  expect(await hook('Codex', stop('w', 'private reply'.repeat(5000)), run)).toEqual({})
  expect(JSON.stringify(run.mock.calls)).not.toContain('private')
  expect(await host.call({ op: 'read' })).toEqual({ messages: [], more: false })
  expect((await host.send({ op: 'send', client: '手机', turn: randomUUID(), text: 'no name' })).status).toBe(400)
  expect((await host.send({ op: 'submit', prompt: 'legacy transcript' })).status).toBe(400)
})

it('commits only named updates and rejects a conflicting retry', async () => {
  const host = await start()
  const row = { ...sendText('Keep the bell'), task: ' Café ' }
  expect(await host.call(row)).toEqual(await host.call(row))
  expect((await host.send({ ...row, task: 'Different' })).status).toBe(409)
  expect(await host.call({ op: 'read', task: 'Cafe\u0301' })).toMatchObject({ messages: [{ text: 'Keep the bell', task: 'Café' }] })
  const next = await host.editor('Codex', submit('w', 'private question'))
  expect(next.hookSpecificOutput?.additionalContext).toContain('Café')
  expect(JSON.stringify(next)).not.toMatch(/Keep the bell|private question|preview|session_id/)
  expect(await host.editor('Codex', stop('w', 'no selection'))).toEqual({})
})

function directory(context?: string) {
  return z.object({ ref: z.string(), tasks: z.array(z.string()), more: z.number() })
    .strict().parse(JSON.parse(context?.split('\n').at(-1) ?? 'null'))
}

async function tool(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args })
  expect(result.isError).not.toBe(true)
  const [{ text }] = z.tuple([z.object({ text: z.string() })]).parse(result.content)
  return JSON.parse(text) as unknown
}

it('lets an MCP-only client read without selecting work in a hook window with the same label', async () => {
  const host = await start()
  const hooked = await host.connect('WorkBuddy')
  const standalone = await host.connect('WorkBuddy')
  await host.call(sendText('old'))
  const begin = async () => directory((await host.editor('WorkBuddy', submit('w', 'test'))).hookSpecificOutput?.additionalContext)
  const finish = () => host.editor('WorkBuddy', stop('w', 'private'))

  const first = await begin()
  expect(await tool(standalone, 'live_read', { task })).toMatchObject({ messages: [{ text: 'old' }] })
  expect(await finish()).toEqual({})

  const { ref } = await begin()
  expect((await standalone.callTool({ name: 'live_read', arguments: { task, ref: first.ref } })).isError).toBe(true)
  await tool(hooked, 'live_read', { task, ref })
  await tool(standalone, 'live_send', { task, text: 'new' })
  expect((await finish()).decision).toBe('block')
  await tool(hooked, 'live_send', { task, ref, status: 'unchanged' })
  expect(await finish()).toEqual({})
})

it('checks only selected tasks in the correct window and requests at most one continuation', async () => {
  const host = await start()
  const client = await host.connect('Codex')
  await tool(client, 'live_send', { task, text: '旧范围' })
  await tool(client, 'live_send', { task: 'API', text: '修订' })
  const begin = async (id: string) => directory((await host.editor('Codex', submit(id, 'test'))).hookSpecificOutput?.additionalContext)
  const { ref } = await begin('a')
  const b = await begin('b')
  expect(b.ref).not.toBe(ref)
  expect(await tool(client, 'live_read', { task, ref })).toMatchObject({ messages: [{ text: '旧范围' }] })
  await tool(client, 'live_read', { task: 'API', ref })
  await tool(client, 'live_send', { task: 'API', ref, status: 'unchanged' })
  expect(await host.editor('Codex', stop('b', 'ignored'))).toEqual({})
  const blocked = await host.editor('Codex', stop('a', 'private'))
  expect(blocked.decision).toBe('block')
  expect(blocked.reason).toContain(task)
  expect(blocked.reason).not.toMatch(/API|旧范围|private/)
  await tool(client, 'live_send', { task, text: '6 个仓', ref })
  expect(await host.editor('Codex', stop('a', 'private'))).toEqual({})
  expect((await client.callTool({ name: 'live_read', arguments: { task, ref } })).isError).toBe(true)
  expect(await host.call({ op: 'list' })).toMatchObject({ latest: 3 })
  const again = await begin('a')
  await tool(client, 'live_read', { task, ref: again.ref })
  expect((await host.editor('Codex', stop('a', 'first'))).decision).toBe('block')
  expect(await host.editor('Codex', stop('a', 'second'))).toEqual({})
})

it('keeps one reference across retries and recognises updates already saved in this turn', async () => {
  const host = await start()
  await host.call(sendText('first'))
  const event = { ...submit('s', 'question'), turn_id: 1 }
  const begin = async (turn_id: number) =>
    directory((await host.editor('Codex', { ...event, turn_id })).hookSpecificOutput?.additionalContext)
  const { ref } = await begin(1)
  const app = await host.connect('Codex')
  expect(await tool(app, 'live_list', { query: task })).toMatchObject({ tasks: [{ task }] })
  await tool(app, 'live_send', { ref, task, text: 'second' })
  expect((await begin(1)).ref).toBe(ref)
  await tool(app, 'live_read', { ref, task })
  expect(await host.editor('Codex', { ...stop('s', ''), turn_id: 1 })).toEqual({})
  const next = await begin(2)
  expect((await begin(3)).ref).not.toBe(next.ref)
  expect(await host.editor('Codex', { ...stop('s', ''), turn_id: 2 })).toEqual({})
})

it('never counts a failed write, another window or another task as progress', async () => {
  const host = await start()
  await host.call(sendText('old'))
  const c = await host.connect('Codex')
  const { ref } = directory((await host.editor('Codex', submit('w', 'test'))).hookSpecificOutput?.additionalContext)
  await tool(c, 'live_read', { ref, task })
  expect((await c.callTool({ name: 'live_send', arguments: { task, ref, status: 'unchanged', text: 'new' } })).isError).toBe(true)
  expect((await c.callTool({ name: 'live_send', arguments: { task: 'other', ref, status: 'unchanged' } })).isError).toBe(true)
  const wrong = await host.connect('Other')
  expect((await wrong.callTool({ name: 'live_read', arguments: { task, ref } })).isError).toBe(true)
  expect((await wrong.callTool({ name: 'live_send', arguments: { task, ref, status: 'unchanged' } })).isError).toBe(true)
  expect((await c.callTool({ name: 'live_send', arguments: { task, ref } })).isError).toBe(true)
  await tool(c, 'live_send', { task: 'unrelated', text: 'new', ref })
  expect((await host.editor('Codex', stop('w', 'private'))).decision).toBe('block')
})

it('Antigravity and Codex share only task names and independently fetch progress', async () => {
  const host = await start()
  const id = randomUUID()
  const ag = (fields: object) => antigravity('Antigravity', { conversationId: id, ...fields }, host.call)
  const begin = { hookEventName: 'PreInvocation', invocationNum: 0, lastUserInput: 'do not share' }
  const finish = { hookEventName: 'Stop', terminationReason: 'NO_TOOL_CALL' }
  const initial = await ag(begin)
  expect(directory(initial.injectSteps?.[0]?.userMessage)).toMatchObject({ tasks: [], more: 0 })
  const writer = await host.connect('Codex')
  await tool(writer, 'live_send', { task, text: 'Only two stores' })
  expect(await ag({ ...begin, invocationNum: 1 })).toEqual({})
  expect(await ag({ ...begin, rootConversationId: randomUUID() })).toEqual({})
  const event = await ag(begin)
  expect(JSON.stringify(event)).not.toMatch(/Only two|do not share/)
  const { ref } = directory(event.injectSteps?.[0]?.userMessage)
  const reader = await host.connect('Antigravity')
  expect(await tool(reader, 'live_read', { task, ref })).toMatchObject({ messages: [{ text: 'Only two stores' }] })
  expect(await ag({ hookEventName: 'Stop' })).toEqual({})
  expect(await ag({ ...finish, terminationReason: 'USER_CANCELED' })).toEqual({})
  expect(await ag(finish)).toMatchObject({ decision: 'continue' })
  await tool(reader, 'live_send', { task, ref, text: 'East and West' })
  expect(await ag({ ...finish, continuationActive: true })).toEqual({})
  const response = await exchange('Codex', { ...submit('c', 'secret'), transcript_path: null }, host.call)
  expect(JSON.stringify(response)).not.toMatch(/East and West|secret/)
  const { hookSpecificOutput } = z.object({ hookSpecificOutput: z.object({ additionalContext: z.string() }) }).parse(response)
  const selected = directory(hookSpecificOutput.additionalContext)
  expect(await tool(writer, 'live_read', { task, ref: selected.ref })).toMatchObject({
    messages: [{ text: 'Only two stores' }, { text: 'East and West' }],
  })
})

async function mobileHost(responses: Array<number | {
  content?: string | null
  tool_calls?: object[]
  reasoning_content?: string
  finish?: string | null
}>) {
  const sent: string[] = []
  const fixture = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => { chunks.push(chunk) })
    req.on('end', () => {
      sent.push(Buffer.concat(chunks).toString('utf8'))
      const result = responses.shift() ?? 500
      if (typeof result === 'number') {
        res.writeHead(result).end()
        return
      }
      const { finish = result.tool_calls ? 'tool_calls' : 'stop', ...message } = result
      res.end(JSON.stringify({ choices: [{ message, finish_reason: finish }] }))
    })
  })
  fixture.listen(0, '127.0.0.1')
  await once(fixture, 'listening')
  closers.push(() => new Promise<void>((resolve) => { fixture.close(() => { resolve() }) }))
  const addr = fixture.address()
  if (!addr || typeof addr === 'string') throw new Error('No model fixture address')
  const host = await start({ model: {
    url: 'http://127.0.0.1:' + String(addr.port) + '/chat/completions', name: 'local', key: 'test-secret',
    timeoutMs: 4000,
  } })
  return { host, sent }
}

const ask = () => ({ op: 'ask', task, client: '手机', turn: randomUUID(), prompt: '补一句' })

it('publishes only the completed mobile update and sends the provider just the selected task', async () => {
  const { host, sent } = await mobileHost([{ content: 'story progress', reasoning_content: 'private' }])
  await host.call(sendText('prior task update'))
  await host.call({ ...sendText('unrelated'), task: 'Other' })
  const phone = ask()
  expect(await host.call(phone)).toEqual(await host.call(phone))
  expect((await host.send({ ...phone, task: 'Other' })).status).toBe(409)
  expect((await host.send({ ...phone, client: 'Other' })).status).toBe(409)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain('prior task update')
  expect(sent[0]).not.toContain('unrelated')
  const log = await host.call({ op: 'read', task })
  expect(log).toMatchObject({ messages: [{ text: 'prior task update' }, { text: 'story progress' }] })
  expect(JSON.stringify(log)).not.toMatch(/补一句|private|test-secret/)
})

it('retains no phone prompts or partial results when the provider fails', async () => {
  const { host } = await mobileHost([429, { content: 'partial', finish: 'length' }, { content: 'Recovered' }])
  const request = ask()
  for (let i = 0; i < 2; i++) {
    expect((await host.send(request)).status).toBe(502)
    expect(await host.call({ op: 'read' })).toMatchObject({ messages: [] })
  }
  await host.call(request)
  expect(await host.call({ op: 'read' })).toMatchObject({ messages: [{ text: 'Recovered' }] })
})

it('accepts only explicit named contributions through the shell', async () => {
  const host = await start()
  const run = (value: unknown) => exchange('Shell', value, host.call)
  await run({ op: 'send', task, text: 'Use a bell' })
  expect(await run({ op: 'list' })).toMatchObject({ tasks: [{ task }] })
  expect(await run({ op: 'read', task })).toMatchObject({ messages: [{ text: 'Use a bell', client: 'Shell' }] })
  await expect(run({ op: 'send', text: 'extra', localPath: 'ignored' })).rejects.toThrow()
})

it('supplies OpenCode with names only and ignores intermediate tool steps and subagent turns', async () => {
  const host = await start()
  await host.call(sendText('The bell is blue'))
  const dir = mkdtempSync(join(tmpdir(), 'live-opencode-'))
  closers.push(() => { rmSync(dir, { recursive: true, force: true }) })
  const invitation = join(dir, 'invite.txt')
  writeFileSync(invitation, host.origin + '/#' + host.token)
  type Listeners = {
    'chat.message': (input: object, output: object) => Promise<void>
    event: (input: object) => Promise<void>
  }
  const adapter = await import(new URL('../adapters/opencode.mjs', import.meta.url).href) as {
    liveWriting: (input: object, options: object) => Promise<Listeners>
  }
  const handlers = await adapter.liveWriting({ client: { session: {
    get: ({ path }: { path: { id: string } }) => Promise.resolve({ data: path.id === 'child' ? { parentID: 'other' } : {} }),
    message: () => Promise.resolve({ data: { parts: [
      { type: 'reasoning', text: 'Never share this' }, { type: 'text', text: 'Keep it blue' },
    ] } }),
  } } }, { clientName: '小林 · OpenCode', invitation, timeoutMs: 5000 })
  const output = {
    message: { id: 'one' },
    parts: [{ type: 'text', text: 'Which color?' }, { type: 'text', text: 'synthetic instructions', synthetic: true }],
  }
  await handlers['chat.message']({ sessionID: 'child' }, output)
  expect(output.parts).toHaveLength(2)
  await handlers['chat.message']({ sessionID: 'window' }, output)
  expect(output.parts.at(-1)?.text).toContain(task)
  expect(output.parts.at(-1)?.text).not.toContain('The bell is blue')
  const info = { id: 'two', sessionID: 'window', parentID: 'one', role: 'assistant', time: { completed: 1 } }
  const finish = (reason: string, sessionID = info.sessionID) => handlers.event({
    event: { type: 'message.updated', properties: { info: { ...info, sessionID, finish: reason } } },
  })
  await finish('tool-calls')
  await finish('stop', 'child')
  await finish('stop')
  expect(await host.call({ op: 'read' })).toMatchObject({ messages: [{ text: 'The bell is blue' }] })
})

it('lists only usable IPv4 invitations in LAN mode and refuses malformed HTTP input', async () => {
  const host = await start({ host: '0.0.0.0' })
  const { origin, headers } = host
  const pairs = await (await host.send({}, '/pair')).json() as { links: Array<{ link: string }> }
  expect(pairs.links.map(row => row.link)).toEqual(['http://192.0.2.10:' + new URL(origin).port + '/#' + host.token])
  expect((await host.send({}, '/api', { Authorization: headers.Authorization })).status).toBe(415)
  expect((await fetch(origin + '/api', { headers })).status).toBe(405)
  expect((await fetch(origin + '/api', { method: 'POST', headers, body: '{' })).status).toBe(400)
  expect((await host.send({ text: 'x'.repeat(1_048_576) })).status).toBe(413)
  const submission = await host.send(submit('a', 'A connected window'), '/hook?client=OpenCode')
  expect(await submission.json()).toMatchObject({ hookSpecificOutput: { additionalContext: expect.stringContaining('live_send') } })
  const answer = await host.send(stop('b', 'The only surviving text'), '/hook?client=WorkBuddy')
  expect(answer.status).toBe(200)
  expect(await host.call({ op: 'list' })).toMatchObject({ latest: 0 })
  const modelClient = new Client({ name: 'plain', version: '1' })
  closers.push(() => modelClient.close())
  const channel = new StreamableHTTPClientTransport(new URL('/mcp', origin), { requestInit: { headers } })
  await modelClient.connect(channel as Parameters<typeof modelClient.connect>[0])
  await tool(modelClient, 'live_send', { task, text: 'No attributed client name' })
  expect(await host.call({ op: 'read', after: 0 })).toMatchObject({ messages: [{ client: 'MCP' }] })
})

it('refuses incompatible storage and releases a failed listener', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'live-storage-'))
  closers.push(() => { rmSync(dir, { recursive: true, force: true }) })
  const database = join(dir, 'history.sqlite')
  const db = new DatabaseSync(database)
  db.exec('PRAGMA user_version = 987')
  db.close()
  await expect(start({ database })).rejects.toThrow('Unsupported Live database version')
  const host = await start()
  const port = Number(new URL(host.origin).port)
  await expect(start({ port })).rejects.toMatchObject({ code: 'EADDRINUSE' })
  await host.close()
  await start({ port })
})

it('keeps listener details out of HTTP and MCP error responses', async () => {
  const host = await start()
  const client = await host.connect('Claude Code')
  const list = vi.spyOn(History.prototype, 'list').mockImplementationOnce(() => { throw new Error('local path') })
  const page = await host.send({ op: 'list' })
  expect(page.status).toBe(500)
  expect(await page.json()).toEqual({ error: 'Live host error' })
  list.mockRestore()
  const read = vi.spyOn(History.prototype, 'read')
  for (const [error, text] of [[new LiveError(409, 'Conflict'), 'Conflict'], [new Error('local path'), 'Live host unreachable']] as const) {
    read.mockImplementationOnce(() => { throw error })
    const response = await client.callTool({ name: 'live_read', arguments: { task } })
    expect(response).toMatchObject({ isError: true, content: [{ type: 'text', text }] })
  }
  read.mockRestore()
})

it('rejects a duplicate in-flight mobile turn and interrupts a stalled provider on shutdown', async () => {
  const entered = Promise.withResolvers<undefined>()
  const host = await start({ model: {
    name: 'local', key: undefined, url: 'http://127.0.0.1:1/', timeoutMs: 1000,
  } })
  const answer = vi.spyOn(Writer.prototype, 'answer').mockImplementationOnce(async (_input, _context, signal) => {
    entered.resolve(undefined)
    await once(signal, 'abort')
    throw new Error('cancelled')
  })
  const query = ask()
  const waiting = host.send(query).catch(() => undefined)
  await entered.promise
  expect((await host.send(query)).status).toBe(409)
  await host.close()
  expect(await waiting).toBeUndefined()
  answer.mockRestore()
})

it('stops a model turn on a phone disconnect without publishing the prompt', async () => {
  const host = await start({ model: {
    name: 'offline', url: 'http://127.0.0.1:1/', key: undefined, timeoutMs: 2000,
  } })
  const entered = Promise.withResolvers<undefined>()
  const stopped = Promise.withResolvers<undefined>()
  const answer = vi.spyOn(Writer.prototype, 'answer').mockImplementationOnce(async (_input, _context, signal) => {
    entered.resolve(undefined)
    await once(signal, 'abort')
    stopped.resolve(undefined)
    throw new Error('Disconnected')
  })
  const controller = new AbortController()
  const cancelled = fetch(host.origin + '/api', {
    method: 'POST', headers: host.headers, body: JSON.stringify(ask()), signal: controller.signal,
  }).catch(() => undefined)
  await entered.promise
  controller.abort()
  await stopped.promise
  expect(await cancelled).toBeUndefined()
  answer.mockRestore()
  expect(await host.call({ op: 'read' })).toMatchObject({ messages: [] })
})

it('keeps model authentication on the host and refuses incomplete model responses', async () => {
  const model = { url: 'https://api.deepseek.com/chat/completions', name: 'test', key: undefined, timeoutMs: 2000 }
  await expect(start({ model })).rejects.toThrow('DSH_LIVE_API_KEY')
  for (const url of ['http://model.invalid', 'https://user@model.invalid', 'https://:secret@model.invalid', 'file:///private']) {
    await expect(start({ model: { ...model, url } })).rejects.toThrow('HTTPS or loopback')
  }
  const call = { id: 'a', type: 'function', function: { name: 'live_read', arguments: '{}' } }
  const { host, sent } = await mobileHost([{ content: null }, ...Array.from({ length: 3 }, () => ({ tool_calls: [call] }))])
  await expect(host.call(ask())).rejects.toThrow('Model response unavailable')
  await expect(host.call(ask())).rejects.toThrow('Model response unavailable')
  expect(sent).toHaveLength(2)
  const cancellation = new Writer({ ...model, url: 'http://127.0.0.1:1/' })
  const input = request.parse(ask())
  if (input.op !== 'ask') throw new Error('Expected mobile prompt')
  await expect(cancellation.answer(input, undefined, AbortSignal.abort()))
    .rejects.toMatchObject({ status: 504 })
})
