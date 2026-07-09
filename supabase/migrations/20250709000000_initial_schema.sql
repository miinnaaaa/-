-- 딸깍(DDALGAK) DSS — 초기 스키마
-- PostGIS 활성화 + 지점/쌍목록/취약점수/큐잉 더미 테이블
--
-- 데이터 소스 매핑:
--   [지역]_banks_최종.csv (16개)     → branches
--   결과_10km_쌍목록.csv              → branch_pairs_10km
--   행정동_통합비율_취약점수_최종.xlsx → admin_dong_vulnerability
--   지역별은행_더미데이터_전체.xlsx    → branch_queue_dummy

CREATE EXTENSION IF NOT EXISTS postgis;

COMMENT ON EXTENSION postgis IS 'GIS 반경 검색·거리 계산 (branches.location)';

-- ── 1. 전국 지점 통합 (16개 지역 CSV) ─────────────────────────────
CREATE TABLE IF NOT EXISTS branches (
  id            BIGSERIAL PRIMARY KEY,
  region        TEXT NOT NULL,
  place_name    TEXT NOT NULL,
  address_name  TEXT,
  road_address  TEXT,
  longitude     DOUBLE PRECISION NOT NULL,
  latitude      DOUBLE PRECISION NOT NULL,
  location      GEOGRAPHY(POINT, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
  ) STORED,
  branch_type   TEXT,  -- 은행 / ATM / 365 (place_name 휴리스틱)
  company       TEXT,  -- 은행사 추출 (선택)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (region, place_name, longitude, latitude)
);

CREATE INDEX IF NOT EXISTS idx_branches_region ON branches (region);
CREATE INDEX IF NOT EXISTS idx_branches_place_name ON branches (place_name);
CREATE INDEX IF NOT EXISTS idx_branches_location_gist ON branches USING GIST (location);

COMMENT ON TABLE branches IS '전국 은행·ATM·365 지점 (16개 지역 CSV 통합)';
COMMENT ON COLUMN branches.location IS 'PostGIS geography(Point,4326) — longitude/latitude에서 자동 생성';

-- ── 2. 10km 이내 동종 지점 쌍 ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS branch_pairs_10km (
  id          BIGSERIAL PRIMARY KEY,
  region      TEXT NOT NULL,
  company     TEXT NOT NULL,
  branch_type TEXT NOT NULL,
  branch_a    TEXT NOT NULL,
  address_a   TEXT,
  branch_b    TEXT NOT NULL,
  address_b   TEXT,
  distance_km DOUBLE PRECISION NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pairs_region ON branch_pairs_10km (region);
CREATE INDEX IF NOT EXISTS idx_pairs_company_type ON branch_pairs_10km (company, branch_type);
CREATE INDEX IF NOT EXISTS idx_pairs_branch_a ON branch_pairs_10km (branch_a);
CREATE INDEX IF NOT EXISTS idx_pairs_branch_b ON branch_pairs_10km (branch_b);
CREATE INDEX IF NOT EXISTS idx_pairs_distance ON branch_pairs_10km (distance_km);

COMMENT ON TABLE branch_pairs_10km IS '동일 회사·유형 지점 간 10km 이내 쌍 (대체 접근성 분석)';

-- ── 3. 행정동 취약점수 (A지표) ────────────────────────────────────
CREATE TABLE IF NOT EXISTS admin_dong_vulnerability (
  id                    BIGSERIAL PRIMARY KEY,
  sido                  TEXT NOT NULL,
  sigungu               TEXT NOT NULL,
  admin_dong            TEXT NOT NULL,
  population            INTEGER,
  farmer_ratio_pct      DOUBLE PRECISION,
  elderly_count         INTEGER,
  elderly_ratio_pct     DOUBLE PRECISION,
  disability_count      INTEGER,
  disability_ratio_pct  DOUBLE PRECISION,
  disability_source     TEXT,
  welfare_count         INTEGER,
  welfare_ratio_pct     DOUBLE PRECISION,
  welfare_source        TEXT,
  education_correction  DOUBLE PRECISION,
  a_base                DOUBLE PRECISION,
  a_score               DOUBLE PRECISION,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sido, sigungu, admin_dong)
);

CREATE INDEX IF NOT EXISTS idx_vuln_sido ON admin_dong_vulnerability (sido);
CREATE INDEX IF NOT EXISTS idx_vuln_a_score ON admin_dong_vulnerability (a_score);
CREATE INDEX IF NOT EXISTS idx_vuln_sido_score ON admin_dong_vulnerability (sido, a_score);

COMMENT ON TABLE admin_dong_vulnerability IS '행정동별 취약계층 비율·A지표 (모듈01 입력/검증용)';
COMMENT ON COLUMN admin_dong_vulnerability.a_base IS '가중 취약계층 비율 합 (기초취약도)';
COMMENT ON COLUMN admin_dong_vulnerability.a_score IS '최종 A지표 = a_base - education_correction';

-- ── 4. 큐잉 시뮬레이터 더미 입력 ──────────────────────────────────
CREATE TABLE IF NOT EXISTS branch_queue_dummy (
  id                          BIGSERIAL PRIMARY KEY,
  bank_name                   TEXT NOT NULL,
  address                     TEXT,
  road_address                TEXT,
  longitude                   DOUBLE PRECISION,
  latitude                    DOUBLE PRECISION,
  sido                        TEXT,
  sigungu                     TEXT,
  admin_dong                  TEXT,
  admin_dong_population       INTEGER,
  elderly_ratio_pct           DOUBLE PRECISION,
  branch_type                 TEXT,
  service_channel             TEXT,
  daily_visitors_rep          DOUBLE PRECISION,
  lambda_rep                  DOUBLE PRECISION,
  service_time_rep_min        DOUBLE PRECISION,
  mu_rep                      DOUBLE PRECISION,
  wait_time_rep_min           DOUBLE PRECISION,
  elderly_correction          DOUBLE PRECISION,
  scale_index                 DOUBLE PRECISION,
  counter_count               INTEGER,
  rho_counter                 DOUBLE PRECISION,
  daily_visitors_counter      DOUBLE PRECISION,
  lambda_counter              DOUBLE PRECISION,
  service_time_counter_min    DOUBLE PRECISION,
  mu_counter                  DOUBLE PRECISION,
  wait_time_counter_min       DOUBLE PRECISION,
  atm_server_count            INTEGER,
  rho_atm                     DOUBLE PRECISION,
  atm_service_time_min        DOUBLE PRECISION,
  mu_atm                      DOUBLE PRECISION,
  atm_usage_ratio             DOUBLE PRECISION,
  lambda_atm                  DOUBLE PRECISION,
  wait_time_atm_min           DOUBLE PRECISION,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_queue_bank ON branch_queue_dummy (bank_name);
CREATE INDEX IF NOT EXISTS idx_queue_sido ON branch_queue_dummy (sido);

COMMENT ON TABLE branch_queue_dummy IS '지점별 λ·μ·창구수 등 큐잉 시뮬레이터 입력 (모듈02)';

-- ── RLS: anon 읽기 허용 (프론트 직접 조회) ─────────────────────────
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE branch_pairs_10km ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_dong_vulnerability ENABLE ROW LEVEL SECURITY;
ALTER TABLE branch_queue_dummy ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon_read_branches" ON branches
  FOR SELECT TO anon USING (true);

CREATE POLICY "anon_read_pairs" ON branch_pairs_10km
  FOR SELECT TO anon USING (true);

CREATE POLICY "anon_read_vuln" ON admin_dong_vulnerability
  FOR SELECT TO anon USING (true);

CREATE POLICY "anon_read_queue" ON branch_queue_dummy
  FOR SELECT TO anon USING (true);

-- service_role은 마이그레이션/적재 스크립트에서 bypass

-- ── PostGIS 반경 검색 RPC (프론트/Edge Function 공용) ───────────────
CREATE OR REPLACE FUNCTION branches_within_radius(
  center_lng DOUBLE PRECISION,
  center_lat DOUBLE PRECISION,
  radius_m DOUBLE PRECISION DEFAULT 10000
)
RETURNS SETOF branches
LANGUAGE sql STABLE
AS $$
  SELECT b.*
  FROM branches b
  WHERE ST_DWithin(
    b.location,
    ST_SetSRID(ST_MakePoint(center_lng, center_lat), 4326)::geography,
    radius_m
  )
  ORDER BY ST_Distance(
    b.location,
    ST_SetSRID(ST_MakePoint(center_lng, center_lat), 4326)::geography
  );
$$;

COMMENT ON FUNCTION branches_within_radius IS '중심 좌표 반경(m) 내 지점 검색 — GIS 대시보드·대체점포 탐색';

GRANT EXECUTE ON FUNCTION branches_within_radius TO anon, authenticated;
