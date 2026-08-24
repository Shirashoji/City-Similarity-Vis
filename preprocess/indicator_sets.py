"""10種類の指標セットの定義。この作品の仕様の中核。

各セットは「街のある側面」を構成比・率・密度で表したベクトル空間を定義する。
どのセットも規模（人口や事業所数の絶対値）ではなく構成を見るため、
政令指定都市と村が同じ土俵で比較できる。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

import numpy as np

from .features import Feature, Table, compose, robust_scale, safe_div

PERCENT = 100.0


@dataclass
class IndicatorSet:
    id: str
    name: str
    summary: str  # タブのツールチップと #/about で使う一文
    build: Callable[[Table], tuple[np.ndarray, list[Feature]]]
    note: str = ""  # 分母の取り方など、注意が要る点
    blocks: list[str] = field(default_factory=list)  # overall のみ使用
    # 内訳チャートに出す値。距離計算に使う build とは別物にできる。
    # overall は71次元あり、そのまま棒にすると読めないため専用の集約を持たせる。
    display: Callable[[Table], tuple[np.ndarray, list[Feature]]] | None = None

    def display_matrix(self, table: Table) -> tuple[np.ndarray, list[Feature]]:
        return (self.display or self.build)(table)


# --- 1. 年齢・性別構成 -------------------------------------------------------
# 分母に総人口を使うと年齢不詳（名古屋市で102,190人、545自治体で1%超）の分だけ
# 行和が1に満たなくなる。年齢3区分の男女合計を分母にして構成比を閉じる。
def _age_sex(t: Table) -> tuple[np.ndarray, list[Feature]]:
    m = np.column_stack([
        t.col("A130101"), t.col("A130102"),                        # 15歳未満 男/女
        t.col("A130201"), t.col("A130202"),                        # 15-64歳 男/女
        t.col("A130301") - t.col("A141901"),                       # 65-74歳 男
        t.col("A130302") - t.col("A141902"),                       # 65-74歳 女
        t.col("A141901"), t.col("A141902"),                        # 75歳以上 男/女
    ])
    labels = ["15歳未満 男", "15歳未満 女", "15〜64歳 男", "15〜64歳 女",
              "65〜74歳 男", "65〜74歳 女", "75歳以上 男", "75歳以上 女"]
    return compose(m), [Feature(l, "%", PERCENT) for l in labels]


# --- 2. 人口動態 -------------------------------------------------------------
# 転入・転出だけでは2次元となり類似度空間がほぼ平面になるため、
# 自然動態（出生・死亡）と婚姻・離婚を加えて街の「人の出入り」を6次元で表す。
def _migration(t: Table) -> tuple[np.ndarray, list[Feature]]:
    pop = t.col("A1101")
    codes = ["A5101", "A5102", "A4101", "A4200", "A9101", "A9201"]
    labels = ["転入率", "転出率", "出生率", "死亡率", "婚姻率", "離婚率"]
    return safe_div(t.cols(codes), pop) * 1000.0, [Feature(l, "‰", 1.0) for l in labels]


# --- 3. 世帯構成 -------------------------------------------------------------
# 核家族・単独はいずれも一般世帯の内訳なので、分母は世帯数ではなく一般世帯数。
def _household(t: Table) -> tuple[np.ndarray, list[Feature]]:
    general = t.col("A710101")
    shares = safe_div(t.cols(["A810102", "A810105", "A811102", "A8201", "A8301"]), general)
    members = safe_div(t.col("A710201"), general)
    labels = ["核家族世帯", "単独世帯", "高齢者のいる核家族世帯",
              "高齢夫婦のみ世帯", "高齢単独世帯"]
    features = [Feature(l, "%", PERCENT) for l in labels]
    features.append(Feature("平均世帯人員", "人", 1.0))
    return np.column_stack([shares, members]), features


# --- 4. 産業別事業所構成 -----------------------------------------------------
# 業種名は正式名称が長い（最長16字）。内訳チャートの行見出しに収まるよう、
# 意味が変わらない範囲で詰める。正式名称は元データ側に残っている。
_INDUSTRY_SHORT = {
    "サービス業（他に分類されないもの）": "その他サービス",
    "電気・ガス・熱供給・水道業": "電気・ガス・水道",
    "鉱業、採石業、砂利採取業": "鉱業・採石業",
    "学術研究、専門・技術サービス業": "学術・専門サービス",
    "生活関連サービス業、娯楽業": "生活関連・娯楽",
    "宿泊業、飲食サービス業": "宿泊・飲食",
    "卸売業、小売業": "卸売・小売",
    "運輸業、郵便業": "運輸・郵便",
    "金融業、保険業": "金融・保険",
    "不動産業、物品賃貸業": "不動産・物品賃貸",
    "教育、学習支援業": "教育・学習支援",
    "医療、福祉": "医療・福祉",
    "農業、林業": "農業・林業",
    "複合サービス事業": "複合サービス",
}


def _short_industry(raw: str) -> str:
    # rstrip は末尾の閉じ括弧を全て削ってしまい
    # 「サービス業（他に分類されないもの））」が壊れるので removesuffix を使う
    name = raw.replace("事業所数（民営）（", "").removesuffix("）")
    return _INDUSTRY_SHORT.get(name, name)



def _establishment(t: Table) -> tuple[np.ndarray, list[Feature]]:
    codes = t.codes_with_prefix("C2108")
    labels = [_short_industry(t.label_of[c]) for c in codes]
    return safe_div(t.cols(codes), t.col("C2108")), [Feature(l, "%", PERCENT) for l in labels]


# --- 5. 学校種別構成 ---------------------------------------------------------
# 施設数だけだと小規模自治体で値が離散的すぎるため、在籍者数の構成比も併せる。
def _school(t: Table) -> tuple[np.ndarray, list[Feature]]:
    # ラベルは内訳チャートの行見出しに入る幅に収める（長いと左へ溢れる）
    kinds = ["幼稚園", "小学校", "中学校", "義務教育", "高等学校"]
    facilities = t.cols(["E1101", "E2101", "E3101", "E3901", "E4101"])
    students = np.column_stack([
        t.col("E1501"), t.col("E2501"), t.col("E3501"),
        t.col("E3905") + t.col("E3906"), t.col("E4501"),
    ])
    features = [Feature(f"{k}・施設数", "%", PERCENT) for k in kinds]
    features += [Feature(f"{k}・在籍者", "%", PERCENT) for k in kinds]
    return np.column_stack([compose(facilities), compose(students)]), features


# --- 6. 第1/2/3次産業就業者 --------------------------------------------------
# 3区分の合計は就業者数と一致しない（分類不能の産業が最大3%）。
# 構成比を閉じるため分母は3区分の合計。
def _sector(t: Table) -> tuple[np.ndarray, list[Feature]]:
    m = t.cols(["F2201", "F2211", "F2221"])
    labels = ["第1次産業", "第2次産業", "第3次産業"]
    return compose(m), [Feature(l, "%", PERCENT) for l in labels]


# --- 7. 医療・福祉の充実度 ---------------------------------------------------
# 密度は右裾が極端に長い（無医村から大学病院都市まで）ので log1p で圧縮する。
def _medical(t: Table) -> tuple[np.ndarray, list[Feature]]:
    codes = ["I510120", "I5102", "I5103", "I6100", "I6200", "I6300", "J250302"]
    labels = ["一般病院", "一般診療所", "歯科診療所", "医師", "歯科医師", "薬剤師", "保育所等"]
    per10k = safe_div(t.cols(codes), t.col("A1101")) * 10000.0
    return np.log1p(per10k), [Feature(l, "/万人", 1.0) for l in labels]


# --- 8. 自治体財政の構造 -----------------------------------------------------
def _finance(t: Table) -> tuple[np.ndarray, list[Feature]]:
    revenue, expense, pop = t.col("D3201"), t.col("D3203"), t.col("A1101")
    m = np.column_stack([
        t.col("D2203"),                                   # 経常収支比率（%そのもの）
        t.col("D2211"),                                   # 実質公債費比率（%そのもの）
        safe_div(t.col("D320101"), revenue).ravel(),      # 地方税 / 歳入
        safe_div(t.col("D320303"), expense).ravel(),      # 民生費 / 歳出
        safe_div(t.col("D320308"), expense).ravel(),      # 土木費 / 歳出
        safe_div(t.col("D320310"), expense).ravel(),      # 教育費 / 歳出
        np.log1p(safe_div(t.col("D3203"), pop).ravel()),  # 1人あたり歳出（千円, log）
    ])
    features = [
        Feature("経常収支比率", "%", 1.0),
        Feature("実質公債費比率", "%", 1.0),
        Feature("地方税の歳入比", "%", PERCENT),
        Feature("民生費の歳出比", "%", PERCENT),
        Feature("土木費の歳出比", "%", PERCENT),
        Feature("教育費の歳出比", "%", PERCENT),
        Feature("1人あたり歳出", "log(千円)", 1.0),
    ]
    return m, features


# --- 9. 商業・生活利便 -------------------------------------------------------
def _commerce(t: Table) -> tuple[np.ndarray, list[Feature]]:
    codes = ["H6130", "H6131", "H6132", "G1201", "G1401"]
    labels = ["小売店", "飲食店", "大型小売店", "公民館", "図書館"]
    per10k = safe_div(t.cols(codes), t.col("A1101")) * 10000.0
    density = safe_div(t.col("A1101"), t.col("B1103"))  # 可住地面積あたり人口密度
    features = [Feature(l, "/万人", 1.0) for l in labels]
    features.append(Feature("可住地人口密度", "log(人/km²)", 1.0))
    return np.log1p(np.column_stack([per10k, density])), features


# --- 10. 全体統合 ------------------------------------------------------------
# 単純連結すると18次元の事業所ブロックが距離を支配するため、
# 各ブロックを標準化したうえで sqrt(次元数) で割り、寄与を揃えてから連結する。
def _overall(t: Table) -> tuple[np.ndarray, list[Feature]]:
    parts, features = [], []
    for s in SETS:
        if s.id == "overall":
            continue
        matrix, feats = s.build(t)
        scaled = robust_scale(matrix) / np.sqrt(matrix.shape[1])
        parts.append(scaled)
        features += [Feature(f"{s.name}／{f.label}", f.unit, f.scale) for f in feats]
    return np.column_stack(parts), features


def _overall_profile(t: Table) -> tuple[np.ndarray, list[Feature]]:
    """全体統合セットの内訳表示。

    71次元の棒グラフは読めないので、9つの側面それぞれについて
    「その街が全国の真ん中からどれだけ離れているか」を1つの値に集約する。
    各ブロックの標準化済みベクトルの二乗平均平方根（RMS）で、
    0に近ければ全国的にありふれた姿、大きければその側面が際立っている。
    """
    columns, features = [], []
    for s in SETS:
        if s.id == "overall":
            continue
        matrix, _ = s.build(t)
        z = robust_scale(matrix)
        columns.append(np.sqrt((z ** 2).mean(axis=1)))
        features.append(Feature(s.name, "全国中央からの隔たり", 1.0))
    return np.column_stack(columns), features


SETS: list[IndicatorSet] = [
    IndicatorSet(
        "overall", "全体統合",
        "9つの側面をすべて束ねた、街の総合的な似姿。",
        _overall,
        note="各ブロックを標準化後 √次元数 で割り、次元数の多い側面が距離を支配しないようにしている。",
        blocks=["age_sex", "migration", "household", "establishment", "school",
                "sector", "medical", "finance", "commerce"],
        display=_overall_profile,
    ),
    IndicatorSet(
        "age_sex", "年齢・性別構成",
        "何歳の男女がどれだけ住んでいるか。街の人口ピラミッドの形。",
        _age_sex,
        note="分母は総人口ではなく年齢3区分の男女合計。総人口には年齢不詳が含まれ、"
             "545自治体で1%を超えるため（最大は名古屋市の102,190人）。",
    ),
    IndicatorSet(
        "migration", "人口動態",
        "人がどれだけ出入りし、生まれ、亡くなるか。街の新陳代謝。",
        _migration,
        note="出題時の指定は転入・転出の2指標だが、2次元では類似度空間が平面になり"
             "ネットワークの情報量が出ないため、自然動態と婚姻・離婚を加えた6次元とした。",
    ),
    IndicatorSet(
        "household", "世帯構成",
        "ひとり暮らしか、核家族か、高齢の夫婦か。暮らしの単位の構成。",
        _household,
        note="核家族・単独はいずれも一般世帯の内訳なので、分母は世帯数ではなく一般世帯数。",
    ),
    IndicatorSet(
        "establishment", "産業別事業所構成",
        "どんな業種の事業所が並んでいるか。街の商業的な顔つき。",
        _establishment,
        note="18業種の合計は事業所数（民営）とほぼ一致する（最大誤差3）ため、"
             "合計列をそのまま分母に使える。",
    ),
    IndicatorSet(
        "school", "学校種別構成",
        "幼稚園から高校まで、どの段階の学校がどれだけあるか。",
        _school,
        note="施設数のみだと小規模自治体で値が離散的すぎるため、在籍者数の構成比も併せた10次元。",
    ),
    IndicatorSet(
        "sector", "第1/2/3次産業",
        "農林漁業か、製造業か、サービス業か。就業者の産業構成。",
        _sector,
        note="3区分の合計は就業者数と一致しない（分類不能の産業が最大3%）ため、"
             "構成比を閉じるよう3区分の合計を分母にした。",
    ),
    IndicatorSet(
        "medical", "医療・福祉",
        "病院・診療所・医師・保育所がどれだけ身近にあるか。",
        _medical,
        note="人口1万人あたりの密度。無医村から大学病院を抱える都市までの範囲が広いため log1p で圧縮。",
    ),
    IndicatorSet(
        "finance", "自治体財政",
        "税収に頼れるか、何にお金を使っているか。自治体の家計。",
        _finance,
        note="経常収支比率・実質公債費比率は元データが既に比率なのでそのまま使う。",
    ),
    IndicatorSet(
        "commerce", "商業・生活利便",
        "店や図書館がどれだけあり、人がどれだけ密に住んでいるか。",
        _commerce,
        note="人口1万人あたりの施設数に、可住地面積あたりの人口密度を加えた。いずれも log1p。",
    ),
]

SET_BY_ID = {s.id: s for s in SETS}
