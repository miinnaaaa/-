#!/usr/bin/env python3
"""
전체 데이터 적재 오케스트레이터 (Step 1 마이그레이션 적용 후 실행)

순서:
  1. branches (16개 지역 CSV)
  2. branch_pairs_10km (10km 쌍목록)
  3. admin_dong_vulnerability (행정동 취약점수)
  4. branch_queue_dummy (큐잉 더미)
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent

STEPS: list[tuple[str, bool]] = [
    ("import_branches.py", False),
    ("import_pairs.py", True),
    ("import_vulnerability.py", False),
    ("import_queue_dummy.py", True),
]


def run_script(name: str, extra_args: list[str]) -> None:
    path = SCRIPTS_DIR / name
    cmd = [sys.executable, str(path), *extra_args]
    label = f"{name} {' '.join(extra_args)}".strip()
    print(f"\n=== {label} ===")
    result = subprocess.run(cmd, check=False)
    if result.returncode != 0:
        raise RuntimeError(f"{name} 실패 (exit {result.returncode})")


def main() -> None:
    parser = argparse.ArgumentParser(description="DDALGAK DSS 전체 데이터 적재")
    parser.add_argument(
        "--no-fresh",
        action="store_true",
        help="쌍목록/큐잉 테이블을 비우지 않고 추가 insert (중복 주의)",
    )
    args = parser.parse_args()

    for script, supports_fresh in STEPS:
        extra: list[str] = []
        if supports_fresh and not args.no_fresh:
            extra.append("--fresh")
        run_script(script, extra)

    print("\n[DONE] 전체 적재 완료")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"오류: {exc}", file=sys.stderr)
        sys.exit(1)
