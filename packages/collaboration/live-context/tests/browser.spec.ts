/** Run the shipped browser page against the same paged SQLite queries as the host. */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { afterEach, expect, it, vi } from 'vitest'
import { History } from '../src/history.ts'
import { request, turnKey } from '../src/protocol.ts'

const element = (id: string) => document.getElementById(id)!
function type(id: string, text: string) {
  const field = element(id) as HTMLInputElement
  field.value = text
  field.dispatchEvent(new Event('input'))
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('finds an older task, pages through matching notes and returns to all tasks with the draft intact', async () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')
  const browser = new JSDOM(html, { url: 'http://127.0.0.1/#' + 'x'.repeat(43), pretendToBeVisual: true })
  const log = new History(':memory:', 12, 30)
  const note = (task: string, text: string) => log.append({
    task, text, turn: turnKey.parse(randomUUID()), client: 'FDE', status: 'active',
  })
  try {
    for (let i = 1; i <= 51; i++) note('青禾', '采纳率 ' + String(i))
    note('青禾', '请勿外发')
    for (let i = 1; i <= 50; i++) note('门店' + String(i), '其他任务')
    vi.useFakeTimers()
    for (const key of ['window', 'document', 'location', 'history', 'sessionStorage', 'Event'] as const) {
      vi.stubGlobal(key, browser.window[key])
    }
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    vi.stubGlobal('fetch', async (_url: string, { body }: { body: string }) => {
      const input = request.parse(JSON.parse(body))
      if (input.op === 'list') return Response.json({ ...log.list(input), model: true, refreshMs: 2500 })
      if (input.op === 'read') return Response.json(log.read(input))
      if (input.op !== 'send' || !input.text) throw new Error('Expected a task update')
      return Response.json({ seq: log.append({
        client: input.client, turn: input.turn, status: 'active', text: input.text, task: input.task,
      }) })
    })
    const modulePath = '../public/app.js'
    await import(modulePath)
    await vi.waitFor(() => { expect(element('topics').childElementCount).toBe(50) })
    expect(location.hash).toBe('')
    expect(sessionStorage.getItem('live.token')).toBe('x'.repeat(43))
    type('prompt', '继续')
    expect((element('send') as HTMLButtonElement).disabled).toBe(true)
    type('topic', '青禾')
    element('openNav').click()
    element('next').click()
    await vi.waitFor(() => { expect(element('topics').textContent).toContain('青禾') })
    element('prev').click()
    type('filter', '禾')
    await vi.waitFor(() => { expect(element('topics').childElementCount).toBe(1) })
    element('topics').querySelector('button')!.click()
    await vi.waitFor(() => { expect(element('entries').textContent).toContain('请勿外发') })
    element('find').click()
    type('query', '采纳率')
    await vi.waitFor(() => { expect(element('entries').childElementCount).toBe(50) })
    expect(element('entries').textContent).not.toContain('请勿外发')
    element('older').click()
    await vi.waitFor(() => { expect(element('entries').childElementCount).toBe(51) })
    expect(element('older').hidden).toBe(true)
    type('query', '其他任务')
    await vi.waitFor(() => { expect(element('unmatched').hidden).toBe(false) })
    element('back').click()
    expect(element('searchBar').hidden).toBe(true)
    expect((element('prompt') as HTMLTextAreaElement).value).toBe('继续')
    element('find').click()
    type('query', '请勿外发')
    await vi.waitFor(() => { expect(element('entries').childElementCount).toBe(1) })
    element('send').click()
    await vi.waitFor(() => { expect(element('entries').textContent).toContain('继续') })
    expect(element('searchBar').hidden).toBe(true)
  } finally {
    browser.window.close()
    log.close()
  }
})

it('waits for confirmation before sharing with an invited phone', async () => {
  vi.resetModules()
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')
  const browser = new JSDOM(html, { url: 'http://192.168.1.5:43127/#' + 'x'.repeat(43) })
  try {
    for (const key of ['window', 'document', 'location', 'history', 'sessionStorage', 'Event'] as const) {
      vi.stubGlobal(key, browser.window[key])
    }
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const modulePath = '../public/app.js'
    await import(modulePath)
    expect(location.hash).toBe('')
    expect(element('welcome').hidden).toBe(false)
    expect(element('keyField').hidden).toBe(true)
    expect(sessionStorage.getItem('live.token')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  } finally {
    browser.window.close()
  }
})
