/**
 * 모듈 02: Sakasegawa G/G/c 근사식 기반 큐잉 시뮬레이터
 *
 * ── 출처 및 가정 (PRD) ─────────────────────────────────────────────
 * 1) Sakasegawa, H. (1977). "An Approximation of M/G/s Queue."
 *    Annals of the Institute of Statistical Mathematics, 29(1), 67–75.
 * 2) Page, E.S. (1982). "A note on the approximation of M/G/s queues."
 *    Journal of the Operational Research Society — Sakasegawa vs M/M/c 비교.
 *
 * ── PRD 적용식 (평균 대기시간 Wq, 시간 단위) ───────────────────────
 *   ρ = λ / (c · μ)                         … 가동률 (안정 조건: ρ < 1)
 *   Wq ≈ [ ρ^√(2(c+1)) / c ] × 1 / (μ − λ/c)
 *   Wq(분) = Wq(시간) × 60
 *
 * 기호:
 *   λ  : 시간당 고객 도착률 (명/시간) — 피크 시간대 기준 권장
 *   μ  : 서버 1대 시간당 서비스율 (명/시간) = 60 / 평균서비스시간(분)
 *   c  : ITM(또는 창구) 동일 병렬 서버 대수
 *
 * ── 큐잉 가정 ───────────────────────────────────────────────────────
 * - FCFS, 무한 대기열, c개 동일 서버
 * - Poisson 도착·지수 서비스에 가까운 G/G/c 근사 (정확해는 Erlang C)
 * - λ, μ 는 더미데이터 통계 보정값; 추후 ML 회귀로 대체 가능 (adjustLambda/Mu)
 * - 목표 대기시간(예: 5분) 이하를 만족하는 최소 c 를 이분탐색으로 산출
 *
 * @module queueSimulation
 */

/** @typedef {Object} QueueCostParams
 * @property {number} install - 설치비 (만원/대)
 * @property {number} monthly - 월 운영비 (만원/대·월)
 * @property {number} minC
 * @property {number} maxC
 */

/** @typedef {Object} SakasegawaResult
 * @property {number} rho
 * @property {number} wqHours
 * @property {number} wqMin
 * @property {boolean} stable
 */

/** @typedef {Object} MinServersResult
 * @property {number|null} c
 * @property {boolean} feasible
 * @property {number} targetWaitMin
 * @property {SakasegawaResult|null} atMinC
 */

export const DEFAULT_COST = Object.freeze({
  install: 2500, // 만원/대
  monthly: 30,   // 만원/대·월
  minC: 1,
  maxC: 12,
});

/**
 * @param {number} value
 * @returns {number}
 */
export function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Sakasegawa G/G/c 근사 — 평균 대기시간 Wq
 *
 * @param {number} lambda - λ (명/시간)
 * @param {number} mu - μ (명/시간, 서버 1대)
 * @param {number} c - 서버 대수
 * @returns {SakasegawaResult}
 */
export function sakasegawaWqHours(lambda, mu, c) {
  const servers = Math.floor(toNumber(c));
  const arrival = toNumber(lambda);
  const serviceRate = toNumber(mu);

  if (servers < 1 || serviceRate <= 0 || arrival < 0) {
    return { rho: Infinity, wqHours: Infinity, wqMin: Infinity, stable: false };
  }

  const rho = arrival / (servers * serviceRate);
  if (rho >= 1) {
    return { rho, wqHours: Infinity, wqMin: Infinity, stable: false };
  }

  const exponent = Math.sqrt(2 * (servers + 1));
  const numerator = Math.pow(rho, exponent);
  const effectiveService = serviceRate - arrival / servers;

  if (effectiveService <= 0) {
    return { rho, wqHours: Infinity, wqMin: Infinity, stable: false };
  }

  const wqHours = (numerator / servers) * (1 / effectiveService);

  if (!Number.isFinite(wqHours) || wqHours < 0) {
    return { rho, wqHours: Infinity, wqMin: Infinity, stable: false };
  }

  return {
    rho,
    wqHours,
    wqMin: wqHours * 60,
    stable: true,
  };
}

/**
 * M/M/c Erlang C 정확해 (Sakasegawa 근사 검증·벤치마크용)
 * @param {number} lambda
 * @param {number} mu
 * @param {number} c
 */
export function erlangC(lambda, mu, c) {
  const servers = Math.floor(toNumber(c));
  const arrival = toNumber(lambda);
  const serviceRate = toNumber(mu);

  if (servers < 1 || serviceRate <= 0 || arrival < 0) {
    return { rho: Infinity, wqMin: Infinity, lq: Infinity, stable: false };
  }

  const a = arrival / serviceRate;
  const rho = a / servers;

  if (rho >= 1) {
    return { rho, wqMin: Infinity, lq: Infinity, stable: false };
  }

  let sum = 0;
  for (let k = 0; k < servers; k += 1) {
    sum += Math.pow(a, k) / factorial(k);
  }

  const lastTerm = (Math.pow(a, servers) / factorial(servers)) * (1 / (1 - rho));
  const pWait = lastTerm / (sum + lastTerm);
  const wqHours = pWait / (servers * serviceRate - arrival);
  const lq = arrival * wqHours;

  return {
    rho,
    wqMin: wqHours * 60,
    lq,
    stable: Number.isFinite(wqHours),
  };
}

/**
 * @param {number} n
 */
function factorial(n) {
  let result = 1;
  for (let i = 2; i <= n; i += 1) result *= i;
  return result;
}

/**
 * 서비스시간(분) → μ (명/시간)
 * @param {number} serviceMinutes
 */
export function muFromServiceMinutes(serviceMinutes) {
  const minutes = toNumber(serviceMinutes);
  if (minutes <= 0) return 0;
  return 60 / minutes;
}

/**
 * branch_queue_dummy 행에서 λ 추정 (프로토타입 보정)
 *
 * 가정:
 * - 피크 시간대 가중 peakWeight (기본 1.35)
 * - 고령 보정 elderly_correction 반영
 *
 * @param {Record<string, unknown>} row
 * @param {object} [opts]
 * @param {number} [opts.peakWeight=1.35]
 * @param {number} [opts.lambdaOverride]
 */
export function adjustLambda(row, opts = {}) {
  if (opts.lambdaOverride != null) return toNumber(opts.lambdaOverride);

  const peakWeight = opts.peakWeight ?? 1.35;
  const elderlyFactor = 1 + toNumber(row.elderly_correction) * 0.1;
  const base =
    toNumber(row.lambda_counter) ||
    toNumber(row.lambda_rep) ||
    toNumber(row.lambda_atm) ||
    20;

  return base * peakWeight * elderlyFactor;
}

/**
 * branch_queue_dummy 행에서 μ 추정
 * @param {Record<string, unknown>} row
 * @param {object} [opts]
 * @param {number} [opts.muOverride]
 */
export function adjustMu(row, opts = {}) {
  if (opts.muOverride != null) return toNumber(opts.muOverride);

  const svcMin =
    toNumber(row.service_time_counter_min) ||
    toNumber(row.service_time_rep_min) ||
    toNumber(row.atm_service_time_min) ||
    5;

  const elderlySlow = 1 + toNumber(row.elderly_correction) * 0.05;
  return muFromServiceMinutes(svcMin * elderlySlow);
}

/**
 * 목표 대기시간 이하를 만족하는 최소 ITM 대수 c (이분탐색)
 *
 * 탐색 공간: [minC, maxC] 정수
 * 단조성 가정: c 증가 시 Wq 감소(일반적 M/M/c) → 첫 feasible c 탐색
 *
 * @param {number} lambda
 * @param {number} mu
 * @param {number} targetWaitMin - 목표 평균 대기시간 (분)
 * @param {object} [options]
 * @param {Partial<QueueCostParams>} [options.cost]
 * @returns {MinServersResult}
 */
export function findMinServers(lambda, mu, targetWaitMin, options = {}) {
  const cost = { ...DEFAULT_COST, ...options.cost };
  const target = toNumber(targetWaitMin);

  const maxProbe = sakasegawaWqHours(lambda, mu, cost.maxC);
  if (!maxProbe.stable || maxProbe.wqMin > target) {
    return {
      c: null,
      feasible: false,
      targetWaitMin: target,
      atMinC: maxProbe,
    };
  }

  let lo = cost.minC;
  let hi = cost.maxC;
  let answer = cost.maxC;

  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const probe = sakasegawaWqHours(lambda, mu, mid);

    if (probe.stable && probe.wqMin <= target) {
      answer = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }

  return {
    c: answer,
    feasible: true,
    targetWaitMin: target,
    atMinC: sakasegawaWqHours(lambda, mu, answer),
  };
}

/**
 * minC~maxC 설치 대수별 비용·대기시간 비교표
 * @param {number} lambda
 * @param {number} mu
 * @param {number} targetWaitMin
 * @param {object} [options]
 */
export function compareServerCounts(lambda, mu, targetWaitMin, options = {}) {
  const cost = { ...DEFAULT_COST, ...options.cost };
  const minResult = findMinServers(lambda, mu, targetWaitMin, { cost });
  const recommended = minResult.feasible ? minResult.c : null;

  const rows = [];
  for (let c = cost.minC; c <= cost.maxC; c += 1) {
    const r = sakasegawaWqHours(lambda, mu, c);
    const meetsTarget = r.stable && r.wqMin <= toNumber(targetWaitMin);

    rows.push({
      c,
      rho: r.rho,
      wqMin: r.wqMin,
      stable: r.stable,
      meetsTarget,
      monthlyWaiters: r.stable ? Math.round(arrivalWaiters(lambda, r.wqHours)) : null,
      installCost: c * cost.install,
      monthlyCost: c * cost.monthly,
      recommended: recommended != null && c === recommended,
    });
  }

  return {
    recommended,
    feasible: minResult.feasible,
    rows,
  };
}

/**
 * 월간 대기 고객-시간 추정 (가정: 22영업일 × 8시간 피크)
 * @param {number} lambda
 * @param {number} wqHours
 */
export function arrivalWaiters(lambda, wqHours) {
  return toNumber(lambda) * toNumber(wqHours) * 22 * 8;
}

/**
 * 지점 더미 행 → λ, μ, 권고 ITM 대수 일괄 시뮬레이션
 * @param {Record<string, unknown>} row
 * @param {number} [targetWaitMin=5]
 * @param {object} [options]
 */
export function simulateBranch(row, targetWaitMin = 5, options = {}) {
  const lambda = adjustLambda(row, options);
  const mu = adjustMu(row, options);
  const minServers = findMinServers(lambda, mu, targetWaitMin, options);
  const comparison = compareServerCounts(lambda, mu, targetWaitMin, options);

  return {
    lambda,
    mu,
    serviceMinutes: mu > 0 ? 60 / mu : null,
    targetWaitMin: toNumber(targetWaitMin),
    minServers,
    comparison,
  };
}

/**
 * Sakasegawa vs Erlang C vs 관측값 MAPE 검증
 * @param {number} observedMin - CSV/엑셀 관측 대기시간 (분)
 * @param {number} lambda
 * @param {number} mu
 * @param {number} c
 */
export function validateAgainstObserved(observedMin, lambda, mu, c) {
  const observed = toNumber(observedMin);
  const sak = sakasegawaWqHours(lambda, mu, c);
  const erl = erlangC(lambda, mu, c);

  const mape = (predicted) =>
    observed > 0 ? (Math.abs(predicted - observed) / observed) * 100 : null;

  return {
    observedMin: observed,
    sakasegawaMin: sak.wqMin,
    erlangMin: erl.wqMin,
    mapeSakasegawa: mape(sak.wqMin),
    mapeErlang: mape(erl.wqMin),
    within95pct: mape(sak.wqMin) != null && mape(sak.wqMin) <= 5,
  };
}

/**
 * 레거시 script 태그 호환: window.DDALGAK.queue 에 바인딩
 * @param {Window|typeof globalThis} [win]
 */
export function attachToWindow(win = globalThis) {
  win.DDALGAK = win.DDALGAK || {};
  win.DDALGAK.queue = {
    DEFAULT_COST,
    toNumber,
    sakasegawaWqHours,
    erlangC,
    muFromServiceMinutes,
    adjustLambda,
    adjustMu,
    findMinServers,
    compareServerCounts,
    arrivalWaiters,
    simulateBranch,
    validateAgainstObserved,
  };
}
