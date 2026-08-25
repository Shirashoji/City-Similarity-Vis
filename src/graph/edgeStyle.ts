/** エッジの色分けとバンドリング。
 *
 *  線は本数が多い（k=20 で約35,000本）ので、1本ずつ描かずに
 *  色ごとの Path2D にまとめて数回の stroke で出す。
 *  ノードと同じ Canvas・同じ座標変換の上に描くので、拡大しても
 *  ホバー位置と線の位置がずれることはない。
 */

import { EDGE, INK, REGION_COLOR, sequentialNeutral } from '../theme'
import type { Graph, GraphNode } from './graphModel'

export type EdgeColorMode = 'neutral' | 'boundary' | 'region' | 'similarity'

export const EDGE_COLOR_MODES: { id: EdgeColorMode; label: string; hint: string }[] = [
  { id: 'neutral', label: 'グレー（既定）', hint: '線は構造だけを示し、色の意味は点に任せる' },
  { id: 'boundary', label: '県境（同県／県外）', hint: '青＝同じ都道府県、橙＝県境を越えた組み合わせ。この作品の主張そのもの' },
  { id: 'region', label: '8地方区分', hint: '線の起点がどの地方の市区町村かで塗る' },
  { id: 'similarity', label: '類似度', hint: '似ているほど濃い。上位k件の中の順位差が見える' },
]

/** 既定のグレー。点の色（紫・地方色）と衝突しない無彩色に寄せてある。 */
export const EDGE_NEUTRAL = '#8f8c85'

export type EdgeStyle = {
  colorMode: EdgeColorMode
  bundle: boolean
  /** 0 = 直線、1 = 県の重心を完全に経由する */
  bundleStrength: number
  focusPref: string | null
  /** 1件を選んでいるときは背景の線を退かせる */
  recede: boolean
}

export type EdgeBand = { color: string; alpha: number; width: number; path: Path2D }
export type EdgeLayer = { bands: EdgeBand[]; total: number }

const SIMILARITY_STEPS = 5

/** 凡例に出す項目。色モードによって中身が変わる。 */
export function edgeLegend(mode: EdgeColorMode): { label: string; color: string }[] {
  switch (mode) {
    case 'neutral':
      return [{ label: '似ている上位k件のつながり', color: EDGE_NEUTRAL }]
    case 'boundary':
      return [
        { label: '同じ都道府県どうし', color: EDGE.same },
        { label: '県境を越えた組み合わせ', color: EDGE.outside },
      ]
    case 'region':
      return Object.entries(REGION_COLOR).map(([label, color]) => ({ label, color }))
    case 'similarity':
      return [
        { label: '似ている度合いが低い', color: similarityColor(0) },
        { label: '', color: similarityColor(2) },
        { label: '高い', color: similarityColor(SIMILARITY_STEPS - 1) },
      ]
  }
}

function similarityColor(step: number): string {
  return sequentialNeutral(0.25 + (0.75 * step) / (SIMILARITY_STEPS - 1))
}

/** 現在のノード位置から色ごとの Path2D を組む。位置が動く間は毎フレーム呼ぶ。 */
export function buildEdgeLayer(graph: Graph, style: EdgeStyle): EdgeLayer {
  const centroids = style.bundle ? prefectureCentroids(graph.nodes) : null
  const total = graph.links.length
  // 本数が増えるほど重なりで潰れるので、密度に応じて1本あたりを薄くする。
  const density = Math.min(1, 9000 / Math.max(total, 1))
  const level = style.recede ? 0.3 : 1

  // 束ねると同じ場所を何本も通るので、1本あたりを薄くしないと
  // 束の濃淡（どの県どうしが多いか）が飽和して読めなくなる。
  const bands = createBands(style.colorMode, density, level * (style.bundle ? 0.45 : 1))
  // フォーカス中の県に触れない線。文脈として敷くだけで前には出さない。
  const rest: EdgeBand = {
    color: INK.dimmed, alpha: 0.22 * level, width: 0.7, path: new Path2D(),
  }

  for (const link of graph.links) {
    const s = link.source
    const t = link.target
    const involved = !style.focusPref
      || s.pref === style.focusPref || t.pref === style.focusPref
    const band = involved ? bands[bandIndex(style.colorMode, link)] : rest
    trace(band.path, s, t, centroids, style.bundleStrength)
  }

  return { bands: [rest, ...bands], total }
}

function bandIndex(
  mode: EdgeColorMode,
  link: { samePref: boolean; source: GraphNode; similarity: number },
): number {
  switch (mode) {
    case 'neutral':
      return 0
    // 県外を先に敷き、同県を上に重ねる。塊の内側の構造が埋もれないように。
    case 'boundary':
      return link.samePref ? 1 : 0
    case 'region':
      return Math.max(0, REGION_ORDER.indexOf(link.source.region))
    case 'similarity': {
      const t = Math.min(1, Math.max(0, (link.similarity - 40) / 60))
      return Math.min(SIMILARITY_STEPS - 1, Math.floor(t * SIMILARITY_STEPS))
    }
  }
}

const REGION_ORDER = Object.keys(REGION_COLOR)

function createBands(mode: EdgeColorMode, density: number, level: number): EdgeBand[] {
  const make = (color: string, alpha: number, width: number): EdgeBand =>
    ({ color, alpha: alpha * level, width, path: new Path2D() })

  switch (mode) {
    case 'neutral':
      return [make(EDGE_NEUTRAL, 0.24 + 0.36 * density, 1.0)]
    case 'boundary':
      return [
        make(EDGE.outside, 0.20 + 0.32 * density, 1.0),
        make(EDGE.same, 0.38 + 0.44 * density, 1.25),
      ]
    case 'region':
      return REGION_ORDER.map((r) =>
        make(REGION_COLOR[r], 0.22 + 0.34 * density, 1.0))
    case 'similarity':
      return Array.from({ length: SIMILARITY_STEPS }, (_, i) =>
        make(similarityColor(i), 0.16 + 0.30 * density + 0.22 * (i / (SIMILARITY_STEPS - 1)), 0.8 + 0.4 * (i / (SIMILARITY_STEPS - 1))))
  }
}

/** 1本ぶんの線を path に足す。バンドリング時は県の重心を経由する曲線になる。 */
function trace(
  path: Path2D, s: GraphNode, t: GraphNode,
  centroids: Map<string, [number, number]> | null, strength: number,
): void {
  path.moveTo(s.x, s.y)
  if (!centroids) {
    path.lineTo(t.x, t.y)
    return
  }
  // 階層的エッジバンドリングと同じ考え方。制御点を
  // 「起点の県の重心 → 終点の県の重心」に取り、strength で直線へ引き戻す。
  // 同じ県どうしの線は重心へふくらみ、県をまたぐ線は県ごとの束にまとまる。
  const cs = centroids.get(s.pref) ?? [s.x, s.y]
  const ct = centroids.get(t.pref) ?? [t.x, t.y]
  const dx = t.x - s.x
  const dy = t.y - s.y
  const b = strength
  const p1x = b * cs[0] + (1 - b) * (s.x + dx / 3)
  const p1y = b * cs[1] + (1 - b) * (s.y + dy / 3)
  const p2x = b * ct[0] + (1 - b) * (s.x + (dx * 2) / 3)
  const p2y = b * ct[1] + (1 - b) * (s.y + (dy * 2) / 3)
  path.bezierCurveTo(p1x, p1y, p2x, p2y, t.x, t.y)
}

export function prefectureCentroids(nodes: GraphNode[]): Map<string, [number, number]> {
  const sum = new Map<string, [number, number, number]>()
  for (const node of nodes) {
    const acc = sum.get(node.pref)
    if (acc) {
      acc[0] += node.x
      acc[1] += node.y
      acc[2] += 1
    } else {
      sum.set(node.pref, [node.x, node.y, 1])
    }
  }
  const out = new Map<string, [number, number]>()
  for (const [pref, acc] of sum) out.set(pref, [acc[0] / acc[2], acc[1] / acc[2]])
  return out
}

/** ctx はすでにズーム変換が入った状態で渡ってくる。線幅だけ倍率で割り戻す。 */
export function drawEdgeLayer(
  ctx: CanvasRenderingContext2D, layer: EdgeLayer, globalScale: number,
): void {
  ctx.save()
  ctx.lineCap = 'round'
  for (const band of layer.bands) {
    if (band.alpha <= 0.005) continue
    ctx.strokeStyle = band.color
    ctx.globalAlpha = band.alpha
    ctx.lineWidth = band.width / globalScale
    ctx.stroke(band.path)
  }
  ctx.restore()
}

/** 選択中の市区町村から伸びる線だけを濃く描く。3万本の中に埋もれさせないため。
 *
 *  ここだけは色モードによらず「同県＝青／県外＝橙」で固定する。
 *  1件を選んだときに読みたいのは常に「この街の似ている相手は県外か」だから。 */
export function drawFocusEdges(
  ctx: CanvasRenderingContext2D,
  origin: GraphNode, targets: GraphNode[],
  centroids: Map<string, [number, number]> | null, bundleStrength: number,
  globalScale: number,
): void {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.globalAlpha = 1
  ctx.lineWidth = 2.2 / globalScale
  // 県外を先に敷き、同県を上に重ねる。バルクの描き順と揃える。
  for (const samePref of [false, true]) {
    const path = new Path2D()
    let drawn = 0
    for (const target of targets) {
      if ((origin.pref === target.pref) !== samePref) continue
      trace(path, origin, target, centroids, bundleStrength)
      drawn += 1
    }
    if (!drawn) continue
    ctx.strokeStyle = samePref ? EDGE.same : EDGE.outside
    ctx.stroke(path)
  }
  ctx.restore()
}
