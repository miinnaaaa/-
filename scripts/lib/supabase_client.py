"""Supabase service_role 클라이언트 및 데이터 적재 공통 유틸리티."""

from __future__ import annotations

import math
import os
import re
from pathlib import Path
from typing import Any, Iterable, Optional

import pandas as pd
from dotenv import load_dotenv
from supabase import Client, create_client

ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT_DIR / "data"

load_dotenv(ROOT_DIR / ".env")

REGIONS = [
    "서울", "경기", "인천", "강원", "충북", "충남", "대전", "세종",
    "전북", "전남", "경북", "대구", "경남", "부산", "울산", "제주",
]

BANK_KEYWORDS = [
    "KB국민", "국민", "신한", "하나", "우리", "NH농협", "농협", "IBK기업", "SC제일",
    "씨티", "BNK", "DGB", "광주", "전북", "제주", "새마을", "신협", "수협", "산업",
]


def get_supabase() -> Client:
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise RuntimeError(
            "SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 가 .env 에 필요합니다. .env.example 참고."
        )
    return create_client(url, key)


def infer_branch_type(place_name: str) -> str:
    name = str(place_name)
    if re.search(r"365|무인", name, re.I):
        return "365"
    if re.search(r"ATM", name, re.I):
        return "ATM"
    return "은행"


def infer_company(place_name: str) -> Optional[str]:
    for keyword in BANK_KEYWORDS:
        if keyword in place_name:
            return keyword
    return None


def is_missing(val: Any) -> bool:
    if val is None:
        return True
    if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
        return True
    if isinstance(val, str) and val.strip().lower() in ("", "nan", "none", "null"):
        return True
    return False


def parse_num(val: Any) -> Optional[float]:
    if is_missing(val):
        return None
    s = str(val).strip().replace(",", "").replace("%", "")
    try:
        n = float(s)
        return None if math.isnan(n) or math.isinf(n) else n
    except ValueError:
        return None


def parse_int(val: Any) -> Optional[int]:
    n = parse_num(val)
    if n is None:
        return None
    return int(round(n))


def parse_pct(val: Any) -> Optional[float]:
    return parse_num(val)


def clean_record(record: dict[str, Any]) -> dict[str, Any]:
    """pandas/numpy NaN → None, numpy 스칼라 → Python 기본형."""
    out: dict[str, Any] = {}
    for key, val in record.items():
        if is_missing(val):
            out[key] = None
        elif hasattr(val, "item") and callable(val.item):
            try:
                out[key] = val.item()
            except (ValueError, TypeError):
                out[key] = str(val)
        elif isinstance(val, (pd.Timestamp,)):
            out[key] = val.isoformat()
        elif isinstance(val, float):
            out[key] = None if math.isnan(val) or math.isinf(val) else val
        else:
            out[key] = val
    return out


def find_column(columns: Iterable[str], *candidates: str) -> Optional[str]:
    """부분 문자열 매칭으로 엑셀 헤더 탐색."""
    col_list = [str(c) for c in columns]
    for candidate in candidates:
        for col in col_list:
            if candidate in col:
                return col
    return None


def row_val(row: pd.Series, *candidates: str) -> Any:
    for candidate in candidates:
        for col in row.index:
            if candidate in str(col):
                val = row[col]
                if not is_missing(val):
                    return val
    return None


def upsert_batched(
    client: Client,
    table: str,
    rows: list[dict[str, Any]],
    *,
    on_conflict: Optional[str] = None,
    batch_size: int = 500,
) -> int:
    total = 0
    for i in range(0, len(rows), batch_size):
        chunk = [clean_record(r) for r in rows[i : i + batch_size]]
        kwargs = {"on_conflict": on_conflict} if on_conflict else {}
        resp = client.table(table).upsert(chunk, **kwargs).execute()
        if getattr(resp, "error", None):
            raise RuntimeError(f"{table} upsert 실패: {resp.error}")
        total += len(chunk)
        print(f"\r  {table}: {total}/{len(rows)}", end="", flush=True)
    print()
    return total


def insert_batched(
    client: Client,
    table: str,
    rows: list[dict[str, Any]],
    *,
    batch_size: int = 500,
) -> int:
    total = 0
    for i in range(0, len(rows), batch_size):
        chunk = [clean_record(r) for r in rows[i : i + batch_size]]
        resp = client.table(table).insert(chunk).execute()
        if getattr(resp, "error", None):
            raise RuntimeError(f"{table} insert 실패: {resp.error}")
        total += len(chunk)
        print(f"\r  {table}: {total}/{len(rows)}", end="", flush=True)
    print()
    return total


def truncate_table(client: Client, table: str) -> None:
    """service_role로 테이블 전체 삭제 (재적재용)."""
    resp = client.table(table).delete().neq("id", 0).execute()
    if getattr(resp, "error", None):
        raise RuntimeError(f"{table} truncate 실패: {resp.error}")
