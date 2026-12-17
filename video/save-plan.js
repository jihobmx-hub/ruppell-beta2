// 영상 저장 계획 계산(화면·브라우저 기능을 쓰지 않는 순수 계산). app.js 가 불러 쓰고, tests/unit/save-plan.test.mjs 가 검사한다.
// 화질 단계의 숫자를 바꾸려면 여기 SAVE_Q 만 고친다.
import { directCode } from './save-err.js';
export const SAVE_Q = {   // long: 저장 영상의 긴 변 한도(원본보다 키우지는 않는다), fps: 초당 장면 한도, mbps: 1080x1920·30fps 기준 화질(크기와 fps 에 따라 늘고 준다)
  normal: { name: '일반 화질',  long: 1280, fps: 30, mbps: 5 },
  high:   { name: '고화질',     long: 1920, fps: 60, mbps: 10 },
  max:    { name: '최고 화질',  long: 3840, fps: 60, mbps: 18 },
};
export const SAVE_MAX_MB = 400;   // 저장 파일은 다 만들 때까지 메모리에 들고 있다. 이보다 커질 것 같으면 시작하지 않고 알린다
export const even = x => Math.max(2, Math.round(x) & ~1);   // 인코더는 짝수 크기만 받는다
export const saveBitrate = (q, W, H, fps) => Math.round(Math.min(60e6, Math.max(1e6, q.mbps*1e6 * Math.pow(W*H/2073600, 0.85) * Math.pow(Math.min(60, Math.max(15, fps))/30, 0.7))));

// 길이 len 의 구간을 g 간격 칸으로 나눌 때, 가운데가 구간 안(끝 제외)에 있는 칸 수.
export const gridCount = (len, g) => Math.max(0, Math.ceil(len/g - 0.5 - 1e-6));
// 저장 영상의 한 장면에 그릴 관절·고스트의 시각 = 그 장면이 화면에 보이는 시간의 가운데.
//   f: 계획의 장면 { ts: 화면 시각, d: 길이 }, mt: 넘기기에서 확인된 화면 시각(없으면 f.ts), grid: 고른 간격으로 넘기는가, fps: 원본 fps(모르면 0)
//   시각표가 있으면(grid 아님) f.d 는 그 그림이 실제로 보이는 시간이다 → 그대로 쓴다(간격이 들쭉날쭉한 원본의 100ms 짜리 장면은 50ms 지점).
//   고른 간격이면 f.d 는 넘기는 간격(어림)이라 원본 장면보다 길 수 있다 → 원본 장면 길이(1/fps)를 넘기지 않는다.
//   느리게 저장해 늘어난 출력 길이(od)나 건너뛴 장면 몫은 여기에 쓰지 않는다.
export function poseTime(f, mt, grid, fps){
  const shown = typeof mt === 'number' ? mt : f.ts, d = grid && fps > 0 ? Math.min(f.d, 1/fps) : f.d;
  return shown + d/2;
}
// 저장하면 어떻게 나올지 계산한다(크기·fps·길이·용량·장면 목록). 실제 저장도 이 계산을 그대로 쓴다.
//   src:  { w, h, fps, times, off }  원본의 크기, fps, 장면 시각표 [[파일 시각, 길이], ...] (없으면 null), off: 화면 시각 - 파일 시각(확인된 값만. 모르면 0)
//   span: { a, n, step, b }           분석한 구간의 시작(초), 칸 수, 한 칸 길이(초), 끝(초. 없으면 a + n×step)
//   qKey: 'normal' | 'high' | 'max',  sp: 저장 속도(0.5, 0.25. 1 은 내부 검사용)
// 시간은 세 가지를 따로 다룬다.
//   ① 파일 시각 t  : 원본 파일에 적힌 장면 시각. 바로 풀기(디코더)에서 장면을 찾을 때만 쓴다.
//   ② 화면 시각 ts : 브라우저 영상 요소의 시각 = t + off. 구간 고르기, 넘기기, 관절·고스트 좌표는 모두 이 시각이다(분석이 화면 시각으로 이루어졌기 때문).
//   ③ 저장 시각 ot : 만들어지는 MP4 안의 시각 = (ts - 첫 장면의 ts) ÷ 속도.
// 구간에 드는 장면: 장면의 가운데(ts + 길이/2)가 [a, b) 안에 있는 장면. 가운데가 구간 밖인 장면은 빠진 것이 아니라 구간 밖의 장면이다.
// 원본 장면은 한 번씩만 넣는다. 느리게 저장하면 장면 수는 그대로이고 한 장면이 보이는 시간만 길어진다(같은 장면을 되풀이해 넣어 fps 를 올리지 않는다).
export function planSave(src, span, qKey, sp){
  const q = SAVE_Q[qKey] || SAVE_Q.high, a = span.a, b = typeof span.b === 'number' ? span.b : span.a + span.n*span.step, off = src.times && src.off ? src.off : 0;
  const sw = src.w, sh = src.h, k = Math.min(1, q.long / Math.max(sw, sh));   // 1 을 넘지 않는다 = 원본보다 키우지 않는다
  const W = even(sw*k), H = even(sh*k);
  // 원본 장면 목록(구간 안): [파일 시각, 길이, 화면 시각, 앞 장면과의 간격]
  let fr = null, grid = false;
  if(src.times){
    fr = [];
    for(let i = 0; i < src.times.length; i++){
      const x = src.times[i], ts = x[0] + off, c = ts + x[1]/2;
      // 구간 안인가: 장면이 보이는 시간의 가운데가 구간 안에 있으면 넣는다.
      // 단, 구간이 영상의 맨 처음·맨 끝까지면(span.fromStart·span.toEnd) 그쪽 끝의 장면은 가운데 위치와 상관없이 넣는다.
      //   (실제 Edge 에서 잰 경우: 첫 장면이 0.005초에서 시작하는 120fps 2초 영상은 영상 길이가 2.000초로 읽히는데 마지막 장면의 가운데는 2.0008초 → 예전에는 그 한 장이 빠져 239장)
      if((span.fromStart || c >= a) && (span.toEnd || c < b)) fr.push([x[0], x[1], ts, i ? Math.min(x[1], x[0] - src.times[i-1][0]) : x[1]]);
    }
  }
  // 시각표를 못 쓰면 고른 간격으로 넘긴다(grid). 1초에 넘길 장면 수 = min(원본 fps, 화질 한도 fps ÷ 저장 속도).
  //   120fps 원본, 한도 60fps: 0.5배 → 120장/초(60fps) · 0.25배 → 120장/초(30fps). 느리게 저장할수록 원본 장면을 더 많이 쓴다.
  // 원본 fps 도 모르면 분석 칸(1/30초)으로 본다(이때 fps 는 실제 값이 아니라 어림이다 → fpsKnown=false).
  if(!fr || !fr.length){
    grid = true;
    // 장면 수: 칸의 가운데 a + (j + 0.5)g 가 구간 [a, b) 안에 있는 칸만 센다(4차). 내림(29.97fps 2초 → 59장)도 무조건 올림도 아니다. 가운데가 끝과 정확히 같으면 뺀다.
    const g = src.fps > 0 ? 1/Math.min(src.fps, q.fps/sp) : span.step, m = Math.max(1, gridCount(b - a, g));
    fr = []; for(let j = 0; j < m; j++) fr.push([a + j*g, g, a + j*g, g]);
  }
  // 저장 영상의 시간축을 화질 한도 fps 의 칸으로 나누고, 한 칸에 원본 장면을 하나만 쓴다. 같은 칸에 또 들어온 장면은 버리고 앞 장면을 그만큼 오래 보여 준다.
  //   120fps → 두 장면에 하나, 90fps → 세 장면에 둘(60fps), 65fps → 13장면에 하나를 버림(60fps). 쓰는 장면은 모두 실제 원본 장면이고 시각도 원본 그대로다(섞거나 새로 만들지 않는다).
  //   0.13 칸의 여유: 시각이 1ms 단위로 반올림된 60fps 원본(16·17·17ms)의 장면을 버리지 않게 한다.
  const t0 = fr[0][2], cell = 1/q.fps, list = []; let lastCell = -1;
  for(const [t, d, ts, gapB] of fr){
    const ot = (ts - t0)/sp, od = d/sp, L = list[list.length - 1], c = Math.floor(ot/cell + 0.13);
    if(L && c <= lastCell){ L.od = ot + od - L.ot; continue; }
    lastCell = c; list.push({ t, ts, d, tol: gapB, ot, od, rep: 1 });
  }
  const shots = list.length;
  const seconds = list.length ? list[list.length - 1].ot + list[list.length - 1].od : 0, fps = seconds ? shots/seconds : 30;
  const fpsKnown = src.fps > 0 || !grid;
  const srcFps = src.fps || (fr.length > 1 ? (fr.length - 1)/(fr[fr.length - 1][2] - fr[0][2]) : 30);
  const bitrate = saveBitrate(q, W, H, fps);
  const srcCount = grid && src.fps > 0 ? gridCount(b - a, 1/src.fps) : fr.length;   // 구간 안의 원본 장면 수(고른 간격일 때는 어림)
  return { q, qKey, sp, W, H, list, shots, seconds, fps, srcFps, fpsKnown, bitrate, mb: bitrate*seconds/8/1048576, real: list.length, srcCount, sw, sh, grid, off, seekOff: off, a, b, smaller: W < sw - 1 || list.length < srcCount - 1 };
}

// 원본 장면을 차례대로 바로 풀어 쓰는 방식을 쓸 수 있는 기기·영상인가. (실제 그림이 화면과 같은지는 저장할 때 한 번 더 확인하고, 그 결과를 info.directBad 에 적어 둔다)
//   env: { handheld: 손가락 화면인가, roomy: 메모리가 8GB 이상인가, forced: 시험용 'seek' | 'grid' | 'direct' | null }
export function canDirect(info, env){
  if(!(info && info.track && info.canDecode && !info.hdr && info.times)) return false;
  if(env.forced === 'seek' || env.forced === 'grid') return false;
  if(env.forced === 'direct' && env.test) return true;   // 시험 환경(env.test: 이 컴퓨터 안에서 연 시험 주소)에서만 강제한다. 일반 접속에서는 ?save=direct 가 폰의 큰 원본 제한과 사전 확인을 건너뛰지 못한다(5차)
  if(info.directBad) return false;
  // 마지막 수단(4차): 넘기기로는 장면을 확인할 수 없다는 것이 드러난 뒤에만(env.lastResort). 폰·작은 메모리 기기에서도 원본이 크지 않으면(약 1080p 까지) 바로 풀기를 쓴다.
  //   바로 풀기는 장면을 파일 시각으로 직접 찾으므로 확인 없이 넣는 장면이 없다. 큰 원본(4K)은 메모리 걱정 때문에 여전히 쓰지 않는다.
  if(env.lastResort && info.w*info.h <= 2.6e6) return true;
  return !(env.handheld || (info.w*info.h > 2.6e6 && !env.roomy));
}
// 저장 전 안내와 실제 저장이 같이 쓰는 계산.
// 시각표를 쓰려면 "화면 시각 = 파일 시각 + 차이"를 알아야 한다:
//   trust(첫 장면이 0초)이면 차이 0. offsetSec 은 실제로 재서 알아낸 차이(app.js 의 calibrate). 확인된 차이만 쓴다(첫 시각을 무조건 빼지 않는다).
//   바로 풀기: 시각표를 그대로 쓴다. 차이를 모르면 0 으로 두고, 그림이 화면과 같은 시각인지는 저장할 때 directOk 가 확인한다.
//   넘기기: 차이를 알 때만 시각표를 쓰고, 모르면 고른 간격으로 넘긴다.
export function timeOff(info){ return info.trust ? 0 : typeof info.offsetSec === 'number' ? info.offsetSec : 0; }
export function planFor(info, span, qKey, sp, direct){
  const known = !info.offset && (info.trust || typeof info.offsetSec === 'number');
  const useTimes = !!info.times && (direct || known);
  return planSave(useTimes ? { ...info, off: timeOff(info) } : { ...info, times: null, off: 0 }, span, qKey, sp);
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
//   io.checkDirect(plan): 바로 풀기가 화면과 같은 그림을 주는지 실제로 확인한다('' 이면 통과, 아니면 save-err.js 의 코드 d_…). 코드가 아닌 것(오류 문장 등)이 와도 d_error 로 바꿔 담는다. 저장 전 안내에서는 넣지 않는다(앞선 확인 결과 info.directBad 를 쓴다).
//   io.can(p): 위 fitPlan 과 같다. 없으면 크기를 낮추지 않는다.
// 한 번의 저장에서 써 본 방식을 적어 둔다. 이미 버린 방식을 같은 조건으로 되풀이하지 않고, 모두 max 번(기본 3)까지만 해 본다(5차: 예전에는 네 번째 시도가 가능했고, 실패한 고른 간격을 다시 하기도 했다).
//   route: 'direct'(바로 풀기) | 'table'(넘기기·시각표) | 'grid'(넘기기·고른 간격).  enter(route) 가 false 면 더 해 보지 않는다.
export function routeGuard(max = 3){
  const seen = [];
  return { seen, enter(route){ if(seen.includes(route) || seen.length >= max) return false; seen.push(route); return true; } };
}
export const routeOf = (direct, plan) => direct ? 'direct' : plan.grid ? 'grid' : 'table';
export async function settle(info, span, qKey, sp, env, io = {}){
  let direct = canDirect(info, env), plan = planFor(info, span, qKey, sp, direct), changed = false;
  if(direct && io.checkDirect && !(env.test && env.forced === 'direct')){
    const bad = await io.checkDirect(plan);
    if(bad){
      // 확인 결과를 영상 정보에 적어 둔다 → 다음부터는 저장 전 안내도 넘기기 기준으로 계산한다(안내와 실제가 어긋나지 않게)
      info.directBad = directCode(bad); if(info.directBad === 'd_offset') info.offset = true;   // 이유는 코드로만 판단한다(문장에 어떤 낱말이 있는지로 가리지 않는다)
      const p2 = planFor(info, span, qKey, sp, false);
      changed = p2.real !== plan.real || Math.abs(p2.fps - plan.fps) > 0.01; direct = false; plan = p2;
    }
  }
  let fit = null;
  if(io.can){ const f = await fitPlan(plan, io.can); plan = f.plan; fit = f.fit; }
  // why: 이 방식이 된 이유의 코드(글은 save-err.js 의 whyText 가 만든다)
  const usual = { ...env, lastResort: false };
  const why = direct ? (canDirect({ ...info, directBad: '' }, usual) ? '' : 'last') : (env.forced === 'seek' || env.forced === 'grid') ? 'forced' : info.directBad ? directCode(info.directBad) : !(info.track && info.times) ? 'no_table' : info.hdr ? 'hdr' : !info.canDecode ? 'no_decode' : env.handheld ? 'handheld' : 'small_mem';
  return { plan, direct, why, fit, changed, tooBig: plan.mb > SAVE_MAX_MB };
}
