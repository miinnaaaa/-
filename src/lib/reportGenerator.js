/**
 * 모듈 04: 1-Click 사전영향평가서 자동 생성
 *
 * 브라우저 window.print() + 인쇄용 CSS 로 PDF 저장 (별도 서버·라이브러리 불필요).
 * GitHub Pages 정적 호스팅과 호환됩니다.
 *
 * @module reportGenerator
 */

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PRINT_STYLES = `
  @page {
    size: A4 portrait;
    margin: 16mm 18mm 20mm;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    font-family: "Pretendard", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif;
    color: #191f28;
    font-size: 10.5pt;
    line-height: 1.55;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .doc {
    max-width: 180mm;
    margin: 0 auto;
  }
  .doc-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid #0e7c6b;
    padding-bottom: 14px;
    margin-bottom: 18px;
  }
  .doc-header h1 {
    font-size: 20pt;
    font-weight: 800;
    letter-spacing: -0.03em;
    margin: 0 0 4px;
  }
  .doc-header .meta {
    font-size: 9pt;
    color: #8b95a1;
    line-height: 1.45;
  }
  .brand-badge {
    text-align: right;
    font-size: 9pt;
    color: #4e5968;
  }
  .brand-badge strong {
    display: block;
    font-size: 11pt;
    color: #0a5b4f;
    margin-bottom: 2px;
  }
  .target-box {
    background: #e8f5f2;
    border: 1px solid #b8e0d8;
    border-radius: 10px;
    padding: 12px 14px;
    margin-bottom: 18px;
  }
  .target-box .label {
    font-size: 9pt;
    font-weight: 700;
    color: #0a5b4f;
    letter-spacing: 0.04em;
    margin-bottom: 4px;
  }
  .target-box .name {
    font-size: 13pt;
    font-weight: 800;
  }
  .target-box .sub {
    font-size: 10pt;
    color: #4e5968;
    margin-top: 2px;
  }
  h2 {
    font-size: 11.5pt;
    font-weight: 800;
    margin: 20px 0 8px;
    padding-left: 10px;
    border-left: 3px solid #0e7c6b;
    page-break-after: avoid;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 0 0 14px;
    page-break-inside: avoid;
  }
  th, td {
    border: 1px solid #e5e8eb;
    padding: 8px 10px;
    text-align: left;
    vertical-align: top;
  }
  th {
    width: 30%;
    background: #f2f4f6;
    font-weight: 700;
    color: #4e5968;
    font-size: 9.5pt;
  }
  td { font-size: 10pt; }
  .highlight td { background: #f8fcfb; }
  .note {
    background: #f2f4f6;
    border-radius: 8px;
    padding: 12px 14px;
    font-size: 10pt;
    color: #4e5968;
    page-break-inside: avoid;
  }
  .note strong { color: #191f28; }
  .disclaimer {
    margin-top: 22px;
    padding-top: 12px;
    border-top: 1px solid #e5e8eb;
    font-size: 8.5pt;
    color: #8b95a1;
    line-height: 1.5;
  }
  .level-low { color: #0a5b4f; font-weight: 700; }
  .level-medium { color: #b26a00; font-weight: 700; }
  .level-high { color: #d64545; font-weight: 700; }
  .toolbar {
    position: sticky;
    top: 0;
    background: #fff;
    border-bottom: 1px solid #e5e8eb;
    padding: 10px 16px;
    display: flex;
    gap: 10px;
    z-index: 10;
  }
  .toolbar button {
    font-family: inherit;
    font-size: 13px;
    font-weight: 700;
    padding: 8px 16px;
    border-radius: 8px;
    border: none;
    cursor: pointer;
    background: #0e7c6b;
    color: #fff;
  }
  .toolbar button.secondary {
    background: #f2f4f6;
    color: #4e5968;
  }
  @media print {
    .toolbar { display: none !important; }
    .doc { max-width: none; }
    h2 { margin-top: 16px; }
  }
`;

/**
 * @param {object} ctx
 * @param {object} ctx.bank - BANKS 항목
 * @param {object} [ctx.location] - { title, subtitle, address }
 * @param {object} ctx.queue - { recC, wqMin, lambda, svcMin, targetMin }
 * @param {object} [ctx.vuln] - { aScore, interpretation, aBase, educationCorrection }
 * @param {Array}  [ctx.nearby] - 인근 대체 시설
 * @param {object} [ctx.pageSummary] - 현재 화면 요약
 * @param {Array}  [ctx.vulnTable] - 시도·행정동별 취약점수 목록
 */
export function buildReportHtml(ctx) {
  const b = ctx.bank;
  const q = ctx.queue;
  const vuln = ctx.vuln || {};
  const nearby = ctx.nearby || [];
  const pageSummary = ctx.pageSummary || {};
  const vulnTable = ctx.vulnTable || [];
  const loc = ctx.location || { title: b.branch, subtitle: b.name, address: '' };
  const interp = vuln.interpretation || { label: '—', description: '', level: 'medium' };
  const nearest = nearby[0];
  const generatedAt = ctx.generatedAt || new Date().toLocaleString('ko-KR');

  const altSufficiency =
    nearby.length >= 3 && nearest && nearest.거리 < 2
      ? '인근 동종 대체 시설이 다수(3곳 이상)이며 최근접 거리가 2km 미만으로, 대체 채널 충분성이 높은 것으로 판단됩니다.'
      : nearby.length >= 1
        ? '일부 대체 시설이 존재하나 거리·수용력을 추가 검토해야 합니다.'
        : '10km 이내 동종 대체 시설이 확인되지 않아, 폐쇄 시 접근성 공백 위험이 큽니다.';

  const opinion = b.hold
    ? '종합적으로 폐쇄·무인 전환은 보류하고, 창구 유지 또는 단계적 전환을 권고합니다. 최종 판단은 귀행 정책과 현장 의견을 반영해 주시기 바랍니다.'
    : `데이터 기반 분석 결과, ITM ${q.recC}대 규모의 디지털 점포 전환을 조건부로 검토할 수 있습니다. 목표 대기 ${q.targetMin}분 기준 예상 대기는 약 ${q.wqMin != null ? q.wqMin.toFixed(1) : '—'}분입니다. 본 문서는 의사결정 지원용이며 최종 승인은 귀행이 내립니다.`;

  const nearbyRows = nearby.slice(0, 8).map(
    (n) => `<tr><td>${esc(n.지점)}</td><td>${esc(n.주소)}</td><td style="text-align:right">${n.거리.toFixed(1)} km</td></tr>`
  ).join('');

  const levelClass = `level-${interp.level || 'medium'}`;

  const summaryRows = pageSummary.region ? `
  <h2>0. 분석 화면 요약</h2>
  <table>
    <tr><th>시·도</th><td>${esc(pageSummary.region)}</td></tr>
    <tr><th>금융기관</th><td>${esc(pageSummary.bankName)}</td></tr>
    <tr><th>분석 지점</th><td>${esc(pageSummary.branchName)}</td></tr>
    <tr><th>행정동 필터</th><td>${esc(pageSummary.dong)}</td></tr>
    <tr><th>시설 유형</th><td>${esc(pageSummary.branchType)}</td></tr>
    <tr><th>사전영향도</th><td>${pageSummary.impactScore != null ? esc(pageSummary.impactScore) + ' / 100' : '—'}</td></tr>
    <tr><th>디지털 적합성</th><td>${esc(pageSummary.suitability)}</td></tr>
    <tr><th>권고 ITM</th><td>${pageSummary.recItm != null ? esc(pageSummary.recItm) + '대' : '—'}</td></tr>
    <tr><th>목표 대기</th><td>${pageSummary.targetWait != null ? esc(pageSummary.targetWait) + '분' : '—'}</td></tr>
    <tr><th>종합 판정</th><td>${esc(pageSummary.verdict)}</td></tr>
  </table>` : '';

  const vulnAppendix = vulnTable.length ? (() => {
    const shown = vulnTable.slice(0, 80);
    const rows = shown.map((r) => `<tr>
      <td>${esc(r.sido)}</td>
      <td>${esc(r.sigungu)}</td>
      <td>${esc(r.admin_dong)}</td>
      <td style="text-align:right">${r.a_base != null ? Number(r.a_base).toFixed(2) : '—'}</td>
      <td style="text-align:right"><strong>${r.a_score != null ? Number(r.a_score).toFixed(2) : '—'}</strong></td>
      <td>${esc(r.impact)}</td>
    </tr>`).join('');
    const more = vulnTable.length > shown.length
      ? `<p style="font-size:9pt;color:#8b95a1;margin-top:6px">전체 ${vulnTable.length}개 행정동 중 상위 ${shown.length}개 표시 · 전체 데이터는 CSV로 함께 저장됩니다.</p>`
      : '';
    return `
  <h2>6. 시·도 행정동별 취약점수</h2>
  <table>
    <thead><tr>
      <th>시도</th><th>시군구</th><th>행정동</th>
      <th style="text-align:right">기초취약점수</th>
      <th style="text-align:right">디지털취약점수</th>
      <th>영향등급</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>${more}`;
  })() : '';

  return `<!DOCTYPE html>
<html lang="ko"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>사전영향평가서 — ${esc(loc.title)}</title>
<style>${PRINT_STYLES}</style>
</head><body>
<div class="toolbar no-print">
  <button type="button" onclick="window.print()">PDF로 저장 (인쇄)</button>
  <button type="button" class="secondary" onclick="window.close()">닫기</button>
</div>
<div class="doc">
  <header class="doc-header">
    <div>
      <h1>사전영향평가서</h1>
      <div class="meta">딸깍(DDALGAK) 은행 디지털 점포 전환 의사결정 지원 시스템<br>자동 생성 초안 · ${esc(generatedAt)}</div>
    </div>
    <div class="brand-badge">
      <strong>DDALGAK DSS</strong>
      데이터 근거 제공 · 최종 판단은 은행
    </div>
  </header>

  ${summaryRows}

  <div class="target-box">
    <div class="label">평가 대상</div>
    <div class="name">${esc(loc.title)}</div>
    <div class="sub">${esc(loc.subtitle)}${loc.address ? ` · ${esc(loc.address)}` : ''}</div>
  </div>

  <h2>1. 지점·영향 개요</h2>
  <table>
    <tr><th>금융기관</th><td>${esc(b.name)}</td></tr>
    <tr><th>분석 지점/지역</th><td>${esc(loc.title)}</td></tr>
    <tr><th>사전영향도</th><td>${esc(b.s1?.score)} / 100</td></tr>
    <tr><th>디지털 적합성</th><td>${esc(b.s2?.grade)} (${esc(b.s2?.gradeLabel)})</td></tr>
    <tr><th>종합 판정</th><td>${esc(b.verdict)}</td></tr>
  </table>

  <h2>2. A지표(디지털 전환 취약도)</h2>
  <table>
    <tr class="highlight"><th>A지표 점수</th><td><strong>${vuln.aScore != null ? vuln.aScore.toFixed(2) : '—'}</strong> 점</td></tr>
    <tr><th>기초취약도 (A_base)</th><td>${vuln.aBase != null ? vuln.aBase.toFixed(2) : '—'}</td></tr>
    <tr><th>학력보정계수</th><td>${vuln.educationCorrection != null ? vuln.educationCorrection.toFixed(3) : '—'}</td></tr>
    <tr><th>해석</th><td><span class="${levelClass}">${esc(interp.label)}</span> — ${esc(interp.description)}</td></tr>
  </table>

  <h2>3. ITM 최적 설치 대수 (Sakasegawa G/G/c)</h2>
  <table>
    <tr><th>피크 도착률 λ</th><td>${esc(q.lambda)} 명/시</td></tr>
    <tr><th>서비스율 μ</th><td>${q.svcMin > 0 ? (60 / q.svcMin).toFixed(1) : '—'} 명/시 (처리 ${esc(q.svcMin)}분/건)</td></tr>
    <tr><th>목표 대기시간</th><td>${esc(q.targetMin)} 분</td></tr>
    <tr class="highlight"><th>권고 ITM 대수</th><td><strong>${esc(q.recC)}대</strong></td></tr>
    <tr><th>예상 평균 대기</th><td>${q.wqMin != null ? `${q.wqMin.toFixed(1)}분` : '—'}</td></tr>
  </table>

  <h2>4. 대체 채널 충분성 (10km 이내)</h2>
  <table>
    <tr><th>동종 시설 수</th><td>${nearby.length}곳</td></tr>
    <tr><th>최근접 대체</th><td>${nearest ? `${esc(nearest.지점)} (${nearest.거리.toFixed(1)}km)` : '—'}</td></tr>
    <tr><th>판단 근거</th><td>${esc(altSufficiency)}</td></tr>
  </table>
  ${nearby.length ? `
  <table>
    <thead><tr><th>지점명</th><th>주소</th><th style="text-align:right">거리</th></tr></thead>
    <tbody>${nearbyRows}</tbody>
  </table>` : ''}

  <h2>5. 종합 의견</h2>
  <div class="note"><strong>의사결정 지원 의견:</strong> ${esc(opinion)}</div>

  ${vulnAppendix}

  <p class="disclaimer">
    본 문서는 AI가 자동으로 최종 결정하는 것이 아니라, 공개 데이터·큐잉 모델·A지표 산식을 바탕으로
    의사결정 근거를 제공하는 DSS 산출물입니다. 실제 폐쇄·전환 여부와 ITM 설치 대수는
    귀행의 내부 정책·현장 검토·규제 요건을 반영하여 최종 확정하시기 바랍니다.
  </p>
</div>
<script>
  window.addEventListener('load', function() {
    setTimeout(function() { window.focus(); }, 300);
  });
</script>
</body></html>`;
}

/**
 * 새 창에서 인쇄 대화상자를 열어 PDF 저장 유도
 * @param {object} ctx - buildReportHtml 과 동일
 */
export function downloadPdf(ctx) {
  const html = buildReportHtml(ctx);
  const win = window.open('', '_blank', 'noopener,noreferrer,width=920,height=760');
  if (!win) {
    alert('팝업이 차단되었습니다. 브라우저에서 팝업을 허용한 뒤 다시 시도해 주세요.');
    return false;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.addEventListener('load', () => {
    setTimeout(() => win.print(), 400);
  });
  return true;
}

export function attachToWindow(win = globalThis) {
  win.DDALGAK = win.DDALGAK || {};
  win.DDALGAK.report = { buildReportHtml, downloadPdf };
}
