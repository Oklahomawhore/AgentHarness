/** Public npm bootstrap checks use real subprocesses and a synthetic installer. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
test('bootstrap runs the platform installer and returns its status', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'agentharness-npx-test-'))
  try {
    await cp(join(root, 'scripts/agentharness-npx-bin.mjs'), join(directory, 'bin.mjs'))
    await writeFile(join(directory, 'install.sh'), 'exit "$AGENTHARNESS_TEST_EXIT"\n')
    await writeFile(join(directory, 'install.ps1'), 'exit $env:AGENTHARNESS_TEST_EXIT\n')
    const run = (args = [], extra = {}) => spawnSync(process.execPath, [join(directory, 'bin.mjs'), ...args], {
      env: { ...process.env, AGENTHARNESS_TEST_EXIT: '0', ...extra }, encoding: 'utf8',
    })
    assert.equal(run().status, 0)
    assert.equal(run([], { AGENTHARNESS_TEST_EXIT: '7' }).status, 7)
    assert.equal(run(['--unknown']).status, 1)
    assert.match(run(['--help']).stdout, /AgentHarness Live/)
    assert.match(run(['--help']).stdout, /@sandboxbreak\/agentharness/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
test('public staging rejects insecure origins before reading artifacts', () => {
  const run = args => spawnSync(process.execPath, [join(root, 'scripts/agentharness-stage-npx.mjs'), '--artifact', 'missing.tgz', ...args], { encoding: 'utf8' })
  const insecure = run(['--base-url', 'http://127.0.0.1:3000'])
  assert.equal(insecure.status, 1)
  assert.match(insecure.stderr, /require an HTTPS/)
})
test('public source export excludes history and environment files, and rejects copied credentials', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'agentharness-public-export-test-'))
  try {
    const { mkdir } = await import('node:fs/promises')
    await mkdir(join(directory, 'scripts'))
    await cp(join(root, 'scripts/agentharness-export-public.mjs'), join(directory, 'scripts/agentharness-export-public.mjs'))
    const git = (...args) => {
      const result = spawnSync('git', args, { cwd: directory, encoding: 'utf8' })
      assert.equal(result.status, 0, result.stderr)
    }
    git('init', '-q')
    const secret = 'test-credential-material-not-for-publication'
    await writeFile(join(directory, '.env'), `API_KEY=${secret}\n`)
    await writeFile(join(directory, '.env.example'), 'API_KEY=\n')
    await writeFile(join(directory, 'source.txt'), 'public source\n')
    git('add', '.')
    const run = output => spawnSync(process.execPath, [join(directory, 'scripts/agentharness-export-public.mjs'), output], { encoding: 'utf8' })
    assert.equal(run('dist/exported').status, 0)
    const { existsSync } = await import('node:fs')
    assert.equal(existsSync(join(directory, 'dist/exported/.env')), false)
    assert.equal(existsSync(join(directory, 'dist/exported/.git')), false)
    assert.equal(await readFile(join(directory, 'dist/exported/.env.example'), 'utf8'), 'API_KEY=\n')
    assert.equal(run('dist/exported').status, 1)
    await writeFile(join(directory, 'source.txt'), secret)
    const rejected = run('rejected')
    assert.equal(rejected.status, 1)
    assert.match(rejected.stderr, /potential credential/)
    assert.equal(rejected.stderr.includes(secret), false)
    assert.equal(existsSync(join(directory, 'rejected')), false)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
