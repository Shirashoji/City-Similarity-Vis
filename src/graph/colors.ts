/** ノードの塗り分け。
 *
 * 47都道府県を47色にはしない。カテゴリ色は8色でも散布図の全ペア検証に
 * 落ちるため（緑↔橙 ΔE 3.2）、47色では原理的に区別できない。
 * 都道府県モードでは「地方＝色相・県＝明度」の合成にとどめ、
 * 個々の県を読み取るのはフォーカス（1県だけ着色）と凡例・ツールチップに任せる。
 */

import { INK, REGION_COLOR, prefectureColor, sequentialNeutral, sequentialOrange } from '../theme'
import type { ColorMode, Nodes, SetData } from '../types'

export type ColorContext = {
  nodes: Nodes
  data: SetData
  mode: ColorMode
  focusPref: string | null
  /** 県 → その県が属する地方の中で何番目か */
  prefRank: Map<string, { index: number; size: number }>
  /** 県 → その県の lift（県内で固まる度合い） */
  liftOf: Map<string, number>
  maxLift: number
  maxPopulation: number
  clusterCount: number
}

export function buildColorContext(
  nodes: Nodes, data: SetData, mode: ColorMode, focusPref: string | null,
  regions: string[],
): ColorContext {
  const byRegion = new Map<string, string[]>()
  for (const region of regions) byRegion.set(region, [])
  nodes.pref.forEach((pref, i) => {
    const list = byRegion.get(nodes.region[i])
    if (list && !list.includes(pref)) list.push(pref)
  })
  const prefRank = new Map<string, { index: number; size: number }>()
  for (const list of byRegion.values()) {
    list.sort()
    list.forEach((pref, index) => prefRank.set(pref, { index, size: list.length }))
  }

  const liftOf = new Map(data.stats.byPrefecture.map((r) => [r.pref, r.lift]))
  const maxLift = Math.max(...liftOf.values(), 1)

  return {
    nodes, data, mode, focusPref, prefRank, liftOf, maxLift,
    maxPopulation: Math.max(...nodes.population),
    clusterCount: Math.max(...data.cluster) + 1,
  }
}

export function fillOf(i: number, c: ColorContext): string {
  const pref = c.nodes.pref[i]
  // フォーカス中は対象県以外を灰に落とす。色数を増やさずに1県を読み取る手段。
  if (c.focusPref && pref !== c.focusPref) return INK.dimmed

  switch (c.mode) {
    case 'prefecture': {
      const rank = c.prefRank.get(pref)
      return prefectureColor(c.nodes.region[i], rank?.index ?? 0, rank?.size ?? 1)
    }
    case 'region':
      return REGION_COLOR[c.nodes.region[i]] ?? INK.muted
    case 'lift':
      return sequentialNeutral((c.liftOf.get(pref) ?? 0) / c.maxLift)
    case 'outside':
      return sequentialOrange(c.data.outsideRate[i])
    case 'population':
      return sequentialNeutral(Math.sqrt(c.nodes.population[i] / c.maxPopulation))
    case 'cluster': {
      const id = c.data.cluster[i]
      // -1 はどのクラスタにも属さない点。灰にして塊から外れていることを示す。
      if (id < 0) return INK.dimmed
      return sequentialNeutral(0.25 + 0.75 * ((id % 7) / 6))
    }
  }
}

/** 凡例に出す項目。モードによって中身が変わる。 */
export function legendOf(c: ColorContext): { label: string; color: string }[] {
  switch (c.mode) {
    case 'region':
    case 'prefecture':
      return Object.entries(REGION_COLOR).map(([label, color]) => ({ label, color }))
    case 'lift':
      return ramp('固まりにくい', '固まりやすい', sequentialNeutral)
    case 'outside':
      return ramp('県内に似る', '県外に似る', sequentialOrange)
    case 'population':
      return ramp('人口が少ない', '人口が多い', sequentialNeutral)
    case 'cluster':
      return [{ label: `${c.clusterCount}個の塊`, color: sequentialNeutral(0.7) },
              { label: 'どの塊にも属さない', color: INK.dimmed }]
  }
}

function ramp(low: string, high: string, scale: (t: number) => string) {
  return [
    { label: low, color: scale(0) },
    { label: '', color: scale(0.33) },
    { label: '', color: scale(0.66) },
    { label: high, color: scale(1) },
  ]
}
