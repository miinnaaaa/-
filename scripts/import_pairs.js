/**
 * 결과_10km_쌍목록.csv → branch_pairs_10km
 */
import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse/sync';
import { DATA_DIR, getSupabaseAdmin, upsertBatched } from './lib/supabaseAdmin.js';

async function main() {
  const file = path.join(DATA_DIR, '결과_10km_쌍목록.csv');
  if (!fs.existsSync(file)) throw new Error(`파일 없음: ${file}`);

  const raw = fs.readFileSync(file, 'utf8');
  const records = parse(raw, { columns: true, skip_empty_lines: true });
  const rows = records.map((r) => ({
    region: r.지역,
    company: r.회사,
    branch_type: r.유형,
    branch_a: r.지점A,
    address_a: r.주소A || null,
    branch_b: r.지점B,
    address_b: r.주소B || null,
    distance_km: parseFloat(r.거리km),
  }));

  console.log(`${rows.length}건 쌍목록 upsert...`);
  const sb = getSupabaseAdmin();
  await upsertBatched(sb, 'branch_pairs_10km', rows, 1000);
  console.log('branch_pairs_10km 적재 완료');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
