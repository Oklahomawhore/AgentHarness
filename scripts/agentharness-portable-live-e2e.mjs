#!/usr/bin/env node
/** Exercise the bundled CLI, mobile assets, private API and automatic editor registration outside the checkout. */
import assert from 'node:assert/strict'
import { execFileSync, execSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'

const root = resolve(process.argv[2])
const node = join(root, 'runtime', process.platform === 'win32' ? 'node.exe' : 'node')
const args = [join(root, 'lib/bin.js'), '--profile', 'live']
const home = await mkdtemp(join(tmpdir(), 'Live release '))
const env = { DSH_HOME: home, HOME: home, USERPROFILE: home, DSH_TELEMETRY_DISABLED: '1' }
for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR']) {
  if (process.env[key]) env[key] = process.env[key]
}
const options = { cwd: home, env, windowsHide: true }
const children = []

function start(executable, argv) {
  const child = spawn(executable, argv, { ...options, stdio: ['pipe', 'pipe', 'inherit'] })
  const lines = createInterface({ input: child.stdout })
  const closed = once(child, 'close')
  children.push(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    await closed
  })
  return {
    async output() {
      const result = await Promise.race([
        once(lines, 'line', { signal: AbortSignal.timeout(90000) }),
        closed.then(([code]) => { throw new Error('Live process exited before readiness with code ' + code) }),
      ])
      return result[0]
    },
    send(payload) { child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...payload }) + '\n') },
  }
}

const cli = (cmd, input) => execFileSync(node, [...args, ...cmd], {
  ...options, encoding: 'utf8', input, timeout: 90000,
})
try {
  process.stdout.write('Starting the packaged Live host in an isolated user directory.\n')
  for (const dir of ['.claude', '.codex', '.workbuddy', '.config/opencode', '.gemini/antigravity-cli']) await mkdir(join(home, dir), { recursive: true })
  const codex = join(home, '.codex', 'config.toml')
  const previous = '# local settings\nmodel = "example"\n'
  await writeFile(codex, previous)
  const first = cli(['start', '--port', '0'])
  assert.match(first, /^Live http:\/\/127\.0\.0\.1:/u)
  for (const client of ['Codex', 'Claude Code', 'WorkBuddy', 'OpenCode', 'Antigravity', 'DeepSeek Harness']) {
    assert.ok(first.includes(client + ': configured'), first)
  }
  const status = cli(['status'])
  assert.match(status, /PID \d+/u)
  for (const display of [first, status]) assert.match(display, /\/hooks.*Live.*\n.*UserPromptSubmit.*Stop/u)
  assert.match(cli([]), /Already running/u)
  assert.equal(cli(['status']), status)
  assert.equal((await readFile(codex, 'utf8')).split('[mcp_servers.live]').length, 2)
  const url = new URL((await readFile(join(home, 'live', 'invite.txt'), 'utf8')).trim())
  assert.equal(url.hostname, '127.0.0.1')
  assert.ok(url.hash.length > 1)
  const origin = url.origin
  for (const path of ['/', '/app.css', '/app.js', '/copy.js']) {
    const response = await fetch(origin + path, { signal: AbortSignal.timeout(5000) })
    assert.equal(response.status, 200, path)
    assert.ok((await response.text()).length > 0)
  }
  const denied = await fetch(origin + '/api', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"op":"list"}', signal: AbortSignal.timeout(5000),
  })
  assert.equal(denied.status, 401)
  assert.ok(!first.includes(url.hash.slice(1)))
  assert.ok(!status.includes(url.hash.slice(1)))
  const shortcut = await readFile(join(home, 'live', 'open.html'), 'utf8')
  assert.ok(shortcut.includes(url.href))
  process.stdout.write('Checking the pipe and automatic editor registration.\n')
  const message = 'Trial data must stay on site.'
  const input = JSON.stringify({ op: 'send', task: 'Factory trial', text: message })
  const posted = JSON.parse(cli(['pipe', '--client', 'Sales'], input))
  assert.equal(posted.seq, 1)
  const config = await readFile(join(home, '.claude.json'), 'utf8')
  assert.ok(!config.includes(url.hash.slice(1)))
  const entry = JSON.parse(config).mcpServers.live
  assert.equal(await realpath(entry.command), await realpath(node))
  assert.deepEqual(entry.args.slice(1, 4), ['--profile', 'live', 'mcp'])
  process.stdout.write('Reading the sales note through the generated MCP command.\n')
  const client = start(entry.command, entry.args)
  client.send({ id: 1, method: 'initialize', params: {
    protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'FDE', version: '1' },
  } })
  assert.ok(JSON.parse(await client.output()).result.serverInfo)
  client.send({ method: 'notifications/initialized' })
  client.send({ id: 2, method: 'tools/call', params: { name: 'live_read', arguments: { task: 'Factory trial' } } })
  const reply = JSON.parse(await client.output())
  assert.ok(!reply.result.isError)
  const [handoff] = JSON.parse(reply.result.content[0].text).messages
  assert.equal(handoff.client, 'Sales')
  assert.equal(handoff.text, message)
  const settings = JSON.parse(await readFile(join(home, '.claude', 'settings.json'), 'utf8'))
  const submit = settings.hooks.UserPromptSubmit[0].hooks[0]
  const prompt = 'Keep the trial in two stores.'
  execFileSync(submit.command, submit.args, {
    ...options, timeout: 90000, input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 'sales', prompt }),
  })
  const response = JSON.parse(cli(['pipe', '--client', 'Codex'], JSON.stringify({
    hook_event_name: 'UserPromptSubmit', session_id: 'engineering', transcript_path: null, prompt: 'What changed?',
  })))
  assert.ok(response.hookSpecificOutput.additionalContext.includes(prompt))
  const codexReply = 'Run the trial in two stores.'
  cli(['pipe', '--client', 'Codex'], JSON.stringify({
    hook_event_name: 'Stop', session_id: 'engineering', transcript_path: null, last_assistant_message: codexReply,
  }))
  const gemini = join(home, '.gemini')
  const hooks = JSON.parse(await readFile(join(gemini, 'config', 'hooks.json'), 'utf8'))['agentharness-live']
  const id = '67271ea4-7cc0-40b2-bdeb-0b4408c3f111'
  const invoke = (event, fields) => JSON.parse(execSync(hooks[event][0].command, {
    ...options, timeout: 90000, encoding: 'utf8',
    input: JSON.stringify({ hookEventName: event, conversationId: id, rootConversationId: id, ...fields }),
  }))
  const answer = invoke('PreInvocation', { invocationNum: 0, lastUserInput: 'Which stores?' })
  assert.ok(answer.injectSteps[0].userMessage.includes(codexReply))
  const logs = join(gemini, 'antigravity-cli', 'brain', id, '.system_generated', 'logs')
  await mkdir(logs, { recursive: true })
  await writeFile(join(logs, 'transcript.jsonl'), JSON.stringify({
    type: 'PLANNER_RESPONSE', status: 'DONE', source: 'MODEL', content: 'East and West', thinking: 'private reasoning',
  }))
  invoke('Stop', { terminationReason: 'NO_TOOL_CALL' })
  const next = JSON.parse(cli(['pipe', '--client', 'Codex'], JSON.stringify({
    hook_event_name: 'UserPromptSubmit', session_id: 'engineering', transcript_path: null, prompt: 'Which locations?',
  })))
  assert.ok(next.hookSpecificOutput.additionalContext.includes('East and West'))
  assert.ok(!next.hookSpecificOutput.additionalContext.includes('private reasoning'))
  cli(['stop'])
  assert.match(cli(['status']), /Live stopped/u)
  assert.equal((await readFile(codex, 'utf8')).trim(), previous.trim())
  process.stdout.write('AgentHarness Live passed Codex and Antigravity handoff, background, mobile, pipe, MCP and detach checks.\n')
} finally {
  await Promise.all(children.map(stop => stop()))
  cli(['stop'])
  await rm(home, { recursive: true, force: true })
}
