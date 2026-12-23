/** Every release runs the native Live install check on the same bytes uploaded for publication. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { load } from 'js-yaml'
import { expect, it } from 'vitest'

interface Step {
  uses?: string
  run?: string
  with?: Record<string, string>
}
interface Job {
  'runs-on': string
  strategy: {
    'fail-fast': boolean
    matrix: { include: { runner: string; target: string }[] }
  }
  steps: Step[]
}

const directory = resolve(import.meta.dirname, '../../.github/workflows')
const workflow = load(readFileSync(resolve(directory, 'agentharness-portable.yml'), 'utf8')) as {
  jobs: { live: Job }
}
const release = load(readFileSync(resolve(directory, 'agentharness-release.yml'), 'utf8')) as {
  jobs: { build: { uses: string }; repair: { env: Record<string, string>; steps: Step[] } }
}
const job = workflow.jobs.live
const targetVariable = '${{ matrix.target }}'

it('checks each Live archive on its own runner before publication', () => {
  expect(job['runs-on']).toBe('${{ matrix.runner }}')
  expect(job.strategy['fail-fast']).toBe(false)
  expect(job.strategy.matrix.include).toEqual([
    { runner: 'ubuntu-24.04', target: 'linux-x64' },
    { runner: 'ubuntu-24.04-arm', target: 'linux-arm64' },
    { runner: 'macos-15', target: 'darwin-arm64' },
    { runner: 'macos-15-intel', target: 'darwin-x64' },
    { runner: 'windows-2025', target: 'win32-x64' },
  ])
  expect(release.jobs.build.uses).toBe('./.github/workflows/agentharness-portable.yml')
})

it('repairs published archives with the staging scripts from their own tag', () => {
  const repair = release.jobs.repair
  expect(repair.env.REPAIR_TAG).toBe('${{ inputs.repair_tag }}')
  const validate = repair.steps.findIndex(step => step.run?.includes('gh release view "$REPAIR_TAG"'))
  const checkout = repair.steps.findIndex(step => step.uses?.startsWith('actions/checkout@'))
  const stage = repair.steps.findIndex(step => step.run?.includes('node scripts/agentharness-stage-npx.mjs'))
  expect(validate).toBeGreaterThanOrEqual(0)
  expect(checkout).toBeGreaterThan(validate)
  expect(repair.steps[checkout]?.with?.ref).toBe('refs/tags/${{ inputs.repair_tag }}')
  expect(stage).toBeGreaterThan(checkout)
})

it('uploads only the archive verified through the platform installer', () => {
  const pack = job.steps.findIndex(step => step.run?.includes('pack:agentharness-portable --target ' + targetVariable))
  const install = job.steps.findIndex(step => step.run?.includes('agentharness-portable-install.mjs'))
  const upload = job.steps.findIndex(step => step.uses?.startsWith('actions/upload-artifact@'))
  expect(pack).toBeGreaterThanOrEqual(0)
  expect(install).toBeGreaterThan(pack)
  expect(upload).toBeGreaterThan(install)
  expect(job.steps[upload]?.with?.name).toBe('portable-' + targetVariable)
  const archive = 'dist/agentharness-portable/agentharness-' + targetVariable + '.tgz'
  expect(job.steps[upload]?.with?.path).toBe(archive)
  expect(job.steps[install]?.run).toContain(archive)
})
