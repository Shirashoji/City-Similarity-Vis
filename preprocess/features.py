"""SSDSE-A-2026 の読み込みと、特徴量に共通する変換処理。

パイプライン:
    生カウント → 比率/密度 → (密度系のみ log1p) → winsorize → RobustScaler
最後の2段が外れ値対策。人口169人の青ヶ島村から378万人の横浜市までを
同じ尺度に載せるため、平均/標準偏差ではなく中央値/IQR で標準化する。
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path

import numpy as np

CSV_PATH = Path(__file__).resolve().parent.parent / "raw-data" / "SSDSE-A-2026.csv"

# 出所情報。#/about とアプリのフッタで表示するため、ここを唯一の情報源にする。
SOURCE = {
    "dataset": "SSDSE-A-2026（教育用標準データセット・市区町村）",
    "provider": "独立行政法人統計センター",
    "url": "https://www.nstac.go.jp/use/literacy/ssdse/",
    "retrieved": "2026-08-24",
    "shape": "1741市区町村 × 多分野125項目",
}

# 8地方区分。都道府県名から引く。
REGION_OF_PREF: dict[str, str] = {
    "北海道": "北海道",
    **{p: "東北" for p in ["青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県"]},
    **{p: "関東" for p in ["茨城県", "栃木県", "群馬県", "埼玉県", "千葉県", "東京都", "神奈川県"]},
    **{p: "中部" for p in ["新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県",
                          "岐阜県", "静岡県", "愛知県"]},
    **{p: "近畿" for p in ["三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県"]},
    **{p: "中国" for p in ["鳥取県", "島根県", "岡山県", "広島県", "山口県"]},
    **{p: "四国" for p in ["徳島県", "香川県", "愛媛県", "高知県"]},
    **{p: "九州・沖縄" for p in ["福岡県", "佐賀県", "長崎県", "熊本県", "大分県",
                              "宮崎県", "鹿児島県", "沖縄県"]},
}

REGION_ORDER = ["北海道", "東北", "関東", "中部", "近畿", "中国", "四国", "九州・沖縄"]

# 総人口が 0 のため全ての人口比指標が定義できない自治体。
# 2020年国勢調査時点で帰還困難区域により居住者がいなかった。
# 指標セットを切り替えてもノード集合が変わらないよう、全セットから一律に除外する。
EXCLUDED_CODES = {"R07546"}


@dataclass
class Feature:
    """特徴量1次元のメタ情報。内訳チャートの表示に使う。"""

    label: str
    unit: str  # "%" | "人" | "件/万人" | "‰" など
    scale: float = 1.0  # 表示時に生値へ掛ける倍率（比率 → % なら 100）


class Table:
    """CSV を列コードで引ける形にしたもの。"""

    def __init__(self) -> None:
        rows = list(csv.reader(CSV_PATH.open(encoding="utf-8-sig")))
        codes, years, labels = rows[0], rows[1], rows[2]
        self._index = {c: i for i, c in enumerate(codes)}
        self.codes_all = codes
        self.year_of = {c: years[i] for i, c in enumerate(codes)}
        self.label_of = {c: labels[i] for i, c in enumerate(codes)}

        records = [r for r in rows[3:] if r[0] not in EXCLUDED_CODES]
        self.code = np.array([r[0] for r in records])
        self.pref = np.array([r[1] for r in records])
        self.name = np.array([r[2] for r in records])
        self.region = np.array([REGION_OF_PREF[p] for p in self.pref])
        self._values = np.array([[float(x) for x in r[3:]] for r in records], dtype=float)
        self.n = len(records)

    def col(self, code: str) -> np.ndarray:
        return self._values[:, self._index[code] - 3]

    def cols(self, codes: list[str]) -> np.ndarray:
        return np.column_stack([self.col(c) for c in codes])

    def codes_with_prefix(self, prefix: str, exclude_self: bool = True) -> list[str]:
        """C2108 のような合計列に対する内訳列（C210832...）を集める。"""
        return [c for c in self.codes_all
                if c.startswith(prefix) and not (exclude_self and c == prefix)]


def safe_div(num: np.ndarray, den: np.ndarray) -> np.ndarray:
    """分母0を1に置き換えて割る。除外済みなので実際には発生しない想定だが保険。

    num が2次元（複数列）なら den を列ベクトルに直して各列に配る。
    num が1次元なら den も1次元のまま扱う（うっかりの外積を防ぐ）。
    """
    num = np.asarray(num, dtype=float)
    den = np.asarray(den, dtype=float)
    if num.ndim == 2 and den.ndim == 1:
        den = den.reshape(-1, 1)
    return num / np.where(den == 0, 1.0, den)


def compose(matrix: np.ndarray) -> np.ndarray:
    """行和で割って構成比にする。行和0の行は全て0のまま残す。"""
    total = matrix.sum(axis=1, keepdims=True)
    return matrix / np.where(total == 0, 1.0, total)


def winsorize(x: np.ndarray, lower: float = 0.5, upper: float = 99.5) -> np.ndarray:
    """両裾をパーセンタイルで切り詰める。東京都心と離島が距離を支配するのを防ぐ。"""
    lo, hi = np.percentile(x, [lower, upper], axis=0)
    return np.clip(x, lo, hi)


def robust_scale(x: np.ndarray) -> np.ndarray:
    """中央値を引き IQR で割る。分布が歪んだ指標が多いため z-score は使わない。"""
    x = winsorize(np.asarray(x, dtype=float))
    median = np.median(x, axis=0)
    q1, q3 = np.percentile(x, [25, 75], axis=0)
    iqr = q3 - q1
    return (x - median) / np.where(iqr == 0, 1.0, iqr)
