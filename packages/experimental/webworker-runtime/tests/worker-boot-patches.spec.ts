/** Worker deployment choices are applied before the image's app-boot mounts entries. */
import { gzipSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWorkerHost, type HostContext } from '../src/worker-host.ts'
import { IMAGE_MANIFEST_PATH, LOWERING_VERSION } from '../src/image-layout.ts'
import { packTar } from '../src/storage/tar.ts'

const realProcess = globalThis.process
const encoder = new TextEncoder()

afterEach(() => {
  ;(globalThis as { process: unknown }).process = realProcess
  vi.restoreAllMocks()
})

async function bootRows(rows: unknown[]): Promise<{ patches: unknown[]; source: unknown }> {
  const configPath = '/dsh/config/cordis.json'
  const image = gzipSync(packTar({
    'config/cordis.json': encoder.encode(JSON.stringify(rows)),
    [IMAGE_MANIFEST_PATH]: encoder.encode(JSON.stringify({ lowered: LOWERING_VERSION })),
  }))
  let observedPatches: unknown[] | undefined
  const dispose = vi.fn(() => Promise.resolve())
  const context: HostContext = {
    loader: { internal: undefined },
    logger: { exporter: () => undefined },
    get: (service) => {
      if (service === 'connection') return { createSharedFetchHandler: () => ({ fetch: () => Promise.resolve(new Response()) }) }
      if (service === 'typertGateway') return { wireStream: { open: () => undefined, failure: () => undefined } }
      return undefined
    },
    provide: () => {},
    fiber: { dispose },
  }
  vi.spyOn(console, 'info').mockImplementation(() => {})
  const host = createWorkerHost({
    image,
    configPath,
    channel: { postMessage: () => {} },
    requestListener: () => Promise.reject(new Error('the boot fixture sends no HTTP requests')),
    staticModules: {
      '@deepseek-ai/dsh-app-boot': () => ({
        boot: (_name: string, path: string, patches: unknown[], prepare: (ctx: HostContext) => void) => {
          expect(path).toBe(configPath)
          observedPatches = patches
          prepare(context)
          return Promise.resolve(context)
        },
      }),
      '@deepseek-ai/dsh-cmdline': () => ({ provideCmdline: () => {} }),
      '@deepseek-ai/cordis': () => ({ Logger: { format: () => '' } }),
    },
  })
  try {
    await host.start()
    expect(context.loader.internal).toBeDefined()
    if (observedPatches === undefined || host.vfs === undefined) throw new Error('the worker did not reach app-boot')
    return { patches: observedPatches, source: JSON.parse(host.vfs.readFileSync(configPath, 'utf8') as string) as unknown }
  } finally {
    await host.stop()
    ;(globalThis as { process: unknown }).process = realProcess
    expect(dispose).toHaveBeenCalledOnce()
  }
}

describe('worker deployment boot patches', () => {
  it('overrides only the encoding of a nested session log in the worker image', async () => {
    const rows = [{
      id: 'host', name: 'cordis:group', config: [
        { id: 'session-persistence-jsonl', config: { root: '/sessions', compression: 'zstd' } },
      ],
    }]
    const result = await bootRows(rows)
    expect(result.patches).toEqual([
      { id: 'session-persistence-jsonl', config: { root: '/sessions', compression: 'none' } },
    ])
    expect(result.source).toEqual(rows)
  })

  it('leaves unrelated rows unchanged', async () => {
    const rows = [{ id: 'remotes', name: '@deepseek-ai/dsh-api-remotes' }]
    const result = await bootRows(rows)
    expect(result.patches).toEqual([])
    expect(result.source).toEqual(rows)
  })
})
