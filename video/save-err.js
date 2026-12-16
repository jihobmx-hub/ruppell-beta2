// 저장 오류와 "왜 그 방식으로 저장했는지"를 정해 둔 코드로만 다룬다(화면·브라우저 기능을 쓰지 않는 순수 계산).
// app.js·save-plan.js 가 불러 쓰고, tests/unit/save-err.test.mjs 가 검사한다.
// 4차 검토(2026-12-16): 브라우저·라이브러리가 낸 오류 문장에는 파일 이름이나 경로가 들어 있을 수 있다.
//   → 그 문장은 화면 글·진단 글 어디에도 옮기지 않는다(자르거나 가려서 쓰지도 않는다). 아래 표의 코드와 설명, 그리고 숫자만 쓴다.

// 저장이 멈춘 이유. {이름} 자리는 숫자만 들어간다.
export const SAVE_ERR = {
  stop:        '저장을 취소했습니다.',
  noenc:       '이 브라우저에서는 영상을 저장할 수 없습니다. 아이폰은 iOS 를 최신으로 올린 뒤, 안드로이드·PC 는 크롬에서 다시 해 주세요.',
  nolib:       '저장 도구를 받지 못했습니다. 인터넷 연결을 확인한 뒤 [영상 저장]을 다시 눌러 주세요.',
  changed:     '저장하는 중에 영상이나 분석이 바뀌었습니다. 다시 해 주세요.',
  too_big:     '파일이 너무 큽니다(약 {mb}MB). 구간을 줄이거나 화질을 낮춰 주세요.',
  empty:       '정한 구간에 저장할 장면이 없습니다.',
  direct_short:'원본 장면을 다 꺼내지 못했습니다({k}/{n}).',
  count:       '넣은 장면 수가 계획과 다릅니다({k}/{n}).',
  verify:      '장면을 정확히 확인하지 못해 저장하지 않았습니다. 다른 앱을 닫고 다시 해 주세요. 계속 안 되면 아래 [저장 진단 정보 복사]로 내용을 보내 주세요.',
  open_slow:   '영상을 다시 여는 데 너무 오래 걸립니다. 새로 고침한 뒤 다시 해 주세요.',
  open_fail:   '영상을 다시 열지 못했습니다. 새로 고침한 뒤 다시 해 주세요.',
  // 정해 둔 이유가 아닌 오류: 어느 단계에서 났는지만 적는다
  e_load:      '저장 도구를 준비하는 중에 오류가 났습니다.',
  e_read:      '영상 파일 정보를 읽는 중에 오류가 났습니다.',
  e_plan:      '저장 계획을 세우는 중에 오류가 났습니다.',
  e_enc_start: '인코더를 시작하는 중에 오류가 났습니다.',
  e_frames:    '장면을 넣는 중에 오류가 났습니다.',
  e_finalize:  '파일로 묶는 중에 오류가 났습니다.',
  e_download:  '파일을 내려 주는 중에 오류가 났습니다.',
  e_unknown:   '알 수 없는 오류가 났습니다.',
};
// 방식을 정하거나 바꾼 이유, 확인 결과
export const WHY = {
  d_decode:  '장면을 풀지 못함',
  d_aspect:  '가로세로 방향이 다름',
  d_color:   '색이나 밝기가 화면과 다름',
  d_offset:  '장면 시각이 화면과 어긋남',
  d_short:   '원본 장면을 다 꺼내지 못함',
  d_error:   '바로 풀기를 확인하는 중에 오류',
  forced:    '시험용 넘기기',
  no_table:  '원본 정보를 읽지 못함',
  hdr:       'HDR 영상',
  no_decode: '바로 풀 수 없는 영상',
  handheld:  '폰·태블릿',
  small_mem: '메모리가 작은 기기의 큰 원본',
  last:      '넘기기로는 장면을 확인하지 못해 바로 풀기로 다시 함',
  table_off: '시각표와 화면 시각이 맞지 않음',
  v_no_api:      '장면 알림 기능 없음',
  v_no_callback: '장면 알림이 오지 않음',
  v_mismatch:    '다른 장면이 올라옴',
  v_stall:       '장면 시각이 멈춤',
  read_fail: '파일 정보를 읽지 못함',
};
const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
export const DIRECT_BAD = ['d_decode', 'd_aspect', 'd_color', 'd_offset', 'd_short', 'd_error'];
// 바로 풀기 확인 결과를 코드로 맞춘다: '' 은 통과, 표에 있는 코드는 그대로, 그 밖의 것(오류 문장 등)은 모두 d_error.
export const directCode = x => !x ? '' : DIRECT_BAD.includes(x) ? x : 'd_error';

// 우리 코드가 이유를 알고 던지는 오류. message 는 코드 그 자체다(문장을 넣지 않는다). nums: 설명에 넣을 숫자.
export class SaveError extends Error {
  constructor(code, nums){ super(has(SAVE_ERR, code) ? code : 'e_unknown'); this.name = 'SaveError'; this.code = this.message; this.nums = nums || null; }
}
const numsOnly = o => { const out = {}; if(o && typeof o === 'object') for(const k of Object.keys(o)) if(typeof o[k] === 'number' && isFinite(o[k])) out[k] = o[k]; return out; };
// 잡힌 오류 e 를 코드로 바꾼다. stage: 오류가 났을 때 하던 일('load' | 'read' | 'plan' | 'enc_start' | 'frames' | 'finalize' | 'download').
//   우리가 던진 것(SaveError, 장면 확인 실패, 'stop'·'noenc'·'nolib' 표시)만 그 코드로 받고, 나머지는 단계 코드가 된다. 원래 문장은 어디에도 담지 않는다.
export function errOf(e, stage){
  if(e instanceof SaveError) return { code: e.code, nums: numsOnly(e.nums) };
  if(e && e.code === 'verify' && e.name !== 'SaveError' && typeof e.reason === 'string') return { code: 'verify', nums: {} };
  if(e instanceof Error && (e.message === 'stop' || e.message === 'noenc' || e.message === 'nolib')) return { code: e.message, nums: {} };
  const c = 'e_' + stage;
  return { code: has(SAVE_ERR, c) ? c : 'e_unknown', nums: {} };
}
export function errText(code, nums){
  const n = numsOnly(nums);
  return (has(SAVE_ERR, code) ? SAVE_ERR[code] : SAVE_ERR.e_unknown).replace(/\{(\w+)\}/g, (_, k) => k in n ? String(Math.round(n[k]*10)/10) : '?');
}
export const whyText = code => !code ? '' : has(WHY, code) ? WHY[code] : '기타';
