/**
 * 결과_10km_쌍목록.csv → data/pairs.js (프론트 정적 폴백)
 * 전체 8만+ 쌍은 용량이 크므로 기본은 데모 pairKey만 생성.
 * --full 플래그로 전체 생성 가능 (Git LFS 권장).
 */
import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse/sync';
import { DATA_DIR } from './lib/supabaseAdmin.js';

const DEMO_KEYS = [
  '하나은행 강남역금융센터지점',
  'KB국민은행 노원종합금융센터',
  '신한은행 여의도중앙금융센터',
  '우리은행 청담중앙지점',
];

const full = process.argv.includes('--full');
const file = path.join(DATA_DIR, '결과_10km_쌍목록.csv');
const out = path.join(DATA_DIR, 'pairs.js');

const raw = fs.readFileSync(file, 'utf8');
const records = parse(raw, { columns: true, skip_empty_lines: true });

const map = {};

function addEntry(branchKey, otherName, otherAddr, distKm) {
  if (!map[branchKey]) map[branchKey] = { 인근: [] };
  map[branchKey].인근.push({ 지점: otherName, 주소: otherAddr, 거리: distKm });
}

for (const r of records) {
  const dist = parseFloat(r.거리km);
  if (full || DEMO_KEYS.includes(r.지점A) || DEMO_KEYS.includes(r.지점B)) {
    addEntry(r.지점A, r.지점B, r.주소B, dist);
    addEntry(r.지점B, r.지점A, r.주소A, dist);
  }
}

// 데모 지점 중 CSV에 없는 경우 — banks.js 서술과 일치하는 최소 폴백
const fallbacks = {
  '하나은행 강남역금융센터지점': [
    { 지점: '신한은행 강남역금융센터', 주소: '서울 서초구 서초대로 396', 거리: 0.35 },
    { 지점: 'NH농협은행 강남역금융센터', 주소: '서울 강남구 강남대로 388', 거리: 0.42 },
  ],
  '신한은행 여의도중앙금융센터': [
    { 지점: 'KB국민은행 여의도', 주소: '서울 영등포구 여의대로', 거리: 0.8 },
  ],
  '우리은행 청담중앙지점': [
    { 지점: '신한은행 청담', 주소: '서울 강남구 영동대로', 거리: 1.2 },
  ],
};

for (const [key, list] of Object.entries(fallbacks)) {
  if (!map[key] || map[key].인근.length === 0) {
    map[key] = { 인근: list };
  }
}

for (const k of Object.keys(map)) {
  map[k].인근.sort((a, b) => a.거리 - b.거리);
}

const js = `// 자동 생성 — npm run generate:pairs-js\nconst PAIRS = ${JSON.stringify(map, null, 2)};\n`;
fs.writeFileSync(out, js, 'utf8');
console.log(`pairs.js 생성: ${Object.keys(map).length}개 키 → ${out}`);
