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
  // 원본 장면 목록(구간 안).
  let fr = src.times ? src.times.filter(x => x[0] + x[1]/2 >= a && x[0] + x[1]/2 < b) : null, grid = false;
  // 시각표를 못 쓰면 고른 간격으로 넘긴다(grid). 1초에 넘길 장면 수 = min(원본 fps, 화질 한도 fps ÷ 저장 속도).
  //   120fps 원본, 한도 60fps: 1배 → 60장/초(60fps) · 0.5배 → 120장/초(60fps) · 0.25배 → 120장/초(30fps). 느리게 저장할수록 원본 장면을 더 많이 쓴다.
  //   (예전에는 속도를 보지 않고 min(원본, 한도)만 써서 0.5배가 30fps, 0.25배는 같은 장면을 두 번씩 넣었다)
  // 원본 fps 도 모르면 분석 칸(1/30초)으로 본다.
  if(!fr || !fr.length){
    grid = true;
    const g = src.fps > 0 ? 1/Math.min(src.fps, q.fps/sp) : span.step, m = Math.max(1, Math.floor((b - a)/g + 1e-6));
    fr = []; for(let j = 0; j < m; j++) fr.push([a + j*g, g]);
  }
  // 저장 영상의 시간축(원본 시각 ÷ 속도)을 화질 한도 fps 의 칸으로 나누고, 한 칸에 원본 장면을 하나만 쓴다. 같은 칸에 또 들어온 장면은 버리고 앞 장면을 그만큼 오래 보여 준다.
  //   120fps → 두 장면에 하나, 90fps → 세 장면에 둘(60fps), 65fps → 13장면에 하나를 버림(60fps). 쓰는 장면은 모두 실제 원본 장면이고 시각도 원본 그대로다(섞거나 새로 만들지 않는다).
  //   0.13 칸의 여유: 시각이 1ms 단위로 반올림된 60fps 원본(16·17·17ms)의 장면을 버리지 않게 한다.
  const t0 = fr[0][0], cell = 1/q.fps, list = []; let lastCell = -1;
  for(const [t, d] of fr){
    const ot = (t - t0)/sp, od = d/sp, L = list[list.length - 1], c = Math.floor(ot/cell + 0.13);
    if(L && c <= lastCell){ L.od = ot + od - L.ot; continue; }
    lastCell = c; list.push({ t, d, ot, od });
  }
  // 23.976fps 는 24fps 로 친다(여유 0.05). 여유가 없으면 한 장면 길이×24 가 1.001 이 되어 모든 장면을 두 번씩 넣게 된다.
  let shots = 0; for(const f of list){ f.rep = Math.max(1, Math.ceil(f.od*SAVE_MIN_FPS - 0.05)); shots += f.rep; }
  const seconds = list.length ? list[list.length - 1].ot + list[list.length - 1].od : 0, fps = seconds ? shots/seconds : 30;
  const srcFps = src.fps || (fr.length > 1 ? (fr.length - 1)/(fr[fr.length - 1][0] - fr[0][0]) : 30);
  const bitrate = saveBitrate(q, W, H, fps);
  const srcCount = grid && src.fps > 0 ? Math.floor((b - a)*src.fps + 1e-6) : fr.length;   // 구간 안의 원본 장면 수(어림)
  return { q, qKey, sp, W, H, list, shots, seconds, fps, srcFps, bitrate, mb: bitrate*seconds/8/1048576, real: list.length, sw, sh, grid, seekOff: 0, smaller: W < sw - 1 || list.length < srcCount - 1 };
}

// 원본 장면을 차례대로 바로 풀어 쓰는 방식을 쓸 수 있는 기기·영상인가. (실제 그림이 화면과 같은지는 저장할 때 한 번 더 확인하고, 그 결과를 info.directBad 에 적어 둔다)
//   env: { handheld: 손가락 화면인가, roomy: 메모리가 8GB 이상인가, forced: 시험용 'seek' | 'grid' | 'direct' | null }
export function canDirect(info, env){
  if(!(info && info.track && info.canDecode && !info.hdr && info.times)) return false;
  if(env.forced === 'seek' || env.forced === 'grid') return false;
  if(env.forced === 'direct') return true;
  if(info.directBad) return false;
  return !(env.handheld || (info.w*info.h > 2.6e6 && !env.roomy));
}
// 저장 전 안내와 실제 저장이 같이 쓰는 계산.
// 넘기기(영상 요소로 한 장면씩)에서 시각표를 쓰려면 "화면의 시각 = 파일의 시각 + 차이"를 알아야 한다:
//   trust(첫 장면이 0초) 이면 차이 0, offsetSec 은 실제로 재서 알아낸 차이(app.js 의 calibrate). 둘 다 아니면 시각표를 쓰지 않고 고른 간격으로 넘긴다.
export function planFor(info, span, qKey, sp, direct){
  const known = !info.offset && (info.trust || typeof info.offsetSec === 'number');
  const useTimes = !!info.times && (direct || known);
  const p = planSave(useTimes ? info : { ...info, times: null }, span, qKey, sp);
  if(!direct && useTimes && !info.trust) p.seekOff = info.offsetSec;
  return p;
}
// 이 기기의 인코더가 그 크기를 못 만들면 한 단계씩 낮춘다. 크기가 정해지면 비트레이트와 예상 용량을 그 크기로 다시 계산한다.
//   can(p): 인코더가 p.W×p.H, p.bitrate 를 만들 수 있는가(Promise<boolean>)
export async function fitPlan(plan, can){
  const at = (W, H) => { const bitrate = saveBitrate(plan.q, W, H, plan.fps); return { ...plan, W, H, bitrate, mb: bitrate*plan.seconds/8/1048576 }; };
  const first = at(plan.W, plan.H);
  if(await can(first)) return { plan: first, fit: null };
  for(const long of [2560, 1920, 1280, 960, 640]){
    if(long >= Math.max(plan.W, plan.H)) continue;
    const k = long / Math.max(plan.sw, plan.sh), p2 = at(even(plan.sw*k), even(plan.sh*k));
    if(await can(p2)) return { plan: p2, fit: { from: [plan.W, plan.H], to: [p2.W, p2.H] } };
  }
  throw new Error('noenc');
}
// 저장을 확정한다: 경로(바로 풀기/넘기기) → 장면 목록·fps → 인코더가 받는 크기 → 비트레이트 → 예상 용량. 인코더는 이 결과로만 만든다.
//   io.checkDirect(plan): 바로 풀기가 화면과 같은 그림을 주는지 실제로 확인한다('' 이면 통과, 글이면 실패 이유). 저장 전 안내에서는 넣지 않는다(앞선 확인 결과 info.directBad 를 쓴다).
//   io.can(p): 위 fitPlan 과 같다. 없으면 크기를 낮추지 않는다.
export async function settle(info, span, qKey, sp, env, io = {}){
  let direct = canDirect(info, env), plan = planFor(info, span, qKey, sp, direct), changed = false;
  if(direct && io.checkDirect && env.forced !== 'direct'){
    const bad = await io.checkDirect(plan);
    if(bad){
      // 확인 결과를 영상 정보에 적어 둔다 → 다음부터는 저장 전 안내도 넘기기 기준으로 계산한다(안내와 실제가 어긋나지 않게)
      info.directBad = bad; if(/어긋남/.test(bad)) info.offset = true;
      const p2 = planFor(info, span, qKey, sp, false);
      changed = p2.real !== plan.real || Math.abs(p2.fps - plan.fps) > 0.01; direct = false; plan = p2;
    }
  }
  let fit = null;
  if(io.can){ const f = await fitPlan(plan, io.can); plan = f.plan; fit = f.fit; }
  const why = direct ? '' : (env.forced === 'seek' || env.forced === 'grid') ? '시험용 넘기기' : info.directBad ? info.directBad : !(info.track && info.times) ? '원본 정보를 읽지 못함' : info.hdr ? 'HDR 영상' : !info.canDecode ? '바로 풀 수 없는 영상' : env.handheld ? '폰·태블릿' : '메모리가 작은 기기의 큰 원본';
  return { plan, direct, why, fit, changed, tooBig: plan.mb > SAVE_MAX_MB };
}
