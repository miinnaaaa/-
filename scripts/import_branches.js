/**
 * 16개 지역 CSV → branches 테이블 upsert
 * 컬럼: place_name, address_name, road_address_name, x(경도), y(위도)
 */
import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse/sync';
import {
  DATA_DIR, REGIONS, getSupabaseAdmin, inferBranchType, inferCompany, upsertBatched,
} from './lib/supabaseAdmin.js';

async function main() {
  const sb = getSupabaseAdmin();
  const allRows = [];

  for (const region of REGIONS) {
    const file = path.join(DATA_DIR, `${region}_banks_최종.csv`);
    if (!fs.existsSync(file)) {
      console.warn(`⚠ 파일 없음: ${file}`);
      continue;
    }
    const raw = fs.readFileSync(file, 'utf8');
    const records = parse(raw, { columns: true, skip_empty_lines: true, relax_column_count: true });
    for (const r of records) {
      const lng = parseFloat(r.x);
      const lat = parseFloat(r.y);
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
      const placeName = r.place_name?.trim();
      if (!placeName) continue;
      allRows.push({
        region,
        place_name: placeName,
        address_name: r.address_name || null,
        road_address: r.road_address_name || null,
        longitude: lng,
        latitude: lat,
        branch_type: inferBranchType(placeName),
        company: inferCompany(placeName),
      });
    }
    console.log(`✓ ${region}: ${records.length}행 파싱`);
  }

  console.log(`총 ${allRows.length}건 upsert 시작...`);
  await upsertBatched(sb, 'branches', allRows);
  console.log('branches 적재 완료');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
