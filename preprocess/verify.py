"""生成済み JSON に対する回帰テスト。

    uv run --project preprocess python -m preprocess.verify

計画段階で確認した「地図の上では遠いが統計の上では隣人」の実例が再現するか、
主張の数値が動いていないかを確かめる。前処理を触ったら必ず通す。
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public" / "data"

# 計画段階で全体統合セットから得られた実例。いずれも県境を越えて似ている街。
EXPECTED_NEIGHBORS = {
    ("北海道", "千歳市"): ["三沢市", "多賀城市", "御殿場市"],      # 基地の街
    ("北海道", "苫小牧市"): ["市原市"],                            # 重化学工業の港湾
    ("北海道", "積丹町"): ["中土佐町", "土佐清水市"],              # 漁業の町
    ("北海道", "札幌市"): ["仙台市", "神戸市", "名古屋市"],        # 地方中枢都市
}

# セットごとの同県率(k=5)。小数第1位まで一致すべき。
EXPECTED_RATE = {
    "overall": 28.6, "age_sex": 16.1, "migration": 12.6, "household": 17.4,
    "establishment": 17.7, "school": 7.5, "sector": 10.0, "medical": 10.2,
    "finance": 12.5, "commerce": 14.2,
}


def main() -> int:
    nodes = json.loads((DATA / "nodes.json").read_text(encoding="utf-8"))
    meta = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
    names, prefs = nodes["name"], nodes["pref"]
    failures: list[str] = []

    if nodes["count"] != 1740:
        failures.append(f"自治体数が 1740 でない: {nodes['count']}")
    if len(meta["sets"]) != 10:
        failures.append(f"指標セットが 10 個でない: {len(meta['sets'])}")

    for set_id, expected in EXPECTED_RATE.items():
        payload = json.loads((DATA / f"set-{set_id}.json").read_text(encoding="utf-8"))
        rate = round(payload["stats"]["prefecture"]["rateByK"][4] * 100, 1)
        mark = "ok" if abs(rate - expected) < 0.05 else "NG"
        print(f"  [{mark}] {set_id:<14} 同県率(k=5) {rate:5.1f}%  (期待 {expected}%)")
        if mark == "NG":
            failures.append(f"{set_id}: 同県率 {rate}% ≠ 期待 {expected}%")

        for key in ("xy", "neighbors", "features", "similarity", "cluster"):
            if len(payload[key]) != 1740:
                failures.append(f"{set_id}.{key} の長さが 1740 でない")

    print()
    overall = json.loads((DATA / "set-overall.json").read_text(encoding="utf-8"))
    for (pref, name), expected_names in EXPECTED_NEIGHBORS.items():
        i = next(k for k in range(len(names)) if names[k] == name and prefs[k] == pref)
        top = [names[j] for j in overall["neighbors"][i][:5]]
        missing = [e for e in expected_names if e not in top]
        mark = "ok" if not missing else "NG"
        print(f"  [{mark}] {pref}{name} の最近傍5件: {', '.join(top)}")
        if missing:
            failures.append(f"{pref}{name}: {missing} が最近傍5件に出ない")

    print()
    top_lift = overall["stats"]["byPrefecture"][:3]
    print("  都道府県lift上位: " + ", ".join(f'{r["pref"]} {r["lift"]:.1f}x' for r in top_lift))
    if top_lift[0]["pref"] != "沖縄県":
        failures.append(f"lift 最上位が沖縄県でない: {top_lift[0]['pref']}")

    pref_stats = overall["stats"]["prefecture"]
    print(f'  全体統合 k=5: 同県 {pref_stats["rateByK"][4]*100:.1f}% '
          f'(偶然 {pref_stats["chance"]*100:.1f}%, lift {pref_stats["liftByK"][4]:.1f}x) '
          f'→ 県外が {100 - pref_stats["rateByK"][4]*100:.0f}%')

    print()
    if failures:
        for f in failures:
            print(f"  FAIL: {f}")
        return 1
    print("  すべて通過")
    return 0


if __name__ == "__main__":
    sys.exit(main())
