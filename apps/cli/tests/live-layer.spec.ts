/** Local registration applies only to full Harness sessions in the same user directory. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { liveLayer } from '../src/profile-boot.ts'

it('loads the automatic registration once without replacing explicit Harness plugins', () => {
  const home = mkdtempSync(join(tmpdir(), 'live-layer-'))
  vi.stubEnv('DSH_HOME', home)
  onTestFinished(() => {
    vi.unstubAllEnvs()
    rmSync(home, { recursive: true, force: true })
  })
  expect(liveLayer('headless', [])).toBeUndefined()
  mkdirSync(join(home, 'live'))
  const label = join(home, 'live', 'native.patch.yml')
  const insert = [
    { id: 'live-registry', name: '@deepseek-ai/dsh-mcp' },
    { id: 'live-client', name: '@deepseek-ai/dsh-mcp-client', config: { serverName: 'live' } },
    { id: 'live-agent', name: '@deepseek-ai/dsh-live-context/agent' },
  ]
  writeFileSync(label, JSON.stringify([{ insert }]))
  for (const name of ['live', 'sdk-minimal', 'custom']) expect(liveLayer(name, [])).toBeUndefined()
  for (const name of ['headless', 'web', 'sdk', 'acp']) {
    expect(liveLayer(name, [])).toEqual({ label, patches: [{ insert }] })
  }
  expect(liveLayer('web', [{ id: 'manual', name: '@deepseek-ai/dsh-live-context/agent' }])).toBeUndefined()
  const existing = [
    { id: 'registry', name: '@deepseek-ai/dsh-mcp' },
    { id: 'custom', name: '@deepseek-ai/dsh-mcp-client', config: { serverName: 'live' } },
  ]
  expect(liveLayer('web', existing)?.patches).toEqual([{ insert: insert.slice(2) }])
})
