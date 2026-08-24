/** 配色。dataviz の検証スクリプト（六つの検査）を通した値だけを使う。
 *
 * 中心にあるのはエッジの2色。「同県 = 青 / 県外 = 橙」は全ペア検証を通っており
 * （CVD ΔE 24.7、通常視 ΔE 33.6、いずれもコントラスト3:1以上）、
 * かつこの作品の主張そのものを画面上で数えられる形にしている。
 *
 * ノードは47都道府県を47色で塗り分けない。カテゴリ色は8色でも散布図の
 * 全ペア検証に落ちるため（緑↔橙 ΔE 3.2）、47色は原理的に破綻する。
 * 代わりに連続量（lift・県外率・人口）と、1県だけを際立たせるフォーカスを主にする。
 */

import { interpolateOranges, interpolatePurples } from 'd3-scale-chromatic'

export const SURFACE = '#fcfcfb'

/** 検証済みカテゴリ配色の先頭3スロット（全ペア検証を通る上限） */
export const SERIES = {
  blue: '#2a78d6',
  orange: '#eb6834',
  aqua: '#1baf7a',
} as const

/** エッジ2色。この作品の主張を直接エンコードする。 */
export const EDGE = {
  same: SERIES.blue,
  outside: SERIES.orange,
} as const

export const INK = {
  primary: '#0b0b0b',
  secondary: '#52514e',
  muted: '#8a8880',
  hairline: '#e5e3dd',
  /** 注目していないノードの色。彩度を持たせず前に出ないようにする */
  dimmed: '#c9c7c0',
} as const

/** 8地方区分。検証済み配色の並び順をそのまま使う（順序自体がCVD対策）。
 *  散布図の全ペア検証は通らないため、凡例・ツールチップ・フォーカスを併用する。 */
export const REGION_COLOR: Record<string, string> = {
  北海道: '#2a78d6',
  東北: '#eb6834',
  関東: '#1baf7a',
  中部: '#eda100',
  近畿: '#e87ba4',
  中国: '#008300',
  四国: '#4a3aa7',
  '九州・沖縄': '#e34948',
}

/** 連続量の配色。単一色相の明→暗。0付近が薄く、面のように後退する。
 *
 * 青と橙は線が「同県／県外」の意味で使い切っているので、点の連続量には紫を充てる。
 * 同じ色に二つの意味を持たせると、線と点のどちらの話をしているのか読めなくなる。
 * 例外は県外率で、ここは線の橙と意味が一致するので敢えて同じ色相を使う。 */
export const sequentialNeutral = (t: number) => interpolatePurples(0.18 + 0.70 * clamp01(t))
export const sequentialOrange = (t: number) => interpolateOranges(0.15 + 0.72 * clamp01(t))

export function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : Number.isFinite(t) ? t : 0
}

/** 地方の色相を保ったまま、県ごとに明度をずらす合成エンコード。
 *  47色を区別させることは狙わず「同じ県は同じ色」であることだけを担保する。 */
export function prefectureColor(region: string, indexInRegion: number,
                                sizeOfRegion: number): string {
  const base = REGION_COLOR[region] ?? INK.muted
  const span = sizeOfRegion > 1 ? indexInRegion / (sizeOfRegion - 1) : 0.5
  return mixWithWhite(base, 0.45 * (span - 0.5))
}

/** 正なら白へ、負なら黒へ寄せる。 */
function mixWithWhite(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16)
  const target = amount >= 0 ? 255 : 0
  const w = Math.abs(amount)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map((c) => Math.round(c * (1 - w) + target * w))
  return `rgb(${ch[0]}, ${ch[1]}, ${ch[2]})`
}
