/** アプリ全体の状態。React の外に置いてある。
 *
 * 理由は性能。ホバーは mousemove ごとに変わるので、それを普通の useState に
 * 入れると 1740 ノードを含むツリー全体が毎回再レンダリングされる。
 * 外部ストアにして useSyncExternalStore でセレクタ購読させれば、
 * ホバーで再描画されるのは詳細パネルだけになる。
 */

import type { EdgeColorMode } from '../graph/edgeStyle'
import type { LayoutMode } from '../graph/layouts'
import type { ColorMode } from '../types'

export type State = {
  setId: string
  /** クリックで固定した自治体。指標セットを切り替えても保持する */
  selectedId: number | null
  /** マウスが乗っているだけの自治体 */
  hoveredId: number | null
  /** 各ノードから何本の近傍エッジを描くか */
  k: number
  colorMode: ColorMode
  /** 1県だけを際立たせるフォーカス。47色を区別させる代わりの手段 */
  focusPref: string | null
  query: string
  showEdges: boolean
  /** 配置の決め方。事前計算 / 実時間の力学 / 県ごとの塊 */
  layoutMode: LayoutMode
  edgeColorMode: EdgeColorMode
  /** 線を県の重心へ束ねるか */
  bundleEdges: boolean
  /** 束ねる強さ。0 で直線、1 で完全に重心を経由する */
  bundleStrength: number
  /** 表示する地方。空なら絞り込まない */
  filterRegions: string[]
  /** 表示する都道府県。空なら絞り込まない */
  filterPrefs: string[]
}

const initial: State = {
  setId: 'overall',
  selectedId: null,
  hoveredId: null,
  k: 5,
  colorMode: 'prefecture',
  focusPref: null,
  query: '',
  showEdges: true,
  layoutMode: 'similarity',
  // 既定はグレー。線の色に意味を持たせるかどうかは読み手に選ばせる。
  edgeColorMode: 'neutral',
  bundleEdges: false,
  bundleStrength: 0.7,
  filterRegions: [],
  filterPrefs: [],
}

let state: State = initial
const listeners = new Set<() => void>()

export function getState(): State {
  return state
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setState(patch: Partial<State>): void {
  let changed = false
  for (const key of Object.keys(patch) as (keyof State)[]) {
    if (state[key] !== patch[key]) {
      changed = true
      break
    }
  }
  if (!changed) return
  state = { ...state, ...patch }
  for (const listener of listeners) listener()
}

/** ホバーは頻度が高いので rAF で間引く。1フレームに1回しか通知しない。 */
let pendingHover: number | null = null
let hoverScheduled = false

export function setHovered(id: number | null): void {
  pendingHover = id
  if (hoverScheduled) return
  hoverScheduled = true
  requestAnimationFrame(() => {
    hoverScheduled = false
    setState({ hoveredId: pendingHover })
  })
}

/** 同じ自治体をもう一度押したら選択解除。 */
export function toggleSelected(id: number): void {
  setState({ selectedId: state.selectedId === id ? null : id })
}
