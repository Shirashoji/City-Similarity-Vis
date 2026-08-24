import { useSyncExternalStore } from 'react'

import { getState, subscribe, type State } from './store'

/** セレクタが返す値が変わったコンポーネントだけを再レンダリングする。
 *  セレクタはプリミティブか安定した参照を返すこと（毎回新しい配列を作らない）。 */
export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(getState()),
    () => selector(getState()),
  )
}
