/**
 * 전국 금융기관 카탈로그 — place_name 접두사 매칭용
 */
export const BANK_CATALOG = [
  { id: 'nh', name: '농협은행', patterns: ['NH농협', '농협은행', '농협'] },
  { id: 'kb', name: '국민은행', patterns: ['KB국민은행', 'KB국민', '국민은행'] },
  { id: 'shinhan', name: '신한은행', patterns: ['신한은행', '신한'] },
  { id: 'woori', name: '우리은행', patterns: ['우리은행', '우리'] },
  { id: 'hana', name: '하나은행', patterns: ['하나은행', '하나'] },
  { id: 'ibk', name: '기업은행', patterns: ['IBK기업은행', 'IBK기업', '기업은행'] },
  { id: 'sc', name: 'SC제일은행', patterns: ['SC제일은행', 'SC제일', 'Standard Chartered'] },
  { id: 'kdb', name: '산업은행', patterns: ['KDB산업은행', '한국산업은행', '산업은행'] },
  { id: 'busan', name: '부산은행', patterns: ['BNK부산은행', 'BNK부산', '부산은행'] },
  { id: 'daegu', name: '대구은행', patterns: ['IM뱅크', 'iM뱅크', '대구은행', 'DGB대구은행'] },
  { id: 'gyeongnam', name: '경남은행', patterns: ['BNK경남은행', 'BNK경남', '경남은행'] },
  { id: 'gwangju', name: '광주은행', patterns: ['광주은행', 'KJB광주은행'] },
  { id: 'jeonbuk', name: '전북은행', patterns: ['전북은행', 'JB전북은행'] },
  { id: 'jeju', name: '제주은행', patterns: ['제주은행'] },
  { id: 'mg', name: '새마을금고', patterns: ['새마을금고', 'MG새마을금고'] },
  { id: 'suhyup', name: '수협', patterns: ['수협은행', '수협'] },
  { id: 'cu', name: '신협', patterns: ['신협', '신용협동조합'] },
  { id: 'post', name: '우체국', patterns: ['우체국', '우정사업본부'] },
  { id: 'savings', name: '저축은행', patterns: ['저축은행', 'SBI저축은행', 'OK저축은행', '웰컴저축은행'] },
];

const sortedPatterns = BANK_CATALOG.flatMap((bank) =>
  bank.patterns.map((pattern) => ({ bankId: bank.id, pattern }))
).sort((a, b) => b.pattern.length - a.pattern.length);

/** place_name → bank catalog id (없으면 null) */
export function matchBankByPlaceName(placeName) {
  if (!placeName) return null;
  const hit = sortedPatterns.find(({ pattern }) => placeName.includes(pattern));
  return hit?.bankId ?? null;
}

export function getBankMeta(bankId) {
  return BANK_CATALOG.find((b) => b.id === bankId) ?? null;
}

export function filterBranchesByBanks(branches, bankIds) {
  if (!bankIds?.size) return branches;
  return branches.filter((b) => {
    const id = matchBankByPlaceName(b.place_name);
    return id && bankIds.has(id);
  });
}
