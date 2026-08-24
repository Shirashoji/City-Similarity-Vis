/** データ空間（事前計算した座標）から視覚空間（画面のピクセル）への変換。
 *
 * 座標は前処理で [-1, 1] に正規化してあるが、domain はハードコードせず
 * 実際のデータの範囲から作る。座標を差し替えれば描画はそれに追随する。
 *
 * 縦横で別々に引き伸ばすと距離が歪み「近い＝似ている」という読みが壊れる。
 * そこで倍率は両軸で共通の1つだけを使い（等方）、その倍率を
 * 描画領域に収まる最大値として選ぶことで余白を残さないようにする。
 */

import { extent } from 'd3-array'
import { scaleLinear, type ScaleLinear } from 'd3-scale'

export type Projection = {
  x: ScaleLinear<number, number>
  y: ScaleLinear<number, number>
  /** データ空間の長さ1がピクセル何個ぶんか。半径の換算に使う */
  unit: number
}

const PADDING = 30

export function project(xy: [number, number][], width: number, height: number): Projection {
  const [x0 = -1, x1 = 1] = extent(xy, (d) => d[0]) as [number, number]
  const [y0 = -1, y1 = 1] = extent(xy, (d) => d[1]) as [number, number]

  const spanX = x1 - x0 || 1
  const spanY = y1 - y0 || 1
  const usableWidth = Math.max(width - PADDING * 2, 1)
  const usableHeight = Math.max(height - PADDING * 2, 1)

  // 両軸に同じ倍率をかけるので形は歪まない。倍率は収まる範囲で最大を取る。
  const unit = Math.min(usableWidth / spanX, usableHeight / spanY)

  const halfW = (spanX * unit) / 2
  const halfH = (spanY * unit) / 2
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2

  return {
    x: scaleLinear()
      .domain([cx - spanX / 2, cx + spanX / 2])
      .range([width / 2 - halfW, width / 2 + halfW]),
    // SVG の y は下向きなので range を反転する
    y: scaleLinear()
      .domain([cy - spanY / 2, cy + spanY / 2])
      .range([height / 2 + halfH, height / 2 - halfH]),
    unit,
  }
}
