#!/usr/bin/env python3
"""
지역별은행_더미데이터_전체.xlsx → branch_queue_dummy

파일이 없으면 banks.js 데모 4지점 시드만 삽입.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))

from lib.supabase_client import (
    DATA_DIR,
    get_supabase,
    insert_batched,
    is_missing,
    parse_int,
    parse_num,
    row_val,
    truncate_table,
)

DUMMY_FILENAME = "지역별은행_더미데이터_전체.xlsx"

DEMO_SEED = [
    {
        "bank_name": "하나은행 강남역금융센터지점",
        "sido": "서울",
        "sigungu": "서초구",
        "admin_dong": "서초동",
        "elderly_ratio_pct": 9.2,
        "branch_type": "은행",
        "lambda_counter": 25,
        "service_time_counter_min": 4,
        "mu_counter": 15,
        "elderly_correction": 0.05,
        "counter_count": 3,
    },
    {
        "bank_name": "KB국민은행 노원종합금융센터",
        "sido": "서울",
        "sigungu": "노원구",
        "admin_dong": "상계동",
        "elderly_ratio_pct": 34.5,
        "branch_type": "은행",
        "lambda_counter": 55,
        "service_time_counter_min": 6,
        "mu_counter": 10,
        "elderly_correction": 0.15,
        "counter_count": 4,
    },
    {
        "bank_name": "신한은행 여의도중앙금융센터",
        "sido": "서울",
        "sigungu": "영등포구",
        "admin_dong": "여의도동",
        "elderly_ratio_pct": 7.1,
        "branch_type": "은행",
        "lambda_counter": 70,
        "service_time_counter_min": 4.5,
        "mu_counter": 13.3,
        "elderly_correction": 0.03,
        "counter_count": 5,
    },
    {
        "bank_name": "우리은행 청담중앙지점",
        "sido": "서울",
        "sigungu": "강남구",
        "admin_dong": "청담동",
        "elderly_ratio_pct": 21.4,
        "branch_type": "은행",
        "lambda_counter": 40,
        "service_time_counter_min": 5,
        "mu_counter": 12,
        "elderly_correction": 0.08,
        "counter_count": 3,
    },
]


def map_excel_row(r: pd.Series) -> dict:
    def g(*candidates: str):
        val = row_val(r, *candidates)
        return None if is_missing(val) else val

    bank_name = g("은행명")
    if is_missing(bank_name):
        return {}

    return {
        "bank_name": str(bank_name).strip(),
        "address": None if is_missing(g("주소")) else str(g("주소")).strip(),
        "road_address": None if is_missing(g("도로명주소")) else str(g("도로명주소")).strip(),
        "longitude": parse_num(g("경도")),
        "latitude": parse_num(g("위도")),
        "sido": None if is_missing(g("시도")) else str(g("시도")).strip(),
        "sigungu": None
        if is_missing(g("시군구(매칭)", "시군구"))
        else str(g("시군구(매칭)", "시군구")).strip(),
        "admin_dong": None
        if is_missing(g("행정동(매칭)", "행정동"))
        else str(g("행정동(매칭)", "행정동")).strip(),
        "admin_dong_population": parse_int(g("행정동 인구")),
        "elderly_ratio_pct": parse_num(g("고령인구비율")),
        "branch_type": None if is_missing(g("지점유형")) else str(g("지점유형")).strip(),
        "service_channel": None
        if is_missing(g("서비스채널(대표)"))
        else str(g("서비스채널(대표)")).strip(),
        "daily_visitors_rep": parse_num(g("일평균 이용객(대표)")),
        "lambda_rep": parse_num(g("시간당 고객도착률 λ(대표)", "λ(대표)")),
        "service_time_rep_min": parse_num(g("평균 서비스시간(대표,분)", "서비스시간(대표")),
        "mu_rep": parse_num(g("서비스율 μ(대표,명/시간)", "μ(대표")),
        "wait_time_rep_min": parse_num(g("평균 대기시간(대표,분,Sakasegawa)", "대기시간(대표")),
        "elderly_correction": parse_num(g("고령보정계수")),
        "scale_index": parse_num(g("지점규모지수(더미)")),
        "counter_count": parse_int(g("창구수 c(더미,관측보정)", "창구수")),
        "rho_counter": parse_num(g("가동률 ρ(창구)", "ρ(창구)")),
        "daily_visitors_counter": parse_num(g("일평균 이용객(창구)")),
        "lambda_counter": parse_num(g("시간당 고객도착률 λ(창구)", "λ(창구)")),
        "service_time_counter_min": parse_num(g("평균 서비스시간(창구,분)", "서비스시간(창구")),
        "mu_counter": parse_num(g("서비스율 μ(창구,명/시간)", "μ(창구)")),
        "wait_time_counter_min": parse_num(g("평균 대기시간(창구,분,Sakasegawa)", "대기시간(창구")),
        "atm_server_count": parse_int(g("ATM 서버수(c=1)", "ATM 서버수")),
        "rho_atm": parse_num(g("가동률 ρ(ATM)", "ρ(ATM)")),
        "atm_service_time_min": parse_num(g("ATM 평균처리시간(분)")),
        "mu_atm": parse_num(g("ATM 서비스율 μ(명/시간)", "μ(ATM)")),
        "atm_usage_ratio": parse_num(g("ATM 이용비율")),
        "lambda_atm": parse_num(g("시간당 고객도착률 λ(ATM)", "λ(ATM)")),
        "wait_time_atm_min": parse_num(g("평균 대기시간(ATM,분,Sakasegawa)", "대기시간(ATM")),
    }


def load_queue_dummy() -> list[dict]:
    path = DATA_DIR / DUMMY_FILENAME
    if not path.exists():
        print(f"[WARN] {DUMMY_FILENAME} 없음 - 데모 4지점 시드 사용")
        return DEMO_SEED

    df = pd.read_excel(path, engine="openpyxl", dtype=object)
    rows = [map_excel_row(r) for _, r in df.iterrows()]
    rows = [r for r in rows if r.get("bank_name")]
    print(f"[OK] 엑셀 {len(rows)}건 파싱")
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description="큐잉 시뮬레이터 더미 데이터 적재")
    parser.add_argument(
        "--fresh",
        action="store_true",
        help="기존 branch_queue_dummy 데이터 삭제 후 재적재",
    )
    args = parser.parse_args()

    rows = load_queue_dummy()
    client = get_supabase()

    if args.fresh:
        print("branch_queue_dummy 기존 데이터 삭제 중...")
        truncate_table(client, "branch_queue_dummy")

    print(f"{len(rows)}건 insert 시작...")
    insert_batched(client, "branch_queue_dummy", rows, batch_size=500)
    print("branch_queue_dummy 적재 완료")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"오류: {exc}", file=sys.stderr)
        sys.exit(1)
