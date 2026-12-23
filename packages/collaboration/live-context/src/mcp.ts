/** The model can read prior context or send a message independently. */
import { randomUUID } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { listDescription, listing, LiveError, readDescription, reading, sendDescription, turnKey, writing, type Request } from './protocol.ts'

/**
 * Bind attribution at connection time. Clients can read or write in either order, or use neither tool.
 * @param client - display label shared with other writers.
 * @param run - local operation or authenticated request to the connected host.
 * @returns an unattached server whose transport the caller owns.
 */
export function tools(client: string, run: (input: Request, signal: AbortSignal) => Promise<unknown>): McpServer {
  const server = new McpServer({ name: 'agentharness-live', version: '1.0.0' })
  async function respond(operation: Promise<unknown>) {
    try {
      const data = await operation
      return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] }
    } catch (error) {
      const text = error instanceof LiveError ? error.message : 'Live host unreachable'
      return { isError: true, content: [{ type: 'text' as const, text }] }
    }
  }
  server.registerTool('live_list', {
    description: listDescription, inputSchema: listing.shape, annotations: { readOnlyHint: true },
  }, (args, extra) => respond(run({ op: 'list', ...args }, extra.signal)))
  server.registerTool('live_read', {
    description: readDescription, inputSchema: reading.required({ task: true }).shape, annotations: { readOnlyHint: true },
  }, (args, extra) => respond(run({ op: 'read', ...args, client }, extra.signal)))
  server.registerTool('live_send', {
    description: sendDescription, inputSchema: writing.shape, annotations: { readOnlyHint: false, destructiveHint: false },
  }, (args, extra) => respond(run({ op: 'send', ...args, client, turn: turnKey.parse(randomUUID()) }, extra.signal)))
  return server
}
