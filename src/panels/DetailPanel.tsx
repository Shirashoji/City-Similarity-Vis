import { EDGE, INK } from '../theme'
import type { Nodes, SetData, SetMeta } from '../types'
import { BreakdownChart } from './BreakdownChart'
import { SimilarList } from './SimilarList'

type Props = {
  nodes: Nodes
  data: SetData
  setMeta: SetMeta
  selectedId: number | null
  hoveredId: number | null
  k: number
  onSelect: (i: number) => void
}

/** 右側の詳細。
 *  ホバー中は内訳だけを下見として出し、クリックで固定すると類似20件も出る。
 *  固定したまま指標セットを切り替えれば、同じ街の別の顔が並ぶ。
 */
export function DetailPanel({ nodes, data, setMeta, selectedId, hoveredId, k, onSelect }: Props) {
  const index = hoveredId ?? selectedId
  const pinned = selectedId != null && hoveredId == null

  if (index == null) {
    return (
      <aside className="flex h-full w-[312px] shrink-0 flex-col justify-center border-l border-hairline px-6">
        <p className="text-sm font-medium text-ink-2">市区町村を選ぶ</p>
        <p className="mt-2 text-xs leading-relaxed text-ink-3">
          点にカーソルを合わせると、その街の内訳が出ます。
          クリックで固定すると、統計的に似ている20件が並びます。
        </p>
        <p className="mt-3 text-xs leading-relaxed text-ink-3">
          固定したまま上のタブを切り替えると、同じ街が別の側面ではどこへ動くかを追えます。
        </p>
      </aside>
    )
  }

  const outside = data.neighbors[index]
    .slice(0, k)
    .filter((j) => nodes.pref[j] !== nodes.pref[index]).length

  return (
    <aside className="flex h-full w-[312px] shrink-0 flex-col overflow-y-auto border-l border-hairline">
      <header className="sticky top-0 z-10 border-b border-hairline bg-surface px-5 pb-3 pt-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] text-ink-3">{nodes.pref[index]}</p>
            <h2 className="truncate text-lg font-bold leading-tight">{nodes.name[index]}</h2>
          </div>
          <span
            className="mt-1 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold"
            style={{
              color: pinned ? EDGE.same : INK.muted,
              background: pinned ? '#e8f0fc' : 'transparent',
            }}
          >
            {pinned ? '固定中' : 'カーソル中'}
          </span>
        </div>
        <dl className="mt-2 flex gap-4">
          <div>
            <dt className="text-[10px] text-ink-3">総人口</dt>
            <dd className="tnum text-xs font-semibold">
              {nodes.population[index].toLocaleString('ja-JP')}人
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-ink-3">総面積</dt>
            <dd className="tnum text-xs font-semibold">
              {nodes.area[index].toLocaleString('ja-JP')}km²
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-ink-3">似た{k}件の県外</dt>
            <dd className="tnum text-xs font-semibold" style={{ color: EDGE.outside }}>
              {outside}件
            </dd>
          </div>
        </dl>
      </header>

      <div className="space-y-5 px-5 py-4">
        <BreakdownChart meta={setMeta} data={data} index={index} title={`${data.name}の内訳`} />
        {selectedId != null && (
          <SimilarList nodes={nodes} data={data} index={selectedId} onSelect={onSelect} />
        )}
      </div>
    </aside>
  )
}
