import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { loadCore } from '../data/loader'
import { EDGE, INK } from '../theme'
import type { Meta } from '../types'

export function AboutPage() {
  const [meta, setMeta] = useState<Meta | null>(null)
  useEffect(() => { loadCore().then(({ meta }) => setMeta(meta)) }, [])

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-10">
        <Link to="/" className="text-xs text-ink-2 underline underline-offset-2 hover:text-ink">
          ← 可視化に戻る
        </Link>
        <h1 className="mt-4 text-2xl font-bold leading-snug tracking-tight">
          類似市区町村サーチャー
        </h1>
        <p className="mt-2 text-base leading-relaxed text-ink-2">
          市区町村は都道府県ごとに固まる。ただし、最も似た5市区町村のうち7割は県外にある。
        </p>
        <p className="mt-4 text-sm leading-relaxed text-ink-2">
          これは仮説ではなく測定結果です。全国1740市区町村を、人口・世帯・産業・教育・医療・財政など
          9つの側面から数値ベクトルにし、互いの距離を全ペア計算した上で得られた数字を、
          そのまま作品のタイトルにしています。
        </p>
      </header>

      <Section n="1" title="問い／デザイン">
        <H>何を問うたか</H>
        <P>
          「隣の街とは似ているものだ」という感覚は、どこまで本当なのか。
          地理的な近さと統計的な近さは、どれくらい一致していて、どれくらいずれているのか。
          この問いに答えるには、街を地図の上ではなく<Em>統計の上に並べ直す</Em>必要があります。
          この作品が地図を使わないのは、地図を描いた時点で答えが地理に引きずられてしまうからです。
        </P>

        <H>なぜこのデータで答えられるか</H>
        <P>
          SSDSE-A-2026 は全国の全市区町村について、同じ定義・同じ年次体系の125項目を揃えています。
          「全市区町村が同じ物差しで測られている」ことが、
          任意の2つの街の距離を計算できる前提そのものです。
          市区町村単位で全国を網羅する公的データセットは他になく、
          この問いはこのデータでしか成立しません。
        </P>

        <H>データの出所</H>
        {meta && (
          <dl className="my-3 grid grid-cols-[6rem_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-ink-3">データセット</dt>
            <dd>{meta.source.dataset}</dd>
            <dt className="text-ink-3">提供者</dt>
            <dd>{meta.source.provider}</dd>
            <dt className="text-ink-3">URL</dt>
            <dd>
              <a href={meta.source.url} target="_blank" rel="noreferrer"
                 className="underline underline-offset-2">{meta.source.url}</a>
            </dd>
            <dt className="text-ink-3">取得日</dt>
            <dd className="tnum">{meta.source.retrieved}</dd>
            <dt className="text-ink-3">規模</dt>
            <dd>{meta.source.shape}</dd>
          </dl>
        )}

        <H>欠損値と外れ値をどう扱ったか</H>
        <P>
          まず確かめたのは、そもそも欠損があるかどうかです。
          1741行×125列を全て走査した結果、<Em>非数値セルは0件</Em>でした。
          したがって欠損補完は行っていません。「欠損がなかった」ことも判断の一部として記録します。
        </P>
        <P>
          一方で、値としては存在するのに指標が定義できない行が1つありました。
          <Em>福島県双葉町</Em>は2020年国勢調査時点で総人口・世帯数・就業者数がいずれも0です。
          帰還困難区域だったためで、これは記録の欠落ではなく事実です。
          ただし人口を分母にする指標が全て定義できないため、
          <Em>全ての指標セットから一律に除外し、対象を1740市区町村としました。</Em>
          セットごとに除外を出し入れするとノード集合が変わり、
          「同じ街を選んだまま指標を切り替える」という操作が壊れるためです。
        </P>
        <P>
          分母の取り方にも判断が要りました。年齢構成の分母に総人口を使うと、
          <Em>年齢不詳</Em>の分だけ構成比の合計が1に届きません。これは545自治体で1%を超え、
          名古屋市では102,190人にのぼります。そこで分母を年齢3区分の男女合計に変えて構成比を閉じました。
          産業3分類も同様で、第1〜3次の合計は就業者数と一致しません（分類不能の産業が最大3%）。
          ここでも3区分の合計を分母にしています。
        </P>
        <P>
          外れ値は<Em>除去せず、影響を抑える</Em>方針を採りました。
          人口169人の青ヶ島村も378万人の横浜市も、日本の市区町村として実在する以上、
          消してよい点ではありません。代わりに上下0.5パーセンタイルで値を切り詰め（winsorize）、
          標準化には平均・標準偏差ではなく<Em>中央値とIQR</Em>を使っています。
          少数の極端な街が距離全体を支配するのを防ぎつつ、その街自体は残す扱いです。
          医師数や小売店数のように分布が右へ大きく歪む密度指標は、先に log1p で圧縮しています。
        </P>
      </Section>

      <Section n="2" title="選択／記号的枠組み">
        <H>データの型</H>
        <P>
          扱っている量は3種類です。<Em>量的</Em>な比率・密度（構成比、人口あたりの施設数）、
          <Em>質的</Em>な所属（都道府県・地方区分）、そして
          位置情報を持たない<Em>抽象空間の座標</Em>。
          3つ目は元データにはなく、前処理で作り出した派生量です。
        </P>

        <H>なぜネットワーク図なのか — 代替案の検討</H>
        <Table
          head={['検討した形式', '却下した理由']}
          rows={[
            ['コロプレスマップ', '地理的な位置を画面に描いた時点で「統計的な隣人」という主張が見えなくなる。答えたい問いと形式が正面から衝突する'],
            ['散布図行列', '71次元では組み合わせが2485通りになり、一覧として成立しない'],
            ['デンドログラム', '1740枚の葉を持つ樹形図は、どの縮尺でも個々の街を判読できない'],
            ['平行座標プロット', '1740本の線が重なり、個別の街も全体の塊も読めなくなる'],
            ['ネットワーク図（採用）', '「似ている」という関係そのものを線として描ける唯一の形式。塊（都道府県のまとまり）と橋渡し（県境を越える線）を同時に見せられる'],
          ]}
        />

        <H>視覚変数の割り当て</H>
        <Table
          head={['視覚変数', '割り当てたデータ', '理由']}
          rows={[
            ['位置', '統計的な類似度（UMAPによる2次元埋め込み）', '位置は最も精度よく読み取れる視覚変数なので、主張の中心である「似ている度合い」に充てる'],
            ['線の色', '同県か県外か（2値）', '主張そのもの。青と橙の比が画面上で直接数えられる'],
            ['点の大きさ', '総人口の平方根', '面積が人口に比例して見えるようにする。大きさは順序の読み取りに向くが精度は低いので、主張に直接関わらない量を充てた'],
            ['点の色', '切り替え可能（都道府県／lift／県外率など）', '探索の軸。既定は都道府県'],
          ]}
        />

        <H>距離をどう定義したか</H>
        <P>
          各セットで生カウントを比率・密度に直し、winsorize と中央値・IQR による標準化を経て、
          ユークリッド距離を取っています。構成比データにはアイチソン距離（CLR変換）が理論的には
          適切ですが、<Em>ゼロを含む列が多い</Em>ため採用しませんでした。
          義務教育学校数は1577自治体が0、漁業・鉱業の事業所も1000超が0で、
          対数を取る変換はここで破綻します。ゼロ自体が「その産業がない」という情報なので、
          列を落とさず残す方を選びました。
        </P>
        <P>
          全体統合セットだけは追加の処理をしています。9ブロックを単純に連結すると、
          18次元ある産業別事業所構成が距離を支配してしまうため、
          各ブロックを標準化したうえで <Em>√次元数</Em> で割り、寄与を揃えてから連結しています。
        </P>
      </Section>

      <Section n="3" title="可読性／知覚的枠組み">
        <H>47都道府県を47色で塗り分けなかった理由</H>
        <P>
          都道府県ごとの塊を見せたい作品なので、県を色にしたくなります。しかし
          カテゴリ配色は<Em>8色でも散布図では判別に失敗します</Em>。
          実際に検証したところ、8地方区分の配色は全ペア比較で
          緑↔橙が色覚多様性下で ΔE 3.2（目標は8以上）、
          通常視でも赤↔橙が ΔE 7.1（下限15）と、どちらも下回りました。
          47色は原理的に読めません。
        </P>
        <P>そこで色は次のように分担させています。</P>
        <Ul items={[
          '線を「同県＝青／県外＝橙」の2色だけにした。この組は全ペア検証を通り（色覚多様性下 ΔE 24.7、通常視 ΔE 33.6、コントラストも3:1以上）、しかも主張そのものを表している',
          '点の既定色は「地方＝色相・県＝明度」の合成にとどめ、47色の判別は求めない。同じ県が同じ色であることだけを担保する',
          '個別の県を読むための手段は色ではなくフォーカス機能にした。1県を選ぶとその県だけが色を保ち、他は灰に落ちる',
          '「県内で固まる度合い」「県外率」「人口規模」は連続量なので、単一色相の明→暗の階調にした',
        ]} />

        <H>lift を使う理由</H>
        <P>
          都道府県どうしを比べるとき、生の同県率は使えません。
          北海道は179市区町村あるので、無作為に選んでも同県が出やすいからです。
          そこで<Em>その県の規模から期待される確率で割った値（lift）</Em>を表示しています。
          生の率では北海道が上位に来ますが、lift で見ると最も固まるのは
          <Em>沖縄県（25.0倍）</Em>で、北海道は補正により順位を下げます。
        </P>

        <H>そのほか読み取りやすさのために調整したこと</H>
        <Ul items={[
          '線は県外（橙）を先に敷き、同県（青）を上に重ねている。塊の内側の構造が埋もれないようにするため',
          '拡大しても線の太さと文字の大きさを一定に保ち、縮尺によらず同じ濃さで読めるようにした',
          'ラベルは人口上位14件と、いま注目している街とその近傍にのみ出す。全件に出すと文字が重なって何も読めなくなる',
          '数値は全て等幅数字（tabular numerals）で表示し、桁を目で比較できるようにした',
          '配置は縦横を等方に写している。軸ごとに引き伸ばすと距離が歪み「近い＝似ている」という読みが壊れる',
        ]} />
      </Section>

      <Section n="4" title="構成／慣習的枠組み">
        <H>探索型に寄せた理由と、初期状態の設計</H>
        <P>
          この作品は探索型です。「どの街がどの街に似ているか」は1740×1740通りあり、
          作者が選んだ数例を見せるだけでは主張の一般性が伝わらないからです。
        </P>
        <P>
          ただし探索型の弱点は、<Em>操作しないと何も読み取れない</Em>ことです。
          そこで画面下に主張の帯を常設し、起動した瞬間に
          「同県 28.6%／県外 71.4%／偶然の9.3倍」という結論が数字として出るようにしました。
          同時に、青い線が塊の内側に集まり橙の線が画面を横断する様子が見えます。
          <Em>操作ゼロの状態で、主張は結論と証拠の両方が揃っています。</Em>
        </P>

        <H>インタラクションの必然性</H>
        <Table
          head={['操作', 'それがないと何が言えなくなるか']}
          rows={[
            ['指標セットの切り替え', '「何を基準にするかで固まり方が変わる」ことが示せない。学校種別（2.4倍）と全体統合（9.3倍）の差はこの操作でしか見えない'],
            ['街を固定したままの切り替え', '一つの街が側面ごとに違う場所へ動くことが示せない。位置の補間アニメーションは、その移動を目で追わせるためにある'],
            ['1県フォーカス', '47色では読めない「特定の県が固まっているか」を確かめる唯一の手段'],
            ['k の変更', '主張が k の選び方に依存していないことを読者自身が確認できる。k=1でも k=20でも傾向は変わらない'],
            ['類似上位20件', '全体の割合だけでなく、一つの街のレベルでも県外が多数派であることを示す'],
          ]}
        />

        <H>複数の表示の役割分担</H>
        <Ul items={[
          'ネットワーク図 — 全体の構造。塊があること、塊を越える線があることを一目で示す',
          '主張の帯 — 結論の数値。図から目測できないものを言葉と数字で確定させる',
          '内訳チャート — なぜその街がそこにいるのか。全国中央値との差で街の性格を示す',
          '類似上位20件 — 図では読めない個別の名前と順位。県外バッジが主張を行単位で反復する',
        ]} />
      </Section>

      <Section n="5" title="実装／コーディング">
        <H>配置を事前計算した理由</H>
        <P>
          レイアウトはブラウザではなく Python 側で計算し、JSON として配信しています。
          事前計算にしたことで実行時の物理シミュレーションが不要になり、
          残るのは描画コストだけになりました。
          また同じ入力から必ず同じ配置が出るため、
          「見どころ」として挙げた例が読者の画面でも同じ位置に現れます。
        </P>

        <H>SVG と Canvas の使い分け</H>
        <P>
          ノード1740個は<Em>SVG</Em>で描き、D3 の <Code>.join()</Code> がその
          <Code>&lt;g&gt;</Code> の中身を所有しています。データを差し替えれば
          enter / update / exit が走り描画が入れ替わります。
          この規模なら SVG で軽く、当たり判定もブラウザ標準のポインタイベントで済みます。
        </P>
        <P>
          一方エッジは k=20 のとき<Em>約35,000本</Em>になります。
          SVGで35,000要素はさすがに重いので、ここだけ <Em>Canvas</Em> に逃がし、
          単一の Path2D にまとめて一度で描いています。
          ズーム中は線を組み直さず、<Code>setTransform</Code> で拡大縮小するだけにしてあります。
        </P>
        <P>
          より大規模なグラフ用のライブラリ（sigma.js、deck.gl など）は採用していません。
          それらが必要になるのは10万ノード級からで、
          1740ノードで持ち出すのは構成の複雑さに見合いません。
        </P>

        <H>座標をハードコードしていないこと</H>
        <P>
          事前計算した座標も、画面に出すときは
          <Code>d3.scaleLinear().domain(d3.extent(...))</Code> を通しています。
          domain は実際のデータの範囲から作られるので、座標を差し替えれば描画もそれに追随します。
          内訳チャートの軸は <Code>d3.axisBottom</Code> が生成しており、
          目盛りの刻みと書式は D3 に任せています。
        </P>

        <H>使った道具</H>
        <Ul items={[
          '前処理 — Python 3.12 / numpy・scikit-learn・umap-learn。UMAP は n_neighbors=15, min_dist=0.15, random_state=42',
          '近傍探索 — 1740²＝約300万ペアを総当たり。この規模では近似最近傍を使う理由がない',
          '塊の検出 — HDBSCAN（min_cluster_size=20）を2次元埋め込みに適用',
          'アプリ — Vite / React 19 / TypeScript / Tailwind CSS v4 / D3（scale・zoom・axis・ease・scale-chromatic）',
          '状態管理 — React 外の小さなストアと useSyncExternalStore。ホバーのたびに1740ノードを再レンダリングしないため',
        ]} />
      </Section>

      {meta && (
        <Section n="表" title="指標セットごとの測定値">
          <P>
            k=5（最も似ている5件）で見たときの、同じ都道府県に入る割合。
            <Em>lift</Em> は偶然の何倍かを表します。
          </P>
          <div className="my-4 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-ink text-left">
                  <Th>指標セット</Th>
                  <Th align="right">次元</Th>
                  <Th align="right">同県率</Th>
                  <Th align="right">偶然</Th>
                  <Th align="right">lift</Th>
                  <Th align="right">同地方率</Th>
                </tr>
              </thead>
              <tbody>
                {meta.sets.map((set) => (
                  <tr key={set.id} className="border-b border-hairline">
                    <Td>{set.name}</Td>
                    <Td align="right" muted>{set.headline?.dimensions}</Td>
                    <Td align="right">
                      <b style={{ color: EDGE.same }}>
                        {((set.headline?.sameRate ?? 0) * 100).toFixed(1)}%
                      </b>
                    </Td>
                    <Td align="right" muted>
                      {((set.headline?.chance ?? 0) * 100).toFixed(1)}%
                    </Td>
                    <Td align="right">{(set.headline?.lift ?? 0).toFixed(1)}倍</Td>
                    <Td align="right" muted>
                      {((set.headline?.regionRate ?? 0) * 100).toFixed(1)}%
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <P>
            最も県に依存しないのが<Em>学校種別構成（2.4倍）</Em>であることには理由があります。
            学校制度は全国一律なので、人口規模が近ければ県が違っても同じ構成になります。
            逆に世帯構成や産業別事業所構成で県の効果が強く出るのは、
            県内の経済圏と住宅慣習が働いているからだと考えられます。
          </P>
        </Section>
      )}

      <Section n="注" title="この作品が答えていないこと">
        <Ul items={[
          '「近い」は統計的な近さであって、地理的な距離ではない。緯度経度は使っておらず、地理的距離との相関は測っていない。県境の効果は都道府県・地方区分という区分レベルでのみ検証している',
          '相関であって因果ではない。同じ県の街が似ているのは、県の政策のためかもしれないし、地形や気候が先にあるからかもしれない。このデータからはどちらとも言えない',
          '年次が揃っていない。国勢調査系は2020年、経済センサスは2021年、学校基本調査は2024年で、同じ「今」を切り取ってはいない',
          'UMAPの2次元配置は近傍関係を保つよう作られており、離れた塊どうしの距離には限定的な意味しかない。近さは信頼できるが、遠さの大小は読み過ぎないこと',
        ]} />
      </Section>

      <footer className="mt-12 border-t border-hairline pt-4">
        <Link to="/" className="text-sm underline underline-offset-2">← 可視化に戻る</Link>
      </footer>
    </div>
  )
}

function Section({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section className="mb-12">
      <h2 className="mb-4 flex items-baseline gap-2 border-b border-ink pb-1.5">
        <span className="tnum text-xs font-semibold text-ink-3">{n}</span>
        <span className="text-lg font-bold tracking-tight">{title}</span>
      </h2>
      {children}
    </section>
  )
}

const H = ({ children }: { children: React.ReactNode }) => (
  <h3 className="mb-1.5 mt-5 text-sm font-semibold">{children}</h3>
)
const P = ({ children }: { children: React.ReactNode }) => (
  <p className="my-2.5 text-sm leading-relaxed text-ink-2">{children}</p>
)
const Em = ({ children }: { children: React.ReactNode }) => (
  <strong className="font-semibold text-ink">{children}</strong>
)
const Code = ({ children }: { children: React.ReactNode }) => (
  <code className="rounded bg-surface-sunken px-1 py-0.5 text-[0.85em]">{children}</code>
)
const Ul = ({ items }: { items: string[] }) => (
  <ul className="my-2.5 space-y-1.5">
    {items.map((item) => (
      <li key={item} className="flex gap-2 text-sm leading-relaxed text-ink-2">
        <span className="mt-2 h-1 w-1 shrink-0 rounded-full" style={{ background: INK.muted }} aria-hidden />
        <span>{item}</span>
      </li>
    ))}
  </ul>
)

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="my-4 overflow-x-auto">
      <table className="w-full min-w-[520px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-ink text-left">
            {head.map((h) => <Th key={h}>{h}</Th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]} className="border-b border-hairline align-top">
              {row.map((cell, i) => (
                <Td key={cell} muted={i > 0}>{cell}</Td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const Th = ({ children, align }: { children: React.ReactNode; align?: 'right' }) => (
  <th className={`py-1.5 pr-3 text-xs font-semibold ${align === 'right' ? 'text-right' : ''}`}>
    {children}
  </th>
)
const Td = ({ children, align, muted }: {
  children: React.ReactNode; align?: 'right'; muted?: boolean
}) => (
  <td className={[
    'py-2 pr-3 leading-relaxed',
    align === 'right' ? 'text-right tnum' : '',
    muted ? 'text-ink-2' : '',
  ].join(' ')}>
    {children}
  </td>
)
