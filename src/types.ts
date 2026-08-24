/** public/data/*.json の形。preprocess/build.py の出力と一対一で対応する。 */

export type Meta = {
  source: {
    dataset: string
    provider: string
    url: string
    retrieved: string
    shape: string
  }
  nodeCount: number
  excluded: { code: string; pref: string; name: string; reason: string }[]
  prefectures: string[]
  regions: string[]
  neighborK: number
  sets: SetMeta[]
}

export type SetMeta = {
  id: string
  name: string
  summary: string
  note: string
  blocks: string[]
  features: { label: string; unit: string }[]
  /** #/about の一覧表に出す要約（k=5 時点） */
  headline: {
    dimensions: number
    sameRate: number
    chance: number
    lift: number
    regionRate: number
    regionLift: number
  }
}

export type Nodes = {
  count: number
  code: string[]
  pref: string[]
  name: string[]
  region: string[]
  population: number[]
  area: number[]
}

/** グループ（都道府県 or 地方）ごとの近傍集中度。主張の定量的な裏づけ。 */
export type GroupStats = {
  /** 無作為な1件が同じグループになる確率 */
  chance: number
  /** k=1..20 それぞれの同グループ率 */
  rateByK: number[]
  /** rateByK / chance。偶然の何倍か */
  liftByK: number[]
}

export type PrefectureStat = {
  pref: string
  count: number
  rate: number
  chance: number
  /** 県の規模を補正した固まりやすさ。都道府県どうしの比較にはこちらを使う */
  lift: number
}

export type SetData = {
  id: string
  name: string
  xy: [number, number][]
  radius: number[]
  cluster: number[]
  neighbors: number[][]
  similarity: number[][]
  features: number[][]
  featureMedian: number[]
  /** 最も似た5件のうち県外が占める割合 */
  outsideRate: number[]
  stats: {
    k: number
    prefecture: GroupStats
    region: GroupStats
    byPrefecture: PrefectureStat[]
  }
}

export type ColorMode =
  | 'prefecture'   // 都道府県（地方=色相 × 県=明度）
  | 'region'       // 8地方区分
  | 'lift'         // その県の固まりやすさ
  | 'outside'      // その自治体の県外率
  | 'population'   // 人口規模
  | 'cluster'      // HDBSCAN クラスタ
