import { setState } from '../store/store'
import type { SetMeta } from '../types'

type Props = {
  sets: SetMeta[]
  activeId: string
  loadingId: string | null
}

export function SetTabs({ sets, activeId, loadingId }: Props) {
  return (
    <nav aria-label="指標セット" className="flex flex-wrap gap-1">
      {sets.map((set) => {
        const active = set.id === activeId
        return (
          <button
            key={set.id}
            type="button"
            title={set.summary}
            aria-current={active ? 'true' : undefined}
            onClick={() => setState({ setId: set.id })}
            className={[
              'rounded-full px-2.5 py-1 text-xs transition-colors',
              active
                ? 'bg-ink text-surface font-semibold'
                : 'border border-hairline text-ink-2 hover:bg-surface-sunken',
            ].join(' ')}
          >
            {set.name}
            {loadingId === set.id && <span className="ml-1 opacity-60">…</span>}
          </button>
        )
      })}
    </nav>
  )
}
