import { EDGE, INK } from '../theme'
import type { Nodes, SetData } from '../types'

type Props = {
  nodes: Nodes
  data: SetData
  index: number
  onSelect: (i: number) => void
}

/** 選んだ自治体に最も似ている20件。
 *
 * 各行に「同県 / 県外」を出すのは、主張が全体の割合だけでなく
 * 一つの街のレベルでも成り立っていることを見せるため。
 */
export function SimilarList({ nodes, data, index, onSelect }: Props) {
  const neighbours = data.neighbors[index]
  const scores = data.similarity[index]
  const homePref = nodes.pref[index]
  const outside = neighbours.filter((j) => nodes.pref[j] !== homePref).length

  return (
    <section>
      <h3 className="mb-1 text-[11px] font-semibold tracking-wide text-ink-2">
        統計的に似ている20件
      </h3>
      <p className="mb-2 text-[11px] text-ink-3">
        うち県外が
        <span className="tnum mx-1 font-semibold" style={{ color: EDGE.outside }}>
          {outside}件
        </span>
        （{Math.round((outside / neighbours.length) * 100)}%）
      </p>
      <ol className="space-y-px">
        {neighbours.map((j, rank) => {
          const isSame = nodes.pref[j] === homePref
          return (
            <li key={nodes.code[j]}>
              <button
                type="button"
                onClick={() => onSelect(j)}
                className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-surface-sunken"
              >
                <span className="tnum w-4 shrink-0 text-[10px] text-ink-3">{rank + 1}</span>
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: isSame ? EDGE.same : EDGE.outside }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-xs">
                  <span className="text-ink-3">{nodes.pref[j]}</span>
                  <span className="ml-1 font-medium text-ink">{nodes.name[j]}</span>
                </span>
                <span
                  className="shrink-0 rounded px-1 text-[9px] font-semibold"
                  style={{
                    color: isSame ? EDGE.same : EDGE.outside,
                    background: isSame ? '#e8f0fc' : '#fdece4',
                  }}
                >
                  {isSame ? '同県' : '県外'}
                </span>
                <span className="tnum w-8 shrink-0 text-right text-[10px]" style={{ color: INK.secondary }}>
                  {scores[rank].toFixed(1)}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      <p className="mt-2 text-[10px] leading-relaxed text-ink-3">
        右端は似ている度（100が最も似ている）。全国から無作為に選んだ組み合わせの
        距離分布のどこに位置するかを百分位で表したもの。
      </p>
    </section>
  )
}
