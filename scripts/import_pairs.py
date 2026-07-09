#!/usr/bin/env python3
"""
결과_10km_쌍목록.csv → branch_pairs_10km

CSV 컬럼: 지역, 회사, 유형, 지점A, 주소A, 지점B, 주소B, 거리km
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))

from lib.supabase_client import DATA_DIR, get_supabase, insert_batched, is_missing, parse_num, truncate_table


def load_pairs() -> list[dict]:
    path = DATA_DIR / "결과_10km_쌍목록.csv"
    if not path.exists():
        raise FileNotFoundError(f"파일 없음: {path}")

    df = pd.read_csv(path, encoding="utf-8-sig", dtype=str)
    df.columns = [c.strip() for c in df.columns]

    col_map = {
        "region": "지역",
        "company": "회사",
        "branch_type": "유형",
        "branch_a": "지점A",
        "address_a": "주소A",
        "branch_b": "지점B",
        "address_b": "주소B",
        "distance_km": "거리km",
    }
    for key, col in col_map.items():
        if col not in df.columns:
            raise ValueError(f"필수 컬럼 누락: {col}")

    rows: list[dict] = []
    skipped = 0
    for _, r in df.iterrows():
        branch_a = str(r["지점A"]).strip()
        branch_b = str(r["지점B"]).strip()
        distance = parse_num(r["거리km"])

        if is_missing(branch_a) or is_missing(branch_b) or distance is None:
            skipped += 1
            continue

        rows.append(
            {
                "region": str(r["지역"]).strip(),
                "company": str(r["회사"]).strip(),
                "branch_type": str(r["유형"]).strip(),
                "branch_a": branch_a,
                "address_a": None if is_missing(r["주소A"]) else str(r["주소A"]).strip(),
                "branch_b": branch_b,
                "address_b": None if is_missing(r["주소B"]) else str(r["주소B"]).strip(),
                "distance_km": distance,
            }
        )

    print(f"[OK] 쌍목록 {len(rows)}건 파싱 (스킵 {skipped}건)")
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description="10km 지점 쌍 적재")
    parser.add_argument(
        "--fresh",
        action="store_true",
        help="기존 branch_pairs_10km 데이터 삭제 후 재적재",
    )
    args = parser.parse_args()

    rows = load_pairs()
    client = get_supabase()

    if args.fresh:
        print("branch_pairs_10km 기존 데이터 삭제 중...")
        truncate_table(client, "branch_pairs_10km")

    print(f"{len(rows)}건 insert 시작...")
    insert_batched(client, "branch_pairs_10km", rows, batch_size=1000)
    print("branch_pairs_10km 적재 완료")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"오류: {exc}", file=sys.stderr)
        sys.exit(1)
