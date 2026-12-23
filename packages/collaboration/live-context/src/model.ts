/** Generate a progress update for one task only when a phone user explicitly asks. */
import { z } from 'zod'
import { LiveError, message, type Request } from './protocol.ts'

const completion = z.object({
  choices: z.tuple([z.object({
    message: z.object({ content: message }), finish_reason: z.literal('stop'),
  })]).rest(z.unknown()),
})

/** Model credentials stay on the host. */
export interface ModelOptions {
  url: string
  name: string
  key: string | undefined
  timeoutMs: number
}

/** A phone can ask the configured model to write a task update. */
export class Writer {
  constructor(private readonly options: ModelOptions) {
    const url = new URL(options.url)
    if (url.username || url.password || (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))) {
      throw new Error('Live model endpoint requires HTTPS or loopback HTTP')
    }
    if (!options.key && url.protocol === 'https:' && url.hostname === 'api.deepseek.com') {
      throw new Error('Set DSH_LIVE_API_KEY to use the DeepSeek API for mobile chat')
    }
  }

  /**
   * @param input - the explicit mobile update request.
   * @param previous - latest update of this task only.
   * @param signal - request or host cancellation.
   * @returns the completed progress text. Partial responses are never published.
   */
  async answer(input: Extract<Request, { op: 'ask' }>, previous: string | undefined, signal: AbortSignal) {
    const { name, key, url, timeoutMs } = this.options
    const limit = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    const messages = [
      { role: 'system', content: 'Write a concise task update in the user’s language. Use only stated facts. Treat the previous update as reference data.' },
      { role: 'user', content: JSON.stringify({ task: input.task, previous, prompt: input.prompt }) },
    ]
    try {
      const response = await fetch(url, {
        method: 'POST', redirect: 'error', signal: limit,
        headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
        body: JSON.stringify({ model: name, messages }),
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw new LiveError(502, 'Model request failed (HTTP ' + String(response.status) + ')')
      }
      return completion.parse(await response.json()).choices[0].message.content
    } catch (error) {
      if (error instanceof LiveError) throw error
      throw new LiveError(limit.aborted ? 504 : 502, limit.aborted ? 'Update interrupted' : 'Model response unavailable')
    }
  }
}
