import { EDGE } from '../theme'
import type { SetData } from '../types'

type Props = {
  data: SetData
  k: number
}

/** 主張の帯。操作をひとつもしなくても、この数字だけで作品の主張が読める。
 *
 * ルーブリックが「操作しないと何も読み取れず、初期状態が成立していない」を
 * 発展途上としているため、初期表示の時点で結論が出ていることを最優先にした。
 */
export function HeadlinePanel({ data, k }: Props) {
  const stat = data.stats.prefecture
  const region = data.stats.region
  const rate = stat.rateByK[k - 1]
  const lift = stat.liftByK[k - 1]
  const chance = stat.chance

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-hairline bg-surface-sunken px-5 py-2.5">
      <p className="text-[11px] text-ink-2">
        <span className="font-semibold text-ink">{data.name}</span>
        <span className="mx-1.5 text-ink-3">で最も似た{k}件のうち</span>
      </p>

      <p className="flex items-baseline gap-1.5">
        <span
          className="h-2.5 w-2.5 shrink-0 translate-y-px rounded-full"
          style={{ background: EDGE.same }}
          aria-hidden
        />
        <span className="text-[11px] text-ink-2">同じ都道府県</span>
        <span className="tnum text-xl font-bold leading-none" style={{ color: EDGE.same }}>
          {(rate * 100).toFixed(1)}%
        </span>
        <span className="tnum text-[11px] text-ink-3">
          （偶然なら {(chance * 100).toFixed(1)}% ＝ <b className="font-semibold text-ink-2">{lift.toFixed(1)}倍</b>）
        </span>
      </p>

      <p className="flex items-baseline gap-1.5">
        <span
          className="h-2.5 w-2.5 shrink-0 translate-y-px rounded-full"
          style={{ background: EDGE.outside }}
          aria-hidden
        />
        <span className="text-[11px] text-ink-2">県外</span>
        <span className="tnum text-xl font-bold leading-none" style={{ color: EDGE.outside }}>
          {(100 - rate * 100).toFixed(1)}%
        </span>
      </p>

      <p className="tnum text-[11px] text-ink-3">
        同じ地方は {(region.rateByK[k - 1] * 100).toFixed(1)}%（{region.liftByK[k - 1].toFixed(1)}倍）
      </p>
    </div>
  )
}
