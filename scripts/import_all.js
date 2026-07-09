/**
 * 전체 데이터 적재 오케스트레이터
 * Node.js 선택 이유: @supabase/supabase-js 공식 SDK, csv-parse/xlsx 생태계,
 * 팀원 Windows/Mac 공통 실행 용이 (Python pandas 대비 의존성 단순).
 */
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const steps = [
  'import_branches.js',
  'import_pairs.js',
  'import_vulnerability.js',
  'import_queue_dummy.js',
];

function run(script) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(__dirname, script)], {
      stdio: 'inherit',
      env: process.env,
    });
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${script} failed`))));
  });
}

async function main() {
  for (const s of steps) {
    console.log(`\n=== ${s} ===`);
    await run(s);
  }
  console.log('\n✅ 전체 적재 완료');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
