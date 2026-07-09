/**
 * Supabase 브라우저 클라이언트 (CDN @supabase/supabase-js 필요)
 * config.js → window.DDALGAK_CONFIG
 * @module supabaseClient
 */

let client = null;

export function getConfig() {
  return globalThis.DDALGAK_CONFIG || {};
}

export function isConfigured() {
  const cfg = getConfig();
  return Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
}

export function getClient() {
  if (!isConfigured()) return null;
  if (client) return client;
  if (typeof globalThis.supabase === 'undefined' || !globalThis.supabase.createClient) {
    console.warn('[DDALGAK] @supabase/supabase-js CDN이 로드되지 않았습니다.');
    return null;
  }
  const cfg = getConfig();
  client = globalThis.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  return client;
}

export async function fetchBranches(region, limit = 10000) {
  const sb = getClient();
  if (!sb) return [];
  let q = sb.from('branches').select('*').limit(limit);
  if (region) q = q.eq('region', region);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

/** 전국 지점 — Supabase 기본 limit(1000)을 넘기 위해 페이지 단위로 전부 조회 */
export async function fetchAllBranches(batchSize = 10000) {
  const sb = getClient();
  if (!sb) return [];

  const all = [];
  let from = 0;

  while (true) {
    const { data, error } = await sb
      .from('branches')
      .select('*')
      .order('region', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + batchSize - 1);

    if (error) throw error;
    if (!data?.length) break;

    all.push(...data);
    if (data.length < batchSize) break;
    from += batchSize;
  }

  return all;
}

/** 시·도별 10km 동종 지점 쌍 — Supabase 기본 limit(1000) 회피용 페이지 조회 */
export async function fetchPairsByRegion(region, batchSize = 10000) {
  const sb = getClient();
  if (!sb || !region) return [];

  const all = [];
  let from = 0;

  while (true) {
    const { data, error } = await sb
      .from('branch_pairs_10km')
      .select('company, branch_type, branch_a, branch_b')
      .eq('region', region)
      .order('id', { ascending: true })
      .range(from, from + batchSize - 1);

    if (error) throw error;
    if (!data?.length) break;

    all.push(...data);
    if (data.length < batchSize) break;
    from += batchSize;
  }

  return all;
}

export async function fetchNearbyPairs(branchName, limit = 20) {
  const sb = getClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('branch_pairs_10km')
    .select('*')
    .or(`branch_a.eq.${branchName},branch_b.eq.${branchName}`)
    .order('distance_km')
    .limit(limit);
  if (error) throw error;
  return (data || []).map((row) => {
    const isA = row.branch_a === branchName;
    return {
      지점: isA ? row.branch_b : row.branch_a,
      주소: isA ? row.address_b : row.address_a,
      거리: row.distance_km,
    };
  });
}

export async function fetchVulnerabilityBySido(sido, limit = 10000) {
  const sb = getClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('admin_dong_vulnerability')
    .select('*')
    .ilike('sido', `%${sido}%`)
    .order('a_score', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function fetchAllVulnerability(limit = 10000) {
  const sb = getClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('admin_dong_vulnerability')
    .select('*')
    .order('a_score', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function fetchQueueDummy(bankName) {
  const sb = getClient();
  if (!sb) return null;
  const { data, error } = await sb
    .from('branch_queue_dummy')
    .select('*')
    .ilike('bank_name', `%${bankName}%`)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function fetchAllQueueDummy(limit = 10000) {
  const sb = getClient();
  if (!sb) return [];
  const { data, error } = await sb.from('branch_queue_dummy').select('*').limit(limit);
  if (error) throw error;
  return data || [];
}

export async function fetchSummaryStats() {
  const sb = getClient();
  if (!sb) return null;
  const [br, pr, vu] = await Promise.all([
    sb.from('branches').select('id', { count: 'exact', head: true }),
    sb.from('branch_pairs_10km').select('id', { count: 'exact', head: true }),
    sb.from('admin_dong_vulnerability').select('a_score').limit(10000),
  ]);
  const scores = (vu.data || []).map((r) => r.a_score).filter((x) => x != null);
  const avgA = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  return {
    branchCount: br.count ?? 0,
    pairCount: pr.count ?? 0,
    avgAScore: avgA,
  };
}

export function attachToWindow(win = globalThis) {
  win.DDALGAK = win.DDALGAK || {};
  win.DDALGAK.db = {
    isConfigured,
    getClient,
    fetchBranches,
    fetchAllBranches,
    fetchPairsByRegion,
    fetchNearbyPairs,
    fetchVulnerabilityBySido,
    fetchAllVulnerability,
    fetchQueueDummy,
    fetchAllQueueDummy,
    fetchSummaryStats,
  };
}
