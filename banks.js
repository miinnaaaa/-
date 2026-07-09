// ============================================================
// banks.js  —  은행별 데이터 (팀원이 값만 채우는 파일)
// 로드 순서: data/pairs.js → banks.js → script.js
// ============================================================

const GRADE_LABEL = {
  A: '낮음',
  B: '중간',
  C: '높음',
};

function tpl(name, branch, opts = {}) {
  const grade = opts.grade ?? 'B';
  const gradeLabel = opts.gradeLabel ?? GRADE_LABEL[grade] ?? '중간';
  const ages = opts.ages ?? [38, 35, 27];
  const channels = opts.channels ?? [55, 28, 17];
  const lambda = opts.lambda ?? 35;
  const svc = opts.svc ?? 5;
  const score = opts.score ?? 50;
  return {
    name,
    branch,
    pairKey: opts.pairKey ?? null,
    verdict: opts.verdict ?? '조건부 전환',
    hold: opts.hold ?? false,
    ovClass: opts.ovClass ?? 'warn',
    ovTitle: opts.ovTitle ?? `종합 판정: 조건부 전환 (ITM __REC__대 검토)`,
    ovBody: opts.ovBody ?? `${name} 지점의 디지털 전환 적합성을 데이터로 검토합니다. ITM __REC__대 설치 시 목표 대기(__TGT__분) 달성이 가능합니다.`,
    s1: opts.s1 ?? {
      rows: [
        ['지역 인구', '35,000', '명'],
        ['65세 이상 고령자 비율', `${ages[2]}`, '%'],
        ['일평균 방문 고객', '280', '명'],
        ['가장 가까운 대체 점포', '—', 'km'],
        ['반경 500m 내 ATM/ITM', '3', '대'],
        ['월 창구 거래 건수', '5,200', '건'],
      ],
      score,
      risks: [
        ['고령 고객 의존', ages[2], '#B26A00', '보통'],
        ['대체 접근성', 45, '#B26A00', '보통'],
        ['거래량 규모', 55, '#B26A00', '보통'],
        ['디지털 대체성', channels[0] + channels[1], '#0E7C6B', '보통'],
      ],
      note: `${name} 지점의 사전영향평가 결과입니다. 상세 수치는 데이터 적재 후 갱신됩니다.`,
    },
    s2: { ages, channels, grade, gradeLabel, note: opts.s2note ?? `모바일·ATM 거래 ${channels[0] + channels[1]}% 기준 사전영향평가 <b>${gradeLabel}</b> 수준입니다.` },
    s3: { lambda, svc },
  };
}

window.BANKS = {
  hana: {
    name: '하나은행', branch: '강남역금융센터지점',
    pairKey: '하나은행 강남역금융센터지점',
    verdict: '전환 적합', hold: false, ovClass: 'ok',
    ovTitle: '종합 판정: 전환 적합 (ITM __REC__대면 충분)',
    ovBody: '강남역 핵심 상권으로 디지털 이용률이 높고 인근 같은 회사 대체 지점이 68m 이내에 있습니다. ITM __REC__대만으로 목표 대기시간(__TGT__분)을 여유 있게 충족합니다.',
    s1: { rows: [['지역 인구', '52,000', '명'], ['65세 이상 고령자 비율', '9.2', '%'], ['일평균 방문 고객', '210', '명'], ['가장 가까운 대체 점포', '—', 'km'], ['반경 500m 내 ATM/ITM', '8', '대'], ['월 창구 거래 건수', '3,100', '건']],
      score: 28,
      risks: [['고령 고객 의존', 25, '#0E7C6B', '낮음'], ['대체 접근성', 10, '#0E7C6B', '매우낮음'], ['거래량 규모', 35, '#0E7C6B', '낮음'], ['디지털 대체성', 82, '#0E7C6B', '높음']],
      note: '대체 지점이 68m로 매우 가깝고 디지털 대체성이 높아 <b>폐쇄 영향이 매우 작습니다</b>. 무인 전환에 무리가 없습니다.' },
    s2: { ages: [62, 30, 8], channels: [78, 17, 5], grade: 'A', gradeLabel: '낮음',
      note: '모바일·자동화기기 거래가 95%에 달합니다. 대면 창구 수요가 거의 없어 <b>최소 규모 ITM으로 전환</b>해도 서비스 공백이 발생하지 않습니다.' },
    s3: { lambda: 25, svc: 4 },
  },
  kb: {
    name: 'KB국민은행', branch: '노원종합금융센터',
    pairKey: 'KB국민은행 노원종합금융센터',
    verdict: '전환 보류 · 창구 유지 권고', hold: true, ovClass: 'risk',
    ovTitle: '종합 판정: 전환 보류 (창구 유지 권고)',
    ovBody: '고령 고객이 34.5%로 밀집해 있고 실질적 대체 점포가 적어 무인 전환 시 금융 접근성 공백이 큽니다. ITM 규모와 무관하게 이번 회차 전환은 보류하고 창구 유지를 권고합니다.',
    s1: { rows: [['지역 인구', '41,000', '명'], ['65세 이상 고령자 비율', '34.5', '%'], ['일평균 방문 고객', '480', '명'], ['가장 가까운 대체 점포', '—', 'km'], ['반경 500m 내 ATM/ITM', '1', '대'], ['월 창구 거래 건수', '9,800', '건']],
      score: 84,
      risks: [['고령 고객 의존', 92, '#C0392B', '매우높음'], ['대체 접근성', 80, '#C0392B', '나쁨'], ['거래량 규모', 85, '#C0392B', '높음'], ['디지털 대체성', 20, '#C0392B', '낮음']],
      note: '고령 의존과 거래량이 모두 높고 대체 접근성이 나빠 <b>폐쇄 영향이 매우 큽니다</b>. 데이터상 무인 전환의 사회적 비용이 절감 효과를 초과합니다.' },
    s2: { ages: [18, 34, 48], channels: [40, 22, 38], grade: 'C', gradeLabel: '높음',
      note: '대면 창구 거래가 38%로 높고, 그중 다수가 고령층의 상담·복합 거래입니다. ITM으로 흡수하기 어려운 유형이라 <b>현 시점 디지털 전환은 부적합</b>합니다.' },
    s3: { lambda: 55, svc: 6 },
  },
  shinhan: {
    name: '신한은행', branch: '여의도중앙금융센터',
    pairKey: '신한은행 여의도중앙금융센터',
    verdict: '전환 적합 · 고용량', hold: false, ovClass: 'ok',
    ovTitle: '종합 판정: 전환 적합 · 고용량 (ITM __REC__대 필요)',
    ovBody: '디지털 적합성은 높지만 여의도 금융 밀집 상권으로 거래량이 매우 많습니다. 목표 대기시간(__TGT__분)을 지키려면 ITM __REC__대 규모가 필요합니다.',
    s1: { rows: [['지역 인구', '29,000', '명'], ['65세 이상 고령자 비율', '7.1', '%'], ['일평균 방문 고객', '640', '명'], ['가장 가까운 대체 점포', '—', 'km'], ['반경 500m 내 ATM/ITM', '5', '대'], ['월 창구 거래 건수', '4,200', '건']],
      score: 41,
      risks: [['고령 고객 의존', 20, '#0E7C6B', '낮음'], ['대체 접근성', 30, '#0E7C6B', '낮음'], ['거래량 규모', 88, '#C0392B', '매우높음'], ['디지털 대체성', 75, '#0E7C6B', '높음']],
      note: '고령 의존은 낮지만 <b>거래량이 매우 많은 점</b>이 핵심 변수입니다. 전환 자체는 적합하나 용량 설계를 넉넉히 해야 합니다.' },
    s2: { ages: [71, 25, 4], channels: [82, 14, 4], grade: 'A', gradeLabel: '낮음',
      note: '디지털 이용률이 96%로 매우 높습니다. 전환 적합성은 충분하며, 관건은 몰리는 시간대를 감당할 <b>ITM 용량 확보</b>입니다.' },
    s3: { lambda: 70, svc: 4.5 },
  },
  woori: {
    name: '우리은행', branch: '청담중앙지점',
    pairKey: '우리은행 청담중앙지점',
    verdict: '조건부 전환', hold: false, ovClass: 'warn',
    ovTitle: '종합 판정: 조건부 전환 (ITM __REC__대 설치 권고)',
    ovBody: '고령 고객 비중이 다소 높고 대체 점포까지 거리가 있어 접근성 보완이 필요합니다. ITM __REC__대를 설치하면 목표 대기시간(__TGT__분) 안에 운영이 가능합니다.',
    s1: { rows: [['지역 인구', '38,400', '명'], ['65세 이상 고령자 비율', '21.4', '%'], ['일평균 방문 고객', '312', '명'], ['가장 가까운 대체 점포', '—', 'km'], ['반경 500m 내 ATM/ITM', '3', '대'], ['월 창구 거래 건수', '6,240', '건']],
      score: 62,
      risks: [['고령 고객 의존', 55, '#B26A00', '보통'], ['대체 접근성', 45, '#B26A00', '보통'], ['거래량 규모', 60, '#B26A00', '보통'], ['디지털 대체성', 50, '#B26A00', '보통']],
      note: '고령 고객 비중이 보통 수준이며 대체 점포가 비교적 가까운 편입니다. ITM으로 대체 시 접근성을 유지할 수 있어 <b>"조건부"로 전환 가능</b>합니다.' },
    s2: { ages: [34, 41, 25], channels: [58, 27, 15], grade: 'B', gradeLabel: '중간',
      note: '디지털 거래 비율 85%로 전환 가능하지만, 대면 창구 거래(15%)의 상당수가 고령층 단순 입출금·조회입니다. 이 거래를 <b>ITM으로 흡수</b>하는 조건에서 전환이 적합합니다.' },
    s3: { lambda: 40, svc: 5 },
  },
  nh: tpl('농협은행', '강남역금융센터', { grade: 'B', gradeLabel: '중간', ages: [40, 32, 28], channels: [52, 30, 18], lambda: 42, svc: 5.5, score: 58 }),
  ibk: tpl('기업은행', '여의도지점', { grade: 'A', gradeLabel: '낮음', ages: [55, 30, 15], channels: [70, 20, 10], lambda: 38, svc: 4.5, score: 38, ovClass: 'ok', verdict: '전환 적합' }),
  sc: tpl('SC제일은행', '종로지점', { grade: 'A', gradeLabel: '낮음', ages: [58, 28, 14], channels: [72, 18, 10], lambda: 30, svc: 4, score: 35, ovClass: 'ok', verdict: '전환 적합' }),
  kdb: tpl('산업은행', '을지로지점', { grade: 'B', gradeLabel: '중간', ages: [48, 35, 17], channels: [60, 25, 15], lambda: 32, svc: 5, score: 48 }),
  busan: tpl('부산은행', '서면금융센터', { grade: 'B', gradeLabel: '중간', ages: [36, 38, 26], channels: [50, 28, 22], lambda: 36, svc: 5, score: 55 }),
  daegu: tpl('대구은행', '동성로지점', { grade: 'B', gradeLabel: '중간', ages: [35, 36, 29], channels: [48, 30, 22], lambda: 34, svc: 5, score: 56 }),
  gyeongnam: tpl('경남은행', '창원지점', { grade: 'B', gradeLabel: '중간', ages: [37, 37, 26], channels: [49, 29, 22], lambda: 33, svc: 5, score: 54 }),
  gwangju: tpl('광주은행', '금남로지점', { grade: 'B', gradeLabel: '중간', ages: [38, 36, 26], channels: [51, 27, 22], lambda: 35, svc: 5, score: 53 }),
  jeonbuk: tpl('전북은행', '전주지점', { grade: 'B', gradeLabel: '중간', ages: [36, 37, 27], channels: [47, 31, 22], lambda: 33, svc: 5.5, score: 57 }),
  jeju: tpl('제주은행', '제주시지점', { grade: 'C', gradeLabel: '높음', ages: [28, 32, 40], channels: [42, 25, 33], lambda: 28, svc: 6, score: 68, hold: true, ovClass: 'risk', verdict: '전환 보류' }),
  mg: tpl('새마을금고', '강남지점', { grade: 'C', gradeLabel: '높음', ages: [25, 30, 45], channels: [35, 30, 35], lambda: 30, svc: 6, score: 72, hold: true, ovClass: 'risk', verdict: '전환 보류' }),
  suhyup: tpl('수협', '노량진지점', { grade: 'B', gradeLabel: '중간', ages: [32, 35, 33], channels: [45, 28, 27], lambda: 32, svc: 5.5, score: 60 }),
  cu: tpl('신협', '을지로지점', { grade: 'C', gradeLabel: '높음', ages: [30, 32, 38], channels: [40, 28, 32], lambda: 28, svc: 6, score: 65, hold: true, ovClass: 'risk', verdict: '전환 보류' }),
  post: tpl('우체국', '서울중앙우체국', { grade: 'B', gradeLabel: '중간', ages: [42, 33, 25], channels: [55, 25, 20], lambda: 38, svc: 5, score: 52 }),
  savings: tpl('저축은행', '강남지점', { grade: 'A', gradeLabel: '낮음', ages: [50, 32, 18], channels: [65, 22, 13], lambda: 22, svc: 4, score: 42, ovClass: 'ok', verdict: '전환 적합' }),
};
