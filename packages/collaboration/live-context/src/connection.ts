/** A private invitation file is the only credential needed by local editor adapters. */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { LiveError, message, turnKey, windowKey, type Request } from './protocol.ts'

/** A 256-bit URL-safe connection secret, independent of clients and task names. */
export const secret = z.string().regex(/^[a-zA-Z0-9_-]{43}$/)

/**
 * Generate a new connection secret for a new host.
 * @returns a base64url key for the invite fragment.
 */
export function newSecret(): string {
  return randomBytes(32).toString('base64url')
}

/**
 * Parse an invitation without putting its fragment on the wire.
 * @param path - private, absolute invitation file path.
 * @returns a local client connection.
 */
export function connection(path: string) {
  const value = readFileSync(path, 'utf8').trim()
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search) {
    throw new Error('Invalid Live invitation URL')
  }
  return { origin: url.origin, token: secret.parse(url.hash.slice(1)) }
}

/**
 * Send a single operation with redirects disabled.
 * @param target - host connection with fragment removed.
 * @param input - one shared context operation.
 * @param timeoutMs - maximum duration, including body reads.
 * @param signal - cancellation from the caller.
 * @returns the parsed JSON response from the host.
 */
export async function remote(
  target: ReturnType<typeof connection>, input: Request, timeoutMs: number, signal: AbortSignal,
): Promise<unknown> {
  const response = await fetch(target.origin + '/api', {
    method: 'POST', redirect: 'error',
    headers: { Authorization: 'Bearer ' + target.token, 'Content-Type': 'application/json' },
    body: JSON.stringify(input), signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
  })
  const data: unknown = await response.json()
  if (!response.ok) throw new LiveError(response.status, z.object({ error: z.string() }).parse(data).error)
  return data
}

/** Public lifecycle fields shared by the editor adapters. */
export const payload = z.object({
  hook_event_name: z.enum(['UserPromptSubmit', 'Stop']), session_id: z.string().min(1),
  turn_id: z.union([z.string().min(1), z.number()]).nullish(),
  prompt: message.optional(), last_assistant_message: z.string().nullish(),
})

/**
 * Strip private host fields and translate prompt/stop events. Hooks without turn IDs use per-window order.
 * @param client - display name for this editor.
 * @param value - one lifecycle event from the connected editor.
 * @param run - authenticated host call.
 * @returns the host's hook output, including additionalContext only on prompt submission.
 */
export async function hook(client: string, value: unknown, run: (input: Request) => Promise<unknown>) {
  const event = payload.parse(value)
  const window = windowKey.parse(createHash('sha256').update(JSON.stringify([client, event.session_id])).digest('hex'))
  const digest = createHash('sha256').update(window + ':' + String(event.turn_id)).digest('hex')
  const turn = event.turn_id == null ? undefined : turnKey.parse(digest)
  if (event.hook_event_name === 'Stop') {
    const reply = event.last_assistant_message?.trim()
    if (reply) await run({ op: 'stop', client, turn, window, reply: message.parse(reply) })
    return {}
  }
  const response = await run({
    op: 'submit', client, window, turn: turn ?? turnKey.parse(randomUUID()), prompt: message.parse(event.prompt),
  })
  const { context } = z.object({ context: z.string() }).parse(response)
  if (!context) return {}
  return { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: context } }
}
