/**
 * 딸깍(DDALGAK) DSS — 메인 애플리케이션 (ES Module)
 */

import {
  calcA,
  fromAdminDongRow,
  aScoreToColor,
  interpretA,
} from './src/lib/vulnerabilityIndex.js';

import {
  DEFAULT_COST,
  sakasegawaWqHours,
  findMinServers,
  compareServerCounts,
  simulateBranch,
} from './src/lib/queueSimulation.js';

import {
  isConfigured,
  fetchBranches,
  fetchVulnerabilityBySido,
  fetchAllQueueDummy,
  fetchQueueDummy,
} from './src/lib/supabaseClient.js';

import {
  BANK_CATALOG,
  matchBankByPlaceName,
  getBankMeta,
} from './src/lib/bankCatalog.js';

const BANKS = globalThis.BANKS ?? {};
const PAIRS = globalThis.PAIRS ?? {};

const REGION_CENTER = {
  서울: { lat: 37.5665, lng: 126.978, level: 9 },
  경기: { lat: 37.45, lng: 127.05, level: 11 },
  인천: { lat: 37.4563, lng: 126.7052, level: 10 },
  부산: { lat: 35.1796, lng: 129.0756, level: 10 },
  대구: { lat: 35.8714, lng: 128.6014, level: 10 },
  대전: { lat: 36.3504, lng: 127.3845, level: 10 },
  광주: { lat: 35.1595, lng: 126.8526, level: 10 },
  울산: { lat: 35.5384, lng: 129.3114, level: 10 },
  세종: { lat: 36.4801, lng: 127.289, level: 10 },
  강원: { lat: 37.8228, lng: 128.1555, level: 11 },
  충북: { lat: 36.8, lng: 127.7, level: 11 },
  충남: { lat: 36.5184, lng: 126.8, level: 11 },
  전북: { lat: 35.7175, lng: 127.153, level: 11 },
  전남: { lat: 34.8679, lng: 126.991, level: 11 },
  경북: { lat: 36.4919, lng: 128.8889, level: 11 },
  경남: { lat: 35.4606, lng: 128.2132, level: 11 },
  제주: { lat: 33.4996, lng: 126.5312, level: 10 },
};

const SIDO_QUERY = {
  서울: '서울', 경기: '경기', 인천: '인천', 부산: '부산', 대구: '대구',
  대전: '대전', 광주: '광주', 울산: '울산', 세종: '세종', 강원: '강원',
  충북: '충북', 충남: '충남', 전북: '전북', 전남: '전남', 경북: '경북', 경남: '경남', 제주: '제주',
};

const DEBOUNCE_MS = 500;

const METRO_SIDO = new Set(['서울', '인천', '부산', '대구', '대전', '광주', '울산']);

const state = {
  bank: 'hana',
  region: '서울',
  city: '__all__',
  dong: '__all__',
  branchType: '',
  targetWaitMin: 5,
  lambda: 40,
  svcMin: 5,
  recC: 4,
  chosenC: 4,
  map: null,
  mapReady: false,
  mapInitPromise: null,
  overlays: [],
  heatmap: null,
  markers: [],
  clusterer: null,
  vulnRows: [],
  branches: [],
  queueRows: [],
  selected: null,
  selectedBranch: null,
  debounceTimer: null,
  panelVuln: null,
  panelSim: null,
  queueRowCache: null,
};

function debounce(fn, ms) {
  return (...args) => {
    clearTimeout(state.debounceTimer);
    state.debounceTimer = setTimeout(() => fn(...args), ms);
  };
}

const IMPACT_GRADE_LABEL = {
  A: '낮음',
  B: '중간',
  C: '높음',
};

function formatImpactGradeLabel(grade, fallback = '중간') {
  return IMPACT_GRADE_LABEL[grade] ?? fallback;
}

function gradeKind(g) { return g === 'A' ? 'ok' : g === 'B' ? 'warn' : 'risk'; }
function scoreKind(s) { return s > 70 ? 'risk' : s >= 40 ? 'warn' : 'ok'; }
function kindVar(k) { return k === 'ok' ? 'var(--accent)' : k === 'warn' ? 'var(--warn)' : 'var(--risk)'; }
function kindSoft(k) { return k === 'ok' ? 'var(--accent-soft)' : k === 'warn' ? 'var(--warn-soft)' : 'var(--risk-soft)'; }
function kindHex(k) { return k === 'ok' ? '#0E7C6B' : k === 'warn' ? '#B26A00' : '#C0392B'; }

function setNavDot(s, k) {
  const el = document.querySelector(`.nav-item[data-s="${s}"] .st`);
  if (el) el.className = `st st-${k}`;
}

function mu() { return 60 / state.svcMin; }

function getBankProfile(id) {
  return BANKS[id] ?? BANKS.hana;
}

function inferBranchType(placeName) {
  const n = String(placeName || '');
  if (/365|무인/i.test(n)) return '365';
  if (/ATM/i.test(n)) return 'ATM';
  return '은행';
}

function getBranchType(branch) {
  return branch?.branch_type || inferBranchType(branch?.place_name);
}

function formatBranchLabel(branch, bankId = state.bank) {
  const meta = getBankMeta(bankId);
  const profile = getBankProfile(bankId);
  const bankLabel = meta?.name ?? profile.name;
  const raw = String(branch?.place_name || profile.branch || '').trim();
  if (!raw) return bankLabel;
  if (matchBankByPlaceName(raw)) return raw;
  if (raw.includes(bankLabel) || raw.includes(bankLabel.replace(/은행$/, ''))) return raw;
  if (BANK_CATALOG.some((b) => b.patterns.some((p) => raw.includes(p)))) return raw;
  return `${bankLabel} ${raw}`;
}

function getBranchAddressText(branch) {
  return [branch?.address_name, branch?.road_address, branch?.road_address_name]
    .filter(Boolean)
    .join(' ');
}

function resolveBranchDongKey(branch) {
  const addr = getBranchAddressText(branch);
  if (!addr) return null;

  let best = null;
  let bestScore = 0;

  for (const v of state.vulnRows) {
    const sig = (v.sigungu || v.시군구 || '').trim();
    const dong = (v.admin_dong || v.행정동 || '').trim();
    if (!dong) continue;

    let score = 0;
    if (addr.includes(dong)) score += 3;
    else if (addr.includes(dong.replace(/동$/, ''))) score += 2;

    if (sig && addr.includes(sig)) score += 2;
    else if (sig) {
      const sigShort = sig.replace(/(구|군|시)$/, '');
      if (sigShort && addr.includes(sigShort)) score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      best = `${sig}|${dong}`;
    }
  }

  return bestScore >= 3 ? best : null;
}

function vulnRowKey(row) {
  return `${(row.sigungu || row.시군구 || '').trim()}|${(row.admin_dong || row.행정동 || '').trim()}`;
}

function splitAdminUnits(sigungu, region = state.region) {
  const raw = (sigungu || '').trim();
  if (!raw) return { cityKey: region, cityLabel: region, gu: null, sigungu: raw };

  if (METRO_SIDO.has(region)) {
    return { cityKey: raw, cityLabel: raw, gu: raw, sigungu: raw };
  }

  const nested = raw.match(/^(.+?(?:시|군))\s+(.+)$/);
  if (nested) {
    return { cityKey: nested[1], cityLabel: nested[1], gu: nested[2], sigungu: raw };
  }
  if (/시|군$/.test(raw)) {
    return { cityKey: raw, cityLabel: raw, gu: null, sigungu: raw };
  }
  return { cityKey: raw, cityLabel: raw, gu: null, sigungu: raw };
}

function getVulnRowMeta(row) {
  const sigungu = (row.sigungu || row.시군구 || '').trim();
  const adminDong = (row.admin_dong || row.행정동 || '').trim();
  const units = splitAdminUnits(sigungu);
  const isMetro = METRO_SIDO.has(state.region);
  const guDongLabel = isMetro
    ? (isCityFiltered() ? adminDong : `${units.cityLabel} ${adminDong}`)
    : (units.gu && units.gu !== adminDong ? `${units.gu} ${adminDong}` : adminDong);
  const fullLabel = isMetro
    ? `${units.cityLabel} ${adminDong}`.trim()
    : `${units.cityLabel} ${guDongLabel}`.trim();
  return {
    sigungu,
    adminDong,
    key: vulnRowKey(row),
    cityKey: units.cityKey,
    cityLabel: units.cityLabel,
    gu: units.gu,
    guDongLabel,
    fullLabel,
  };
}

function branchMatchesDong(branch, dongKey) {
  if (!dongKey || dongKey === '__all__') return true;

  const resolved = resolveBranchDongKey(branch);
  if (resolved) return resolved === dongKey;

  const [sigungu, adminDong] = dongKey.split('|');
  const addr = getBranchAddressText(branch);
  if (!addr) return false;

  const dongOk = !adminDong
    || addr.includes(adminDong)
    || addr.includes(adminDong.replace(/동$/, '') + '동');
  const sigOk = !sigungu
    || addr.includes(sigungu)
    || addr.includes(sigungu.replace(/(구|군|시)$/, ''));

  return dongOk && sigOk;
}

function branchMatchesCity(branch, cityKey) {
  if (!cityKey || cityKey === '__all__') return true;

  const resolved = resolveBranchDongKey(branch);
  if (resolved) {
    const row = state.vulnRows.find((v) => vulnRowKey(v) === resolved);
    if (row) return getVulnRowMeta(row).cityKey === cityKey;
  }

  const addr = getBranchAddressText(branch);
  return Boolean(addr && addr.includes(cityKey));
}

function branchMatchesLocation(branch) {
  if (!branchMatchesDong(branch, state.dong)) return false;
  if (!branchMatchesCity(branch, state.city)) return false;
  return true;
}

function isGuDongFiltered() {
  return Boolean(state.dong && state.dong !== '__all__');
}

function isCityFiltered() {
  return Boolean(state.city && state.city !== '__all__');
}

function isLocationFiltered() {
  return isCityFiltered() || isGuDongFiltered();
}

function getSelectedDongVulnRow() {
  if (!isGuDongFiltered()) return null;
  return state.vulnRows.find((v) => vulnRowKey(v) === state.dong) ?? null;
}

function getScopeLabel() {
  if (isGuDongFiltered()) {
    const row = getSelectedDongVulnRow();
    if (row) return getVulnRowMeta(row).fullLabel;
    return document.getElementById('guDongSel')?.selectedOptions?.[0]?.textContent?.trim() || null;
  }
  if (isCityFiltered()) {
    const cityLabel = document.getElementById('citySel')?.selectedOptions?.[0]?.textContent?.trim();
    return cityLabel && cityLabel !== '전체 시' ? `${state.region} ${cityLabel}` : state.region;
  }
  return state.region;
}

function vulnRowAScore(row) {
  if (!row) return null;
  const raw = row.a_score ?? row['취약점수(A)'];
  const score = raw != null ? Number(raw) : fromAdminDongRow(row).aScore;
  return Number.isFinite(score) ? score : null;
}

function computeBranchRecITM(branch) {
  const queueRow = buildQueueRowFromBranch(branch);
  const lambda = Number(queueRow.lambda_counter) || state.lambda;
  const svcMin = Number(queueRow.service_time_counter_min) || state.svcMin;
  const muVal = svcMin > 0 ? 60 / svcMin : mu();
  const result = findMinServers(lambda, muVal, state.targetWaitMin, { cost: DEFAULT_COST });
  return result.feasible ? result.c : 0;
}

function computeFilterScopeMetrics() {
  const branches = getFilteredBranches();
  const branchCount = branches.length;

  let avgA = null;
  const dongVuln = getSelectedDongVulnRow();
  if (dongVuln) {
    avgA = vulnRowAScore(dongVuln);
  } else if (isCityFiltered()) {
    const scores = state.vulnRows
      .filter((v) => getVulnRowMeta(v).cityKey === state.city)
      .map(vulnRowAScore)
      .filter((x) => x != null);
    if (scores.length) avgA = scores.reduce((a, b) => a + b, 0) / scores.length;
  } else if (branches.length) {
    const dongKeys = new Set(
      branches.map((b) => resolveBranchDongKey(b)).filter(Boolean)
    );
    const scores = dongKeys.size
      ? state.vulnRows
        .filter((v) => dongKeys.has(vulnRowKey(v)))
        .map(vulnRowAScore)
        .filter((x) => x != null)
      : state.vulnRows.map(vulnRowAScore).filter((x) => x != null);
    if (scores.length) {
      avgA = scores.reduce((a, b) => a + b, 0) / scores.length;
    }
  } else if (state.panelVuln?.aScore != null) {
    avgA = Number(state.panelVuln.aScore);
  }

  const recITM = branchCount
    ? branches.reduce((sum, b) => sum + computeBranchRecITM(b), 0)
    : null;

  return { branchCount, avgA, recITM };
}

function buildScopeSim(branches, bank) {
  let totalLambda = 0;
  let weightedSvc = 0;

  for (const b of branches) {
    const q = buildQueueRowFromBranch(b);
    const lam = Number(q.lambda_counter) || bank.s3.lambda;
    const svc = Number(q.service_time_counter_min) || bank.s3.svc;
    totalLambda += lam;
    weightedSvc += svc * lam;
  }

  const lambda = totalLambda || bank.s3.lambda;
  const avgSvc = totalLambda > 0 ? weightedSvc / totalLambda : bank.s3.svc;
  const muVal = avgSvc > 0 ? 60 / avgSvc : mu();
  const totalRec = branches.length
    ? branches.reduce((sum, b) => sum + computeBranchRecITM(b), 0)
    : 0;
  const recC = totalRec || (findMinServers(lambda, muVal, state.targetWaitMin).feasible
    ? findMinServers(lambda, muVal, state.targetWaitMin).c
    : DEFAULT_COST.maxC);

  return {
    lambda,
    mu: muVal,
    svcMin: avgSvc,
    targetWaitMin: state.targetWaitMin,
    minServers: {
      feasible: totalRec > 0 || findMinServers(lambda, muVal, state.targetWaitMin).feasible,
      c: recC,
      atMinC: sakasegawaWqHours(lambda, muVal, recC),
    },
  };
}

function impactScoreFromScope(avgA, avgElderly) {
  if (avgA == null) return 50;
  return Math.min(100, Math.round(avgA * 3.5 + (avgElderly || 0) * 0.8));
}

function gradeFromAvgA(avgA, fallback = 'B') {
  if (avgA == null) return fallback;
  if (avgA < 12) return 'A';
  if (avgA < 18) return 'B';
  return 'C';
}

function buildScopeProfile(bank, branches, metrics) {
  const { avgA, recITM, branchCount } = metrics;
  const scopeLabel = getScopeLabel();
  const meta = getBankMeta(state.bank);

  let totalLambda = 0;
  let weightedSvc = 0;
  let totalElderly = 0;
  let elderlyWeight = 0;

  for (const b of branches) {
    const q = buildQueueRowFromBranch(b);
    const lam = Number(q.lambda_counter) || bank.s3.lambda;
    const svc = Number(q.service_time_counter_min) || bank.s3.svc;
    const elderly = Number(q.elderly_ratio_pct) || 0;
    totalLambda += lam;
    weightedSvc += svc * lam;
    totalElderly += elderly * lam;
    elderlyWeight += lam;
  }

  const avgSvc = elderlyWeight > 0 ? weightedSvc / elderlyWeight : bank.s3.svc;
  const avgElderly = elderlyWeight > 0 ? totalElderly / elderlyWeight : 0;
  const impactScore = impactScoreFromScope(avgA, avgElderly);
  const grade = gradeFromAvgA(avgA, bank.s2.grade);
  const gradeLabel = formatImpactGradeLabel(grade, bank.s2.gradeLabel);
  const recC = recITM ?? DEFAULT_COST.maxC;
  const sim = buildScopeSim(branches, bank);
  const ovClass = impactScore >= 75 ? 'risk' : impactScore >= 40 ? 'warn' : 'ok';
  const hold = impactScore >= 75;

  return {
    ...bank,
    name: meta?.name ?? bank.name,
    branch: scopeLabel,
    hold,
    ovClass,
    pairKey: null,
    verdict: hold ? '전환 보류' : ovClass === 'ok' ? '전환 적합' : '조건부 전환',
    ovTitle: hold
      ? '종합 판정: 전환 보류 (창구 유지 권고)'
      : ovClass === 'ok'
        ? `종합 판정: 전환 적합 (ITM __REC__대 검토)`
        : `종합 판정: 조건부 전환 (ITM __REC__대 검토)`,
    ovBody: `${scopeLabel} · ${meta?.name ?? bank.name} ${branchCount.toLocaleString()}개 지점 집계입니다. 권고 ITM 합계 __REC__대 · 목표 대기 __TGT__분 기준입니다.`,
    s1: {
      rows: [
        ['필터 지점 수', branchCount.toLocaleString(), '개'],
        ['평균 A지표', avgA != null ? avgA.toFixed(1) : '—', '점'],
        ['집계 λ (도착률)', Math.round(totalLambda || bank.s3.lambda).toLocaleString(), '명/시'],
        ['평균 서비스 시간', avgSvc.toFixed(1), '분'],
        ['65세 이상 고령자 비율', avgElderly.toFixed(1), '%'],
        ['권고 ITM 합계', recC, '대'],
      ],
      score: impactScore,
      risks: [
        ['고령 고객 의존', Math.min(100, Math.round(avgElderly * 2.5)), kindHex(avgElderly > 30 ? 'risk' : 'ok'), avgElderly > 30 ? '높음' : '보통'],
        ['대체 접근성', Math.min(100, Math.round((avgA ?? 10) * 3)), kindHex((avgA ?? 10) > 18 ? 'ok' : 'warn'), '집계'],
        ['거래량 규모', Math.min(100, Math.round(totalLambda / 2)), kindHex(totalLambda > 80 ? 'risk' : 'warn'), '집계'],
        ['디지털 대체성', Math.min(100, Math.round(100 - (avgA ?? 10) * 4)), kindHex((avgA ?? 10) < 12 ? 'ok' : 'warn'), '집계'],
      ],
      note: `<b>${scopeLabel}</b> 범위 ${branchCount.toLocaleString()}개 지점을 기준으로 산출한 사전영향평가 집계입니다.`,
    },
    s2: {
      ages: bank.s2.ages,
      channels: bank.s2.channels,
      grade,
      gradeLabel,
      note: `평균 A지표 <b>${avgA != null ? avgA.toFixed(1) : '—'}점</b> · ${scopeLabel} ${branchCount.toLocaleString()}개 지점 집계 기준 디지털 전환 적합성입니다.`,
    },
    s3: { lambda: totalLambda || bank.s3.lambda, svc: avgSvc },
    sim,
    scopeVuln: avgA,
  };
}

function renderVulnWidgetFromScore(avgA) {
  if (avgA == null) {
    renderVulnWidget(
      { aScore: null, aBase: null, educationCorrection: 0, weightedComponents: {} },
      { label: '—', level: '', description: '선택 범위에 A지표 데이터가 없습니다.' }
    );
    return;
  }
  const interpretation = interpretA(avgA);
  renderVulnWidget(
    {
      aScore: avgA,
      aBase: avgA,
      educationCorrection: 0,
      weightedComponents: { lowIncome: 0, elderly: 0 },
    },
    interpretation
  );
}

function getFilteredBranches(bankId = state.bank) {
  return state.branches.filter((b) => {
    if (matchBankByPlaceName(b.place_name) !== bankId) return false;
    if (!branchMatchesLocation(b)) return false;
    if (state.branchType && getBranchType(b) !== state.branchType) return false;
    return true;
  });
}

function getFilteredMapBranches() {
  return getFilteredBranches();
}

function isMapReady() {
  return Boolean(state.map && state.mapReady && document.getElementById('map'));
}

function safeMapCenter(lat, lng, level) {
  if (!isMapReady() || !globalThis.kakao?.maps) return;
  try {
    state.map.setCenter(new globalThis.kakao.maps.LatLng(lat, lng));
    if (level != null) state.map.setLevel(level);
  } catch (err) {
    console.warn('[DDALGAK] map center update skipped:', err.message);
  }
}

function safeMapPanTo(lat, lng) {
  if (!isMapReady() || !globalThis.kakao?.maps) return;
  try {
    state.map.panTo(new globalThis.kakao.maps.LatLng(lat, lng));
  } catch (err) {
    console.warn('[DDALGAK] map pan skipped:', err.message);
  }
}

function applyRegionMapView() {
  const view = REGION_CENTER[state.region] || REGION_CENTER.서울;
  safeMapCenter(view.lat, view.lng, view.level ?? 10);
}

function applyMapViewForSelection() {
  const mapBranches = getFilteredMapBranches().filter(validBranchCoord);
  const dotBranches = getRegionBranchesForMap().filter(validBranchCoord);
  const focus = mapBranches.length ? mapBranches : dotBranches;

  if (!isMapReady() || !globalThis.kakao?.maps || !focus.length) {
    applyRegionMapView();
    return;
  }

  if (!isLocationFiltered() && focus.length < 2) {
    applyRegionMapView();
    return;
  }

  const bounds = new globalThis.kakao.maps.LatLngBounds();
  for (const b of focus) {
    bounds.extend(new globalThis.kakao.maps.LatLng(b.latitude, b.longitude));
  }
  state.map.setBounds(bounds);
}

function updateMapStatus() {
  const statusEl = document.getElementById('mapStatus');
  if (!statusEl) return;

  const filtered = getFilteredMapBranches().filter(validBranchCoord);
  const dotCount = getRegionBranchesForMap().filter(validBranchCoord).length;
  const bankName = getBankMeta(state.bank)?.name ?? state.bank;
  const scope = getScopeLabel();
  statusEl.textContent = `${scope} · ${bankName} · 지점 ${filtered.length}개 · A지표 ${dotCount}개`;
}

function updateHeaderKpis() {
  const { branchCount, recITM } = computeFilterScopeMetrics();
  const elBranches = document.getElementById('kpiBranches');
  const elRec = document.getElementById('kpiRecC');

  if (elBranches) elBranches.textContent = branchCount.toLocaleString();
  if (elRec) elRec.textContent = recITM != null && recITM > 0 ? recITM : '—';
  if (recITM != null && recITM > 0) state.recC = recITM;
}

function renderVerticalBarChart(containerId, labels, values, colors) {
  const el = document.getElementById(containerId);
  if (!el) return;

  const w = 320;
  const h = 200;
  const pad = { t: 16, r: 16, b: 40, l: 40 };
  const chartW = w - pad.l - pad.r;
  const chartH = h - pad.t - pad.b;
  const max = Math.max(...values, 1);
  const slot = chartW / values.length;
  const barW = slot * 0.55;

  const grid = [0, 25, 50, 75, 100].map((tick) => {
    const y = pad.t + chartH - (tick / 100) * chartH;
    return `<line x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}" class="chart-grid"/>
      <text x="${pad.l - 8}" y="${y + 4}" text-anchor="end" class="chart-tick">${tick}</text>`;
  }).join('');

  const bars = values.map((v, i) => {
    const bh = (v / max) * chartH;
    const x = pad.l + i * slot + (slot - barW) / 2;
    const y = pad.t + chartH - bh;
    return `<rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="4" fill="${colors[i % colors.length]}" class="chart-bar"/>
      <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" class="chart-val">${v}%</text>
      <text x="${x + barW / 2}" y="${h - 12}" text-anchor="middle" class="chart-label">${labels[i]}</text>`;
  }).join('');

  el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="svg-chart" role="img" aria-label="막대 그래프">
    ${grid}
    <line x1="${pad.l}" y1="${pad.t + chartH}" x2="${w - pad.r}" y2="${pad.t + chartH}" class="chart-axis"/>
    <line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t + chartH}" class="chart-axis"/>
    ${bars}
    <text x="${pad.l - 28}" y="${pad.t + chartH / 2}" text-anchor="middle" transform="rotate(-90 ${pad.l - 28} ${pad.t + chartH / 2})" class="chart-ylabel">%</text>
  </svg>`;
}

function renderLineChart(containerId, rows, targetMin) {
  const el = document.getElementById(containerId);
  if (!el) return;

  const stable = rows.filter((r) => r.stable);
  if (!stable.length) {
    el.innerHTML = '<p class="chart-empty">표시할 데이터가 없습니다.</p>';
    return;
  }

  const w = 480;
  const h = 220;
  const pad = { t: 20, r: 24, b: 44, l: 48 };
  const chartW = w - pad.l - pad.r;
  const chartH = h - pad.t - pad.b;
  const minC = stable[0].c;
  const maxC = stable[stable.length - 1].c;
  const maxWq = Math.max(...stable.map((r) => r.wqMin), targetMin, 1);

  const toX = (c) => pad.l + ((c - minC) / Math.max(maxC - minC, 1)) * chartW;
  const toY = (wq) => pad.t + chartH - (wq / maxWq) * chartH;

  const points = stable.map((r) => `${toX(r.c)},${toY(r.wqMin)}`).join(' ');

  const dots = stable.map((r) => {
    const x = toX(r.c);
    const y = toY(r.wqMin);
    const cls = r.recommended ? 'chart-dot rec' : 'chart-dot';
    return `<circle cx="${x}" cy="${y}" r="${r.recommended ? 6 : 4}" class="${cls}"/>
      <text x="${x}" y="${y - 10}" text-anchor="middle" class="chart-val">${r.wqMin.toFixed(1)}</text>`;
  }).join('');

  const xLabels = stable.map((r) => {
    const x = toX(r.c);
    return `<text x="${x}" y="${h - 14}" text-anchor="middle" class="chart-label">${r.c}대</text>`;
  }).join('');

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = maxWq * t;
    const y = toY(val);
    return `<line x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}" class="chart-grid"/>
      <text x="${pad.l - 8}" y="${y + 4}" text-anchor="end" class="chart-tick">${val.toFixed(0)}</text>`;
  }).join('');

  const targetY = toY(targetMin);
  const targetLine = `<line x1="${pad.l}" y1="${targetY}" x2="${w - pad.r}" y2="${targetY}" class="chart-target"/>
    <text x="${w - pad.r}" y="${targetY - 6}" text-anchor="end" class="chart-target-label">목표 ${targetMin}분</text>`;

  el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="svg-chart" role="img" aria-label="설치 대수별 평균 대기시간 선 그래프">
    ${yTicks}
    ${targetLine}
    <line x1="${pad.l}" y1="${pad.t + chartH}" x2="${w - pad.r}" y2="${pad.t + chartH}" class="chart-axis"/>
    <line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t + chartH}" class="chart-axis"/>
    <polyline points="${points}" class="chart-line"/>
    ${dots}
    ${xLabels}
    <text x="${pad.l + chartW / 2}" y="${h - 2}" text-anchor="middle" class="chart-xlabel">ITM 설치 대수</text>
    <text x="14" y="${pad.t + chartH / 2}" text-anchor="middle" transform="rotate(-90 14 ${pad.t + chartH / 2})" class="chart-ylabel">평균 대기(분)</text>
  </svg>`;
}

function buildDigitalConversionExportRows() {
  const branches = getFilteredBranches();
  const bankName = getBankMeta(state.bank)?.name ?? state.bank;
  const scope = getScopeLabel();

  return branches.map((b) => {
    const aScore = resolveBranchAScore(b);
    const interp = aScore != null ? interpretA(aScore) : null;
    const dongKey = resolveBranchDongKey(b);
    const [sigungu = '', adminDong = ''] = dongKey ? dongKey.split('|') : [];

    return {
      bank: bankName,
      scope,
      sido: state.region,
      sigungu,
      admin_dong: adminDong,
      place_name: b.place_name,
      address: getBranchAddressText(b),
      branch_type: getBranchType(b),
      a_score: aScore,
      impact: interp?.label ?? '',
      rec_itm: computeBranchRecITM(b),
    };
  });
}

function buildVulnExportRows() {
  return buildDigitalConversionExportRows();
}

/* ── Kakao Maps ───────────────────────────────────────────────────── */
function getKakaoKey() {
  return globalThis.DDALGAK_CONFIG?.KAKAO_MAPS_API_KEY || '';
}

function loadKakaoMaps() {
  const key = getKakaoKey();
  if (!key || key.includes('your-')) {
    return Promise.reject(new Error('config.js 에 KAKAO_MAPS_API_KEY 를 설정하세요.'));
  }

  if (globalThis.kakao?.maps?.Map) {
    return new Promise((resolve, reject) => {
      const done = () => {
        if (globalThis.kakao?.maps?.Map) resolve(globalThis.kakao);
        else reject(new Error('Kakao Maps 객체를 초기화할 수 없습니다.'));
      };
      if (globalThis.kakao.maps.load) globalThis.kakao.maps.load(done);
      else done();
    });
  }

  const existing = document.querySelector('script[data-kakao-maps-sdk]');
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => {
        globalThis.kakao?.maps?.load
          ? globalThis.kakao.maps.load(() => resolve(globalThis.kakao))
          : reject(new Error('Kakao Maps SDK 로드 실패'));
      }, { once: true });
      existing.addEventListener('error', () => reject(new Error('Kakao Maps SDK 로드 실패')), { once: true });
    });
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.dataset.kakaoMapsSdk = 'true';
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false&libraries=clusterer`;
    script.onload = () => {
      if (!globalThis.kakao?.maps?.load) {
        reject(new Error('Kakao Maps SDK 응답이 올바르지 않습니다. API 키와 도메인 설정을 확인하세요.'));
        return;
      }
      globalThis.kakao.maps.load(() => {
        if (globalThis.kakao?.maps?.Map) resolve(globalThis.kakao);
        else reject(new Error('Kakao Maps Map 생성 API를 사용할 수 없습니다.'));
      });
    };
    script.onerror = () => reject(new Error('Kakao Maps SDK 네트워크 로드 실패'));
    document.head.appendChild(script);
  });
}

function clearMapLayers() {
  state.overlays.forEach((o) => o.setMap(null));
  state.overlays = [];
  if (state.heatmap) {
    state.heatmap.setMap(null);
    state.heatmap = null;
  }
  if (state.clusterer) {
    state.clusterer.clear();
    state.clusterer = null;
  }
  state.markers.forEach((m) => m.setMap(null));
  state.markers = [];
}

function getRegionBranchesForMap() {
  return state.branches.filter((b) => {
    if (b.region && b.region !== state.region) return false;
    if (state.branchType && getBranchType(b) !== state.branchType) return false;
    if (!branchMatchesLocation(b)) return false;
    return true;
  });
}

function normalizeBranchCoords(branch) {
  let lat = Number(branch.latitude);
  let lng = Number(branch.longitude);
  if (lat > 90 && lng < 90) {
    const tmp = lat;
    lat = lng;
    lng = tmp;
  }
  return { ...branch, latitude: lat, longitude: lng };
}

function addrHasDong(addr, adminDong) {
  if (!addr || !adminDong) return false;
  if (addr.includes(adminDong)) return true;
  const base = adminDong.replace(/\d*동$/, '');
  return base.length >= 2 && addr.includes(base);
}

function resolveBranchAScore(branch) {
  const key = resolveBranchDongKey(branch);
  if (key) {
    const matched = state.vulnRows.find(
      (row) => `${row.sigungu || row.시군구 || ''}|${row.admin_dong || row.행정동 || ''}` === key
    );
    if (matched) {
      const raw = matched.a_score ?? matched['취약점수(A)'];
      if (raw != null) return Number(raw);
      return fromAdminDongRow(matched).aScore;
    }
  }

  const addr = getBranchAddressText(branch);
  const byAddr = state.vulnRows.find((row) => {
    const dong = row.admin_dong || row.행정동 || '';
    return dong && addrHasDong(addr, dong);
  });
  if (byAddr) {
    const raw = byAddr.a_score ?? byAddr['취약점수(A)'];
    if (raw != null) return Number(raw);
    return fromAdminDongRow(byAddr).aScore;
  }
  return null;
}

function validBranchCoord(branch) {
  const lat = Number(branch.latitude);
  const lng = Number(branch.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) return false;
  return lat >= 33 && lat <= 39.6 && lng >= 124 && lng <= 132.5;
}

function drawVulnDots(kakao, branches) {
  if (!isMapReady()) return;

  const valid = branches.filter(validBranchCoord);
  if (!valid.length) return;

  const enriched = valid.map((b) => ({ ...b, aScore: resolveBranchAScore(b) }));
  const scored = enriched.filter((b) => b.aScore != null && Number.isFinite(b.aScore));
  const scores = scored.map((b) => b.aScore);
  const minA = scores.length ? Math.min(...scores) : 5;
  const maxA = scores.length ? Math.max(...scores) : 20;

  const maxDots = 6000;
  const sample = enriched.length > maxDots
    ? enriched.filter((_, i) => i % Math.ceil(enriched.length / maxDots) === 0)
    : enriched;

  for (const b of sample) {
    const color = b.aScore != null && Number.isFinite(b.aScore)
      ? aScoreToColor(b.aScore, minA, maxA)
      : '#93A1B0';
    const circle = new kakao.maps.Circle({
      center: new kakao.maps.LatLng(b.latitude, b.longitude),
      radius: 95,
      strokeWeight: 1,
      strokeColor: color,
      strokeOpacity: 0.45,
      fillColor: color,
      fillOpacity: b.aScore != null ? 0.6 : 0.35,
      zIndex: 1,
    });
    circle.setMap(state.map);
    state.overlays.push(circle);
  }
}

function drawBranchMarkers(kakao, branches) {
  if (!isMapReady()) return;

  const valid = branches.filter(validBranchCoord);
  if (!valid.length) return;

  const maxMarkers = 1200;
  const sample = valid.length > maxMarkers
    ? valid.filter((_, i) => i % Math.ceil(valid.length / maxMarkers) === 0)
    : valid;

  for (const b of sample) {
    const pos = new kakao.maps.LatLng(b.latitude, b.longitude);
    const marker = new kakao.maps.Marker({
      position: pos,
      title: formatBranchLabel(b),
    });
    kakao.maps.event.addListener(marker, 'click', () => selectBranchOnMap(b));
    state.markers.push(marker);
  }

  if (kakao.maps.MarkerClusterer && state.markers.length) {
    state.clusterer = new kakao.maps.MarkerClusterer({
      map: state.map,
      averageCenter: true,
      minLevel: 7,
      disableClickZoom: false,
    });
    state.clusterer.addMarkers(state.markers);
  } else {
    state.markers.forEach((m) => m.setMap(state.map));
  }
}

async function loadRegionData() {
  if (isConfigured()) {
    const sido = SIDO_QUERY[state.region] || state.region;
    const [vulnRows, branches, queueRows] = await Promise.all([
      fetchVulnerabilityBySido(sido),
      fetchBranches(state.region),
      fetchAllQueueDummy(),
    ]);
    state.vulnRows = vulnRows;
    state.branches = (branches || []).map((b) => normalizeBranchCoords(b));
    state.queueRows = queueRows;
  } else {
    state.vulnRows = [];
    state.branches = [];
    state.queueRows = [];
  }
  populateLocationSelectors();
}

function populateCitySelector() {
  const sel = document.getElementById('citySel');
  if (!sel) return;

  const prev = state.city;
  sel.innerHTML = '<option value="__all__">전체 시</option>';

  const cities = new Map();
  for (const row of state.vulnRows) {
    const meta = getVulnRowMeta(row);
    if (!meta.cityKey) continue;
    if (!cities.has(meta.cityKey)) cities.set(meta.cityKey, meta.cityLabel);
  }

  [...cities.entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'ko'))
    .forEach(([key, label]) => {
      const o = document.createElement('option');
      o.value = key;
      o.textContent = label;
      sel.appendChild(o);
    });

  if (prev && (prev === '__all__' || cities.has(prev))) {
    sel.value = prev;
    state.city = prev;
  } else {
    sel.value = '__all__';
    state.city = '__all__';
  }
}

function populateGuDongSelector() {
  const sel = document.getElementById('guDongSel');
  if (!sel) return;

  const prev = state.dong;
  sel.innerHTML = '<option value="__all__">전체 구·동</option>';

  const options = new Map();
  for (const row of state.vulnRows) {
    const meta = getVulnRowMeta(row);
    if (!meta.adminDong) continue;
    if (state.city !== '__all__' && meta.cityKey !== state.city) continue;
    const label = METRO_SIDO.has(state.region) && state.city !== '__all__'
      ? meta.adminDong
      : meta.guDongLabel;
    if (!options.has(meta.key)) options.set(meta.key, label);
  }

  [...options.entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'ko'))
    .forEach(([key, label]) => {
      const o = document.createElement('option');
      o.value = key;
      o.textContent = label;
      sel.appendChild(o);
    });

  if (prev && (prev === '__all__' || options.has(prev))) {
    sel.value = prev;
    state.dong = prev;
  } else {
    sel.value = '__all__';
    state.dong = '__all__';
  }
}

function populateLocationSelectors() {
  populateCitySelector();
  populateGuDongSelector();
}

async function applyLocationFilterChange() {
  await renderScopePanel();
  if (isMapReady()) {
    renderMapLayers();
    updateMapStatus();
  }
}

function renderMapLayers() {
  if (!isMapReady()) return;

  try {
    clearMapLayers();

    const regionBranches = getRegionBranchesForMap();
    const bankBranches = getFilteredMapBranches();

    const kakao = globalThis.kakao;
    if (!kakao?.maps) return;

    drawVulnDots(kakao, regionBranches);
    if (bankBranches.length) drawBranchMarkers(kakao, bankBranches);
    applyMapViewForSelection();

    requestAnimationFrame(() => {
      if (isMapReady()) {
        globalThis.kakao?.maps.event.trigger(state.map, 'resize');
      }
    });
  } catch (err) {
    console.error('[DDALGAK] renderMapLayers failed:', err);
  }
}

async function refreshMapData() {
  const statusEl = document.getElementById('mapStatus');
  if (statusEl) statusEl.textContent = '데이터 로딩 중…';

  try {
    await loadRegionData();
    await renderScopePanel();

    if (!isMapReady()) {
      await ensureMapInit();
    }

    if (isMapReady()) {
      renderMapLayers();
      updateMapStatus();
    } else if (statusEl) {
      statusEl.textContent = '지도 초기화 실패 — API 키·도메인 설정을 확인하세요';
    }
    updateHeaderKpis();
  } catch (err) {
    console.error(err);
    if (statusEl) statusEl.textContent = `지도 데이터 오류: ${err.message}`;
    try {
      await renderScopePanel();
    } catch (innerErr) {
      console.error(innerErr);
    }
  }
}

async function initMap() {
  const mapEl = document.getElementById('map');
  if (!mapEl) return null;

  if (mapEl.dataset.mapInitialized === 'true' && isMapReady()) {
    return state.map;
  }

  try {
    const kakao = await loadKakaoMaps();

    await new Promise((resolve) => requestAnimationFrame(resolve));

    if (!mapEl.isConnected) return null;

    const center = REGION_CENTER[state.region] || REGION_CENTER.서울;
    state.map = new kakao.maps.Map(mapEl, {
      center: new kakao.maps.LatLng(center.lat, center.lng),
      level: center.level ?? 9,
    });
    state.mapReady = true;
    mapEl.dataset.mapInitialized = 'true';

    requestAnimationFrame(() => {
      if (isMapReady()) {
        globalThis.kakao?.maps.event.trigger(state.map, 'resize');
      }
    });

    requestAnimationFrame(() => {
      if (isMapReady()) {
        globalThis.kakao?.maps.event.trigger(state.map, 'resize');
      }
    });

    const statusEl = document.getElementById('mapStatus');
    if (statusEl) statusEl.textContent = '지도 준비 완료';
    window.addEventListener('resize', () => {
      if (isMapReady()) globalThis.kakao?.maps.event.trigger(state.map, 'resize');
    }, { once: true });
    return state.map;
  } catch (err) {
    state.map = null;
    state.mapReady = false;
    delete mapEl.dataset.mapInitialized;
    mapEl.innerHTML = `<div style="padding:40px;text-align:center;color:#8b95a1">
      <p style="font-weight:700;margin-bottom:8px">지도를 불러올 수 없습니다</p>
      <p style="font-size:13px">${err.message}</p>
      <p style="font-size:12px;margin-top:12px">Kakao Developers → 앱 키(JavaScript) → Web 플랫폼에<br><code>http://localhost:8080</code> 등록 여부를 확인하세요.</p>
    </div>`;
    const statusEl = document.getElementById('mapStatus');
    if (statusEl) statusEl.textContent = err.message;
    return null;
  }
}

function ensureMapInit() {
  if (isMapReady()) return Promise.resolve(state.map);
  if (!state.mapInitPromise) {
    state.mapInitPromise = initMap().finally(() => {
      state.mapInitPromise = null;
    });
  }
  return state.mapInitPromise;
}

/* ── 필터 범위 패널 ───────────────────────────────────────────────── */
function showPanel(show) {
  document.getElementById('panelEmpty').classList.toggle('hidden', show);
  document.getElementById('panelContent').classList.toggle('hidden', !show);
}

async function renderScopePanel() {
  const bank = getBankProfile(state.bank);
  const meta = getBankMeta(state.bank);
  const branches = getFilteredBranches();
  const metrics = computeFilterScopeMetrics();
  const scopeLabel = getScopeLabel();
  const scopeProfile = buildScopeProfile(bank, branches, metrics);

  showPanel(true);
  state.scopeProfile = scopeProfile;
  state.selected = { type: 'scope', data: scopeProfile };

  document.getElementById('panelBankName').textContent = meta?.name ?? bank.name;
  document.getElementById('panelSub').textContent = `${scopeLabel} · ${branches.length.toLocaleString()}개 지점`;
  document.getElementById('panelDetailTitle').textContent = `${scopeLabel} 집계`;

  state.lambda = scopeProfile.s3.lambda;
  state.svcMin = scopeProfile.s3.svc;
  state.recC = metrics.recITM ?? scopeProfile.sim.minServers.c;

  renderVulnWidgetFromScore(metrics.avgA);

  try {
    renderScopeQueueWidget(scopeProfile.sim, metrics.recITM);
    state.panelVuln = { aScore: metrics.avgA, interpretation: metrics.avgA != null ? interpretA(metrics.avgA) : null };
    state.panelSim = scopeProfile.sim;
    renderImpactWorkspace(scopeProfile);
    renderCapacityWorkspace();
    renderOverview(scopeProfile);
  } catch (err) {
    console.error('[DDALGAK] scope panel render failed:', err);
  }

  updateHeaderKpis();
}

function renderScopeQueueWidget(sim, totalRecITM) {
  const recC = totalRecITM ?? (sim.minServers?.feasible ? sim.minServers.c : '—');
  const atC = sim.minServers?.atMinC;
  const note = `${getScopeLabel()} · ${getFilteredBranches().length.toLocaleString()}개 지점 ITM 합산`;

  const metricsEl = document.getElementById('queueMetrics');
  if (metricsEl) {
    metricsEl.innerHTML = `
      <div class="queue-metric"><div class="k">λ 도착률(합)</div><div class="v">${Number(sim.lambda).toFixed(1)}</div></div>
      <div class="queue-metric"><div class="k">μ 서비스율</div><div class="v">${Number(sim.mu).toFixed(1)}</div></div>
      <div class="queue-metric hl"><div class="k">예상 대기</div><div class="v">${atC?.wqMin != null ? atC.wqMin.toFixed(1) : '—'}<span style="font-size:12px"> 분</span></div></div>
      <div class="queue-metric"><div class="k">가동률 ρ</div><div class="v">${atC?.rho != null ? (atC.rho * 100).toFixed(0) : '—'}<span style="font-size:12px">%</span></div></div>`;
  }

  updateRecDisplay(recC, note);
  const ovWait = document.getElementById('ovWait');
  if (ovWait) {
    ovWait.innerHTML = `${atC?.wqMin != null ? atC.wqMin.toFixed(1) : '—'}<small>분</small>`;
  }
}

function selectBranchOnMap(branch) {
  if (!branch?.latitude || !branch?.longitude) return;
  state.selectedBranch = branch;
  safeMapPanTo(branch.latitude, branch.longitude);
}

function buildS2FromQueueRow(queueRow, bank) {
  if (!queueRow) return bank.s2;
  const elderly = queueRow.elderly_ratio_pct ?? bank.s2.ages[2];
  const mobile = queueRow.atm_usage_ratio != null
    ? Math.round(queueRow.atm_usage_ratio * 100)
    : bank.s2.channels[0];
  const atm = queueRow.rho_atm != null
    ? Math.round((1 - (queueRow.atm_usage_ratio ?? 0.3)) * 40)
    : bank.s2.channels[1];
  const counter = Math.max(5, 100 - mobile - atm);
  const ages = bank.s2.ages;
  const adjustedAges = [
    Math.round(ages[0] * (1 - elderly / 200)),
    Math.round(ages[1]),
    Math.round(Math.min(60, elderly)),
  ];
  const sum = adjustedAges.reduce((a, b) => a + b, 0) || 1;
  const normAges = adjustedAges.map((v) => Math.round((v / sum) * 100));

  return {
    ages: normAges,
    channels: [mobile, atm, counter],
    grade: bank.s2.grade,
    gradeLabel: formatImpactGradeLabel(bank.s2.grade, bank.s2.gradeLabel),
    note: queueRow.bank_name
      ? `<b>${queueRow.bank_name}</b> 큐잉 데이터 기반 적합성 분석입니다. ${bank.s2.note}`
      : bank.s2.note,
  };
}

function buildQueueRowFromBranch(branch) {
  const matched = state.queueRows.find(
    (q) => branch.place_name?.includes(q.bank_name?.slice(0, 6))
      || q.bank_name?.includes(branch.place_name?.slice(0, 6))
  );
  if (matched) return { ...matched, bank_name: branch.place_name };

  const bank = getBankProfile(state.bank);
  const elderlyRaw = bank.s1.rows.find((r) => r[0].includes('고령'))?.[1];
  return {
    bank_name: branch.place_name,
    address: branch.address_name,
    longitude: branch.longitude,
    latitude: branch.latitude,
    lambda_counter: bank.s3.lambda,
    service_time_counter_min: bank.s3.svc,
    elderly_ratio_pct: parseFloat(String(elderlyRaw).replace(/,/g, '')) || 15,
    elderly_correction: 0.05,
  };
}

function resolveBranchVuln(branch, queueRow) {
  const bank = getBankProfile(state.bank);
  const addr = getBranchAddressText(branch);
  const dongKey = resolveBranchDongKey(branch);
  const vulnMatch = dongKey
    ? state.vulnRows.find((v) => `${v.sigungu || v.시군구 || ''}|${v.admin_dong || v.행정동 || ''}` === dongKey)
    : state.vulnRows.find((v) => v.admin_dong && addr.includes(v.admin_dong));

  if (vulnMatch) {
    const result = fromAdminDongRow(vulnMatch);
    return { ...result, interpretation: interpretA(result.aScore) };
  }

  const elderly = parseFloat(queueRow?.elderly_ratio_pct)
    || parseFloat(String(bank.s1.rows.find((r) => r[0].includes('고령'))?.[1]).replace(/,/g, ''))
    || 15;

  const result = calcA({
    lowIncomePct: vulnMatch?.welfare_ratio_pct ?? 1.0,
    disabilityPct: vulnMatch?.disability_ratio_pct ?? 1.2,
    elderlyPct: elderly,
    farmerPct: vulnMatch?.farmer_ratio_pct ?? 0.1,
  }, state.region);

  return { ...result, interpretation: interpretA(result.aScore) };
}

function updateRecDisplay(rec, note) {
  const text = rec ?? '—';
  document.getElementById('recCValue').textContent = text;
  document.getElementById('ovRec').innerHTML = `${text}<small>대</small>`;
  if (note) document.getElementById('queueNote').textContent = note;
}

function renderVulnWidget(aResult, interpretation) {
  const scoreEl = document.getElementById('aScoreVal');
  const badge = document.getElementById('aLevelBadge');
  const breakdown = document.getElementById('aBreakdown');
  const interpretEl = document.getElementById('aInterpret');
  if (!scoreEl || !badge || !breakdown || !interpretEl) return;

  const aScore = Number(aResult?.aScore);
  const aBase = Number(aResult?.aBase);
  const edu = Number(aResult?.educationCorrection);

  scoreEl.textContent = Number.isFinite(aScore) ? aScore.toFixed(2) : '—';
  badge.textContent = interpretation?.label ?? '—';
  badge.className = `level-badge ${interpretation?.level ?? ''}`;
  breakdown.innerHTML = `
    <div class="mini-stat"><div class="k">A_base</div><div class="v">${Number.isFinite(aBase) ? aBase.toFixed(2) : '—'}</div></div>
    <div class="mini-stat"><div class="k">학력보정</div><div class="v">${Number.isFinite(edu) ? edu.toFixed(3) : '—'}</div></div>
    <div class="mini-stat"><div class="k">수급자 비율</div><div class="v">${(aResult.weightedComponents?.lowIncome ?? 0).toFixed(2)}</div></div>
    <div class="mini-stat"><div class="k">고령 비율 기여</div><div class="v">${(aResult.weightedComponents?.elderly ?? 0).toFixed(2)}</div></div>`;
  interpretEl.textContent = interpretation?.description ?? '—';
}

function renderQueueWidget(sim) {
  if (!sim) return;
  const { minServers, lambda, mu, targetWaitMin } = sim;
  const atC = minServers?.atMinC;
  const recC = minServers?.feasible ? minServers.c : '—';

  const metricsEl = document.getElementById('queueMetrics');
  if (metricsEl) {
    metricsEl.innerHTML = `
      <div class="queue-metric"><div class="k">λ 도착률</div><div class="v">${Number(lambda).toFixed(1)}</div></div>
      <div class="queue-metric"><div class="k">μ 서비스율</div><div class="v">${Number(mu).toFixed(1)}</div></div>
      <div class="queue-metric hl"><div class="k">예상 대기</div><div class="v">${atC?.wqMin != null ? atC.wqMin.toFixed(1) : '—'}<span style="font-size:12px"> 분</span></div></div>
      <div class="queue-metric"><div class="k">가동률 ρ</div><div class="v">${atC?.rho != null ? (atC.rho * 100).toFixed(0) : '—'}<span style="font-size:12px">%</span></div></div>`;
  }

  const note = minServers?.feasible
    ? `목표 ${targetWaitMin}분 이하 · 최소 ${recC}대 (Sakasegawa)`
    : `목표 ${targetWaitMin}분 미달 — μ 또는 목표 조정 필요`;

  updateRecDisplay(recC, note);
  const ovWait = document.getElementById('ovWait');
  if (ovWait) {
    ovWait.innerHTML = `${atC?.wqMin != null ? atC.wqMin.toFixed(1) : '—'}<small>분</small>`;
  }
  state.recC = minServers?.feasible ? minServers.c : DEFAULT_COST.maxC;
}

async function selectBranch(branch, pan = true) {
  selectBranchOnMap(branch);
  if (pan) await renderScopePanel();
}

const debouncedRecalculate = debounce(() => {
  renderScopePanel();
}, DEBOUNCE_MS);

/* ── CSV보내기 ─────────────────────────────────────────────────── */
function downloadVulnCsv() {
  const rows = buildDigitalConversionExportRows();
  const escCsv = (v) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = '은행,필터범위,시도,시군구,행정동,지점명,주소,유형,디지털취약점수,영향등급,권고ITM\n';
  const body = rows.map((r) => [
    r.bank, r.scope, r.sido, r.sigungu, r.admin_dong,
    r.place_name, r.address, r.branch_type,
    r.a_score != null ? Number(r.a_score).toFixed(2) : '',
    r.impact,
    r.rec_itm ?? '',
  ].map(escCsv).join(',')).join('\n');
  const bankSlug = (getBankMeta(state.bank)?.name ?? state.bank).replace(/\s+/g, '');
  const scopeSlug = getScopeLabel().replace(/\s+/g, '');
  const blob = new Blob([`\ufeff${header}${body}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `DDALGAK_디지털전환목록_${bankSlug}_${scopeSlug}_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function handleDownloadCsv() {
  downloadVulnCsv();
}

/* ── STEP 3 / 4 ───────────────────────────────────────────────────── */
function computeRec() {
  const result = findMinServers(state.lambda, mu(), state.targetWaitMin, { cost: DEFAULT_COST });
  state.recC = result.feasible ? result.c : DEFAULT_COST.maxC;
  return result;
}

function renderCmpChart(comparison, recSummary) {
  const legendEl = document.getElementById('cmpLegend');
  renderLineChart('cmpChart', comparison.rows, state.targetWaitMin);

  if (legendEl) {
    if (recSummary?.feasible) {
      legendEl.innerHTML = `권고 <b>${recSummary.rec}</b>대 · 평균 대기 <b>${recSummary.wqMin.toFixed(1)}</b>분 · 이용률 <b>${recSummary.rhoPct}%</b>`;
    } else {
      legendEl.textContent = '목표 대기시간을 만족하는 설치 구성이 없습니다.';
    }
  }
}

function renderCapacityWorkspace() {
  document.getElementById('oLam').textContent = state.lambda;
  document.getElementById('oSvc').textContent = state.svcMin;
  document.getElementById('oTgt').textContent = state.targetWaitMin;
  document.getElementById('svc').value = state.svcMin;
  document.getElementById('tgt').value = state.targetWaitMin;

  const m = mu();
  const minResult = computeRec();
  const rec = minResult.feasible ? minResult.c : DEFAULT_COST.maxC;
  const rr = sakasegawaWqHours(state.lambda, m, rec);

  updateRecDisplay(rec);

  const comparison = compareServerCounts(state.lambda, m, state.targetWaitMin, { cost: DEFAULT_COST });
  renderCmpChart(comparison, minResult.feasible
    ? { feasible: true, rec, wqMin: rr.wqMin, rhoPct: Math.round(rr.rho * 100) }
    : { feasible: false });

  if (state.chosenC < DEFAULT_COST.minC || state.chosenC > DEFAULT_COST.maxC) {
    state.chosenC = rec;
  }

  renderSimulationStage();
  setNavDot('capacity', minResult.feasible ? 'ok' : 'warn');
  updateHeaderKpis();
}

function renderSeg() {
  const seg = document.getElementById('seg');
  seg.innerHTML = '';
  for (let c = DEFAULT_COST.minC; c <= DEFAULT_COST.maxC; c += 1) {
    const b = document.createElement('button');
    b.textContent = `${c}대`;
    if (c === state.chosenC) b.className = 'on';
    b.onclick = () => { state.chosenC = c; renderSimulationStage(); };
    seg.appendChild(b);
  }
}

function renderSimulationStage() {
  renderSeg();
  const c = state.chosenC;
  const r = sakasegawaWqHours(state.lambda, mu(), c);

  document.getElementById('segHint').textContent =
    c === state.recC ? '권고안' : (c < state.recC ? '권고보다 적음 (대기 위험)' : '권고보다 많음 (여유)');

  const machines = document.getElementById('machines');
  machines.innerHTML = '';
  const busyCount = r.stable ? Math.min(c, Math.round(r.rho * c)) : c;
  for (let i = 0; i < c; i += 1) {
    const d = document.createElement('div');
    d.className = `itm${i < busyCount ? ' busy' : ''}`;
    d.innerHTML = `<div class="scr"></div>ITM${i < busyCount ? '<div class="who"></div>' : ''}`;
    machines.appendChild(d);
  }

  const q = document.getElementById('queue');
  q.innerHTML = '';
  const lq = r.stable ? Math.min(Math.round(state.lambda * (r.wqHours || 0)), 20) : 20;
  if (!r.stable) {
    q.innerHTML = '<span class="empty" style="color:var(--risk)">대기 줄 폭증 — 처리 불가</span>';
  } else if (lq === 0) {
    q.innerHTML = '<span class="empty">대기 없음</span>';
  } else {
    for (let i = 0; i < lq; i += 1) {
      const d = document.createElement('div');
      d.className = 'cust';
      d.style.animationDelay = `${i * 0.04}s`;
      q.appendChild(d);
    }
  }

  const meet = r.stable && r.wqMin <= state.targetWaitMin;
  document.getElementById('stats').innerHTML = `
    <div class="stat ${meet ? 'hl' : 'bad'}"><div class="k">평균 대기</div><div class="v tnum">${r.stable ? r.wqMin.toFixed(1) : '∞'}<span>분</span></div></div>
    <div class="stat ${r.stable && r.rho < 0.85 ? 'hl' : ''}"><div class="k">이용률</div><div class="v tnum">${r.stable ? (r.rho * 100).toFixed(0) : '100+'}<span>%</span></div></div>
    <div class="stat"><div class="k">초기 투자</div><div class="v tnum">${(c * DEFAULT_COST.install).toLocaleString()}<span>만원</span></div></div>
    <div class="stat"><div class="k">월 운영</div><div class="v tnum">${c * DEFAULT_COST.monthly}<span>만원</span></div></div>`;
}

/* ── STEP 1 / 2 / Overview ────────────────────────────────────────── */
function getNearest(pairKey) {
  const entry = pairKey ? PAIRS[pairKey] : null;
  if (!entry?.인근?.length) return null;
  return entry.인근[0].거리;
}

function getNearbyList(pairKey) {
  const entry = pairKey ? PAIRS[pairKey] : null;
  return entry?.인근 ?? [];
}

function renderNearbyTable(pairKey) {
  const tbody = document.getElementById('s1nearby');
  const list = getNearbyList(pairKey);
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:var(--ink-3);padding:14px">10km 이내 동종 대체 시설 없음</td></tr>';
    return;
  }
  tbody.innerHTML = list.map((n) => `
    <tr>
      <td style="text-align:left;font-weight:600">${n.지점}</td>
      <td style="text-align:left;font-weight:400;color:var(--ink-2);font-size:12px">${n.주소}</td>
      <td>${n.거리.toFixed(1)} km</td>
    </tr>`).join('');
}

function renderStep1(b) {
  const s = b.s1;
  const pairKey = b.pairKey ?? null;
  const nearestDist = pairKey ? getNearest(pairKey) : null;
  const rows = s.rows.map((r) => {
    if (r[0] === '가장 가까운 대체 점포') {
      const val = nearestDist !== null ? nearestDist.toFixed(1) : r[1];
      return [r[0], val, r[2]];
    }
    return r;
  });

  document.getElementById('s1table').innerHTML =
    rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}<span class="u">${r[2]}</span></td></tr>`).join('');
  document.getElementById('s1score').textContent = s.score;
  const off = (339.29 * (1 - s.score / 100)).toFixed(0);
  const arc = document.getElementById('s1arc');
  arc.setAttribute('stroke-dashoffset', off);
  arc.setAttribute('stroke', kindHex(scoreKind(s.score)));
  document.getElementById('s1risks').innerHTML = s.risks.map((r) =>
    `<div class="rb-row"><span class="lab">${r[0]}</span><span class="rb-track"><span class="rb-fill" style="width:${r[1]}%;background:${r[2]}"></span></span><span class="val">${r[3]}</span></div>`).join('');
  document.getElementById('s1note').innerHTML = `<b>해석:</b> ${s.note}`;
  setNavDot('impact', scoreKind(s.score));
  renderNearbyTable(pairKey);
}

function renderStep2(b) {
  const s = b.s2;
  if (!s?.ages?.length) return;

  const ageLab = ['20~30대', '40~50대', '60대+'];
  const ageColors = ['#0E7C6B', '#3D8BFD', '#8B95A1'];
  const chLab = ['모바일', '자동화기기', '대면 창구'];
  const chColors = ['#0E7C6B', '#B26A00', '#8B95A1'];

  renderVerticalBarChart('s2ages', ageLab, s.ages, ageColors);
  renderVerticalBarChart('s2channels', chLab, s.channels, chColors);
  const k = gradeKind(s.grade);
  const badge = document.getElementById('s2badge');
  const gradeLabel = formatImpactGradeLabel(s.grade, s.gradeLabel);
  if (badge) {
    badge.textContent = gradeLabel;
    badge.style.background = kindSoft(k);
    badge.style.color = kindVar(k);
  }
  const gradeTxt = document.getElementById('s2gradetxt');
  if (gradeTxt) gradeTxt.innerHTML = `<p>${s.note}</p>`;
}

function renderImpactWorkspace(b) {
  renderStep1(b);
  renderStep2(b);
  const s1k = scoreKind(b.s1.score);
  const s2k = gradeKind(b.s2.grade);
  const worst = s1k === 'risk' || s2k === 'risk' ? 'risk' : (s1k === 'warn' || s2k === 'warn' ? 'warn' : 'ok');
  setNavDot('impact', worst);
}

function renderOverview(b) {
  const rec = state.recC;
  document.getElementById('ovBannerT').textContent = b.ovTitle.replace(/__REC__/g, rec);
  document.getElementById('ovBannerB').textContent = b.ovBody.replace(/__REC__/g, rec).replace(/__TGT__/g, state.targetWaitMin);
  const k = b.ovClass;
  document.getElementById('ovBanner').style.background = kindSoft(k);
  document.getElementById('ovIcon').style.background = kindVar(k);
  document.getElementById('ovStep1').innerHTML = `${b.s1.score}<small>/100</small>`;
  document.getElementById('ovStep2').textContent = formatImpactGradeLabel(b.s2.grade, b.s2.gradeLabel);
  document.getElementById('ovFlag1').className = `flag st-${scoreKind(b.s1.score)}`;
  document.getElementById('ovFlag2').className = `flag st-${gradeKind(b.s2.grade)}`;
  document.getElementById('ovRec').innerHTML = `${rec}<small>대</small>`;
}

/* ── 네비게이션 ───────────────────────────────────────────────────── */
function go(screen) {
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.s === screen));
  document.querySelectorAll('.screen').forEach((sc) => sc.classList.toggle('active', sc.dataset.s === screen));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (screen === 'dash') {
    ensureMapInit().then(() => {
      if (isMapReady()) {
        globalThis.kakao?.maps.event.trigger(state.map, 'resize');
        renderMapLayers();
      }
    });
  }
}

document.querySelectorAll('.nav-item').forEach((n) => n.addEventListener('click', () => go(n.dataset.s)));
document.querySelectorAll('.step').forEach((st) => st.addEventListener('click', () => go(st.dataset.go)));

/* ── 은행 / 지점 로드 ─────────────────────────────────────────────── */
async function loadBankCompany(id) {
  state.bank = id;
  const b = getBankProfile(id);
  state.lambda = b.s3.lambda;
  state.svcMin = b.s3.svc;

  showPanel(true);

  const meta = getBankMeta(id);
  document.getElementById('panelBankName').textContent = meta?.name ?? b.name;
  document.getElementById('bankCompanySel').value = id;

  if (isConfigured()) {
    try {
      const row = await fetchQueueDummy(b.branch);
      if (row) {
        state.queueRowCache = row;
        if (row.lambda_counter) state.lambda = row.lambda_counter;
        if (row.service_time_counter_min) state.svcMin = row.service_time_counter_min;
      }
    } catch (e) {
      console.warn('queue dummy fetch', e);
    }
  }

  await refreshMapData();
}

/* ── 이벤트 ───────────────────────────────────────────────────────── */
function bindControls() {
  document.getElementById('regionSel').addEventListener('change', async (e) => {
    state.region = e.target.value;
    state.city = '__all__';
    state.dong = '__all__';
    await refreshMapData();
  });

  document.getElementById('citySel').addEventListener('change', async (e) => {
    state.city = e.target.value;
    state.dong = '__all__';
    populateGuDongSelector();
    await applyLocationFilterChange();
  });

  document.getElementById('guDongSel').addEventListener('change', async (e) => {
    state.dong = e.target.value;
    await applyLocationFilterChange();
  });

  document.getElementById('branchTypeSel').addEventListener('change', async (e) => {
    state.branchType = e.target.value;
    await applyLocationFilterChange();
  });

  document.getElementById('bankCompanySel').addEventListener('change', (e) => {
    loadBankCompany(e.target.value);
  });

  ['svc', 'tgt'].forEach((id) => {
    document.getElementById(id).addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      if (id === 'svc') state.svcMin = v;
      if (id === 'tgt') state.targetWaitMin = v;
      state.chosenC = computeRec().feasible ? state.recC : state.chosenC;
      renderScopePanel();
      debouncedRecalculate();
    });
  });
}

async function init() {
  const bankCompanySel = document.getElementById('bankCompanySel');
  for (const bank of BANK_CATALOG) {
    const o = document.createElement('option');
    o.value = bank.id;
    o.textContent = bank.name;
    if (BANKS[bank.id]) bankCompanySel.appendChild(o);
  }
  if (!bankCompanySel.options.length) {
    Object.entries(BANKS).forEach(([id, b]) => {
      const o = document.createElement('option');
      o.value = id;
      o.textContent = b.name;
      bankCompanySel.appendChild(o);
    });
  }

  const queueDetails = document.querySelector('.queue-details');
  if (queueDetails) {
    queueDetails.addEventListener('toggle', () => {
      if (queueDetails.open && state.panelSim) renderQueueWidget(state.panelSim);
    });
  }

  document.getElementById('btnCsvVuln')?.addEventListener('click', handleDownloadCsv);
  bindControls();

  const regionSel = document.getElementById('regionSel');
  if (regionSel) regionSel.value = state.region;

  await loadBankCompany('hana');
  await ensureMapInit();
  if (isMapReady()) renderMapLayers();
}

init().catch((err) => console.error('[DDALGAK] init error', err));
