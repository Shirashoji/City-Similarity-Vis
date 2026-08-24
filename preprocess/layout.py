"""高次元の特徴量から2次元の配置を作る。

配置を事前計算しておくことが、この作品のブラウザ側の軽さの根拠になっている。
force simulation を実行時に回さないので、描画コストしか残らない。

UMAP を使うのは、t-SNE と違ってクラスタ間の距離にもある程度意味が残るため。
「近い塊どうしが隣接して並ぶ」ことが主張（県ごとの塊）の読み取りに効く。
"""

from __future__ import annotations

import numpy as np
from scipy.spatial import cKDTree

RANDOM_STATE = 42

# 配置座標は [-1, 1] の正方領域に収める。ノード半径もこの空間の単位で持つ。
MIN_RADIUS = 0.004
MAX_RADIUS = 0.030


def embed(x: np.ndarray, use_umap: bool = True) -> np.ndarray:
    """2次元に埋め込む。umap-learn が使えない環境では t-SNE にフォールバックする。"""
    if use_umap:
        try:
            from umap import UMAP

            reducer = UMAP(
                n_neighbors=15,
                min_dist=0.15,
                metric="euclidean",
                random_state=RANDOM_STATE,
            )
            return np.asarray(reducer.fit_transform(x), dtype=float)
        except ImportError:
            print("  umap-learn が見つからないため t-SNE にフォールバックします")

    from sklearn.manifold import TSNE

    reducer = TSNE(
        n_components=2,
        init="pca",
        perplexity=30,
        random_state=RANDOM_STATE,
    )
    return np.asarray(reducer.fit_transform(x), dtype=float)


def normalize(xy: np.ndarray) -> np.ndarray:
    """縦横比を保ったまま [-1, 1] に収める。軸ごとに伸ばすと距離が歪むため等方に縮める。"""
    centered = xy - (xy.max(axis=0) + xy.min(axis=0)) / 2.0
    half_span = np.abs(centered).max()
    return centered / (half_span if half_span > 0 else 1.0)


def radii(population: np.ndarray) -> np.ndarray:
    """人口の平方根をノード半径に写す。面積が人口に比例して見えるようにする。"""
    root = np.sqrt(np.maximum(population, 0.0))
    lo, hi = root.min(), root.max()
    unit = (root - lo) / (hi - lo if hi > lo else 1.0)
    return MIN_RADIUS + unit * (MAX_RADIUS - MIN_RADIUS)


def relax_overlap(xy: np.ndarray, r: np.ndarray, iterations: int = 40) -> np.ndarray:
    """重なったノードを押し広げる。

    UMAP は密な領域に点を寄せるため、人口の多いノードほど互いを覆い隠してしまう。
    近傍対だけを cKDTree で拾って反発させる。全体の構造は保ちたいので変位は控えめ。
    """
    xy = xy.copy()
    reach = 2.0 * float(r.max())
    for _ in range(iterations):
        tree = cKDTree(xy)
        moved = False
        for i, j in tree.query_pairs(reach):
            delta = xy[j] - xy[i]
            distance = float(np.hypot(*delta))
            target = r[i] + r[j]
            if distance >= target:
                continue
            if distance < 1e-9:
                # 完全に重なっている場合は決定的な方向へ散らす（再現性のため）
                delta = np.array([1e-3 * (1 + i % 7), 1e-3 * (1 + j % 5)])
                distance = float(np.hypot(*delta))
            push = (target - distance) / distance * 0.5
            xy[i] -= delta * push
            xy[j] += delta * push
            moved = True
        if not moved:
            break
    return normalize(xy)


def similarity_scores(distances: np.ndarray, all_features: np.ndarray,
                      rng: np.random.Generator, samples: int = 200_000) -> np.ndarray:
    """距離を 0〜100 の「似ている度」に変換する。

    生のユークリッド距離は単位が指標セットごとに違い、読み手が解釈できない。
    無作為なペアの距離分布のどこに位置するかを百分位で示せば、
    「全国のどの組み合わせより似ている」という相対的な意味が伝わる。
    """
    n = all_features.shape[0]
    a = rng.integers(0, n, samples)
    b = rng.integers(0, n, samples)
    keep = a != b
    reference = np.linalg.norm(all_features[a[keep]] - all_features[b[keep]], axis=1)
    reference.sort()
    rank = np.searchsorted(reference, distances.ravel()) / reference.size
    return (100.0 * (1.0 - rank)).reshape(distances.shape)
