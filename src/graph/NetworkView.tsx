/** ネットワーク図。描画は force-graph（d3-force / d3-zoom / d3-drag の上に立つ
 *  ネットワーク専用ライブラリ）の React ラッパに任せている。
 *
 *  自前の SVG + Canvas 二層構成をやめた理由は二つある。
 *  一つは当たり判定。二層だとズーム変換を二か所で持つことになり、
 *  ホバー位置と線の位置がずれる余地が残る。force-graph は
 *  同じ Canvas・同じ変換の上に描き、当たり判定も影 Canvas の
 *  色ピッキングで取るので、見えている円がそのまま当たり判定になる。
 *  もう一つは同期。ノードとエッジを同じフレームの同じ座標から描くため、
 *  配置が動くときに線だけが取り残されることがない。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ForceGraph2D, { type ForceGraphMethods } from 'react-force-graph-2d'
import { easeCubicInOut } from 'd3-ease'

import { INK, SURFACE } from '../theme'
import type { ColorMode, Nodes, SetData } from '../types'
import { setHovered, setState, toggleSelected } from '../store/store'
import { buildColorContext, fillOf } from './colors'
import {
  buildEdgeLayer, drawEdgeLayer, drawFocusEdges, prefectureCentroids,
  type EdgeColorMode, type EdgeLayer, type EdgeStyle,
} from './edgeStyle'
import {
  MIN_SCREEN_RADIUS, buildGraph, type Filter, type Graph, type GraphNode,
} from './graphModel'
import { applyLayout, cooldownTicksOf, isPinned, type LayoutMode } from './layouts'

const MORPH_MS = 700
/** ラベルを常時出す上位件数。全部に出すと読めなくなる。 */
const ALWAYS_LABELLED = 14
const TAU = Math.PI * 2
const FONT = "ui-sans-serif, system-ui, -apple-system, 'Hiragino Kaku Gothic ProN', 'Noto Sans JP', sans-serif"

type Props = {
  nodes: Nodes
  data: SetData
  regions: string[]
  k: number
  colorMode: ColorMode
  focusPref: string | null
  selectedId: number | null
  hoveredId: number | null
  showEdges: boolean
  layoutMode: LayoutMode
  edgeColorMode: EdgeColorMode
  bundle: boolean
  bundleStrength: number
  filter: Filter
}

export function NetworkView(props: Props) {
  const {
    nodes, data, regions, k, colorMode, focusPref, selectedId, hoveredId,
    showEdges, layoutMode, edgeColorMode, bundle, bundleStrength, filter,
  } = props

  const wrapRef = useRef<HTMLDivElement>(null)
  const fgRef = useRef<ForceGraphMethods<GraphNode, GraphLink> | undefined>(undefined)
  // 初期値を持たせない。持たせると、その大きさの Canvas が枠を押し広げ、
  // ResizeObserver がその値を読み返して固定してしまう（測っている箱を
  // 測られる側が動かす循環）。実測が来るまでは描画しない。
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [simulating, setSimulating] = useState(false)

  // ノードオブジェクトは使い回す。作り直すと k を動かしただけで配置が飛ぶ。
  const registryRef = useRef(new Map<string, GraphNode>())
  const graph = useMemo(
    () => buildGraph(nodes, data, k, filter, registryRef.current),
    [nodes, data, k, filter],
  )
  const byIndex = useMemo(() => {
    const map = new Map<number, GraphNode>()
    for (const node of graph.nodes) map.set(node.row, node)
    return map
  }, [graph])

  const colorContext = useMemo(
    () => buildColorContext(nodes, data, colorMode, focusPref, regions),
    [nodes, data, colorMode, focusPref, regions],
  )

  /** 選択中の市区町村の上位k件。1フレームに1740回引くので集合にしておく。 */
  const neighbourSet = useMemo(
    () => (selectedId == null ? null : new Set(data.neighbors[selectedId].slice(0, k))),
    [selectedId, data, k],
  )

  // 描画コールバックは常に同じ関数でいたい（差し替えると影 Canvas が焼き直される）ので、
  // 変わりうるものはすべて ref 経由で読む。
  const view = useRef({
    graph, byIndex, colorContext, neighbourSet, k, focusPref, selectedId, hoveredId,
    showEdges, edgeColorMode, bundle, bundleStrength, layoutMode, data,
  })
  view.current = {
    graph, byIndex, colorContext, neighbourSet, k, focusPref, selectedId, hoveredId,
    showEdges, edgeColorMode, bundle, bundleStrength, layoutMode, data,
  }

  // --- サイズ追従 ---------------------------------------------------------
  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const observer = new ResizeObserver((entries) => {
      const box = entries[0].contentRect
      setSize({ width: Math.max(box.width, 1), height: Math.max(box.height, 1) })
    })
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [])

  // --- 指標セット切替のモーフィング ---------------------------------------
  // ノードは全セット共通なので旧座標から新座標へ補間できる。
  // 「この街は年齢構成では都市部の近く、産業構成では農村部の近く」という移動が
  // 目で追えることが、セットを切り替える意味そのものになる。
  //
  // 補間はレイアウト適用より先に仕込む（この useEffect が先に宣言されている）。
  // 逆順だと、配置が新しい座標に飛んでから補間が始まってしまい、何も動かない。
  // 進めるのは描画フレームの先頭なので、線と点は必ず同じ座標から描かれる。
  const morphRef = useRef<{ from: Map<string, [number, number]>; start: number } | null>(null)
  const previousSetRef = useRef<string | null>(null)
  useEffect(() => {
    const previous = previousSetRef.current
    previousSetRef.current = data.id
    if (previous == null || previous === data.id || !isPinned(layoutMode)) {
      morphRef.current = null
      return
    }
    // 絞り込みが同時に変わっても取り違えないよう、位置はコードで引く。
    const from = new Map<string, [number, number]>()
    for (const node of graph.nodes) from.set(node.id, [node.x, node.y])
    morphRef.current = { from, start: performance.now() }
  }, [data, graph, layoutMode])

  // --- レイアウト ---------------------------------------------------------
  const fitRef = useRef(true)
  useEffect(() => {
    const fg = fgRef.current
    if (!fg) return
    applyLayout(
      (name, force) => { fg.d3Force(name, force as never) },
      layoutMode, graph, morphRef.current != null,
    )
    if (isPinned(layoutMode)) {
      setSimulating(false)
    } else {
      setSimulating(true)
      fg.d3ReheatSimulation()
    }
  }, [layoutMode, graph])

  // 表示範囲やレイアウトが変わったら、次に落ち着いた時点で全体を映す。
  useEffect(() => { fitRef.current = true }, [layoutMode, filter])
  // 読み手が一度でも図を動かしたら、以後は勝手に画角を変えない。
  const userMovedRef = useRef(false)
  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const mark = () => { userMovedRef.current = true }
    wrap.addEventListener('wheel', mark, { passive: true })
    wrap.addEventListener('pointerdown', mark, { passive: true })
    return () => {
      wrap.removeEventListener('wheel', mark)
      wrap.removeEventListener('pointerdown', mark)
    }
  }, [])

  useEffect(() => {
    if (size.width < 2 || !isPinned(layoutMode)) return
    // 起動直後は枠の実測が何度か更新される（パネルが順に出そろうため）ので、
    // 読み手が触るまでは実測が来るたびに合わせ直す。一度きりにすると
    // 途中の小さい実測で画角が決まってしまう。
    if (!fitRef.current && userMovedRef.current) return
    // 自動の初期化はアニメーションさせない。実測が続けて来ると
    // 途中の値を目標にした補間が後から効いて、最後の呼び出しを上書きしてしまう。
    const id = window.setTimeout(() => {
      fitRef.current = false
      fgRef.current?.zoomToFit(0, 48)
    }, 120)
    return () => window.clearTimeout(id)
  }, [layoutMode, filter, size])

  function stepMorph(): boolean {
    const morph = morphRef.current
    if (!morph) return false
    const raw = Math.min((performance.now() - morph.start) / MORPH_MS, 1)
    const e = easeCubicInOut(raw)
    for (const node of view.current.graph.nodes) {
      const from = morph.from.get(node.id)
      if (!from) continue
      node.x = from[0] + (node.hx - from[0]) * e
      node.y = from[1] + (node.hy - from[1]) * e
      node.fx = node.x
      node.fy = node.y
    }
    if (raw >= 1) morphRef.current = null
    return true
  }

  // --- エッジ -------------------------------------------------------------
  // 色ごとに Path2D へまとめて数回の stroke で出す。位置が動いていない間は
  // 組み直さずに使い回すので、ズームやホバーでは再構築が走らない。
  const edgeCache = useRef<{ key: string; graph: Graph | null; layer: EdgeLayer | null }>(
    { key: '', graph: null, layer: null })
  const movingRef = useRef(false)

  const edgeStyle = (): EdgeStyle => {
    const v = view.current
    return {
      colorMode: v.edgeColorMode,
      bundle: v.bundle,
      bundleStrength: v.bundleStrength,
      focusPref: v.focusPref,
      recede: v.selectedId != null,
    }
  }

  const drawFrame = useCallback((ctx: CanvasRenderingContext2D, globalScale: number) => {
    const moved = stepMorph()
    const v = view.current
    if (!v.showEdges) return

    const style = edgeStyle()
    const key = `${style.colorMode}|${style.bundle}|${style.bundleStrength}|${style.focusPref}|${style.recede}`
    const cache = edgeCache.current
    if (moved || movingRef.current || !cache.layer || cache.graph !== v.graph || cache.key !== key) {
      cache.layer = buildEdgeLayer(v.graph, style)
      cache.graph = v.graph
      cache.key = key
    }
    drawEdgeLayer(ctx, cache.layer, globalScale)

    // 選択中の街から伸びる線だけは、バルクの上に濃く重ねる。
    const focus = v.selectedId ?? v.hoveredId
    const origin = focus == null ? null : v.byIndex.get(focus)
    if (origin) {
      const targets = v.data.neighbors[origin.row].slice(0, v.k)
        .map((j) => v.byIndex.get(j))
        .filter((n): n is GraphNode => n != null)
      const centroids = style.bundle ? prefectureCentroids(v.graph.nodes) : null
      drawFocusEdges(ctx, origin, targets, centroids, style.bundleStrength, globalScale)
    }
  }, [])

  // --- ノード -------------------------------------------------------------
  const paintNode = useCallback((
    node: GraphNode, ctx: CanvasRenderingContext2D, globalScale: number,
  ) => {
    const v = view.current
    const r = Math.max(node.r, MIN_SCREEN_RADIUS / globalScale)
    const focus = v.selectedId
    const related = focus == null || node.row === focus
      || v.neighbourSet?.has(node.row) === true
    const emphasised = node.row === focus || node.row === v.hoveredId

    ctx.beginPath()
    ctx.arc(node.x, node.y, r, 0, TAU, false)
    ctx.globalAlpha = focus == null ? 0.85 : related ? 1 : 0.3
    ctx.fillStyle = related ? fillOf(node.row, v.colorContext) : INK.dimmed
    ctx.fill()
    ctx.globalAlpha = 1
    // 小さすぎる点に縁を描いても潰れるだけなので、読める大きさのときだけ描く。
    if (emphasised || r * globalScale > 3) {
      ctx.lineWidth = (emphasised ? 1.8 : 0.7) / globalScale
      ctx.strokeStyle = emphasised ? INK.primary : SURFACE
      ctx.stroke()
    }
  }, [])

  // 影 Canvas に描く当たり判定。見えている円と同じ式で描くので位置がずれない。
  // 小さい点は掴みにくいので画面上で2pxだけ広げる。
  const paintPointerArea = useCallback((
    node: GraphNode, color: string, ctx: CanvasRenderingContext2D, globalScale: number,
  ) => {
    const r = Math.max(node.r, MIN_SCREEN_RADIUS / globalScale) + 2 / globalScale
    ctx.beginPath()
    ctx.arc(node.x, node.y, r, 0, TAU, false)
    ctx.fillStyle = color
    ctx.fill()
  }, [])

  // --- ラベル -------------------------------------------------------------
  // 注目しているものを先に置き、残りは人口順。すでに置いた箱と重なるものは捨てる。
  // 全件に出すと文字同士が潰し合って、かえって一つも読めなくなる。
  const rankedRef = useRef<GraphNode[]>([])
  rankedRef.current = useMemo(
    () => [...graph.nodes].sort((a, b) => b.population - a.population).slice(0, ALWAYS_LABELLED),
    [graph],
  )

  const drawLabels = useCallback((
    ctx: CanvasRenderingContext2D, globalScale: number,
  ) => {
    const v = view.current
    const priority: GraphNode[] = []
    const push = (node?: GraphNode) => {
      if (node && !priority.includes(node)) priority.push(node)
    }
    if (v.selectedId != null) {
      push(v.byIndex.get(v.selectedId))
      for (const j of v.data.neighbors[v.selectedId].slice(0, v.k)) push(v.byIndex.get(j))
    }
    if (v.hoveredId != null) push(v.byIndex.get(v.hoveredId))
    for (const node of rankedRef.current) push(node)

    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.lineJoin = 'round'
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = []
    for (const node of priority) {
      const emphasised = node.row === v.selectedId || node.row === v.hoveredId
      const size = (emphasised ? 12 : 10) / globalScale
      ctx.font = `${emphasised ? 700 : 500} ${size}px ${FONT}`
      const half = ctx.measureText(node.name).width / 2 + 2 / globalScale
      const r = Math.max(node.r, MIN_SCREEN_RADIUS / globalScale)
      const y = node.y - r - 5 / globalScale
      const box = { x0: node.x - half, x1: node.x + half, y0: y - size, y1: y + 2 / globalScale }
      const clash = placed.some(
        (b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)
      // 注目中のものは重なっても必ず出す。読み手が今見ている対象だから。
      if (clash && !emphasised) continue
      placed.push(box)
      ctx.lineWidth = 3 / globalScale
      ctx.strokeStyle = SURFACE
      ctx.strokeText(node.name, node.x, y)
      ctx.fillStyle = emphasised ? INK.primary : INK.secondary
      ctx.fillText(node.name, node.x, y)
    }
    ctx.restore()
  }, [])

  const resetView = () => fgRef.current?.zoomToFit(400, 48)

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden bg-surface">
      {/* 絶対配置。通常フローに置くと Canvas の大きさが枠の大きさを決めてしまう。 */}
      <div className="absolute inset-0 overflow-hidden">
      <ForceGraph2D<GraphNode, GraphLink>
        ref={fgRef}
        graphData={graph}
        width={size.width}
        height={size.height}
        backgroundColor={SURFACE}
        nodeId="id"
        nodeLabel={(node) => `${node.pref} ${node.name}`}
        nodeCanvasObject={paintNode}
        nodePointerAreaPaint={paintPointerArea}
        // 線は自前で色ごとにまとめて描くので、1本ずつの描画は止める。
        linkVisibility={false}
        onRenderFramePre={drawFrame}
        onRenderFramePost={drawLabels}
        autoPauseRedraw={false}
        minZoom={0.1}
        maxZoom={40}
        enableNodeDrag={!isPinned(layoutMode)}
        cooldownTicks={cooldownTicksOf(layoutMode)}
        warmupTicks={0}
        d3AlphaDecay={0.022}
        d3VelocityDecay={0.35}
        onEngineTick={() => { movingRef.current = true }}
        onEngineStop={() => {
          movingRef.current = false
          setSimulating(false)
          if (fitRef.current) {
            fitRef.current = false
            fgRef.current?.zoomToFit(500, 48)
          }
        }}
        onNodeHover={(node) => setHovered(node ? node.row : null)}
        onNodeClick={(node) => toggleSelected(node.row)}
        onBackgroundClick={() => setState({ selectedId: null })}
      />
      </div>

      <div className="pointer-events-none absolute right-3 top-3 z-10 flex flex-col items-end gap-1.5">
        <button
          type="button"
          onClick={resetView}
          className="pointer-events-auto rounded border border-hairline bg-surface px-2 py-1 text-[11px] text-ink-2 shadow-sm hover:bg-surface-sunken"
        >
          全体を表示
        </button>
        <p className="text-[10px] text-ink-3">スクロールで拡大・ドラッグで移動</p>
        {simulating && (
          <p className="rounded bg-surface/90 px-1.5 py-0.5 text-[10px] text-ink-2">
            配置を計算中…
          </p>
        )}
      </div>

      <p className="pointer-events-none absolute bottom-2 left-3 z-10 tnum text-[10px] text-ink-3">
        {graph.nodes.length}市区町村・{graph.links.length.toLocaleString()}本
      </p>
    </div>
  )
}

type GraphLink = Graph['links'][number]
