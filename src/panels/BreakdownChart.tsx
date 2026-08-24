import { useEffect, useMemo, useRef } from 'react'
import { axisBottom } from 'd3-axis'
import { max } from 'd3-array'
import { scaleLinear } from 'd3-scale'
import { select } from 'd3-selection'

import { INK, SERIES } from '../theme'
import type { SetData, SetMeta } from '../types'

const LABEL_WIDTH = 108
const ROW_HEIGHT = 20
const BAR_HEIGHT = 9
const AXIS_HEIGHT = 22

type Props = {
  meta: SetMeta
  data: SetData
  index: number
  title: string
}

/** 選んだ自治体の内訳と、全国中央値を重ねた横棒。
 *
 * 中央値を各行に置くのは、値そのものより「全国の真ん中とどれだけ違うか」が
 * 街の性格を語るから。棒だけだと大小しか読めない。
 */
export function BreakdownChart({ meta, data, index, title }: Props) {
  const axisRef = useRef<SVGGElement>(null)

  const rows = useMemo(() => {
    const values = data.features[index] ?? []
    return meta.features.map((feature, i) => ({
      label: feature.label,
      unit: feature.unit,
      value: values[i] ?? 0,
      median: data.featureMedian[i] ?? 0,
    }))
  }, [meta, data, index])

  const width = 268
  const barWidth = width - LABEL_WIDTH - 46
  const height = rows.length * ROW_HEIGHT + AXIS_HEIGHT

  const scale = useMemo(() => {
    const upper = max(rows, (r) => Math.max(r.value, r.median)) ?? 1
    return scaleLinear()
      .domain([0, upper === 0 ? 1 : upper])
      .nice()
      .range([0, barWidth])
  }, [rows, barWidth])

  // 軸は D3 に作らせる。目盛りの刻み方と数値の書式は d3-axis の仕事。
  useEffect(() => {
    const group = axisRef.current
    if (!group) return
    const axis = axisBottom(scale).ticks(4).tickSizeOuter(0).tickPadding(6)
    const selection = select(group)
    selection.call(axis)
    selection.select('.domain').attr('stroke', INK.hairline)
    selection.selectAll('.tick line').attr('stroke', INK.hairline)
    selection.selectAll('.tick text')
      .attr('fill', INK.muted)
      .attr('font-size', 10)
  }, [scale])

  const unit = rows[0]?.unit ?? ''

  return (
    <figure className="m-0">
      <figcaption className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-wide text-ink-2">{title}</span>
        <span className="text-[10px] text-ink-3">単位: {unit}</span>
      </figcaption>
      <svg width={width} height={height} role="img" aria-label={`${title}の内訳`}>
        {rows.map((row, i) => {
          const y = i * ROW_HEIGHT
          const barY = y + (ROW_HEIGHT - BAR_HEIGHT) / 2
          const medianX = LABEL_WIDTH + scale(row.median)
          return (
            <g key={row.label}>
              <text
                x={LABEL_WIDTH - 8}
                y={y + ROW_HEIGHT / 2}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={10}
                fill={INK.secondary}
              >
                <title>{row.label}</title>
                {truncate(row.label)}
              </text>
              <rect
                x={LABEL_WIDTH}
                y={barY}
                width={Math.max(scale(row.value), 0)}
                height={BAR_HEIGHT}
                rx={3}
                fill={SERIES.blue}
                fillOpacity={0.9}
              />
              {/* 全国中央値。棒と交差する位置に細い縦線で置く */}
              <line
                x1={medianX}
                x2={medianX}
                y1={barY - 2}
                y2={barY + BAR_HEIGHT + 2}
                stroke={INK.primary}
                strokeWidth={1.25}
                strokeOpacity={0.75}
              />
              <text
                x={width - 4}
                y={y + ROW_HEIGHT / 2}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={10}
                className="tnum"
                fill={INK.primary}
              >
                {format(row.value)}
              </text>
            </g>
          )
        })}
        <g ref={axisRef} transform={`translate(${LABEL_WIDTH}, ${rows.length * ROW_HEIGHT + 4})`} />
      </svg>
      <p className="mt-1 flex items-center gap-1.5 text-[10px] text-ink-3">
        <span className="inline-block h-3 w-px bg-ink" aria-hidden />
        縦線は全国1740市区町村の中央値
      </p>
    </figure>
  )
}

/** 行見出しは右揃えなので、長すぎると図の外（左）へ溢れて切れる。
 *  ラベル側を短くするのが本筋だが、将来ラベルが伸びても静かに壊れないよう受け止める。 */
const MAX_LABEL_CHARS = Math.floor((LABEL_WIDTH - 8) / 10)

function truncate(label: string): string {
  return label.length > MAX_LABEL_CHARS
    ? `${label.slice(0, MAX_LABEL_CHARS - 1)}…`
    : label
}

function format(value: number): string {
  if (Math.abs(value) >= 100) return value.toFixed(0)
  if (Math.abs(value) >= 10) return value.toFixed(1)
  return value.toFixed(2)
}
