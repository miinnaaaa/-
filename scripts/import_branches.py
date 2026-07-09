#!/usr/bin/env python3
"""
16개 지역 CSV → branches 테이블 upsert

CSV 컬럼: place_name, address_name, road_address_name, x(경도), y(위도)
"""

from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))

from lib.supabase_client import (
    DATA_DIR,
    REGIONS,
    get_supabase,
    infer_branch_type,
    infer_company,
    is_missing,
    parse_num,
    upsert_batched,
)


def load_region_file(region: str) -> list[dict]:
    path = DATA_DIR / f"{region}_banks_최종.csv"
    if not path.exists():
        print(f"[WARN] 파일 없음: {path}")
        return []

    df = pd.read_csv(path, encoding="utf-8-sig", dtype=str)
    df.columns = [c.strip() for c in df.columns]

    required = {"place_name", "x", "y"}
    missing_cols = required - set(df.columns)
    if missing_cols:
        raise ValueError(f"{path.name}: 필수 컬럼 누락 {missing_cols}")

    rows: list[dict] = []
    for _, r in df.iterrows():
        place_name = str(r.get("place_name", "")).strip()
        if is_missing(place_name):
            continue

        lng = parse_num(r.get("x"))
        lat = parse_num(r.get("y"))
        if lng is None or lat is None:
            continue
        if not (-180 <= lng <= 180 and -90 <= lat <= 90):
            continue

        address_name = r.get("address_name")
        road_address = r.get("road_address_name") or r.get("road_address")

        rows.append(
            {
                "region": region,
                "place_name": place_name,
                "address_name": None if is_missing(address_name) else str(address_name).strip(),
                "road_address": None if is_missing(road_address) else str(road_address).strip(),
                "longitude": lng,
                "latitude": lat,
                "branch_type": infer_branch_type(place_name),
                "company": infer_company(place_name),
            }
        )

    print(f"[OK] {region}: {len(rows)}건 파싱 (원본 {len(df)}행)")
    return rows


def main() -> None:
    all_rows: list[dict] = []
    for region in REGIONS:
        all_rows.extend(load_region_file(region))

    if not all_rows:
        raise RuntimeError("적재할 지점 데이터가 없습니다.")

    print(f"총 {len(all_rows)}건 upsert 시작...")
    client = get_supabase()
    upsert_batched(
        client,
        "branches",
        all_rows,
        on_conflict="region,place_name,longitude,latitude",
        batch_size=500,
    )
    print("branches 적재 완료")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"오류: {exc}", file=sys.stderr)
        sys.exit(1)
