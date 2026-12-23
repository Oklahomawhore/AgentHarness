/** All discovery and writes are confined to invented home directories. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import * as atomic from '@deepseek-ai/dsh-atomic-write'
import { parse } from 'jsonc-parser'
import { expect, it, onTestFinished, vi } from 'vitest'
import { codexReminder, syncClients } from '../src/clients.ts'
import { templates } from '../src/setup.ts'

function fixture() {
  const home = mkdtempSync(join(tmpdir(), 'live clients-'))
  onTestFinished(() => { rmSync(home, { recursive: true, force: true }) })
  const file = (path: string) => join(home, path)
  const directory = file('.live')
  const env: NodeJS.ProcessEnv = {}
  const write = (name: string, data: string) => {
    mkdirSync(dirname(file(name)), { recursive: true })
    writeFileSync(file(name), data)
  }
  const read = (name: string) => readFileSync(file(name), 'utf8')
  const json = (name: string): unknown => parse(read(name))
  const sync = (remove = false, author?: string) => syncClients({
    home, directory, env, remove,
    templates: remove ? new Map() : templates(directory, file('.live/local.txt'), {
      source: undefined, python: undefined, author, startupMs: 4000, timeoutMs: 2000,
    }),
  })
  return { sync, file, env, write, read, json, reminder: () => codexReminder({ home, directory, env }) }
}

it('shows the Codex trust reminder only for the current profile with Live hooks', async () => {
  const { sync, file, env, write, reminder } = fixture()
  write('.codex/config.toml', '')
  expect(reminder()).toBe('')
  const statuses = await sync()
  expect(reminder()).toMatch(/\/hooks.*Live.*\n.*UserPromptSubmit.*Stop/u)
  expect(statuses).toContain('Codex: configured\n' + reminder().trim())
  env.CODEX_HOME = file('other')
  write('other/hooks.json', '{}')
  expect(reminder()).toBe('')
  delete env.CODEX_HOME
  await sync(true)
  expect(reminder()).toBe('')
  write('.codex/hooks.json', '{}')
  write('.live/clients.json', 'invalid')
  expect(reminder()).toContain('could not read')
})

it('merges four user profiles, keeps settings private and detaches only Live entries', async () => {
  const { sync, file, write, read, json } = fixture()
  const codex = '# preserve\n[features]\nhooks = false\n[mcp_servers.git]\ncommand = "other"\n'
  const claude = { mcpServers: { git: { command: 'git' } }, oauthAccount: { key: 'private-fixture' } }
  const hooks = { hooks: { Stop: [{ hooks: [{ command: 'retained', type: 'command' }] }] } }
  const opencode = '.config/opencode/opencode.jsonc'
  write('.codex/config.toml', codex)
  write('.claude.json', JSON.stringify(claude))
  write('.claude/settings.json', JSON.stringify(hooks))
  write('.workbuddy/settings.json', '{"enabledPlugins":{"existing":true}}')
  write(opencode, '{\n  // keep this comment\n  "plugin":["team-plugin"],\n  "mcp":{"team":{}},\n}')
  const status = await sync()
  expect(status.filter(s => s.includes('configured'))).toHaveLength(4)
  expect(status).toContainEqual(expect.stringContaining('/hooks'))
  expect(read('.codex/config.toml')).toMatch(/\[mcp_servers\.live\]/u)
  expect(read('.codex/config.toml')).toContain(codex)
  expect(json('.codex/hooks.json')).toHaveProperty('hooks.UserPromptSubmit.0.hooks.0.commandWindows', expect.any(String))
  expect(json('.claude.json')).toMatchObject({ ...claude, mcpServers: {
    ...claude.mcpServers, live: { type: 'stdio' },
  } })
  expect(json('.claude/settings.json')).toHaveProperty('hooks.Stop.0', hooks.hooks.Stop[0])
  expect(json('.claude/settings.json')).toHaveProperty('hooks.Stop.1.hooks.0.args', expect.any(Array))
  expect(json('.workbuddy/mcp.json')).toMatchObject({ mcpServers: { live: { type: 'stdio' } } })
  expect(read('.workbuddy/settings.json')).not.toContain('transcript')
  expect(read(opencode)).toContain('// keep this comment')
  expect(json(opencode)).toMatchObject({ plugin: ['team-plugin', expect.any(Array)], mcp: { team: {}, live: { enabled: true } } })
  expect(read('.live/clients.json')).not.toContain('private-fixture')
  const original = read('.live/clients.json')
  expect(await sync()).toEqual(status)
  expect(read('.live/clients.json')).toEqual(original)
  expect(await sync(true)).toHaveLength(4)
  expect(read('.codex/config.toml')).toEqual(codex)
  expect(existsSync(file('.codex/hooks.json'))).toBe(false)
  expect(json('.claude.json')).toEqual(claude)
  expect(json('.claude/settings.json')).toEqual(hooks)
  expect(json('.workbuddy/settings.json')).toEqual({ enabledPlugins: { existing: true } })
  expect(existsSync(file('.workbuddy/mcp.json'))).toBe(false)
  expect(json(opencode)).toEqual({ plugin: ['team-plugin'], mcp: { team: {} } })
  expect(read(opencode)).toContain('// keep this comment')
  expect(await sync(true)).toEqual([])
})

it('discovers executables and alternative config homes without creating absent clients', async () => {
  const { sync, file, env, write, read } = fixture()
  expect((await sync()).filter(s => s.includes('not detected'))).toHaveLength(5)
  expect(existsSync(file('.workbuddy'))).toBe(false)
  env.CODEX_HOME = file('my-codex')
  env.CLAUDE_CONFIG_DIR = file('my-claude')
  env.XDG_CONFIG_HOME = file('config')
  env.PATH = file('bin')
  write('bin/codex', '')
  write('my-claude/settings.json', '{}')
  write('config/opencode/opencode.json', '{}')
  await sync()
  expect(read('my-codex/config.toml')).toContain('[mcp_servers.live]')
  expect(read('my-claude/.claude.json')).toContain('mcpServers')
  expect(read('config/opencode/opencode.json')).toContain('opencode.mjs')
  expect(existsSync(file('.codex'))).toBe(false)
  expect(existsSync(file('.claude.json'))).toBe(false)
  await sync(true)
  expect(existsSync(file('my-codex/config.toml'))).toBe(false)
  expect(read('my-claude/settings.json')).toBe('{}')
})

it('skips conflicts and malformed settings per client, then retries after repair', async () => {
  const { sync, file, write, read } = fixture()
  const existing = 'mcp_servers.live.command="other"\n'
  const broken = '{"secret":"hidden"'
  write('.codex/config.toml', existing)
  write('.workbuddy/settings.json', broken)
  write('.claude.json', '{"mcpServers":{"live":{}}}')
  write('.config/opencode/opencode.json', '{}')
  const statuses = await sync()
  expect(statuses.filter(s => s.includes('skipped'))).toHaveLength(3)
  expect(statuses.join()).not.toContain('hidden')
  expect(read('.codex/config.toml')).toEqual(existing)
  expect(existsSync(file('.codex/hooks.json'))).toBe(false)
  expect(read('.workbuddy/settings.json')).toEqual(broken)
  expect(existsSync(file('.workbuddy/mcp.json'))).toBe(false)
  expect(existsSync(file('.claude/settings.json'))).toBe(false)
  expect(read('.config/opencode/opencode.json')).toContain('opencode.mjs')
  write('.workbuddy/settings.json', '{}')
  expect(await sync()).toContain('WorkBuddy: configured')
  expect(read('.workbuddy/settings.json')).toContain('UserPromptSubmit')
  await sync(true)
  expect(read('.codex/config.toml')).toEqual(existing)
  expect(read('.claude.json')).toEqual('{"mcpServers":{"live":{}}}')
})

it('refreshes unmodified entries, respects hand edits and removes unaffected hooks', async () => {
  const { sync, file, write, read, json } = fixture()
  write('.codex/config.toml', '')
  write('.claude/settings.json', '{}')
  await sync()
  await sync(false, 'Jun')
  expect(read('.codex/config.toml')).toContain('Jun')
  expect(read('.claude/settings.json')).toContain('Jun')
  const changed = read('.codex/config.toml').replace('Jun', 'Mine')
  write('.codex/config.toml', changed)
  write('.claude/settings.json', read('.claude/settings.json').replace('Jun', 'User'))
  expect((await sync()).filter(s => s.includes('skipped'))).toHaveLength(2)
  await sync(true)
  expect(read('.codex/config.toml')).toEqual(changed)
  expect(existsSync(file('.codex/hooks.json'))).toBe(false)
  expect(read('.claude/settings.json')).toContain('User')
  expect(json('.claude/settings.json')).not.toHaveProperty('hooks.Stop')
})

it('leaves a manually installed OpenCode plugin in place even with different options', async () => {
  const { sync, file, write, read } = fixture()
  const config = '.config/opencode/opencode.json'
  const plugin = new URL('../adapters/opencode.mjs', import.meta.url).href
  const original = JSON.stringify({ plugin: [[plugin, { invitation: file('mine.txt') }]] })
  write(config, original)
  expect(await sync()).toContainEqual(expect.stringContaining('OpenCode: skipped'))
  expect(read(config)).toEqual(original)
  expect(await sync(true)).toEqual([])
})

it('retains sections appended after the managed TOML block', async () => {
  const { sync, write, read } = fixture()
  const target = '.codex/config.toml'
  write(target, '')
  await sync()
  const userSection = '[profiles.review]\nmodel="example"\n'
  const text = read(target) + userSection
  write(target, text)
  await sync()
  expect(read(target)).toEqual(text)
  await sync(true)
  expect(read(target)).toEqual(userSection)
})

it.each(['antigravity', 'antigravity-cli', 'antigravity-ide'])('registers %s in shared Google settings and detaches cleanly', async (product) => {
  const { sync, write, json, read } = fixture()
  const config = '.gemini/config/'
  write('.gemini/' + product + '/installation_id', 'fixture')
  write(config + 'mcp_config.json', '{"mcpServers":{"notes":{"command":"notes"}}}')
  write(config + 'hooks.json', '{"lint":{"enabled":false}}')
  expect(await sync()).toContain('Antigravity: configured')
  const hooks = config + 'hooks.json'
  expect(json(hooks)).toHaveProperty('agentharness-live.PreInvocation.0.command', expect.stringContaining('--antigravity'))
  expect(json(hooks)).toHaveProperty('agentharness-live.Stop.0.type', 'command')
  expect(json(config + 'mcp_config.json')).toHaveProperty('mcpServers.live.args', expect.arrayContaining(['Antigravity', 'mcp']))
  const original = read(hooks)
  await sync()
  expect(read(hooks)).toBe(original)
  expect(await sync(true)).toContain('Antigravity: removed')
  expect(json(hooks)).toEqual({ lint: { enabled: false } })
  expect(json(config + 'mcp_config.json')).toEqual({ mcpServers: { notes: { command: 'notes' } } })
})

it('recognizes agy on PATH and leaves conflicting named hooks and unrelated Gemini settings alone', async () => {
  const { env, file, sync, write, read } = fixture()
  const mcp = '.gemini/config/mcp_config.json'
  const hooks = '.gemini/config/hooks.json'
  write(mcp, '{}')
  expect(await sync()).toContain('Antigravity: not detected')
  env.PATH = file('bin')
  write('bin/agy', '')
  const conflict = '{"agentharness-live":{"enabled":false}}'
  write(hooks, conflict)
  expect(await sync()).toContainEqual(expect.stringContaining('Antigravity: skipped'))
  expect(read(hooks)).toBe(conflict)
  expect(read(mcp)).toBe('{}')
  write(hooks, '{}')
  expect(await sync()).toContain('Antigravity: configured')
  write(hooks, conflict)
  expect(await sync(true)).toContainEqual(expect.stringContaining('Antigravity: skipped'))
  expect(read(hooks)).toBe(conflict)
})

it('leaves non-files, malformed hooks and unreadable settings untouched', async () => {
  const { file, sync, write, read, env } = fixture()
  mkdirSync(file('.codex/hooks.json'), { recursive: true })
  write('.claude.json', '[]')
  write('.workbuddy/settings.json', '{"hooks":{"Stop":"custom"}}')
  write('.config/opencode/opencode.json', '\uFEFF{}')
  const statuses = await sync()
  expect(statuses.filter(message => message.includes('skipped'))).toHaveLength(3)
  expect(read('.workbuddy/settings.json')).toContain('custom')
  expect(read('.config/opencode/opencode.json')).toMatch(/^\uFEFF/)
  expect(existsSync(file('.codex/config.toml'))).toBe(false)
  env.CODEX_HOME = 'relative'
  env.Path = file('bin')
  write('bin/codex', '')
  expect(await sync()).toContain('Codex: skipped conflicting or unreadable settings')
})

it('refuses an incomplete hook template before installing any part of a client', async () => {
  const { file, env, write } = fixture()
  write('.codex/hooks.json', '{}')
  const files = new Map<string, unknown>([
    ['codex/config.toml', '[mcp_servers.live]\ncommand = "dsh"'],
    ['codex/hooks.json', { hooks: { Stop: [] } }],
  ])
  const result = await syncClients({ home: file(''), env, directory: file('.live'), remove: false, templates: files })
  expect(result).toContain('Codex: skipped conflicting or unreadable settings')
  expect(existsSync(file('.codex/config.toml'))).toBe(false)
})

it('keeps a concurrent editor change and detaches only the entries recorded before the conflict', async () => {
  const { read, write, sync } = fixture()
  write('.codex/config.toml', '')
  const writeFile = atomic.writeFileAtomic
  const save = vi.spyOn(atomic, 'writeFileAtomic').mockImplementationOnce(async (...args) => {
    await writeFile(...args)
    write('.codex/hooks.json', '{"custom":true}')
  })
  try {
    expect(await sync()).toContain('Codex: skipped conflicting or unreadable settings')
  } finally {
    save.mockRestore()
  }
  expect(read('.codex/hooks.json')).toBe('{"custom":true}')
  expect(read('.codex/config.toml')).toContain('mcp_servers.live')
  await sync(true)
  expect(read('.codex/config.toml')).toBe('')
  expect(read('.codex/hooks.json')).toBe('{"custom":true}')
})

it('retains unowned hooks when detaching a partial registration', async () => {
  const { file, write, sync, json } = fixture()
  const submit = { hooks: [{ command: 'managed' }] }
  const stop = { hooks: [{ command: 'local' }] }
  const hooks = '.codex/hooks.json'
  write(hooks, JSON.stringify({ hooks: { UserPromptSubmit: [submit], Stop: [stop] } }))
  write('.live/clients.json', JSON.stringify({
    [file(hooks)]: { entries: { 'hooks.UserPromptSubmit': JSON.stringify(submit) }, created: ['hooks.UserPromptSubmit'] },
  }))
  await sync(true)
  expect(json(hooks)).toEqual({ hooks: { Stop: [stop] } })
})

it.each([
  ['win32', 'C:/node.exe', 'C:/node.exe '],
  ['win32', 'C:/Program Files/node.exe', '"C:/Program Files/node.exe" '],
  ['linux', '/opt/node', "'/opt/node' "],
])('quotes native Antigravity commands for %s with %s', (platform, execPath, prefix) => {
  const { file } = fixture()
  vi.stubGlobal('process', Object.create(process, { platform: { value: platform }, execPath: { value: execPath } }))
  try {
    const files = templates(file(''), file('invite.txt'), {
      source: undefined, python: undefined, author: undefined, startupMs: 4000, timeoutMs: 2000,
    })
    const settings = files.get('antigravity/hooks.json') as Record<string, { Stop: { command: string }[] }>
    expect(settings['agentharness-live']!.Stop[0]!.command.startsWith(prefix)).toBe(true)
  } finally {
    vi.unstubAllGlobals()
  }
})

it.each(['win32', 'linux'])('finds a .cmd-only launcher on Windows and ignores it on Linux (%s)', async (platform) => {
  const { file, env, write, sync } = fixture()
  env.PATH = file('bin')
  write('bin/codex.cmd', '')
  vi.stubGlobal('process', Object.create(process, { platform: { value: platform } }))
  try {
    await sync()
    expect(existsSync(file('.codex/hooks.json'))).toBe(platform === 'win32')
  } finally {
    vi.unstubAllGlobals()
  }
})
