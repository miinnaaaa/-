/**
 * 지역별은행_더미데이터_전체.xlsx → branch_queue_dummy
 * 파일이 없으면 banks.js 데모 4지점 시드만 삽입
 */
import fs from 'fs';
import path from 'path';
import xlsx from 'xlsx';
import { DATA_DIR, getSupabaseAdmin, upsertBatched } from './lib/supabaseAdmin.js';

const DUMMY_FILENAME = '지역별은행_더미데이터_전체.xlsx';

const DEMO_SEED = [
  {
    bank_name: '하나은행 강남역금융센터지점',
    sido: '서울', sigungu: '서초구', admin_dong: '서초동',
    elderly_ratio_pct: 9.2, branch_type: '은행',
    lambda_counter: 25, service_time_counter_min: 4, mu_counter: 15,
    elderly_correction: 0.05, counter_count: 3,
  },
  {
    bank_name: 'KB국민은행 노원종합금융센터',
    sido: '서울', sigungu: '노원구', admin_dong: '상계동',
    elderly_ratio_pct: 34.5, branch_type: '은행',
    lambda_counter: 55, service_time_counter_min: 6, mu_counter: 10,
    elderly_correction: 0.15, counter_count: 4,
  },
  {
    bank_name: '신한은행 여의도중앙금융센터',
    sido: '서울', sigungu: '영등포구', admin_dong: '여의도동',
    elderly_ratio_pct: 7.1, branch_type: '은행',
    lambda_counter: 70, service_time_counter_min: 4.5, mu_counter: 13.3,
    elderly_correction: 0.03, counter_count: 5,
  },
  {
    bank_name: '우리은행 청담중앙지점',
    sido: '서울', sigungu: '강남구', admin_dong: '청담동',
    elderly_ratio_pct: 21.4, branch_type: '은행',
    lambda_counter: 40, service_time_counter_min: 5, mu_counter: 12,
    elderly_correction: 0.08, counter_count: 3,
  },
];

function mapExcelRow(r) {
  const g = (k) => r[k] ?? r[k?.replace(/\s/g, '')];
  return {
    bank_name: g('은행명'),
    address: g('주소'),
    road_address: g('도로명주소'),
    longitude: parseFloat(g('경도')) || null,
    latitude: parseFloat(g('위도')) || null,
    sido: g('시도'),
    sigungu: g('시군구(매칭)') || g('시군구'),
    admin_dong: g('행정동(매칭)') || g('행정동'),
    admin_dong_population: parseInt(g('행정동 인구'), 10) || null,
    elderly_ratio_pct: parseFloat(g('고령인구비율')) || null,
    branch_type: g('지점유형'),
    service_channel: g('서비스채널(대표)'),
    daily_visitors_rep: parseFloat(g('일평균 이용객(대표)')) || null,
    lambda_rep: parseFloat(g('시간당 고객도착률 λ(대표)')) || null,
    service_time_rep_min: parseFloat(g('평균 서비스시간(대표,분)')) || null,
    mu_rep: parseFloat(g('서비스율 μ(대표,명/시간)')) || null,
    wait_time_rep_min: parseFloat(g('평균 대기시간(대표,분,Sakasegawa)')) || null,
    elderly_correction: parseFloat(g('고령보정계수')) || null,
    scale_index: parseFloat(g('지점규모지수(더미)')) || null,
    counter_count: parseInt(g('창구수 c(더미,관측보정)'), 10) || null,
    rho_counter: parseFloat(g('가동률 ρ(창구)')) || null,
    daily_visitors_counter: parseFloat(g('일평균 이용객(창구)')) || null,
    lambda_counter: parseFloat(g('시간당 고객도착률 λ(창구)')) || null,
    service_time_counter_min: parseFloat(g('평균 서비스시간(창구,분)')) || null,
    mu_counter: parseFloat(g('서비스율 μ(창구,명/시간)')) || null,
    wait_time_counter_min: parseFloat(g('평균 대기시간(창구,분,Sakasegawa)')) || null,
    atm_server_count: parseInt(g('ATM 서버수(c=1)'), 10) || null,
    rho_atm: parseFloat(g('가동률 ρ(ATM)')) || null,
    atm_service_time_min: parseFloat(g('ATM 평균처리시간(분)')) || null,
    mu_atm: parseFloat(g('ATM 서비스율 μ(명/시간)')) || null,
    atm_usage_ratio: parseFloat(g('ATM 이용비율')) || null,
    lambda_atm: parseFloat(g('시간당 고객도착률 λ(ATM)')) || null,
    wait_time_atm_min: parseFloat(g('평균 대기시간(ATM,분,Sakasegawa)')) || null,
  };
}

async function main() {
  const sb = getSupabaseAdmin();
  const file = path.join(DATA_DIR, DUMMY_FILENAME);
  let rows;

  if (fs.existsSync(file)) {
    const wb = xlsx.readFile(file);
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const json = xlsx.utils.sheet_to_json(sheet);
    rows = json.map(mapExcelRow).filter((r) => r.bank_name);
    console.log(`엑셀 ${rows.length}건 파싱`);
  } else {
    console.warn(`⚠ ${DUMMY_FILENAME} 없음 — 데모 4지점 시드 사용`);
    rows = DEMO_SEED;
  }

  await upsertBatched(sb, 'branch_queue_dummy', rows);
  console.log('branch_queue_dummy 적재 완료');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
