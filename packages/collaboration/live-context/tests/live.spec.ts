/** A real host, two independent MCP transports, editor hooks and an isolated Chat Completions fixture. */
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
    host: '127.0.0.1', port: 0, token, database: ':memory:', contextChars: 8_000, refreshMs: 2_000,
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
const sendText = (text: string) => ({ op: 'send', client: '移动端', turn: randomUUID(), text })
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
  expect((await host.send({ op: 'ask', client: 'phone', turn: randomUUID(), prompt: 'test' })).status).toBe(409)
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

it('preserves unfinished prompts and accepts answers in either order without task names', async () => {
  const host = await start()
  const a = { ...submit('a', 'First'), turn_id: 'one' }
  const b = { ...submit('b', 'Second'), turn_id: 'one' }
  expect(await host.editor('Codex', a)).toEqual({})
  expect((await host.editor('Claude', b)).hookSpecificOutput?.additionalContext).toContain('First')
  await host.editor('Claude', { ...stop('b', 'Answer B'), turn_id: 'one' })
  const answer = { ...stop('a', 'Answer A'), turn_id: 'one' }
  await host.editor('Codex', answer)
  await host.editor('Codex', answer)
  expect(await host.editor('Codex', a)).toEqual({})
  await expect(host.editor('Codex', { ...answer, last_assistant_message: 'Replacement' })).rejects.toThrow('different content')
  await host.editor('Claude', submit('b', 'Answer interrupted by quota'))
  expect(await host.call({ op: 'read' })).toMatchObject({
    messages: ['First', 'Second', 'Answer B', 'Answer A', 'Answer interrupted by quota'].map(text => ({ task: null, text })),
  })
  expect(await host.call({ op: 'list' })).toMatchObject({ latest: 5, tasks: [] })
})

it('keeps named notes in the public conversation and indexes only explicit names', async () => {
  const host = await start()
  const row = { ...sendText('Keep the bell'), task: ' Café ' }
  await host.call(sendText('Question without a task'))
  expect(await host.call(row)).toEqual(await host.call(row))
  expect((await host.send({ ...row, task: 'Different' })).status).toBe(409)
  await host.call({ ...sendText('Other note'), task: 'café' })
  expect(await host.call({ op: 'read', task: 'Cafe\u0301' })).toMatchObject({ messages: [{ text: 'Keep the bell', task: 'Café' }] })
  expect(await host.call({ op: 'read', before: 3, after: 1 })).toMatchObject({ messages: [{ seq: 2 }] })
  expect(await host.call({ op: 'list' })).toMatchObject({ latest: 3, tasks: [{ task: 'café' }, { task: 'Café' }] })
})

it('orders concurrent contributions and retains the window cursor across a host restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-live-'))
  closers.push(() => { rmSync(dir, { recursive: true, force: true }) })
  const database = join(dir, 'test.sqlite')
  const host = await start({ database })
  await host.editor('Codex', submit('a', 'Before restart'))
  await Promise.all(Array.from({ length: 58 }, (_, i) => host.call(sendText('draft ' + String(i)))))
  await host.close()
  const restarted = await start({ database, contextChars: 5 })
  const page = await (await restarted.send({ op: 'read' })).json() as { more: boolean; messages: Array<{ seq: number }> }
  expect(page.more).toBe(true)
  expect(page.messages).toHaveLength(50)
  expect(page.messages[0]?.seq).toBe(10)
  const earlier = await (await restarted.send({ op: 'read', before: 10 })).json() as typeof page
  expect(earlier.more).toBe(false)
  expect(earlier.messages).toHaveLength(9)
  const result = await restarted.editor('Codex', submit('a', 'After restart'))
  expect(result.hookSpecificOutput?.additionalContext).toContain('"truncated":true')
  expect(await restarted.editor('Codex', submit('a', 'Nothing new'))).toEqual({})
})

async function tool(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args })
  expect(result.isError).not.toBe(true)
  const [{ text }] = z.tuple([z.object({ text: z.string() })]).parse(result.content)
  return JSON.parse(text) as { messages: Array<{ text: string }> }
}

it('exposes discovery, reading and publishing and delivers peer changes on the next prompt', async () => {
  const host = await start()
  const a = await host.connect('Codex')
  const b = await host.connect('Claude Code')
  expect((await a.listTools()).tools).toMatchObject([
    { name: 'live_list', annotations: { readOnlyHint: true } },
    { name: 'live_read', annotations: { readOnlyHint: true } },
    { name: 'live_send', annotations: { readOnlyHint: false, destructiveHint: false } },
  ])
  await host.editor('Codex', submit('a', '开场'))
  await host.editor('Codex', stop('a', '门铃响起'))
  expect((await tool(b, 'live_read')).messages.at(-1)?.text).toBe('门铃响起')
  await tool(b, 'live_send', { text: '门口只有雪。' })
  await tool(b, 'live_send', { task, text: '结尾留白' })
  const next = await host.editor('Codex', submit('a', '润色'))
  expect(next.hookSpecificOutput?.additionalContext).toContain('门口只有雪。')
  expect(next.hookSpecificOutput?.additionalContext).toContain('结尾留白')
  expect(next.hookSpecificOutput?.additionalContext).not.toMatch(/润色|门铃响起/)
  expect((await tool(a, 'live_read', { task })).messages.map(row => row.text)).toEqual(['结尾留白'])
  await host.call(sendText('手机补充'))
  const last = await host.editor('Codex', submit('a', '再试一次'))
  expect(last.hookSpecificOutput?.additionalContext).toContain('手机补充')
  expect(last.hookSpecificOutput?.additionalContext).not.toContain('门口只有雪。')
})

it('hands an interrupted sale to an unrelated editor, then finds a correction across tasks', async () => {
  const host = await start()
  const client = await host.connect('FDE')
  const topic = '青禾家居'
  await host.editor('Sales', submit('s', '只看物流工单，暂停对外发布'))
  await host.call({ ...sendText('试点采纳率 90%'), task: topic })
  const update = await host.editor('FDE', submit('f', '接着做'))
  const reference = update.hookSpecificOutput?.additionalContext ?? ''
  expect(reference).toContain('只看物流工单')
  expect(reference).toContain('"session":3')
  expect(await tool(client, 'live_list', { query: '青禾' })).toMatchObject({ tasks: [{ task: topic, seq: 2 }] })
  expect(await tool(client, 'live_read', { task: topic, session: 3 })).toMatchObject({ messages: [{ text: '试点采纳率 90%' }] })
  await tool(client, 'live_send', { task: topic, session: 3, text: '修正为 41/50，82%' })
  await host.call({ ...sendText('物流接口缓存延迟'), task: 'API' })
  await host.call({ ...sendText('客户要求人工复核'), task: topic })
  const result = await host.editor('FDE', submit('f', '进展如何'))
  expect(result.hookSpecificOutput?.additionalContext).toContain('"seen":4')
  const other = await host.editor('FDE', submit('another', '进展如何'))
  expect(other.hookSpecificOutput?.additionalContext).not.toContain('"seen"')
  expect(await tool(client, 'live_read', { query: '物流' })).toMatchObject({
    messages: [{ text: '只看物流工单，暂停对外发布' }, { text: '物流接口缓存延迟' }],
  })
  expect(await exchange('Shell', { op: 'list', query: 'api' }, host.call)).toMatchObject({ tasks: [{ task: 'API' }] })
  expect((await host.send({ op: 'list', query: ' ' })).status).toBe(400)
  expect((await host.send({ op: 'read', query: 'x'.repeat(129) })).status).toBe(400)
  expect((await host.send({ op: 'read', session: -1 })).status).toBe(400)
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
    timeoutMs: 4000, maxCalls: 3,
  } })
  return { host, sent }
}

const ask = () => ({ op: 'ask', client: '手机', turn: randomUUID(), prompt: '补一句' })

it('answers directly on a phone without a routing request, leaking no reasoning or local fields', async () => {
  const { host, sent } = await mobileHost([{ content: '雪地没有脚印。', reasoning_content: 'fixture-hidden-thought-015' }])
  await host.editor('Claude Code', { ...submit('c', '开始写'), transcript_path: 'never-include', cwd: 'secret-path' })
  await host.editor('Claude Code', stop('c', '风从门缝吹进来'))
  const phone = ask()
  expect(await host.call(phone)).toEqual(await host.call(phone))
  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain('风从门缝吹进来')
  const updated = await host.editor('Claude Code', submit('c', '下一句'))
  expect(updated.hookSpecificOutput?.additionalContext).toContain('雪地没有脚印。')
  expect(JSON.stringify([sent, updated])).not.toMatch(/fixture-hidden-thought-015|test-secret|never-include|secret-path/)
  expect(await host.call({ op: 'list' })).toMatchObject({ tasks: [] })
})

it('lets a phone find a task and read its notes without exposing the local window id', async () => {
  const lookup = (name: string, args: object) => ({
    tool_calls: [{ type: 'function', id: name, function: { name, arguments: JSON.stringify(args) } }],
  })
  const { host, sent } = await mobileHost([
    lookup('live_list', { query: '书店' }), lookup('live_read', { task, query: '门铃' }), { content: '门铃' },
    { content: '已复核' },
  ])
  await host.call({ ...sendText('保留门铃声'), task })
  const window = 'c'.repeat(64)
  await host.call({ ...ask(), window })
  await host.call({ ...sendText('第二稿'), task })
  await host.call({ ...ask(), window })
  expect(sent[1]).toContain('preview')
  expect(sent[2]).toContain('保留门铃声')
  const body = JSON.parse(String(sent[3])) as { messages: [unknown, { content: string }] }
  expect(JSON.parse(body.messages[1].content)).toMatchObject({ context: { tasks: [{ task, seen: 1, seq: 4 }] } })
  expect(sent.join('')).not.toContain(window)
})

it('allows the mobile model to save a named note without prescribing a workflow', async () => {
  const note = { task, text: '从门铃声写起' }
  const { host, sent } = await mobileHost([{
    content: null, reasoning_content: 'internal-only',
    tool_calls: [{ type: 'function', id: 'a', function: { name: 'live_send', arguments: JSON.stringify(note) } }],
  }, {
    content: null, tool_calls: [{ type: 'function', id: 'b', function: { name: 'live_read', arguments: JSON.stringify({ task }) } }],
  }, { content: '已记录。' }])
  await host.call(ask())
  expect(sent).toHaveLength(3)
  expect(sent.at(-1)).toContain('从门铃声写起')
  expect(await host.call({ op: 'read', task })).toMatchObject({ messages: [note] })
  expect(JSON.stringify(await host.call({ op: 'read' }))).not.toMatch(/internal-only|tool_calls|reasoning_content/)
})

it('preserves the prompt when the provider exhausts its quota and retries without duplication', async () => {
  const { host } = await mobileHost([429, { content: 'Recovered' }])
  const request = ask()
  expect((await host.send(request)).status).toBe(502)
  const next = await host.editor('Codex', submit('c', 'Continue'))
  expect(next.hookSpecificOutput?.additionalContext).toContain('补一句')
  await host.call(request)
  expect(await host.call({ op: 'read' })).toMatchObject({ messages: [
    { text: request.prompt }, { text: 'Continue' }, { text: 'Recovered' },
  ] })
})

it('shares only the phone prompt until the provider confirms completion', async () => {
  const unfinished = ['length', 'content_filter', 'insufficient_system_resource', 'aborted', 'tool_calls', null]
  const call = { id: 'a', type: 'function', function: { name: 'live_send', arguments: '{"text":"partial note"}' } }
  const { host } = await mobileHost([
    ...unfinished.map(finish => ({ content: 'Partial answer', finish })),
    { tool_calls: [call], finish: 'length' },
    { content: 'Answer' },
  ])
  const request = ask()
  for (let i = 0; i <= unfinished.length; i++) {
    expect((await host.send(request)).status).toBe(502)
    expect(await host.call({ op: 'read' })).toMatchObject({ messages: [{ text: request.prompt }] })
  }
  await host.call(request)
  expect(await host.call({ op: 'read' })).toMatchObject({ messages: [{ text: request.prompt }, { text: 'Answer' }] })
})

it('accepts one shell command without exposing transport metadata or requiring a task', async () => {
  const host = await start()
  const run = (value: unknown) => exchange('Shell', value, host.call)
  await run({ op: 'send', text: 'Start a paragraph' })
  await run({ op: 'send', task, text: 'Use a bell' })
  expect(await run({ op: 'read', task })).toMatchObject({ messages: [{ text: 'Use a bell', client: 'Shell' }] })
  await expect(run({ op: 'send', text: 'extra', localPath: 'ignored' })).rejects.toThrow()
})

it('accepts only the final text from the matching local WorkBuddy session', async () => {
  const home = mkdtempSync(join(tmpdir(), 'live-workbuddy-'))
  closers.push(() => { rmSync(home, { recursive: true, force: true }) })
  const folder = join(home, '.workbuddy', 'projects', 'book')
  mkdirSync(folder, { recursive: true })
  const transcript = join(folder, 'wb.jsonl')
  const host = await start()
  await host.call(sendText('A new opening'))
  const run = (value: unknown) => exchange('小林 · WorkBuddy', value, host.call, home)
  expect(JSON.stringify(await run(submit('wb', 'Read the opening')))).toContain('A new opening')
  const finish = { hook_event_name: 'Stop', session_id: 'wb', transcript_path: transcript }
  function save(role: string, sessionId: string) {
    writeFileSync(transcript, JSON.stringify({
      type: role, sessionId, message: { role, stop_reason: 'end_turn', content: [
        { type: 'thinking', thinking: 'private-workspace' }, { type: 'text', text: 'A revised opening' },
      ] },
    }) + '\n')
  }
  save('assistant', 'wb')
  await exchange('WorkBuddy', finish, host.call)
  save('user', 'wb')
  await run(finish)
  save('assistant', 'other')
  await run(finish)
  save('assistant', 'wb')
  await run({ ...finish, session_id: 'other' })
  const foreign = join(home, 'wb.jsonl')
  writeFileSync(foreign, readFileSync(transcript))
  await run({ ...finish, transcript_path: foreign })
  expect(await host.call({ op: 'list' })).toMatchObject({ latest: 2 })
  await run(finish)
  const page = await host.call({ op: 'read', after: 2 })
  expect(page).toMatchObject({ messages: [{ client: '小林 · WorkBuddy', text: 'A revised opening', role: 'assistant' }] })
  expect(JSON.stringify(page)).not.toMatch(/private-workspace|transcript_path|\.jsonl/)
})

it('supplies OpenCode with peer context and ignores intermediate tool steps and subagent turns', async () => {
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
  expect(output.parts.at(-1)?.text).toContain('The bell is blue')
  const info = { id: 'two', sessionID: 'window', parentID: 'one', role: 'assistant', time: { completed: 1 } }
  const finish = (reason: string, sessionID = info.sessionID) => handlers.event({
    event: { type: 'message.updated', properties: { info: { ...info, sessionID, finish: reason } } },
  })
  await finish('tool-calls')
  await finish('stop', 'child')
  expect(await host.call({ op: 'list' })).toMatchObject({ latest: 2 })
  await finish('stop')
  const log = await host.call({ op: 'read', after: 1 })
  expect(log).toMatchObject({ messages: [
    { client: '小林 · OpenCode', text: 'Which color?' }, { client: '小林 · OpenCode', role: 'assistant', text: 'Keep it blue' },
  ] })
  expect(JSON.stringify(log)).not.toMatch(/synthetic instructions|Never share this/)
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
  expect(await submission.json()).toEqual({})
  const answer = await host.send(stop('b', 'The only surviving text'), '/hook?client=WorkBuddy')
  expect(answer.status).toBe(200)
  expect(await host.call({ op: 'list' })).toMatchObject({ latest: 2 })
  const modelClient = new Client({ name: 'plain', version: '1' })
  closers.push(() => modelClient.close())
  const channel = new StreamableHTTPClientTransport(new URL('/mcp', origin), { requestInit: { headers } })
  await modelClient.connect(channel as Parameters<typeof modelClient.connect>[0])
  await tool(modelClient, 'live_send', { text: 'No attributed client name' })
  expect(await host.call({ op: 'read', after: 2 })).toMatchObject({ messages: [{ client: 'MCP' }] })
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
    const response = await client.callTool({ name: 'live_read', arguments: {} })
    expect(response).toMatchObject({ isError: true, content: [{ type: 'text', text }] })
  }
  read.mockRestore()
})

it('rejects a duplicate in-flight mobile turn and interrupts a stalled provider on shutdown', async () => {
  const entered = Promise.withResolvers<undefined>()
  const host = await start({ model: {
    name: 'local', key: undefined, url: 'http://127.0.0.1:1/', timeoutMs: 1000, maxCalls: 2,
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

it('stops a model turn on a phone disconnect without losing the already shared prompt', async () => {
  const host = await start({ model: {
    name: 'offline', url: 'http://127.0.0.1:1/', key: undefined, timeoutMs: 2000, maxCalls: 1,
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
  expect(await host.call({ op: 'read' })).toMatchObject({ messages: [{ role: 'user', text: '补一句' }] })
})

it('keeps model authentication on the host and bounds calls even when a model requests more tools', async () => {
  const model = { url: 'https://api.deepseek.com/chat/completions', name: 'test', key: undefined, timeoutMs: 2000, maxCalls: 1 }
  await expect(start({ model })).rejects.toThrow('DSH_LIVE_API_KEY')
  for (const url of ['http://model.invalid', 'https://user@model.invalid', 'https://:secret@model.invalid', 'file:///private']) {
    await expect(start({ model: { ...model, url } })).rejects.toThrow('HTTPS or loopback')
  }
  const call = { id: 'a', type: 'function', function: { name: 'live_read', arguments: '{}' } }
  const { host, sent } = await mobileHost([{ content: null }, ...Array.from({ length: 3 }, () => ({ tool_calls: [call] }))])
  await expect(host.call(ask())).rejects.toThrow('Model response unavailable')
  await expect(host.call(ask())).rejects.toThrow('budget exhausted')
  expect(sent).toHaveLength(4)
  const cancellation = new Writer({ ...model, url: 'http://127.0.0.1:1/' })
  const input = request.parse(ask())
  if (input.op !== 'ask') throw new Error('Expected mobile prompt')
  await expect(cancellation.answer(input, { messages: [], tasks: [], truncated: false }, AbortSignal.abort(), host.call))
    .rejects.toMatchObject({ status: 504 })
})

it('skips truncated or unrelated WorkBuddy records and reads the last public text before metadata', async () => {
  const home = mkdtempSync(join(tmpdir(), 'live-notes-'))
  closers.push(() => { rmSync(home, { recursive: true, force: true }) })
  const path = join(home, '.codebuddy', 'projects', 'story')
  const file = join(path, 'session.jsonl')
  const host = await start()
  const finish = (transcript_path: string, session_id = 'session') => exchange('WorkBuddy', {
    hook_event_name: 'Stop', transcript_path, session_id,
  }, host.call, home)
  const directory = join(path, 'folder.jsonl')
  mkdirSync(directory, { recursive: true })
  await finish(directory, 'folder')
  const assistant = (content: unknown) => ({ type: 'assistant', message: { role: 'assistant', content } })
  for (const line of [
    '{', '{}', '', JSON.stringify({ type: 'assistant' }), JSON.stringify(assistant(null)),
    JSON.stringify(assistant([{ type: 'thinking', text: 'Internal' }])),
    JSON.stringify(assistant([{ type: 'text', text: 'Before a tool' }, { type: 'tool_use', input: 'Private' }])),
    ...['tool_use', 'max_tokens', 'aborted', null].map(stop_reason =>
      JSON.stringify({ type: 'assistant', message: { role: 'assistant', stop_reason, content: 'Partial' } })),
  ]) {
    writeFileSync(file, line)
    await finish(file)
  }
  expect(await host.call({ op: 'list' })).toMatchObject({ latest: 0 })
  writeFileSync(file, [JSON.stringify(assistant('Keep this.')), '', '{"type":"metadata"}'].join('\n'))
  await finish(file)
  expect(await host.call({ op: 'read' })).toMatchObject({ messages: [{ role: 'assistant', text: 'Keep this.' }] })
})

it('passes only public responses between Antigravity and Codex sessions with null transcript paths', async () => {
  const host = await start()
  const home = mkdtempSync(join(tmpdir(), 'live-antigravity-'))
  closers.push(() => { rmSync(home, { recursive: true, force: true }) })
  const id = randomUUID()
  const folder = join(home, '.gemini', 'antigravity-cli', 'brain', id, '.system_generated', 'logs')
  mkdirSync(folder, { recursive: true })
  const file = join(folder, 'transcript.jsonl')
  const run = (fields: object) => antigravity('Antigravity', {
    conversationId: id, rootConversationId: id, ...fields,
  }, host.call, home)
  const submit = { hookEventName: 'PreInvocation', invocationNum: 0, lastUserInput: 'Confirm pilot' }
  const stop = { hookEventName: 'Stop', terminationReason: 'NO_TOOL_CALL' }
  const row = { type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', content: 'Three sites', thinking: 'private' }
  expect(await run(submit)).toEqual({})
  await run({ ...submit, invocationNum: 1 })
  await run({ ...submit, rootConversationId: randomUUID() })
  await run({ ...submit, lastUserInput: ' ' })
  await run({ ...stop, transcriptPath: join(home, 'somewhere.jsonl') })
  writeFileSync(file, JSON.stringify(row))
  await run({ ...stop, error: 'quota' })
  await run({ ...stop, terminationReason: 'USER_CANCELED' })
  await run({ ...stop, rootConversationId: randomUUID() })
  for (const last of ['{', JSON.stringify({ ...row, type: 'TOOL_RESULT' }), JSON.stringify({ ...row, status: 'RUNNING' })]) {
    writeFileSync(file, JSON.stringify(row) + '\n' + last)
    await run(stop)
  }
  await expect(run({ ...stop, conversationId: '../../escape' })).rejects.toThrow()
  expect(await host.call({ op: 'read' })).toMatchObject({ messages: [{ text: 'Confirm pilot' }] })
  writeFileSync(file, JSON.stringify(row) + '\n')
  await run(stop)
  const editor = { session_id: 'codex', turn_id: 't1', transcript_path: null }
  const update = await exchange('Codex', { ...editor, hook_event_name: 'UserPromptSubmit', prompt: 'How many?' }, host.call)
  expect(JSON.stringify(update)).toContain('Three sites')
  await exchange('Codex', { ...editor, hook_event_name: 'Stop', last_assistant_message: 'Three confirmed' }, host.call)
  expect(await run({ ...submit, lastUserInput: 'Next?' })).toMatchObject({
    injectSteps: [{ userMessage: expect.stringContaining('Three confirmed') }],
  })
  const result = await host.call({ op: 'read' })
  expect(JSON.stringify(result)).not.toContain('private')
  expect(result).toMatchObject({ messages: [
    { role: 'user', text: 'Confirm pilot' }, { role: 'assistant', text: 'Three sites' },
    { role: 'user', text: 'How many?' }, { role: 'assistant', text: 'Three confirmed' },
    { role: 'user', text: 'Next?' },
  ] })
})
