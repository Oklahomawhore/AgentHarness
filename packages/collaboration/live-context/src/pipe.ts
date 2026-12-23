/** Local pipe commands and the native Antigravity lifecycle. No client transcript is opened. */
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { hook } from './connection.ts'
import { listing, reading, turnKey, writing, type Request } from './protocol.ts'

const command = z.discriminatedUnion('op', [
  listing.extend({ op: z.literal('list') }),
  reading.extend({ op: z.literal('read') }),
  writing.extend({ op: z.literal('send') }),
])
const agEvent = z.object({
  conversationId: z.uuid(), rootConversationId: z.string().nullish(),
  hookEventName: z.enum(['PreInvocation', 'Stop']), invocationNum: z.int().nonnegative().optional(),
  terminationReason: z.string().optional(), error: z.unknown().optional(), continuationActive: z.boolean().optional(),
})

/**
 * Translate a top-level Antigravity event into a directory or a single continuation.
 * @param client - configured label.
 * @param input - event from the local CLI or editor.
 * @param run - authenticated Live operation.
 * @returns native injection or continuation fields.
 */
export async function antigravity(client: string, input: unknown, run: (operation: Request) => Promise<unknown>) {
  const data = agEvent.parse(input)
  const session = data.conversationId
  if (data.rootConversationId && data.rootConversationId !== session) return {}
  if (data.hookEventName === 'PreInvocation') {
    if (data.invocationNum !== 0 || data.continuationActive) return {}
    const result = await hook(client, { hook_event_name: 'UserPromptSubmit', session_id: session }, run)
    const context = result.hookSpecificOutput?.additionalContext
    return context ? { injectSteps: [{ userMessage: context }] } : {}
  }
  if (data.error || !['NO_TOOL_CALL', 'TERMINAL_STEP_TYPE'].includes(data.terminationReason ?? '')) return {}
  const result = await hook(client, {
    hook_event_name: 'Stop', session_id: session, stop_hook_active: data.continuationActive,
  }, run)
  return result.reason ? { decision: 'continue', reason: result.reason } : {}
}

/**
 * Only explicit writes supply text to Live.
 * @param client - display label.
 * @param input - local command or lifecycle event.
 * @param run - authenticated Live operation.
 * @returns command result or hook response.
 */
export async function exchange(client: string, input: unknown, run: (operation: Request) => Promise<unknown>): Promise<unknown> {
  const parsed = command.safeParse(input)
  if (!parsed.success) return hook(client, input, run)
  const value = parsed.data
  if (value.op === 'list') return run(value)
  if (value.op === 'read') return run({ ...value, client })
  return run({ ...value, client, turn: turnKey.parse(randomUUID()) })
}
