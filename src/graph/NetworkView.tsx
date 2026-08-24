import { useEffect, useMemo, useRef, useState } from 'react'
import { easeCubicInOut } from 'd3-ease'
import { select } from 'd3-selection'
// d3-transition は Selection.prototype.transition を生やすために読む（副作用インポート）
import 'd3-transition'
import { zoom, zoomIdentity, type D3ZoomEvent, type ZoomTransform } from 'd3-zoom'

import { INK, SURFACE } from '../theme'
import type { ColorMode, Nodes, SetData } from '../types'
import { setHovered, setState, toggleSelected } from '../store/store'
import { buildColorContext, fillOf } from './colors'
import { buildEdgePaths, drawEdges, drawFocusEdges } from './edges'
import { project } from './scales'

const MORPH_MS = 700
const MIN_SCREEN_RADIUS = 2.2
/** ラベルを常時出す上位件数。全部に出すと読めなくなる。 */
const ALWAYS_LABELLED = 14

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
}

export function NetworkView(props: Props) {
  const { nodes, data, regions, k, colorMode, focusPref, selectedId, hoveredId, showEdges } = props

  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const nodeGroupRef = useRef<SVGGElement>(null)
  const labelGroupRef = useRef<SVGGElement>(null)

  const sizeRef = useRef({ width: 900, height: 640 })
  const transformRef = useRef<ZoomTransform>(zoomIdentity)
  // ラベルはズーム変換をかけた <g> の外に置くため、変換を React 側にも持つ。
  // 対象は20件程度なので毎フレーム再レンダリングしても問題にならない。
  const [screenTransform, setScreenTransform] = useState<ZoomTransform>(zoomIdentity)
  /** 表示中の座標（モーフィング中は補間値が入る） */
  const positionsRef = useRef<[number, number][]>(data.xy)
  const previousDataRef = useRef<SetData | null>(null)
  const morphRef = useRef({ active: false, alpha: 1 })
  const zoomRef = useRef<ReturnType<typeof zoom<SVGSVGElement, unknown>> | null>(null)
  const frameRef = useRef(0)

  // 依存を安定させるため、描画に必要なものはすべて ref 経由で読む
  const stateRef = useRef({ nodes, data, k, colorMode, focusPref, selectedId, hoveredId, showEdges, regions })
  stateRef.current = { nodes, data, k, colorMode, focusPref, selectedId, hoveredId, showEdges, regions }

  const projection = useMemo(
    () => project(data.xy, sizeRef.current.width, sizeRef.current.height),
    // サイズ変更時は下の ResizeObserver 側で作り直す
    [data],
  )
  const projectionRef = useRef(projection)
  projectionRef.current = projection

  const edgePathsRef = useRef(buildEdgePaths(data, nodes, k, projection, focusPref))
  useEffect(() => {
    edgePathsRef.current = buildEdgePaths(data, nodes, k, projectionRef.current, focusPref)
    redraw()
  }, [data, nodes, k, focusPref])

  const colorContext = useMemo(
    () => buildColorContext(nodes, data, colorMode, focusPref, regions),
    [nodes, data, colorMode, focusPref, regions],
  )
  const colorContextRef = useRef(colorContext)
  colorContextRef.current = colorContext

  /** Canvas のエッジを描き直す。ズーム中は毎フレーム呼ばれる。 */
  function redraw() {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { width, height } = sizeRef.current
    const dpr = window.devicePixelRatio || 1
    const t = transformRef.current
    const s = stateRef.current

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    if (!s.showEdges) return

    ctx.globalAlpha = 1
    const alpha = morphRef.current.alpha
    const focus = s.selectedId ?? s.hoveredId
    if (alpha > 0.01) {
      ctx.save()
      ctx.globalAlpha = alpha
      drawEdges(ctx, edgePathsRef.current, width, height, t, dpr, focus != null)
      ctx.restore()
    }
    if (focus != null && alpha > 0.9) {
      drawFocusEdges(ctx, s.data, s.nodes, focus, s.k, projectionRef.current, t, dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  // --- サイズ追従 ---------------------------------------------------------
  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const observer = new ResizeObserver((entries) => {
      const box = entries[0].contentRect
      sizeRef.current = { width: Math.max(box.width, 1), height: Math.max(box.height, 1) }
      const canvas = canvasRef.current
      if (canvas) {
        const dpr = window.devicePixelRatio || 1
        canvas.width = Math.round(sizeRef.current.width * dpr)
        canvas.height = Math.round(sizeRef.current.height * dpr)
        canvas.style.width = `${sizeRef.current.width}px`
        canvas.style.height = `${sizeRef.current.height}px`
      }
      projectionRef.current = project(
        stateRef.current.data.xy, sizeRef.current.width, sizeRef.current.height)
      edgePathsRef.current = buildEdgePaths(
        stateRef.current.data, stateRef.current.nodes, stateRef.current.k,
        projectionRef.current, stateRef.current.focusPref)
      applyPositions()
      redraw()
    })
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [])

  // --- ズーム -------------------------------------------------------------
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const behaviour = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.6, 24])
      .on('zoom', (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
        transformRef.current = event.transform
        const t = event.transform
        select(nodeGroupRef.current).attr('transform', t.toString())
        setScreenTransform(t)
        redraw()
      })
    zoomRef.current = behaviour
    select(svg).call(behaviour).on('dblclick.zoom', null)
    return () => {
      select(svg).on('.zoom', null)
    }
  }, [])

  // --- ノード層は D3 に所有させる -----------------------------------------
  // React が同じ DOM を触ると所有権が衝突するので、この <g> の中身だけは
  // .join() で D3 に任せる。データを差し替えれば enter/update/exit が走る。
  useEffect(() => {
    const group = nodeGroupRef.current
    if (!group) return
    const indices = data.xy.map((_, i) => i)
    const projection = projectionRef.current

    select(group)
      .selectAll<SVGCircleElement, number>('circle.node')
      .data(indices, (i) => nodes.code[i as number])
      .join(
        (enter) => enter.append('circle').attr('class', 'node'),
        (update) => update,
        (exit) => exit.remove(),
      )
      .attr('cx', (i) => projection.x(positionsRef.current[i][0]))
      .attr('cy', (i) => projection.y(positionsRef.current[i][1]))
      .attr('r', (i) => Math.max(data.radius[i] * projection.unit, MIN_SCREEN_RADIUS))
      .on('pointerenter', (_event, i) => setHovered(i))
      .on('pointerleave', () => setHovered(null))
      .on('click', (event, i) => {
        event.stopPropagation()
        toggleSelected(i)
      })

    applyStyles()
  }, [data, nodes])

  /** 位置だけを書き直す。モーフィング中は毎フレーム呼ばれる。 */
  function applyPositions() {
    const projection = projectionRef.current
    select(nodeGroupRef.current)
      .selectAll<SVGCircleElement, number>('circle.node')
      .attr('cx', (i) => projection.x(positionsRef.current[i][0]))
      .attr('cy', (i) => projection.y(positionsRef.current[i][1]))
      .attr('r', (i) => Math.max(
        stateRef.current.data.radius[i] * projection.unit, MIN_SCREEN_RADIUS))
  }

  /** 色と強調だけを書き直す。位置には触らない。 */
  function applyStyles() {
    const s = stateRef.current
    const c = colorContextRef.current
    const focus = s.selectedId
    const hover = s.hoveredId
    const neighbourSet = focus == null ? null
      : new Set(s.data.neighbors[focus].slice(0, s.k))

    select(nodeGroupRef.current)
      .selectAll<SVGCircleElement, number>('circle.node')
      .attr('fill', (i) => {
        if (focus == null) return fillOf(i, c)
        if (i === focus || neighbourSet?.has(i)) return fillOf(i, c)
        return INK.dimmed
      })
      .attr('fill-opacity', (i) => {
        if (focus == null) return 0.85
        return i === focus || neighbourSet?.has(i) ? 1 : 0.35
      })
      .attr('stroke', (i) =>
        i === focus ? INK.primary : i === hover ? INK.primary : SURFACE)
      .attr('stroke-opacity', (i) => (i === focus || i === hover ? 1 : 0.7))
      .attr('vector-effect', 'non-scaling-stroke')
  }

  useEffect(() => {
    applyStyles()
    redraw()
  }, [colorMode, focusPref, selectedId, hoveredId, k, showEdges, colorContext])

  // --- 指標セット切替のモーフィング ---------------------------------------
  // ノードIDは全セットで共通なので、旧座標から新座標へ補間できる。
  // 「この街は年齢構成では都市部の近く、産業構成では農村部の近く」という
  // 移動が目で追えることが、セットを切り替える意味そのものになる。
  useEffect(() => {
    const previous = previousDataRef.current
    previousDataRef.current = data
    if (!previous || previous.id === data.id || previous.xy.length !== data.xy.length) {
      positionsRef.current = data.xy
      morphRef.current = { active: false, alpha: 1 }
      applyPositions()
      redraw()
      return
    }

    const from = previous.xy
    const to = data.xy
    const started = performance.now()
    positionsRef.current = from.map((p) => [p[0], p[1]])
    morphRef.current.active = true

    const step = () => {
      const raw = Math.min((performance.now() - started) / MORPH_MS, 1)
      const e = easeCubicInOut(raw)
      const current = positionsRef.current
      for (let i = 0; i < to.length; i += 1) {
        current[i][0] = from[i][0] + (to[i][0] - from[i][0]) * e
        current[i][1] = from[i][1] + (to[i][1] - from[i][1]) * e
      }
      // 動いている間はエッジを引いて、着地してから戻す。
      // 移動中の35,000本は形を読み取る妨げにしかならない。
      morphRef.current.alpha = raw < 1 ? Math.abs(raw - 0.5) * 2 * 0.6 : 1
      applyPositions()
      redraw()
      if (raw < 1) {
        frameRef.current = requestAnimationFrame(step)
      } else {
        positionsRef.current = to
        morphRef.current = { active: false, alpha: 1 }
        applyPositions()
        redraw()
      }
    }
    frameRef.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frameRef.current)
  }, [data])

  // --- ラベル -------------------------------------------------------------
  // 数が少ないのでこちらは React が描く。人口上位と、いま注目している自治体。
  const labelled = useMemo(() => {
    const top = nodes.population
      .map((p, i) => ({ i, p }))
      .sort((a, b) => b.p - a.p)
      .slice(0, ALWAYS_LABELLED)
      .map((d) => d.i)
    return Array.from(new Set(top))
  }, [nodes])

  // 注目しているものを先に置き、残りは人口順。すでに置いた箱と重なるものは捨てる。
  // 全件に出すと文字同士が潰し合って、かえって一つも読めなくなる。
  const activeLabels = useMemo(() => {
    const priority: number[] = []
    const push = (i: number) => { if (!priority.includes(i)) priority.push(i) }
    if (selectedId != null) {
      push(selectedId)
      for (const j of data.neighbors[selectedId].slice(0, k)) push(j)
    }
    if (hoveredId != null) push(hoveredId)
    for (const i of labelled) push(i)

    const placed: { x0: number; x1: number; y0: number; y1: number }[] = []
    const keep: number[] = []
    for (const i of priority) {
      const emphasised = i === selectedId || i === hoveredId
      const size = emphasised ? 12 : 10
      const [sx, sy] = screenTransform.apply([
        projection.x(data.xy[i][0]),
        projection.y(data.xy[i][1]),
      ])
      const halfWidth = (nodes.name[i].length * size) / 2 + 2
      const top = sy - Math.max(data.radius[i] * projection.unit, MIN_SCREEN_RADIUS)
        * screenTransform.k - 5 - size
      const box = { x0: sx - halfWidth, x1: sx + halfWidth, y0: top, y1: top + size + 2 }
      const clash = placed.some(
        (b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)
      // 注目中のものは重なっても必ず出す。読み手が今見ている対象だから。
      if (clash && !emphasised && selectedId !== i) continue
      placed.push(box)
      keep.push(i)
    }
    return keep
  }, [labelled, selectedId, hoveredId, data, k, nodes, projection, screenTransform])

  const resetView = () => {
    const svg = svgRef.current
    if (!svg || !zoomRef.current) return
    select(svg).transition().duration(400).call(zoomRef.current.transform, zoomIdentity)
  }

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden bg-surface">
      <canvas ref={canvasRef} className="absolute inset-0" />
      <div className="pointer-events-none absolute right-3 top-3 z-10 flex flex-col items-end gap-1.5">
        <button
          type="button"
          onClick={resetView}
          className="pointer-events-auto rounded border border-hairline bg-surface px-2 py-1 text-[11px] text-ink-2 shadow-sm hover:bg-surface-sunken"
        >
          全体を表示
        </button>
        <p className="text-[10px] text-ink-3">スクロールで拡大・ドラッグで移動</p>
      </div>
      <svg
        ref={svgRef}
        className="absolute inset-0 h-full w-full touch-none"
        onClick={() => setState({ selectedId: null })}
      >
        <g ref={nodeGroupRef} />
        <g ref={labelGroupRef} className="pointer-events-none">
          {activeLabels.map((i) => {
            const emphasised = i === selectedId || i === hoveredId
            const [sx, sy] = screenTransform.apply([
              projection.x(data.xy[i][0]),
              projection.y(data.xy[i][1]),
            ])
            const radius = Math.max(data.radius[i] * projection.unit, MIN_SCREEN_RADIUS)
            return (
              <text
                key={nodes.code[i]}
                x={sx}
                y={sy - radius * screenTransform.k - 5}
                textAnchor="middle"
                className="select-none"
                style={{
                  fontSize: emphasised ? 12 : 10,
                  fontWeight: emphasised ? 700 : 500,
                  fill: emphasised ? INK.primary : INK.secondary,
                  paintOrder: 'stroke',
                  stroke: SURFACE,
                  strokeWidth: 3,
                  strokeLinejoin: 'round',
                }}
              >
                {nodes.name[i]}
              </text>
            )
          })}
        </g>
      </svg>
    </div>
  )
}
