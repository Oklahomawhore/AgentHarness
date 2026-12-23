import { copyFile, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { collectConfigCatalog } from './gen-config-catalog.ts'

const directories: string[] = []
afterEach(async () => { await Promise.all(directories.splice(0).map(path => rm(path, { recursive: true, force: true }))) })

it('catalogues client attribution, invitation and request timeout for the Live agent', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-config-live-'))
  directories.push(root)
  const pkg = 'packages/collaboration/live-context'
  await mkdir(join(root, pkg, 'src'), { recursive: true })
  for (const file of ['package.json', 'src/index.ts', 'src/agent.ts']) {
    await copyFile(join(import.meta.dirname, '..', pkg, file), join(root, pkg, file))
  }
  const plugin = collectConfigCatalog(root).find(entry => entry.pkg === '@deepseek-ai/dsh-live-context/agent')
  expect(plugin?.entry).toBe('packages/collaboration/live-context/src/agent.ts')
  expect(plugin?.kind).toBe('config')
  expect(plugin?.schemaKeys).toEqual(expect.arrayContaining(['client', 'invitation', 'requestTimeoutMs']))
})

it.each([
  { name: 'live-context', subpath: './agent', target: undefined },
  { name: 'live-context', subpath: './agent', target: null },
])('rejects an unexported $name $subpath entry ($target)', async ({ name, subpath, target }) => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-config-subpath-'))
  directories.push(root)
  const directory = join(root, 'packages', 'collaboration', name)
  await mkdir(join(directory, 'src'), { recursive: true })
  await writeFile(join(directory, 'package.json'), JSON.stringify({
    name: `@deepseek-ai/dsh-${name}`, exports: { '.': './lib/index.js', [subpath]: target },
  }))
  await writeFile(join(directory, 'src', 'index.ts'), 'export {}\n')
  expect(() => collectConfigCatalog(root)).toThrow('catalogued plugin subpath is absent from package exports')
})
