/** OpenCode 1.x loads this module in its own runtime, independently of the dsh process. */
import { readFileSync } from 'node:fs'

/**
 * Connect top-level user prompts and completed assistant text to the shared conversation.
 * @param input - OpenCode session client for reading completed answers.
 * @param options - configured display label, local invitation file and Live request budget.
 * @returns OpenCode 1.x event listeners.
 */
export async function liveWriting({ client }, { clientName, invitation, timeoutMs }) {
  async function exchange(event) {
    const url = new URL(readFileSync(invitation, 'utf8').trim())
    if (!['http:', 'https:'].includes(url.protocol) || !/^#[\w-]{43}$/.test(url.hash)) {
      throw new Error('Invalid Live invitation')
    }
    const result = await fetch(url.origin + '/hook?client=' + encodeURIComponent(clientName), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + url.hash.slice(1) },
      body: JSON.stringify(event),
    })
    if (!result.ok) throw new Error('Live host unavailable')
    return result.json()
  }

  async function topLevel(id) {
    const { data } = await client.session.get({ path: { id } })
    return data && !data.parentID
  }

  return {
    async 'chat.message'({ sessionID }, { message, parts }) {
      const fields = parts.filter(part => part.type === 'text' && !part.synthetic && !part.ignored)
      const prompt = fields.map(part => part.text).join('\n').trim()
      if (!prompt) return
      try {
        if (!await topLevel(sessionID)) return
        const response = await exchange({
          hook_event_name: 'UserPromptSubmit', session_id: sessionID, turn_id: message.id, prompt,
        })
        const text = response.hookSpecificOutput?.additionalContext
        if (text) parts.push({
          type: 'text', synthetic: true, text, sessionID, messageID: message.id,
          id: 'prt_' + crypto.randomUUID().replaceAll('-', ''),
        })
      } catch {
        console.warn('Live could not load shared context. Continuing locally.')
      }
    },
    async event({ event }) {
      if (event.type !== 'message.updated') return
      const info = event.properties.info
      if (info.role !== 'assistant' || info.error || !info.time.completed || info.finish !== 'stop') return
      try {
        if (!await topLevel(info.sessionID)) return
        const result = await client.session.message({ path: { id: info.sessionID, messageID: info.id } })
        const reply = result.data?.parts.filter(part => part.type === 'text' && !part.synthetic && !part.ignored)
          .map(part => part.text).join('\n').trim()
        if (reply) await exchange({
          hook_event_name: 'Stop', session_id: info.sessionID, turn_id: info.parentID, last_assistant_message: reply,
        })
      } catch {
        console.warn('Live did not confirm the final answer.')
      }
    },
  }
}
