/** データの取得とキャッシュ。
 *
 * 指標セットは10種あるが起動時に必要なのは1つだけなので、切り替えたときに
 * 初めて読む。一度読んだものはメモリに残すため、行き来しても再取得はしない。
 */

import type { Meta, Nodes, SetData } from '../types'

const BASE = `${import.meta.env.BASE_URL}data`

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${BASE}/${path}`)
  if (!response.ok) {
    throw new Error(`${path} を読み込めませんでした (${response.status})`)
  }
  return (await response.json()) as T
}

let corePromise: Promise<{ meta: Meta; nodes: Nodes }> | null = null

export function loadCore(): Promise<{ meta: Meta; nodes: Nodes }> {
  corePromise ??= Promise.all([
    getJson<Meta>('meta.json'),
    getJson<Nodes>('nodes.json'),
  ]).then(([meta, nodes]) => ({ meta, nodes }))
  return corePromise
}

const setCache = new Map<string, Promise<SetData>>()

export function loadSet(id: string): Promise<SetData> {
  let cached = setCache.get(id)
  if (!cached) {
    cached = getJson<SetData>(`set-${id}.json`)
    setCache.set(id, cached)
  }
  return cached
}

/** すでに読み終わっているセットだけを同期的に返す。切替アニメーションの起点に使う。 */
const resolved = new Map<string, SetData>()

export function rememberSet(data: SetData): void {
  resolved.set(data.id, data)
}

export function peekSet(id: string): SetData | undefined {
  return resolved.get(id)
}
