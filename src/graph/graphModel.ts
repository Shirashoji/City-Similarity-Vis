/** 描画用のグラフ構造。SetData（配列の集合）を force-graph が扱う
 *  { nodes, links } のオブジェクトグラフに変換する。
 *
 *  ノードオブジェクトは registry に保持して使い回す。force-graph と d3-force は
 *  ノードオブジェクトに x / y / vx / vy を直接書き込むため、毎回作り直すと
 *  k を変えただけで配置が飛んでしまう。同じ市区町村には同じオブジェクトを返す。
 */

import type { Nodes, SetData } from '../types'

/** 事前計算した座標は [-1, 1]。レイアウト空間ではピクセル相当の大きさに広げる。 */
export const LAYOUT_SCALE = 460
/** どれだけ縮小してもこの画面半径は下回らせない。点が消えると存在が読めない。 */
export const MIN_SCREEN_RADIUS = 2.2

export type GraphNode = {
  id: string
  /** Nodes / SetData の配列での行番号。他のパネルとはこの番号でやり取りする。
   *  d3-force が node.index を自分の用途で上書きするので、その名前は使えない。 */
  row: number
  name: string
  pref: string
  region: string
  population: number
  /** レイアウト空間での半径 */
  r: number
  /** 事前計算配置（レイアウト空間）。力学レイアウトの初期値にもなる */
  hx: number
  hy: number
  x: number
  y: number
  vx?: number
  vy?: number
  fx?: number
  fy?: number
}

export type GraphLink = {
  source: GraphNode
  target: GraphNode
  /** 何番目に似ているか（0始まり） */
  rank: number
  similarity: number
  samePref: boolean
  sameRegion: boolean
}

export type Graph = { nodes: GraphNode[]; links: GraphLink[] }

/** 表示範囲。空配列は「絞り込まない」を意味する。 */
export type Filter = { regions: string[]; prefs: string[] }

export const EMPTY_FILTER: Filter = { regions: [], prefs: [] }

export function isFiltering(filter: Filter): boolean {
  return filter.regions.length > 0 || filter.prefs.length > 0
}

export function buildGraph(
  nodes: Nodes, data: SetData, k: number, filter: Filter,
  registry: Map<string, GraphNode>,
): Graph {
  const regionSet = filter.regions.length ? new Set(filter.regions) : null
  const prefSet = filter.prefs.length ? new Set(filter.prefs) : null

  const included = new Uint8Array(nodes.count)
  const list: GraphNode[] = []

  for (let i = 0; i < nodes.count; i += 1) {
    if (regionSet && !regionSet.has(nodes.region[i])) continue
    if (prefSet && !prefSet.has(nodes.pref[i])) continue
    included[i] = 1

    const id = nodes.code[i]
    const hx = data.xy[i][0] * LAYOUT_SCALE
    const hy = -data.xy[i][1] * LAYOUT_SCALE // 画面のyは下向き
    let node = registry.get(id)
    if (!node) {
      node = {
        id, row: i,
        name: nodes.name[i], pref: nodes.pref[i], region: nodes.region[i],
        population: nodes.population[i],
        r: 0, hx, hy, x: hx, y: hy,
      }
      registry.set(id, node)
    }
    // 指標セットが変わると目標配置と半径が変わる。現在位置 x / y はここでは触らない
    // （切替アニメーションが hx / hy へ向けて動かす）。
    node.hx = hx
    node.hy = hy
    node.r = Math.max(data.radius[i] * LAYOUT_SCALE, 1.2)
    list.push(node)
  }

  const links: GraphLink[] = []
  for (const node of list) {
    const i = node.row
    const row = data.neighbors[i]
    const limit = Math.min(k, row.length)
    for (let n = 0; n < limit; n += 1) {
      const j = row[n]
      if (!included[j]) continue
      // k近傍は非対称。相手の上位k件にも自分が入っているなら片方向だけ描く。
      // 同じ線を二度塗ると濃さが揃わなくなる。
      // indexOf は見つからないとき -1 を返すので、k との比較だけで判定すると
      // 「相手の上位k件に自分が入っていない」線まで消えてしまう。
      if (j < i) {
        const back = data.neighbors[j].indexOf(i)
        if (back >= 0 && back < k) continue
      }
      const other = registry.get(nodes.code[j])
      if (!other) continue
      links.push({
        source: node,
        target: other,
        rank: n,
        similarity: data.similarity[i][n],
        samePref: nodes.pref[i] === nodes.pref[j],
        sameRegion: nodes.region[i] === nodes.region[j],
      })
    }
  }

  return { nodes: list, links }
}
