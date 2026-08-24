"""主張を裏づける統計量。

この作品の主張は「市区町村は都道府県ごとに固まる。ただし最も似た5件のうち7割は県外」。
その両側を数値で示すために、近傍が同じ都道府県に入る率と、偶然そうなる確率を並べる。

生の同県率は都道府県の規模に強く引きずられる（北海道は179自治体あるので
偶然でも同県が出やすい）。そのため都道府県別の比較には必ず lift を使う:

    lift = 同県率 / ((その県の自治体数 - 1) / (全自治体数 - 1))
"""

from __future__ import annotations

import numpy as np

MAX_K = 20


def _chance_level(groups: np.ndarray) -> float:
    """無作為に選んだ他の1件が同じグループになる確率。"""
    _, counts = np.unique(groups, return_counts=True)
    n = groups.size
    # Σ p_g * (n_g - 1)/(n - 1) : 自分自身を除いた上での同グループ率
    return float(np.sum(counts / n * (counts - 1) / (n - 1)))


def _rate_curve(neighbors: np.ndarray, groups: np.ndarray) -> list[float]:
    """k=1..MAX_K それぞれについて、近傍が同じグループである割合。"""
    same = groups[neighbors] == groups[:, None]
    return [float(same[:, :k].mean()) for k in range(1, MAX_K + 1)]


def group_stats(neighbors: np.ndarray, groups: np.ndarray) -> dict:
    chance = _chance_level(groups)
    curve = _rate_curve(neighbors, groups)
    return {
        "chance": chance,
        "rateByK": curve,
        "liftByK": [r / chance for r in curve],
    }


def prefecture_breakdown(neighbors: np.ndarray, pref: np.ndarray, k: int = 5) -> list[dict]:
    """都道府県ごとの固まりやすさ。規模を補正した lift の降順。"""
    n = pref.size
    same = (pref[neighbors[:, :k]] == pref[:, None]).mean(axis=1)
    rows = []
    for p in sorted(set(pref.tolist())):
        mask = pref == p
        size = int(mask.sum())
        chance = (size - 1) / (n - 1)
        rate = float(same[mask].mean())
        rows.append({
            "pref": p,
            "count": size,
            "rate": rate,
            "chance": chance,
            "lift": rate / chance if chance > 0 else 0.0,
        })
    rows.sort(key=lambda r: -r["lift"])
    return rows


def node_outside_rate(neighbors: np.ndarray, groups: np.ndarray, k: int = 5) -> np.ndarray:
    """自治体ごとに、最も似た k 件のうちグループ外が占める割合。"""
    return 1.0 - (groups[neighbors[:, :k]] == groups[:, None]).mean(axis=1)


def summarize(neighbors: np.ndarray, pref: np.ndarray, region: np.ndarray) -> dict:
    """1つの指標セットについての統計一式。"""
    return {
        "k": MAX_K,
        "prefecture": group_stats(neighbors, pref),
        "region": group_stats(neighbors, region),
        "byPrefecture": prefecture_breakdown(neighbors, pref, k=5),
    }
