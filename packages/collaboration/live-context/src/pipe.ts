/** Local editor adapters and single-message shell input. Shared HTTP requests never supply file paths. */
import { randomUUID } from 'node:crypto'
import { closeSync, fstatSync, openSync, readSync, realpathSync, statSync } from 'node:fs'
import { basename, join, relative, sep } from 'node:path'
import { z } from 'zod'
import { hook, payload } from './connection.ts'
import { listing, message, reading, turnKey, writing, type Request } from './protocol.ts'

const command = z.discriminatedUnion('op', [
  listing.extend({ op: z.literal('list') }),
  z.strictObject({ op: z.literal('read'), ...reading.shape }),
  z.strictObject({ op: z.literal('send'), ...writing.shape }),
])
const event = payload.extend({ transcript_path: z.string().nullish() })
const record = z.object({
  type: z.string(), sessionId: z.string().optional(), isSidechain: z.boolean().optional(),
  message: z.object({ role: z.string(), content: z.unknown(), stop_reason: z.enum(['end_turn', 'stop', 'stop_sequence']).optional() }).optional(),
})
const block = z.object({ type: z.literal('text'), text: z.string() })
const toolBlock = z.object({ type: z.enum(['tool_use', 'tool_result', 'tool_call']) })

// Some WorkBuddy Stop events supply a session JSONL path instead of last_assistant_message.
// Only inspect the tail of the matching local session, never a path from a remote API call.
function publicAnswer(path: string, session: string, home: string) {
  const file = realpathSync(path)
  const parts = relative(realpathSync(home), file).split(sep)
  if (!['.workbuddy', '.codebuddy'].includes(parts[0] ?? '') || parts[1] !== 'projects' ||
    basename(file) !== session + '.jsonl') return
  const tail = transcriptTail(file)
  if (!tail) return
  return workBuddyAnswer(tail, session)
}

function transcriptTail(file: string) {
  if (!statSync(file).isFile()) return
  const fd = openSync(file, 'r')
  try {
    const info = fstatSync(fd)
    const bytes = Buffer.alloc(Math.min(info.size, 1_048_576))
    const read = readSync(fd, bytes, 0, bytes.length, info.size - bytes.length)
    return bytes.toString('utf8', 0, read)
  } finally { closeSync(fd) }
}

function workBuddyAnswer(tail: string, session: string) {
  for (const line of tail.trimEnd().split('\n').reverse()) {
    if (!line.trim()) continue
    let value: unknown
    try { value = JSON.parse(line) } catch {
      // The tail can start inside a record or end during a write.
      return
    }
    const item = record.safeParse(value)
    if (!item.success) return
    const row = item.data
    if (row.isSidechain || (row.sessionId && row.sessionId !== session) || row.type === 'user') return
    if (row.type !== 'assistant') continue
    if (row.message?.role !== 'assistant') return
    const content = row.message.content
    if (typeof content === 'string') return message.parse(content)
    if (!Array.isArray(content) || content.some((part: unknown) => toolBlock.safeParse(part).success)) return
    const text = content.flatMap((part: unknown) => {
      const field = block.safeParse(part)
      return field.success ? [field.data.text] : []
    }).join('')
    return text.trim() || undefined
  }
  return
}

const agEvent = z.object({
  conversationId: z.uuid(), rootConversationId: z.string().nullish(),
  hookEventName: z.enum(['PreInvocation', 'Stop']),
  invocationNum: z.int().nonnegative().optional(), lastUserInput: z.string().nullish(),
  terminationReason: z.string().optional(), error: z.unknown().optional(),
})
const finalResponse = z.object({
  type: z.literal('PLANNER_RESPONSE'), source: z.literal('MODEL'), status: z.literal('DONE'), content: message,
})

function agentReply(home: string, session: string) {
  // The host may omit transcriptPath. Only accept its own completed row at the fixed session location.
  const base = realpathSync(home)
  for (const app of ['antigravity-cli', 'antigravity', 'antigravity-ide']) {
    const path = join(base, '.gemini', app, 'brain', session, '.system_generated', 'logs', 'transcript.jsonl')
    let file: string
    try { file = realpathSync(path) } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw error
    }
    if (relative(base, file) !== relative(base, path)) return
    const last = transcriptTail(file)?.trimEnd().split('\n').at(-1)
    if (!last) return
    let row: unknown
    try { row = JSON.parse(last) } catch {
      // A partial final record must not expose an earlier reply.
      return
    }
    return finalResponse.safeParse(row).data?.content
  }
}

/**
 * Bridge native Antigravity events for top-level conversations without sharing tool or reasoning records.
 * @param client - display name from the installed configuration.
 * @param input - event from the local CLI, app or IDE.
 * @param run - authenticated Live request.
 * @param home - OS user home containing Antigravity conversation logs.
 * @returns public updates as user-level reference text before the first invocation, or an empty response.
 */
export async function antigravity(
  client: string, input: unknown, run: (operation: Request) => Promise<unknown>, home: string,
) {
  const data = agEvent.parse(input)
  const session = data.conversationId
  if (data.rootConversationId && data.rootConversationId !== session) return {}
  if (data.hookEventName === 'PreInvocation') {
    if (data.invocationNum !== 0 || !data.lastUserInput?.trim()) return {}
    const result = await hook(client, {
      hook_event_name: 'UserPromptSubmit', session_id: session, prompt: data.lastUserInput,
    }, run)
    const context = result.hookSpecificOutput?.additionalContext
    return context ? { injectSteps: [{ userMessage: context }] } : {}
  }
  if (data.error || !['NO_TOOL_CALL', 'TERMINAL_STEP_TYPE'].includes(data.terminationReason ?? '')) return {}
  const reply = agentReply(home, session)
  if (!reply) return {}
  return hook(client, { hook_event_name: 'Stop', session_id: session, last_assistant_message: reply }, run)
}

/**
 * Parse a single local command. Only public fields cross the connection.
 * @param client - label configured by the caller.
 * @param input - JSON sent through standard input.
 * @param run - authenticated operation.
 * @param home - owning user's directory supplied only by the local WorkBuddy Stop adapter.
 * @returns a tool result or host hook response.
 */
export async function exchange(
  client: string, input: unknown, run: (operation: Request) => Promise<unknown>, home?: string,
): Promise<unknown> {
  const parsed = command.safeParse(input)
  if (parsed.success) {
    const value = parsed.data
    return run(value.op === 'send' ? { ...value, client, turn: turnKey.parse(randomUUID()) } : value)
  }
  const value = event.parse(input)
  if (home && value.hook_event_name === 'Stop' && !value.last_assistant_message && value.transcript_path) {
    value.last_assistant_message = publicAnswer(value.transcript_path, value.session_id, home)
  }
  return hook(client, value, run)
}
