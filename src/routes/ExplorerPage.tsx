import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { loadCore, loadSet, peekSet, rememberSet } from '../data/loader'
import { NetworkView } from '../graph/NetworkView'
import { DetailPanel } from '../panels/DetailPanel'
import { HeadlinePanel } from '../panels/HeadlinePanel'
import { Sidebar } from '../panels/Sidebar'
import { setState } from '../store/store'
import { useStore } from '../store/hooks'
import { SetTabs } from '../ui/SetTabs'
import type { Meta, Nodes, SetData } from '../types'

export function ExplorerPage() {
  const setId = useStore((s) => s.setId)
  const selectedId = useStore((s) => s.selectedId)
  const hoveredId = useStore((s) => s.hoveredId)
  const k = useStore((s) => s.k)
  const colorMode = useStore((s) => s.colorMode)
  const focusPref = useStore((s) => s.focusPref)
  const query = useStore((s) => s.query)
  const showEdges = useStore((s) => s.showEdges)
  const layoutMode = useStore((s) => s.layoutMode)
  const edgeColorMode = useStore((s) => s.edgeColorMode)
  const bundleEdges = useStore((s) => s.bundleEdges)
  const bundleStrength = useStore((s) => s.bundleStrength)
  const filterRegions = useStore((s) => s.filterRegions)
  const filterPrefs = useStore((s) => s.filterPrefs)

  // NetworkView は filter の参照が変わったときだけ配置を組み直す。
  const filter = useMemo(
    () => ({ regions: filterRegions, prefs: filterPrefs }),
    [filterRegions, filterPrefs],
  )

  const [core, setCore] = useState<{ meta: Meta; nodes: Nodes } | null>(null)
  const [data, setData] = useState<SetData | null>(() => peekSet('overall') ?? null)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadCore().then(setCore).catch((e: Error) => setError(e.message))
  }, [])

  useEffect(() => {
    let cancelled = false
    const cached = peekSet(setId)
    if (cached) {
      setData(cached)
      return
    }
    setLoadingId(setId)
    loadSet(setId)
      .then((loaded) => {
        rememberSet(loaded)
        if (!cancelled) {
          setData(loaded)
          setLoadingId(null)
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => { cancelled = true }
  }, [setId])

  if (error) {
    return (
      <main className="flex h-screen items-center justify-center p-8">
        <p className="text-sm text-ink-2">
          データを読み込めませんでした: {error}
          <br />
          <span className="text-ink-3">
            npm run data で public/data/ を生成してから開いてください。
          </span>
        </p>
      </main>
    )
  }

  if (!core || !data) {
    return (
      <main className="flex h-screen items-center justify-center p-8">
        <p className="text-sm text-ink-3">1740市区町村を読み込んでいます…</p>
      </main>
    )
  }

  const setMeta = core.meta.sets.find((s) => s.id === data.id) ?? core.meta.sets[0]

  const select = (i: number) => setState({ selectedId: i })

  return (
    <div className="flex h-screen flex-col">
      <header className="border-b border-hairline px-5 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h1 className="text-base font-bold tracking-tight">
            類似市区町村サーチャー
            <span className="ml-2 text-xs font-normal text-ink-2">
              市区町村は都道府県ごとに固まる。ただし、最も似た5市区町村のうち7割は県外にある。
            </span>
          </h1>
          <Link to="/about" className="text-xs text-ink-2 underline underline-offset-2 hover:text-ink">
            この作品について
          </Link>
        </div>
        <div className="mt-2.5">
          <SetTabs sets={core.meta.sets} activeId={setId} loadingId={loadingId} />
        </div>
        <p className="mt-1.5 text-[11px] text-ink-3">{setMeta.summary}</p>
      </header>

      <div className="flex min-h-0 flex-1">
        <Sidebar
          meta={core.meta}
          nodes={core.nodes}
          data={data}
          colorMode={colorMode}
          focusPref={focusPref}
          k={k}
          query={query}
          showEdges={showEdges}
          layoutMode={layoutMode}
          edgeColorMode={edgeColorMode}
          bundleEdges={bundleEdges}
          bundleStrength={bundleStrength}
          filterRegions={filterRegions}
          filterPrefs={filterPrefs}
          onSelect={select}
        />
        <main className="min-w-0 flex-1">
          <NetworkView
            nodes={core.nodes}
            data={data}
            regions={core.meta.regions}
            k={k}
            colorMode={colorMode}
            focusPref={focusPref}
            selectedId={selectedId}
            hoveredId={hoveredId}
            showEdges={showEdges}
            layoutMode={layoutMode}
            edgeColorMode={edgeColorMode}
            bundle={bundleEdges}
            bundleStrength={bundleStrength}
            filter={filter}
          />
        </main>
        <DetailPanel
          nodes={core.nodes}
          data={data}
          setMeta={setMeta}
          selectedId={selectedId}
          hoveredId={hoveredId}
          k={k}
          onSelect={select}
        />
      </div>

      <HeadlinePanel data={data} k={k} />

      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-hairline px-5 py-1.5 text-[10px] text-ink-3">
        <span>
          出典: {core.meta.source.dataset}／{core.meta.source.provider}（取得日 {core.meta.source.retrieved}）
        </span>
        <a href={core.meta.source.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
          {core.meta.source.url}
        </a>
        <span>
          対象 {core.meta.nodeCount}市区町村（{core.meta.excluded.map((e) => e.name).join('・')}を除く）
        </span>
      </footer>
    </div>
  )
}
