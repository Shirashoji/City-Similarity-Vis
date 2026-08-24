/** エッジ（近傍関係）の Canvas 描画。
 *
 * ノードは1740個なので SVG で十分だが、エッジは k=20 で最大約35,000本になる。
 * SVG で35,000要素はさすがに重いので、ここだけ Canvas に逃がしている。
 *
 * 色はこの作品の主張そのもの:
 *   青 = 同じ都道府県の相手  /  橙 = 県外の相手
 * 画面上で青と橙の比を見れば「固まっているが、固まりきってはいない」が直接読める。
 */

import { EDGE, INK } from '../theme'
import type { Nodes, SetData } from '../types'
import type { Projection } from './scales'

export type EdgePaths = {
  same: Path2D
  cross: Path2D
  /** フォーカス中の県に関係しない線。ごく薄く敷いて文脈だけ残す */
  rest: Path2D
  sameCount: number
  crossCount: number
}

/** ズームのたびに線を組み直さなくて済むよう、ズーム倍率1のときの画面座標で
 *  Path2D を一度だけ作る。以降は ctx.setTransform で拡大縮小するだけ。 */
export function buildEdgePaths(
  data: SetData, nodes: Nodes, k: number, projection: Projection,
  focusPref: string | null = null,
): EdgePaths {
  const same = new Path2D()
  const cross = new Path2D()
  const rest = new Path2D()
  let sameCount = 0
  let crossCount = 0

  const px = data.xy.map((p) => projection.x(p[0]))
  const py = data.xy.map((p) => projection.y(p[1]))

  for (let i = 0; i < data.neighbors.length; i += 1) {
    const row = data.neighbors[i]
    for (let n = 0; n < k && n < row.length; n += 1) {
      const j = row[n]
      // k近傍は非対称なので、相手からも自分が近傍に入っている場合は
      // 片方向だけ描く。同じ線を二度塗ると濃さが揃わなくなる。
      if (j < i && data.neighbors[j].indexOf(i) < k) continue

      // 1県にフォーカスしているときは、その県に触れていない線を別扱いにする。
      // 点だけ灰にしても線が残っていては「この県が固まっているか」を確かめられない。
      const involved = !focusPref
        || nodes.pref[i] === focusPref || nodes.pref[j] === focusPref
      if (!involved) {
        rest.moveTo(px[i], py[i])
        rest.lineTo(px[j], py[j])
        continue
      }

      const path = nodes.pref[i] === nodes.pref[j] ? same : cross
      path.moveTo(px[i], py[i])
      path.lineTo(px[j], py[j])
      if (path === same) sameCount += 1
      else crossCount += 1
    }
  }
  return { same, cross, rest, sameCount, crossCount }
}

export function drawEdges(
  ctx: CanvasRenderingContext2D,
  paths: EdgePaths,
  width: number, height: number,
  transform: { k: number; x: number; y: number },
  dpr: number,
  /** 1件を選んでいるときは背景の線を退かせる。そうしないと
   *  その街から伸びる線が3万本の中に埋もれて読めない。 */
  recede = false,
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.setTransform(dpr * transform.k, 0, 0, dpr * transform.k,
                   dpr * transform.x, dpr * transform.y)
  ctx.lineCap = 'round'

  // 県外エッジを先に敷き、同県エッジを上に重ねる。塊の内側の構造が見えるように。
  // 線はこの作品の主張そのものなので、点に埋もれない濃さを確保する。
  // ただし k=20 では3万本超が重なるため、本数に応じて濃度を落として潰れを防ぐ。
  const density = Math.min(1, 9000 / Math.max(paths.sameCount + paths.crossCount, 1))
  const level = recede ? 0.28 : 1

  ctx.strokeStyle = INK.dimmed
  ctx.globalAlpha = 0.28 * level
  ctx.lineWidth = 0.7 / transform.k
  ctx.stroke(paths.rest)

  ctx.strokeStyle = EDGE.outside
  ctx.globalAlpha = (0.20 + 0.32 * density) * level
  ctx.lineWidth = 1.0 / transform.k
  ctx.stroke(paths.cross)

  ctx.strokeStyle = EDGE.same
  ctx.globalAlpha = (0.38 + 0.44 * density) * level
  ctx.lineWidth = 1.25 / transform.k
  ctx.stroke(paths.same)

  ctx.globalAlpha = 1
}

/** 選択した自治体から伸びる線だけを濃く描く。 */
export function drawFocusEdges(
  ctx: CanvasRenderingContext2D,
  data: SetData, nodes: Nodes, index: number, k: number,
  projection: Projection,
  transform: { k: number; x: number; y: number },
  dpr: number,
): void {
  ctx.setTransform(dpr * transform.k, 0, 0, dpr * transform.k,
                   dpr * transform.x, dpr * transform.y)
  const x0 = projection.x(data.xy[index][0])
  const y0 = projection.y(data.xy[index][1])

  for (const group of ['cross', 'same'] as const) {
    const path = new Path2D()
    let drawn = 0
    data.neighbors[index].slice(0, k).forEach((j) => {
      const isSame = nodes.pref[index] === nodes.pref[j]
      if ((group === 'same') !== isSame) return
      path.moveTo(x0, y0)
      path.lineTo(projection.x(data.xy[j][0]), projection.y(data.xy[j][1]))
      drawn += 1
    })
    if (!drawn) continue
    ctx.strokeStyle = group === 'same' ? EDGE.same : EDGE.outside
    ctx.globalAlpha = 1
    ctx.lineWidth = 2.2 / transform.k
    ctx.stroke(path)
  }
  ctx.globalAlpha = 1
}
