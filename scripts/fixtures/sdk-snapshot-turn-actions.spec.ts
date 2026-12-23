/** Real recorded input retention must not become another external SDK submission. */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { turnActions } from './sdk-snapshot-turn-actions.ts'

const recorded = readFileSync(new URL('../../snapshots/sdk/multi-turn/writer.expected.jsonl', import.meta.url), 'utf8')

interface RecordedRow {
  readonly type: string
  readonly data?: {
    target?: string
    start?: number
    readonly inserted?: readonly { readonly content: readonly { readonly text?: string }[] }[]
  }
}

it('preserves the two explicit prompts in a multi-turn recording', () => {
  expect(turnActions(recorded)).toEqual([
    { turn: 1, content: [{ type: 'text', text: 'Reply with exactly the word: ONE. No tools.' }] },
    { turn: 2, content: [{ type: 'text', text: 'Reply with exactly the word: TWO. No tools.' }] },
  ])
})

it('submits the later prompt instead of resubmitting a retained original message id', () => {
  const events = recorded.trimEnd().split('\n').map(line => JSON.parse(line) as RecordedRow)
  for (const event of events) {
    const data = event.data
    if (event.type === 'agent/inbox/spliced' && data?.target === 'next-turn' && data.inserted?.length === 0) data.target = 'next-step'
    if (event.type === 'agent/inbox/spliced' && data?.inserted?.some(message =>
      message.content.some(block => block.text === 'Reply with exactly the word: TWO. No tools.'))) data.start = 1
  }
  expect(turnActions(events.map(event => JSON.stringify(event)).join('\n'))).toEqual(turnActions(recorded))
})

it('keeps a second external submission when its text repeats an earlier prompt', () => {
  const repeated = recorded.replaceAll('Reply with exactly the word: TWO. No tools.', 'Reply with exactly the word: ONE. No tools.')
  expect(turnActions(repeated).map(action => action.content)).toEqual([
    [{ type: 'text', text: 'Reply with exactly the word: ONE. No tools.' }],
    [{ type: 'text', text: 'Reply with exactly the word: ONE. No tools.' }],
  ])
})
