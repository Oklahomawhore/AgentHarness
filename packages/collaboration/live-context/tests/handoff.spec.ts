/** Task discovery and read positions use the same SQLite history as public handoffs. */
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { History } from '../src/history.ts'
import { turnKey, windowKey } from '../src/protocol.ts'

const a = windowKey.parse('a'.repeat(64))
const b = windowKey.parse('b'.repeat(64))

function board(chars = 16000, filename = ':memory:') {
  const log = new History(filename, chars)
  onTestFinished(() => { log.close() })
  const turn = () => turnKey.parse(randomUUID())
  const prompt = (text: string, window = a) =>
    log.append({ turn: turn(), client: 'Codex', role: 'user', window, text, task: null })
  const share = (text: string, task: string | null = null) =>
    log.append({ turn: turn(), client: 'Claude', role: 'message', window: null, text, task })
  return { log, prompt, share }
}

it('finds literal fragments across task names and public text while preserving exact task identity', () => {
  const { log, share } = board()
  share('物流 82%_复核', '青禾 Café')
  share('物流 82.5% 再试', '青禾 café')
  share('客户回复包含 Cafe\u0301')
  expect(log.list({ query: 'CAFE\u0301' }).tasks.map(t => t.task)).toEqual(['青禾 café', '青禾 Café'])
  const matches = (query: string, task?: string) =>
    log.read({ op: 'read', query, task }).messages.map(m => m.seq)
  expect(matches('café')).toEqual([1, 2, 3])
  expect(matches('物流', '青禾 Café')).toEqual([1])
  expect(matches('青禾')).toEqual([1, 2])
  expect(matches('%_')).toEqual([1])
  expect(matches("' OR 1=1")).toEqual([])
  expect(matches('null')).toEqual([])
})

it('pages names by their latest notes and text matches by individual sequence', () => {
  const { log, share } = board()
  for (let i = 0; i < 51; i++) share('试点', '客户' + String(i))
  share('结果', '客户0')
  const first = log.list()
  expect(first).toMatchObject({ latest: 52, more: true })
  expect(first.tasks).toHaveLength(50)
  expect(first.tasks[0]).toMatchObject({ task: '客户0', seq: 52, preview: '结果' })
  expect(log.list({ before: first.tasks.at(-1)?.seq })).toMatchObject({
    latest: 52, more: false, tasks: [{ task: '客户1' }],
  })
  const page = log.read({ op: 'read', query: '试点' })
  expect(page.more).toBe(true)
  expect(log.read({ op: 'read', query: '试点', before: page.messages[0]?.seq }))
    .toMatchObject({ messages: [{ seq: 1 }], more: false })
})

it('prioritizes names in the prompt, then updates to tasks this window read or wrote', () => {
  const { log, prompt, share } = board()
  share('旧说明', '产品白皮书')
  share('旧范围', '青禾')
  const current = share('仅计算物流咨询', '青禾')
  const session = prompt('验收')
  log.read({ op: 'read', session, task: '青禾' })
  log.read({ op: 'read', session, task: '青禾', before: current })
  const written = share('等待答复', 'API')
  log.touch(session, 'API', written)
  share('采纳率 82%', '青禾')
  share('已修复', 'API')
  share('活动计划', '发布')
  const next = prompt('也看看产品白皮书')
  const result = log.context(next, a)
  expect(result.tasks).toEqual([
    { task: '产品白皮书', client: 'Claude', seq: 1, preview: '旧说明' },
    { task: 'API', client: 'Claude', seq: 7, preview: '已修复', seen: written },
    { task: '青禾', client: 'Claude', seq: 6, preview: '采纳率 82%', seen: current },
    { task: '发布', client: 'Claude', seq: 8, preview: '活动计划' },
  ])
  expect(log.context(prompt('继续'), a)).toEqual({ messages: [], tasks: [], truncated: false })
  const other = log.context(prompt('继续', b), b)
  expect(other.tasks[0]?.task).toBe('发布')
  expect(JSON.stringify([other, log.list(), log.read({ op: 'read' })])).not.toMatch(/seen|window|aaaaaaa/)
  share('新说明', '产品白皮书')
  expect(log.context(next, a)).toEqual(result)
})

it('does not mark a task seen for an empty read, general search or unknown prompt', () => {
  const { log, prompt, share } = board()
  const session = prompt('开始')
  const seq = share('结果', '客户')
  log.read({ op: 'read', session, query: '结果' })
  log.read({ op: 'read', session, task: '客户', query: '不存在' })
  log.touch(999, '客户', seq)
  log.touch(seq, '客户', seq)
  expect(log.context(prompt('继续'), a).tasks).toEqual([{ seq, task: '客户', client: 'Claude', preview: '结果' }])
})

it('includes previous turns on phones but retains topic preferences for this device only', () => {
  const { log, prompt, share } = board()
  const seq = share('两家试点店', '青禾')
  const session = prompt('读一下')
  log.read({ op: 'read', task: '青禾', session })
  share('推广稿', '白皮书')
  const next = prompt('之前谈到了什么？')
  const phone = log.context(next, undefined, a)
  expect(phone.messages.map(item => item.text)).toEqual(['读一下'])
  expect(phone.tasks).toMatchObject([{ task: '青禾', seen: seq }, { task: '白皮书' }])
  expect(log.context(next).tasks[0]?.task).toBe('白皮书')
  const revisit = log.context(prompt('青禾的验收？'), a)
  expect(revisit.messages).toEqual([])
  expect(revisit.tasks).toMatchObject([{ task: '青禾', seen: seq }])
})

it('keeps room for the current conversation and discovers older named tasks beyond the message page', () => {
  const { log, prompt, share } = board(1200)
  share('只统计两个门店', '验收')
  for (let i = 0; i < 52; i++) share('其他任务', '项目' + String(i))
  share('销售'.repeat(900))
  const before = prompt('验收进展')
  const { messages, tasks, truncated } = log.context(before, a)
  expect(truncated).toBe(true)
  expect(tasks[0]?.task).toBe('验收')
  expect(JSON.stringify(tasks).length).toBeLessThanOrEqual(240)
  expect(messages[0]?.text.length).toBeGreaterThanOrEqual(960)
  expect(log.read({ op: 'read', before }).messages.at(-1)?.text).toHaveLength(1800)
})

it('keeps an unanswered prompt under heavy note traffic without injecting the same note twice', () => {
  const { log, prompt, share } = board(1600)
  prompt('帮我核对青禾客户的统计口径', b)
  for (let i = 0; i < 80; i++) share('旧项目'.repeat(1000), '其他' + String(i))
  const note = '新要求'.repeat(1000)
  share(note, '青禾')
  const { messages, tasks, truncated } = log.context(prompt('继续'), a)
  expect(messages).toMatchObject([{ text: '帮我核对青禾客户的统计口径', role: 'user' }])
  expect(tasks).toMatchObject([{ task: '青禾', preview: note.slice(0, 120) }])
  expect(truncated).toBe(true)
  expect(log.read({ op: 'read', task: '青禾' }).messages[0]?.text).toBe(note)
})

it('adds private read positions without rewriting existing notes and retains them after restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'live-history-'))
  onTestFinished(() => { rmSync(dir, { recursive: true, force: true }) })
  const filename = join(dir, 'live.sqlite')
  const original = new History(filename, 16000)
  try {
    original.append({
      turn: turnKey.parse(randomUUID()), client: '销售', role: 'message', window: null, text: '旧范围', task: '验收',
    })
  } finally { original.close() }
  const db = new DatabaseSync(filename)
  try { db.exec('DROP TABLE task_access; PRAGMA user_version = 2') } finally { db.close() }
  const next = new History(filename, 16000)
  try {
    const session = next.append({
      turn: turnKey.parse(randomUUID()), client: 'Codex', role: 'user', window: a, text: '继续', task: null,
    })
    expect(next.read({ op: 'read', session, task: '验收' })).toMatchObject({ messages: [{ seq: 1, text: '旧范围' }] })
  } finally { next.close() }
  const { log, prompt, share } = board(16000, filename)
  share('新范围', '验收')
  expect(log.context(prompt('继续'), a).tasks).toMatchObject([{ task: '验收', seen: 1, seq: 3 }])
})
