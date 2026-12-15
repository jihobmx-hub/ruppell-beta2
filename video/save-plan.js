// 영상 저장 계획 계산(화면·브라우저 기능을 쓰지 않는 순수 계산). app.js 가 불러 쓰고, tests/unit/save-plan.test.mjs 가 검사한다.
// 화질 단계의 숫자를 바꾸려면 여기 SAVE_Q 만 고친다.
export const SAVE_Q = {   // long: 저장 영상의 긴 변 한도(원본보다 키우지는 않는다), fps: 초당 장면 한도, mbps: 1080x1920·30fps 기준 화질(크기와 fps 에 따라 늘고 준다)
  normal: { name: '일반 화질',  long: 1280, fps: 30, mbps: 5 },
  high:   { name: '고화질',     long: 1920, fps: 60, mbps: 10 },
  max:    { name: '최고 화질',  long: 3840, fps: 60, mbps: 18 },
};
export const SAVE_MIN_FPS = 24;   // 느린 속도로 저장할 때, 같은 장면을 되풀이해 넣어 이 fps 아래로 내려가지 않게 한다(메신저·SNS 가 느린 fps 영상을 잘못 다루는 일을 피한다)
export const SAVE_MAX_MB = 400;   // 저장 파일은 다 만들 때까지 메모리에 들고 있다. 이보다 커질 것 같으면 시작하지 않고 알린다
export const even = x => Math.max(2, Math.round(x) & ~1);   // 인코더는 짝수 크기만 받는다
export const saveBitrate = (q, W, H, fps) => Math.round(Math.min(60e6, Math.max(1e6, q.mbps*1e6 * Math.pow(W*H/2073600, 0.85) * Math.pow(Math.min(60, Math.max(15, fps))/30, 0.7))));

// 저장하면 어떻게 나올지 계산한다(크기·fps·길이·용량·장면 목록). 실제 저장도 이 계산을 그대로 쓴다.
//   src:  { w, h, fps, times }  원본의 크기, fps, 장면 시각표 [[시각, 길이], ...] (없으면 null)
//   span: { a, n, step }         분석한 구간의 시작(초), 칸 수, 한 칸 길이(초)
//   qKey: 'normal' | 'high' | 'max',  sp: 저장 속도(1, 0.5, 0.25)
export function planSave(src, span, qKey, sp){
  const q = SAVE_Q[qKey] || SAVE_Q.high, a = span.a, b = span.a + span.n*span.step;
  const sw = src.w, sh = src.h, k = Math.min(1, q.long / Math.max(sw, sh));   // 1 을 넘지 않는다 = 원본보다 키우지 않는다
  const W = even(sw*k), H = even(sh*k);
  // 원본 장면 목록(구간 안). 파일에서 읽지 못했으면 분석 칸(1/30초)으로 본다.
  let fr = src.times ? src.times.filter(x => x[0] + x[1]/2 >= a && x[0] + x[1]/2 < b) : null;
  // 시각표가 없으면 고른 간격으로 넘긴다. 간격은 원본 fps 를 따르되 화질 단계의 한도를 넘지 않는다(120fps 원본 → 60fps).
  // 원본 fps 도 모르면 분석 칸(1/30초)으로 본다. (예전에는 항상 1/30초라서 120fps·60fps 원본이 30fps 로 저장됐다)
  if(!fr || !fr.length){
    const g = src.fps > 0 ? 1/Math.min(src.fps, q.fps) : span.step, m = Math.max(1, Math.floor((b - a)/g + 1e-6));
    fr = []; for(let j = 0; j < m; j++) fr.push([a + j*g, g]);
  }
  // 저장 영상에서의 시각과 길이. fps 한도를 넘으면 장면을 걸러 낸다(걸러 낸 만큼 앞 장면을 오래 보여 준다).
  const t0 = fr[0][0], minGap = 1/q.fps - 0.002, list = [];
  for(const [t, d] of fr){
    const ot = (t - t0)/sp, od = d/sp, L = list[list.length - 1];
    if(L && ot - L.ot < minGap){ L.od = ot + od - L.ot; continue; }
    list.push({ t, d, ot, od });
  }
  // 23.976fps 는 24fps 로 친다(여유 0.05). 여유가 없으면 한 장면 길이×24 가 1.001 이 되어 모든 장면을 두 번씩 넣게 된다.
  let shots = 0; for(const f of list){ f.rep = Math.max(1, Math.ceil(f.od*SAVE_MIN_FPS - 0.05)); shots += f.rep; }
  const seconds = list.length ? list[list.length - 1].ot + list[list.length - 1].od : 0, fps = seconds ? shots/seconds : 30;
  const srcFps = src.fps || (fr.length > 1 ? (fr.length - 1)/(fr[fr.length - 1][0] - fr[0][0]) : 30);
  const bitrate = saveBitrate(q, W, H, fps);
  return { q, qKey, sp, W, H, list, shots, seconds, fps, srcFps, bitrate, mb: bitrate*seconds/8/1048576, real: list.length, sw, sh, smaller: W < sw - 1 || list.length < fr.length };
}

// 원본 장면을 차례대로 바로 풀어 쓰는 방식을 쓸 수 있는 기기·영상인가. (실제 그림이 화면과 같은지는 저장할 때 한 번 더 확인하고, 그 결과를 info.directBad 에 적어 둔다)
//   env: { handheld: 손가락 화면인가, roomy: 메모리가 8GB 이상인가, forced: 시험용 'seek' | 'direct' | null }
export function canDirect(info, env){
  if(!(info && info.track && info.canDecode && !info.hdr && info.times)) return false;
  if(env.forced === 'seek') return false;
  if(env.forced === 'direct') return true;
  if(info.directBad) return false;
  return !(env.handheld || (info.w*info.h > 2.6e6 && !env.roomy));
}
// 저장 전 안내와 실제 저장이 같이 쓰는 계산. 바로 풀기가 아니면(영상 요소로 넘기기) 시각표가 화면의 시각과 맞는다고 확인된 때만 시각표를 쓴다.
export function planFor(info, span, qKey, sp, direct){
  const useTimes = !!info.times && (direct || (info.trust && !info.offset));
  return planSave(useTimes ? info : { ...info, times: null }, span, qKey, sp);
}
