import { useMemo } from 'react'

import { buildColorContext, legendOf } from '../graph/colors'
import { EDGE_COLOR_MODES, edgeLegend, type EdgeColorMode } from '../graph/edgeStyle'
import { LAYOUTS, type LayoutMode } from '../graph/layouts'
import { setState } from '../store/store'
import type { ColorMode, Meta, Nodes, SetData } from '../types'

const COLOR_MODES: { id: ColorMode; label: string; hint: string }[] = [
  { id: 'prefecture', label: '都道府県', hint: '地方で色相、県で明度を変えた合成。1県を読むには下のフォーカスを使う' },
  { id: 'region', label: '8地方区分', hint: '検証済みの8色。散布図では隣接色の判別が難しいので凡例と併読' },
  { id: 'lift', label: '県内で固まる度合い', hint: 'その県の lift。濃いほど県内でまとまる' },
  { id: 'outside', label: '県外率', hint: '最も似た5件のうち県外が占める割合' },
  { id: 'population', label: '人口規模', hint: '総人口の平方根' },
  { id: 'cluster', label: '塊（HDBSCAN）', hint: '配置から機械的に見つけた塊' },
]

/** 県外の街と強く似ている実例。探索型でも発見が保証されるように置いてある。 */
const HIGHLIGHTS: { name: string; pref: string; caption: string }[] = [
  { pref: '北海道', name: '千歳市', caption: '基地と空港の街' },
  { pref: '北海道', name: '苫小牧市', caption: '重化学工業の港湾' },
  { pref: '北海道', name: '積丹町', caption: '漁業の町' },
  { pref: '北海道', name: '札幌市', caption: '地方中枢都市' },
]

type Props = {
  meta: Meta
  nodes: Nodes
  data: SetData
  colorMode: ColorMode
  focusPref: string | null
  k: number
  query: string
  showEdges: boolean
  layoutMode: LayoutMode
  edgeColorMode: EdgeColorMode
  bundleEdges: boolean
  bundleStrength: number
  filterRegions: string[]
  filterPrefs: string[]
  onSelect: (i: number) => void
}

export function Sidebar(props: Props) {
  const {
    meta, nodes, data, colorMode, focusPref, k, query, showEdges,
    layoutMode, edgeColorMode, bundleEdges, bundleStrength,
    filterRegions, filterPrefs, onSelect,
  } = props

  const legend = useMemo(
    () => legendOf(buildColorContext(nodes, data, colorMode, focusPref, meta.regions)),
    [nodes, data, colorMode, focusPref, meta.regions],
  )

  const matches = useMemo(() => {
    const q = query.trim()
    if (!q) return []
    const hits: number[] = []
    for (let i = 0; i < nodes.name.length && hits.length < 8; i += 1) {
      if (nodes.name[i].includes(q) || nodes.pref[i].includes(q)) hits.push(i)
    }
    return hits
  }, [query, nodes])

  const prefsByRegion = useMemo(() => {
    const map = new Map<string, string[]>()
    nodes.pref.forEach((pref, i) => {
      const list = map.get(nodes.region[i])
      if (!list) map.set(nodes.region[i], [pref])
      else if (!list.includes(pref)) list.push(pref)
    })
    for (const list of map.values()) list.sort((a, b) => a.localeCompare(b, 'ja'))
    return map
  }, [nodes])

  // 地方を選んでいるときは、その地方の県だけを候補にする。
  // 47件を常に並べると、絞り込んだ意味が画面から消える。
  const prefOptions = useMemo(() => {
    const regions = filterRegions.length ? filterRegions : meta.regions
    return regions.flatMap((r) => prefsByRegion.get(r) ?? [])
  }, [filterRegions, meta.regions, prefsByRegion])

  const visibleCount = useMemo(() => {
    if (!filterRegions.length && !filterPrefs.length) return nodes.count
    const regionSet = filterRegions.length ? new Set(filterRegions) : null
    const prefSet = filterPrefs.length ? new Set(filterPrefs) : null
    let n = 0
    for (let i = 0; i < nodes.count; i += 1) {
      if (regionSet && !regionSet.has(nodes.region[i])) continue
      if (prefSet && !prefSet.has(nodes.pref[i])) continue
      n += 1
    }
    return n
  }, [filterRegions, filterPrefs, nodes])

  const toggleRegion = (region: string) => {
    const next = filterRegions.includes(region)
      ? filterRegions.filter((r) => r !== region)
      : [...filterRegions, region]
    // 地方から外れた県が選ばれたまま残ると、何も表示されない状態になる。
    const allowed = next.length
      ? new Set(next.flatMap((r) => prefsByRegion.get(r) ?? []))
      : null
    setState({
      filterRegions: next,
      filterPrefs: allowed ? filterPrefs.filter((p) => allowed.has(p)) : filterPrefs,
    })
  }

  const togglePref = (pref: string) => {
    setState({
      filterPrefs: filterPrefs.includes(pref)
        ? filterPrefs.filter((p) => p !== pref)
        : [...filterPrefs, pref],
    })
  }

  const focusStat = focusPref
    ? data.stats.byPrefecture.find((r) => r.pref === focusPref)
    : null

  const filtering = filterRegions.length > 0 || filterPrefs.length > 0

  return (
    <aside className="flex h-full w-[250px] shrink-0 flex-col gap-5 overflow-y-auto border-r border-hairline px-4 py-4">
      <Field label="市区町村を探す">
        <input
          type="search"
          value={query}
          placeholder="例: 千歳、府中、沖縄県"
          onChange={(e) => setState({ query: e.target.value })}
          className="w-full rounded border border-hairline bg-surface px-2 py-1.5 text-xs outline-none focus:border-same"
        />
        {matches.length > 0 && (
          <ul className="mt-1 overflow-hidden rounded border border-hairline">
            {matches.map((i) => (
              <li key={nodes.code[i]}>
                <button
                  type="button"
                  onClick={() => { onSelect(i); setState({ query: '' }) }}
                  className="flex w-full gap-1 px-2 py-1 text-left text-xs hover:bg-surface-sunken"
                >
                  <span className="text-ink-3">{nodes.pref[i]}</span>
                  <span className="font-medium">{nodes.name[i]}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Field>

      <Field label="県外の街と似ている例">
        <ul className="flex flex-wrap gap-1">
          {HIGHLIGHTS.map((h) => {
            const i = nodes.name.findIndex(
              (n, idx) => n === h.name && nodes.pref[idx] === h.pref)
            if (i < 0) return null
            return (
              <li key={h.pref + h.name}>
                <button
                  type="button"
                  title={`${h.pref}${h.name} — ${h.caption}`}
                  onClick={() => onSelect(i)}
                  className="rounded-full border border-hairline px-2 py-0.5 text-[11px] hover:bg-surface-sunken"
                >
                  {h.name}
                </button>
              </li>
            )
          })}
        </ul>
        <p className="mt-1 text-[10px] leading-relaxed text-ink-3">
          全体統合セットで、最も似た相手が県外にある例。
        </p>
      </Field>

      <Field label="配置">
        <div className="space-y-0.5">
          {LAYOUTS.map((layout) => (
            <label
              key={layout.id}
              title={layout.hint}
              className="flex cursor-pointer items-start gap-2 rounded px-1 py-0.5 text-xs hover:bg-surface-sunken"
            >
              <input
                type="radio"
                name="layoutMode"
                checked={layoutMode === layout.id}
                onChange={() => setState({ layoutMode: layout.id })}
                className="mt-0.5 accent-same"
              />
              {layout.label}
            </label>
          ))}
        </div>
        <p className="mt-1 text-[10px] leading-relaxed text-ink-3">
          {LAYOUTS.find((l) => l.id === layoutMode)?.hint}
        </p>
      </Field>

      <Field label={`表示範囲（${visibleCount.toLocaleString()}市区町村）`}>
        <ul className="flex flex-wrap gap-1">
          {meta.regions.map((region) => {
            const on = filterRegions.includes(region)
            return (
              <li key={region}>
                <button
                  type="button"
                  onClick={() => toggleRegion(region)}
                  aria-pressed={on}
                  className={`rounded-full border px-2 py-0.5 text-[11px] ${
                    on
                      ? 'border-same bg-same text-white'
                      : 'border-hairline hover:bg-surface-sunken'
                  }`}
                >
                  {region}
                </button>
              </li>
            )
          })}
        </ul>
        <div className="mt-1.5 max-h-36 overflow-y-auto rounded border border-hairline px-1.5 py-1">
          {prefOptions.map((pref) => (
            <label
              key={pref}
              className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 text-[11px] hover:bg-surface-sunken"
            >
              <input
                type="checkbox"
                checked={filterPrefs.includes(pref)}
                onChange={() => togglePref(pref)}
                className="accent-same"
              />
              {pref}
            </label>
          ))}
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className="text-[10px] leading-relaxed text-ink-3">
            絞り込むと、その範囲だけでレイアウトを計算し直す。
          </p>
          {filtering && (
            <button
              type="button"
              onClick={() => setState({ filterRegions: [], filterPrefs: [] })}
              className="shrink-0 rounded border border-hairline px-1.5 py-0.5 text-[10px] text-ink-2 hover:bg-surface-sunken"
            >
              解除
            </button>
          )}
        </div>
      </Field>

      <Field label="1県だけを見る（フォーカス）">
        <select
          value={focusPref ?? ''}
          onChange={(e) => setState({ focusPref: e.target.value || null })}
          className="w-full rounded border border-hairline bg-surface px-2 py-1.5 text-xs outline-none focus:border-same"
        >
          <option value="">すべての都道府県</option>
          {meta.prefectures.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        {focusStat && (
          <p className="tnum mt-1.5 text-[11px] leading-relaxed text-ink-2">
            {focusStat.count}市区町村。最も似た5件が同県である割合は{' '}
            <b>{(focusStat.rate * 100).toFixed(1)}%</b>
            <span className="text-ink-3">（偶然 {(focusStat.chance * 100).toFixed(1)}%）</span>
            {' '}＝ <b>{focusStat.lift.toFixed(1)}倍</b>
          </p>
        )}
      </Field>

      <Field label="点の色">
        <div className="space-y-0.5">
          {COLOR_MODES.map((mode) => (
            <label
              key={mode.id}
              title={mode.hint}
              className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-xs hover:bg-surface-sunken"
            >
              <input
                type="radio"
                name="colorMode"
                checked={colorMode === mode.id}
                onChange={() => setState({ colorMode: mode.id })}
                className="accent-same"
              />
              {mode.label}
            </label>
          ))}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-2.5 gap-y-1">
          {legend.map((item, i) => (
            <li key={`${item.label}-${i}`} className="flex items-center gap-1 text-[10px] text-ink-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: item.color }} aria-hidden />
              {item.label}
            </li>
          ))}
        </ul>
      </Field>

      <Field label={`つなぐ本数 k = ${k}`}>
        <input
          type="range"
          min={1}
          max={meta.neighborK}
          value={k}
          onChange={(e) => setState({ k: Number(e.target.value) })}
          className="w-full"
        />
        <p className="text-[10px] leading-relaxed text-ink-3">
          各市区町村から「似ている順に上位k件」へ線を引く。
        </p>
        <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={showEdges}
            onChange={(e) => setState({ showEdges: e.target.checked })}
            className="accent-same"
          />
          線を表示する
        </label>
      </Field>

      <Field label="線の色">
        <select
          value={edgeColorMode}
          onChange={(e) => setState({ edgeColorMode: e.target.value as EdgeColorMode })}
          className="w-full rounded border border-hairline bg-surface px-2 py-1.5 text-xs outline-none focus:border-same"
        >
          {EDGE_COLOR_MODES.map((mode) => (
            <option key={mode.id} value={mode.id}>{mode.label}</option>
          ))}
        </select>
        <p className="mt-1 text-[10px] leading-relaxed text-ink-3">
          {EDGE_COLOR_MODES.find((m) => m.id === edgeColorMode)?.hint}
        </p>
        <div className="mt-1.5 space-y-1">
          {edgeLegend(edgeColorMode).map((item, i) => (
            <LegendLine key={`${item.label}-${i}`} color={item.color} label={item.label} />
          ))}
        </div>
        <p className="mt-1.5 text-[10px] leading-relaxed text-ink-3">
          1件を選んだときのその街の線だけは、色の設定によらず
          「同県＝青／県外＝橙」で描く。
        </p>
      </Field>

      <Field label="線を束ねる（バンドリング）">
        <label className="flex cursor-pointer items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={bundleEdges}
            onChange={(e) => setState({ bundleEdges: e.target.checked })}
            className="accent-same"
          />
          県の重心を経由させる
        </label>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(bundleStrength * 100)}
          disabled={!bundleEdges}
          onChange={(e) => setState({ bundleStrength: Number(e.target.value) / 100 })}
          className="mt-1.5 w-full disabled:opacity-40"
        />
        <p className="text-[10px] leading-relaxed text-ink-3">
          束ねると1本ずつは追えなくなるが、どの県からどの県へ関係が集中しているかが読める。
          強さ0で直線、100で完全に重心を経由する。
        </p>
      </Field>
    </aside>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-1.5 text-[11px] font-semibold tracking-wide text-ink-2">{label}</h2>
      {children}
    </section>
  )
}

function LegendLine({ color, label }: { color: string; label: string }) {
  return (
    <p className="flex items-center gap-1.5 text-[10px] text-ink-2">
      <span className="h-0.5 w-5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
      {label}
    </p>
  )
}
