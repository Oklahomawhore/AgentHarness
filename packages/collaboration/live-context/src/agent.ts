/** Native DeepSeek Harness integration. Only top-level user input and completed text answers are shared. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import s from '@deepseek-ai/schemastery'
import { connection, hook, remote } from './connection.ts'
import { clientName } from './protocol.ts'

/** Runtime plugin name. */
export const name = 'live-context-agent'
/** Runs alongside the normal agent lifecycle. */
export const inject = ['agents']

/** Connection settings shared by top-level agent sessions in this profile. */
export interface Config {
  /** Public attribution shared with the client's MCP tools. */
  client: string
  /** Private invitation file on the client computer. */
  invitation: string
  /** Maximum milliseconds to publish a turn or receive updates. */
  requestTimeoutMs: number
}

/** Reject invalid timeout values before accepting work. */
export const Config: s<Config> = s.object({
  client: s.string().required(), invitation: s.string().required(),
  requestTimeoutMs: s.natural().min(1).max(2_147_483_647).required(),
})

/**
 * Add reference text to the normal logged user messages and publish the last completed answer.
 * @param ctx - agent event source.
 * @param config - connection file and request budget.
 */
export function apply(ctx: Context, config: Config): void {
  const client = clientName.parse(config.client)
  const target = connection(config.invitation)
  const exchange = (event: object, signal: AbortSignal) =>
    hook(client, event, input => remote(target, input, config.requestTimeoutMs, signal))
  ctx.on('agent/pre-step', async ({ agent, messages, signal, turn }, next) => {
    const result = await next()
    if (result.kind !== 'enter' || agent.session.header.origin === 'subagent') return result
    const prompt = messages.filter(message => message.source.kind === 'user')
      .flatMap(message => message.content).map(block => block.type === 'text' ? block.text : '').join('\n').trim()
    if (!prompt) return result
    const event = { hook_event_name: 'UserPromptSubmit', session_id: agent.session.header.id, turn_id: turn, prompt }
    let context: string
    try {
      const output = await exchange(event, signal)
      if (!output.hookSpecificOutput) return result
      context = output.hookSpecificOutput.additionalContext
    } catch {
      signal.throwIfAborted()
      context = 'Live is unavailable. No new shared context was retrieved. Continue locally.'
    }
    const reference = createUserMessage({ source: { kind: 'plugin', plugin: name }, content: [{ type: 'text', text: context }] })
    return { ...result, messages: [...result.messages, reference] }
  })
  ctx.on('agent/turn-stopping', async ({ agent, signal, turn }) => {
    if (agent.session.header.origin === 'subagent') return
    const event = agent.session.snapshotEvents().findLast(item => item.type === 'assistant/message' && item.data.turn === turn)
    if (event?.type !== 'assistant/message' || event.data.interrupted) return
    const blocks = event.data.message.content
    if (blocks.some(block => block.type === 'tool-call')) return
    const text = blocks.map(block => block.type === 'text' ? block.text : '').join('').trim()
    if (!text) return
    try {
      await exchange({ hook_event_name: 'Stop', session_id: agent.session.header.id, turn_id: turn, last_assistant_message: text }, signal)
    } catch {
      signal.throwIfAborted()
      ctx.logger(name).warn('Live did not confirm the final answer. The local session retains it.')
    }
  })
}
