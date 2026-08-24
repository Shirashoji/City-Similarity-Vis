"""前処理のエントリポイント。public/data/ に配信用 JSON を書き出す。

    uv run --project preprocess python -m preprocess.build

生成物:
    meta.json      指標セットの定義・ラベル・出所。アプリ起動時に必ず読む
    nodes.json     1740市区町村の不変属性（セットを切り替えても変わらないもの）
    set-<id>.json  セットごとの座標・近傍・特徴量・統計。切替時に遅延ロード
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
from sklearn.cluster import HDBSCAN
from sklearn.neighbors import NearestNeighbors

from . import layout, stats
from .features import REGION_ORDER, SOURCE, Table, robust_scale
from .indicator_sets import SETS

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "data"
NEIGHBOR_K = stats.MAX_K


def round_list(a: np.ndarray, digits: int) -> list:
    return np.round(np.asarray(a, dtype=float), digits).tolist()


def build_set(set_def, table: Table, use_umap: bool) -> dict:
    matrix, _ = set_def.build(table)
    display, features = set_def.display_matrix(table)

    # overall は各ブロックを標準化済みで連結してあるため、二重に標準化しない。
    space = matrix if set_def.id == "overall" else robust_scale(matrix)
    assert np.isfinite(space).all(), f"{set_def.id}: 非有限値が混入している"

    finder = NearestNeighbors(n_neighbors=NEIGHBOR_K + 1).fit(space)
    distances, neighbors = finder.kneighbors(space)
    distances, neighbors = distances[:, 1:], neighbors[:, 1:]  # 自分自身を除く

    scores = layout.similarity_scores(distances, space, np.random.default_rng(layout.RANDOM_STATE))

    xy = layout.normalize(layout.embed(space, use_umap=use_umap))
    r = layout.radii(table.col("A1101"))
    xy = layout.relax_overlap(xy, r)

    clusters = HDBSCAN(min_cluster_size=20).fit_predict(xy)

    summary = stats.summarize(neighbors, table.pref, table.region)
    outside = stats.node_outside_rate(neighbors, table.pref, k=5)

    return {
        "id": set_def.id,
        "name": set_def.name,
        "xy": [round_list(p, 4) for p in xy],
        "radius": round_list(r, 4),
        "cluster": clusters.astype(int).tolist(),
        "neighbors": neighbors.astype(int).tolist(),
        "similarity": [round_list(s, 1) for s in scores],
        "features": [round_list(row * np.array([f.scale for f in features]), 3)
                     for row in display],
        "featureMedian": round_list(
            np.median(display, axis=0) * np.array([f.scale for f in features]), 3),
        "outsideRate": round_list(outside, 3),
        "stats": summary,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-umap", action="store_true",
                        help="UMAP を使わず t-SNE で埋め込む")
    parser.add_argument("--only", nargs="*", help="指定した ID のセットだけ再生成する")
    args = parser.parse_args()

    table = Table()
    assert table.n == 1740, f"想定と異なる自治体数: {table.n}"
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    targets = [s for s in SETS if not args.only or s.id in args.only]

    nodes = {
        "count": table.n,
        "code": table.code.tolist(),
        "pref": table.pref.tolist(),
        "name": table.name.tolist(),
        "region": table.region.tolist(),
        "population": table.col("A1101").astype(int).tolist(),
        "area": round_list(table.col("B1101"), 2),
    }
    (OUT_DIR / "nodes.json").write_text(
        json.dumps(nodes, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # 指標セットを先に作る。#/about の一覧表に使う要約を meta に載せたいので、
    # meta の書き出しはこの後に回す。
    headlines: dict[str, dict] = {}
    for s in targets:
        started = time.perf_counter()
        payload = build_set(s, table, use_umap=not args.no_umap)
        path = OUT_DIR / f"set-{s.id}.json"
        path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
                        encoding="utf-8")
        pref = payload["stats"]["prefecture"]
        region = payload["stats"]["region"]
        headlines[s.id] = {
            "dimensions": int(np.asarray(s.build(table)[0]).shape[1]),
            "sameRate": pref["rateByK"][4],
            "chance": pref["chance"],
            "lift": pref["liftByK"][4],
            "regionRate": region["rateByK"][4],
            "regionLift": region["liftByK"][4],
        }
        print(f"{s.id:<14} {path.stat().st_size/1024:6.0f} KB  "
              f"同県率(k=5) {pref['rateByK'][4]*100:5.1f}%  "
              f"lift {pref['liftByK'][4]:4.1f}x  "
              f"{time.perf_counter()-started:5.1f}s")

    # --only で一部だけ作り直したときは、前回の要約を引き継ぐ
    meta_path = OUT_DIR / "meta.json"
    if args.only and meta_path.exists():
        previous = json.loads(meta_path.read_text(encoding="utf-8"))
        for entry in previous.get("sets", []):
            headlines.setdefault(entry["id"], entry.get("headline", {}))

    meta = {
        "source": SOURCE,
        "nodeCount": table.n,
        "excluded": [{
            "code": "R07546", "pref": "福島県", "name": "双葉町",
            "reason": "2020年国勢調査時点で総人口・世帯数・就業者数がいずれも0であり、"
                      "人口比の指標が定義できないため全指標セットから除外した。",
        }],
        "prefectures": sorted(set(table.pref.tolist())),
        "regions": REGION_ORDER,
        "neighborK": NEIGHBOR_K,
        "sets": [{
            "id": s.id, "name": s.name, "summary": s.summary, "note": s.note,
            "blocks": s.blocks,
            "features": [{"label": f.label, "unit": f.unit}
                         for f in s.display_matrix(table)[1]],
            "headline": headlines.get(s.id, {}),
        } for s in SETS],
    }
    meta_path.write_text(
        json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
