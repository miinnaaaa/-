import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

export function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      'SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 가 .env 에 필요합니다. .env.example 참고.'
    );
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export const DATA_DIR = path.join(__dirname, '..', 'data');

export const REGIONS = [
  '서울', '경기', '인천', '강원', '충북', '충남', '대전', '세종',
  '전북', '전남', '경북', '대구', '경남', '부산', '울산', '제주',
];

export function inferBranchType(placeName) {
  const n = String(placeName);
  if (/365|무인/i.test(n)) return '365';
  if (/ATM/i.test(n)) return 'ATM';
  return '은행';
}

export function inferCompany(placeName) {
  const banks = [
    'KB국민', '국민', '신한', '하나', '우리', 'NH농협', '농협', 'IBK기업', 'SC제일',
    '씨티', 'BNK', 'DGB', '광주', '전북', '제주', '새마을', '신협', '수협', '산업',
  ];
  for (const b of banks) {
    if (placeName.includes(b)) return b;
  }
  return null;
}

export async function upsertBatched(sb, table, rows, batchSize = 500) {
  let total = 0;
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    const { error } = await sb.from(table).upsert(chunk, {
      onConflict: table === 'branches' ? 'region,place_name,longitude,latitude' : undefined,
      ignoreDuplicates: table !== 'branches',
    });
    if (error) throw error;
    total += chunk.length;
    process.stdout.write(`\r  ${table}: ${total}/${rows.length}`);
  }
  process.stdout.write('\n');
  return total;
}
