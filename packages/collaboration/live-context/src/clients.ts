/** Discover installed clients and own only the entries inserted by this Live instance. */
import { existsSync, lstatSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs'
import { delimiter, isAbsolute, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { applyEdits, modify, parse, type ParseError } from 'jsonc-parser'
import { parse as parseToml } from 'smol-toml'
import { z } from 'zod'

interface Options {
  home: string
  env: NodeJS.ProcessEnv
  directory: string
  templates: ReadonlyMap<string, unknown>
  remove: boolean
}

const receipt = z.object({
  entries: z.record(z.string(), z.string()),
  created: z.array(z.string()),
})
type Receipt = z.infer<typeof receipt>
const permissions = { mode: 0o600, dirMode: 0o700 }

const review = 'In Codex, open /hooks. If prompted, verify the Live installation path and trust these two hooks.\n' +
  '  UserPromptSubmit shares prompts and receives updates across projects. Stop shares final answers.'

function codexHome(home: string, env: NodeJS.ProcessEnv) {
  return env.CODEX_HOME || join(home, '.codex')
}

function clients({ home, env }: Options) {
  const codex = codexHome(home, env)
  const claude = env.CLAUDE_CONFIG_DIR || join(home, '.claude')
  const settings = join(env.CLAUDE_CONFIG_DIR || home, '.claude.json')
  const buddy = join(home, '.workbuddy')
  const gemini = join(home, '.gemini')
  const open = join(env.XDG_CONFIG_HOME || join(home, '.config'), 'opencode')
  const jsonc = join(open, 'opencode.jsonc')
  return [
    { name: 'Codex', bin: 'codex', root: codex, files: [
      [join(codex, 'config.toml'), 'codex/config.toml'],
      [join(codex, 'hooks.json'), 'codex/hooks.json'],
    ] },
    { name: 'Claude Code', bin: 'claude', root: claude, files: [
      [settings, 'claude/.mcp.json'],
      [join(claude, 'settings.json'), 'claude/.claude/settings.json'],
    ] },
    { name: 'WorkBuddy', bin: 'workbuddy', root: buddy, files: [
      [join(buddy, 'mcp.json'), 'workbuddy/.mcp.json'],
      [join(buddy, 'settings.json'), 'workbuddy/hooks/hooks.json'],
    ] },
    { name: 'Antigravity', bin: 'agy', root: join(gemini, 'antigravity'), files: [
      [join(gemini, 'config', 'mcp_config.json'), 'antigravity/mcp_config.json'],
      [join(gemini, 'config', 'hooks.json'), 'antigravity/hooks.json'],
    ], extra: [join(gemini, 'antigravity-cli'), join(gemini, 'antigravity-ide')] },
    { name: 'OpenCode', bin: 'opencode', root: open, files: [
      [existsSync(jsonc) ? jsonc : join(open, 'opencode.json'), 'opencode/opencode.json'],
    ] },
  ] as const
}

function available(bin: string, env: NodeJS.ProcessEnv) {
  const extensions = process.platform === 'win32' ? ['.cmd', '.exe', '.bat', ''] : ['']
  return (env.PATH || env.Path || '').split(delimiter).some(dir =>
    isAbsolute(dir) && extensions.some(ext => existsSync(join(dir, bin + ext))))
}

function read(file: string) {
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (!stat) return undefined
  if (!stat.isFile() || stat.nlink > 1) throw new Error('not a regular file')
  return readFileSync(file, 'utf8')
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('expected an object')
  return value as Record<string, unknown>
}

function editToml(source: string, owned: Receipt, template: unknown, remove: boolean) {
  const current = object(parseToml(source).mcp_servers ?? {}).live
  const previous = owned.entries.toml
  if (previous) {
    if (!source.includes(previous) || !isDeepStrictEqual(current, object(parseToml(previous).mcp_servers).live)) {
      throw new Error('modified server')
    }
  } else if (current !== undefined) {
    throw new Error('existing server')
  }
  const block = remove ? '' : '\n# AgentHarness Live\n' + z.string().parse(template).trimEnd() + '\n'
  const updated = previous ? source.replace(previous, () => block) : source + block
  parseToml(updated)
  if (remove) delete owned.entries.toml
  else owned.entries.toml = block
  return { source: updated, conflict: false }
}

function editJson(source: string, owned: Receipt, template: unknown, remove: boolean, key: string) {
  const errors: ParseError[] = []
  const doc = object(parse(source, errors, { allowTrailingComma: true }))
  if (errors.length) throw new Error('invalid JSON')
  const wanted = remove ? {} : object(template)
  const fields = key === 'antigravity/hooks.json' ? ['agentharness-live']
    : key.endsWith('.mcp.json') || key === 'antigravity/mcp_config.json' ? ['mcpServers.live']
      : key === 'opencode/opencode.json' ? ['mcp.live', 'plugin'] : ['hooks.UserPromptSubmit', 'hooks.Stop']
  let conflict = false
  function set(path: (string | number)[], value: unknown) {
    source = applyEdits(source, modify(source, path, value, {}))
  }
  for (const field of fields) {
    const previous = owned.entries[field]
    if (remove && !previous) continue
    const path = field.split('.')
    const [parent, child] = path as [string, string?]
    const get = (data: Record<string, unknown>) =>
      child && data[parent] !== undefined ? object(data[parent])[child] : data[parent]
    const current = get(doc)
    const next = get(wanted)
    const list = parent === 'hooks' || parent === 'plugin'
    const item: unknown = list && Array.isArray(next) ? next[0] : next
    if (!remove && item === undefined) throw new Error('missing client template')
    const expected: unknown = previous ? JSON.parse(previous) : item
    const matches = (entry: unknown) => isDeepStrictEqual(entry, expected)
    if (list && current !== undefined && !Array.isArray(current)) {
      conflict = true
      continue
    }
    const index = Array.isArray(current) ? current.findIndex(matches) : -1
    const matchesOwner = list ? index >= 0 : matches(current)
    const duplicate = parent === 'plugin' && Array.isArray(item) && Array.isArray(current)
      && current.some(entry => (Array.isArray(entry) ? entry[0] : entry) === item[0])
    const occupied = list ? matchesOwner || duplicate : current !== undefined
    if (previous ? !matchesOwner : occupied) {
      conflict = true
      continue
    }
    if (previous && matches(item)) continue
    if (doc[parent] === undefined && child && !owned.created.includes(parent)) owned.created.push(parent)
    if (list && current === undefined) owned.created.push(field)
    if (list && Array.isArray(current)) {
      if (remove && current.length === 1 && owned.created.includes(field)) set(path, undefined)
      else set([...path, index], item)
    } else {
      set(path, list ? [item] : item)
    }
    if (remove) Reflect.deleteProperty(owned.entries, field)
    else owned.entries[field] = JSON.stringify(item)
  }
  if (remove) {
    const updated = object(parse(source))
    for (const parent of ['hooks', 'mcp', 'mcpServers']) {
      if (owned.created.includes(parent) && updated[parent] !== undefined && !Object.keys(object(updated[parent])).length) {
        set([parent], undefined)
      }
    }
  }
  return { source, conflict }
}

function receipts(ledger: string) {
  return z.record(z.string(), receipt).parse(JSON.parse(read(ledger) ?? '{}'))
}

/**
 * Show the review instructions for Codex hooks installed by this host. Codex owns the trust decision.
 * @param options - current user profile and Live directory.
 * @returns a reminder for the installed pair, or an empty string.
 */
export function codexReminder({ directory, home, env }: Pick<Options, 'directory' | 'home' | 'env'>) {
  const file = join(codexHome(home, env), 'hooks.json')
  if (!existsSync(file)) return ''
  let owned: Receipt | undefined
  try { owned = receipts(join(directory, 'clients.json'))[file] } catch {
    // A damaged receipt must not hide the running host's status.
    return 'Live could not read its client installation records.\n'
  }
  return owned?.entries['hooks.UserPromptSubmit'] && owned.entries['hooks.Stop'] ? review + '\n' : ''
}

/**
 * Merge user settings without changing host trust, or detach entries that still match our receipt.
 * @param options - isolated home, process environment, private Live directory, templates and detach flag.
 * @returns One configuration result per client. Invalid files never prevent other clients from connecting.
 */
export async function syncClients(options: Options): Promise<string[]> {
  const { directory, templates, remove, env } = options
  mkdirSync(directory, { recursive: true, mode: permissions.dirMode })
  const ledger = join(directory, 'clients.json')
  return withFileLock(ledger, async () => {
    const records = receipts(ledger)
    const statuses: string[] = []
    for (const client of clients(options)) {
      const { name, bin, root, files } = client
      const present = files.some(([file]) => records[file])
      if (remove && !present) continue
      const detected = existsSync(root) || available(bin, env) || (client.name === 'Antigravity'
        ? client.extra.some(path => existsSync(path)) || available('antigravity', env)
        : existsSync(files[0][0]))
      if (!present && !detected) {
        statuses.push(name + ': not detected')
        continue
      }
      let skipped = false
      const changes = []
      for (const [file, key] of files) {
        if (remove && !records[file]) continue
        try {
          if (!isAbsolute(file)) throw new Error('expected an absolute config path')
          const raw = read(file)
          const toml = key.endsWith('.toml')
          const owned = structuredClone(records[file] ?? { entries: {}, created: raw === undefined ? [''] : [] })
          const bom = raw?.startsWith('\uFEFF') ? '\uFEFF' : ''
          const source = raw?.slice(bom.length) ?? (toml ? '' : '{}\n')
          const template = templates.get(key)
          const result = toml
            ? editToml(source, owned, template, remove)
            : editJson(source, owned, template, remove, key)
          skipped ||= result.conflict
          const empty = remove && owned.created.includes('') && ['', '{}'].includes(result.source.trim())
          const updated = empty ? undefined : bom + result.source
          if (updated !== raw) changes.push({ file, raw, updated, owned })
        } catch {
          // Parse errors may include credentials. Only report the affected client.
          skipped = true
        }
      }
      if (!skipped || remove) {
        for (const { file, raw, updated, owned } of changes) {
          try {
            if (read(file) !== raw) throw new Error('client settings changed')
            if (updated === undefined) unlinkSync(file)
            else await writeFileAtomic(file, updated, permissions)
            if (Object.keys(owned.entries).length) records[file] = owned
            else Reflect.deleteProperty(records, file)
            await writeFileAtomic(ledger, JSON.stringify(records), permissions)
          } catch {
            // A later scan retries files that were busy or changed while planning.
            skipped = true
          }
        }
      }
      statuses.push(name + (skipped ? ': skipped conflicting or unreadable settings'
        : remove ? ': removed' : name === 'Codex' ? ': configured\n' + review : ': configured'))
    }
    return statuses
  })
}
