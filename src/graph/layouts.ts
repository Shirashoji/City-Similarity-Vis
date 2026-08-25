/** レイアウトの3方式。どれも同じ { nodes, links } に対して働く。
 *
 *  事前計算した UMAP 配置は「似ているものが近い」を最もよく保つが、
 *  絞り込んだ部分集合を見るときは全国配置の一部を切り出すだけになり、
 *  残った市区町村どうしの関係が読み取りにくい。そのため実時間の力学レイアウトと、
 *  県ごとにまとめる配置を用意して、同じデータを別の質問で見られるようにしている。
 */

import {
  forceCenter, forceCollide, forceLink, forceManyBody, forceX, forceY,
} from 'd3-force'

import { LAYOUT_SCALE, type Graph, type GraphNode } from './graphModel'

export type LayoutMode = 'similarity' | 'force' | 'grouped'

export const LAYOUTS: { id: LayoutMode; label: string; hint: string }[] = [
  {
    id: 'similarity',
    label: '類似空間（事前計算）',
    hint: 'Python 側で計算した UMAP 配置。同じ入力なら誰の画面でも同じ位置に出る',
  },
  {
    id: 'force',
    label: '力学レイアウト（実時間）',
    hint: 'いま表示している範囲だけで d3-force を回す。絞り込むと配置を計算し直す',
  },
  {
    id: 'grouped',
    label: '都道府県ごとにまとめる',
    hint: '県ごとの円に引き寄せる。県の内と外のどちらに線が向かうかを数えられる',
  },
]

/** 力学レイアウトが落ち着くまでに回すティック数。0 なら計算しない。 */
export function cooldownTicksOf(mode: LayoutMode): number {
  return mode === 'similarity' ? 0 : 320
}

/** シミュレーションの外で位置を決めるかどうか。 */
export function isPinned(mode: LayoutMode): boolean {
  return mode === 'similarity'
}

/** force-graph の d3Force はオーバーロードで型が固いので、
 *  呼び出し側で1本の関数にならしてから渡す。 */
export type ForceSetter = (name: string, force: unknown) => void

/** @param hold 位置を今のまま保つ（切替アニメーションが動かしている最中） */
export function applyLayout(
  setForce: ForceSetter, mode: LayoutMode, graph: Graph, hold = false,
): void {
  if (mode === 'similarity') {
    for (const node of graph.nodes) {
      if (!hold) {
        node.x = node.hx
        node.y = node.hy
      }
      node.fx = node.x
      node.fy = node.y
      node.vx = 0
      node.vy = 0
    }
    // 計算しないので力も外す。残しておくとデータ差し替えのたびに
    // 3万本ぶんの初期化が空回りする。
    setForce('link', null)
    setForce('charge', null)
    setForce('center', null)
    setForce('x', null)
    setForce('y', null)
    setForce('collide', null)
    return
  }

  for (const node of graph.nodes) {
    // 事前計算配置を初期値にする。無作為な初期値より収束が速く、
    // セットを切り替えても全体の向きが大きく変わらない。
    if (node.fx != null) {
      node.x = node.fx
      node.y = node.fy as number
    }
    node.fx = undefined
    node.fy = undefined
  }

  const link = forceLink<GraphNode, { source: GraphNode; target: GraphNode; similarity: number }>(
    graph.links)
    .id((d) => d.id)
    // 似ているほど短く。similarity は 0–100 なので 100 なら最短になる。
    .distance((l) => 18 + (100 - l.similarity) * 0.9)
    .strength(0.5)

  if (mode === 'force') {
    setForce('link', link)
    setForce('charge', forceManyBody<GraphNode>().strength(-34).distanceMax(LAYOUT_SCALE))
    setForce('center', forceCenter(0, 0))
    // 上位k件が絞り込みの外にある市区町村は線を1本も持たない。
    // 弱い引力を原点へかけておかないと、反発だけを受けて画面外へ出ていく。
    setForce('x', forceX<GraphNode>(0).strength(0.05))
    setForce('y', forceY<GraphNode>(0).strength(0.05))
    setForce('collide', forceCollide<GraphNode>((d) => d.r + 1).strength(0.8).iterations(1))
    return
  }

  // grouped: 県ごとの円に強く引き寄せる。ここで近傍の引力を効かせすぎると
  // 県の塊が溶けて、県の内と外のどちらに線が向かうかを数えられなくなる。
  const anchors = prefectureAnchors(graph.nodes)
  setForce('link', link.strength(0.015))
  setForce('charge', forceManyBody<GraphNode>().strength(-3).distanceMax(60))
  setForce('center', null)
  setForce('collide', forceCollide<GraphNode>((d) => d.r + 0.8).strength(1).iterations(2))
  setForce('x', forceX<GraphNode>((d) => anchors.get(d.pref)?.[0] ?? 0).strength(0.6))
  setForce('y', forceY<GraphNode>((d) => anchors.get(d.pref)?.[1] ?? 0).strength(0.6))
}

/** 県ごとの円を地方順に行詰めで並べる。円の大きさは市区町村数に比例させる。 */
export function prefectureAnchors(
  nodes: GraphNode[],
): Map<string, [number, number]> {
  const order: string[] = []
  const size = new Map<string, number>()
  const regionOf = new Map<string, string>()
  for (const node of nodes) {
    if (!size.has(node.pref)) {
      order.push(node.pref)
      regionOf.set(node.pref, node.region)
    }
    size.set(node.pref, (size.get(node.pref) ?? 0) + 1)
  }
  // 地方の並びを保ったまま、地方内は県名順。並びが安定しないと
  // 絞り込みのたびに県の位置が入れ替わって追えなくなる。
  const regions = Array.from(new Set(nodes.map((n) => n.region)))
  order.sort((a, b) => {
    const ra = regions.indexOf(regionOf.get(a) as string)
    const rb = regions.indexOf(regionOf.get(b) as string)
    return ra - rb || a.localeCompare(b, 'ja')
  })

  // 円の面積を市区町村数に比例させる。北海道179と小県15を同じ大きさにすると
  // 詰まり方が揃わず、どちらも読めなくなる。
  const radiusOf = (pref: string) => 8 + 8 * Math.sqrt(size.get(pref) ?? 1)
  const totalWidth = order.reduce((sum, p) => sum + radiusOf(p) * 2.4, 0)
  const rowWidth = Math.max(Math.sqrt(totalWidth * 200), radiusOf(order[0] ?? '') * 2.4)

  const anchors = new Map<string, [number, number]>()
  let x = 0
  let y = 0
  let rowHeight = 0
  let widest = 0
  for (const pref of order) {
    const r = radiusOf(pref)
    if (x > 0 && x + r * 2.4 > rowWidth) {
      widest = Math.max(widest, x)
      x = 0
      y += rowHeight
      rowHeight = 0
    }
    anchors.set(pref, [x + r * 1.2, y + r * 1.2])
    x += r * 2.4
    rowHeight = Math.max(rowHeight, r * 2.4)
  }
  widest = Math.max(widest, x)
  const height = y + rowHeight

  // 全体の重心が原点に来るようにずらす。zoomToFit はあるが、
  // 原点付近にないと初期表示が画面外から始まる。
  for (const [pref, p] of anchors) {
    anchors.set(pref, [p[0] - widest / 2, p[1] - height / 2])
  }
  return anchors
}
