// 미리 분석한 결과를 다듬는 계산(화면·브라우저 기능을 쓰지 않는 순수 계산). app.js 의 prepass 가 불러 쓰고, tests/unit/track-math.test.mjs 가 검사한다.
//   T: 장면마다의 결과 배열. 못 찾은 장면은 null, 찾은 장면은 { lm: 관절 33개 [{x,y,v}], gv: 머리 방향, pair: 사람+자전거로 잡혔는가, riders: 그 장면에서 본 '자전거 탄 사람' 수 }
export const CORE = [11,12,13,14,15,16,23,24,25,26,27,28], KEY = [11,12,23,24,25,26];
export const coreBox = lm => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for(const i of CORE){ const p = lm[i]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } return { x:(x0+x1)/2, y:(y0+y1)/2, ext: Math.max(x1-x0, y1-y0) }; };
// 두 결과가 같은 자세인지. rel=true 면 위치 이동은 빼고 모양만 비교한다(앞 장면과 비교할 때).
export function agree(a, b, tol, rel){
  let ox = 0, oy = 0;
  if(rel){ for(const i of KEY){ ox += (b[i].x - a[i].x); oy += (b[i].y - a[i].y); } ox /= KEY.length; oy /= KEY.length; }
  let s = 0; for(const i of KEY) s += Math.hypot(a[i].x + ox - b[i].x, a[i].y + oy - b[i].y);
  return s / KEY.length < tol;
}
export const lerpLm = (a, b, k) => a.map((p, i) => ({ x: p.x + (b[i].x - p.x)*k, y: p.y + (b[i].y - p.y)*k, v: Math.min(p.v, b[i].v) }));


// ---- 같은 사람인가 ----
// 장면 ia 와 ib(ia < ib)에서 잡힌 사람이 같은 사람인지를 크기·자리·속도·시간 간격으로 본다. 확실하지 않으면 false(잇지 않고, 선을 그리지 않는 쪽).
//   크기: 놓친 시간이 짧을수록 비슷해야 한다(바로 다음 장면 1.4배까지, 길어도 2.2배까지).
//   자리: 놓친 동안 갈 수 있는 거리 안이어야 하고(한 장면에 몸 크기의 0.4배 + 여유 1.5배), 그 안에서도
//         "가만히 있었다 / 앞에서 오던 속도 그대로 왔다 / 뒤에서 가는 속도 그대로 거슬러 가면 만난다" 중 하나로 설명돼야 한다(여유: 몸 크기의 0.5배 + 장면당 0.25배).
export const boxOf = c => { const b = coreBox(c.lm); return { x: b.x, y: b.y, R: b.ext/0.8 }; };
// 바로 이웃한 두 장면(1/30초): 몸 크기의 1.2배 안에서 움직였고 크기가 1.6배 넘게 달라지지 않았으면 이어진 것으로 본다.
//   (자리만 보던 예전 기준에 크기를 더했다: 가까이 겹쳐 지나가는 큰 사람·작은 사람을 한 사람으로 잇지 않는다)
export const adj = (p, q) => Math.hypot(q.x - p.x, q.y - p.y) <= 1.2*q.R && Math.max(p.R, q.R) <= 1.6*Math.min(p.R, q.R);
// 장면 i 근처의 한 장면당 이동량(시간이 흐르는 방향). dir=-1: i 까지 오던 속도, dir=+1: i 에서 나가는 속도. 실제로 찾은 장면(메운 장면 제외) 최대 3개로 잰다.
function velAt(T, i, dir){
  let j = i, n = 0;
  while(n < 3 && T[j + dir] && !T[j + dir].fill && adj(boxOf(T[j]), boxOf(T[j + dir]))){ j += dir; n++; }
  if(!n) return { x: 0, y: 0 };
  const p = boxOf(T[i]), q = boxOf(T[j]);
  return { x: (p.x - q.x)/n*(-dir), y: (p.y - q.y)/n*(-dir) };
}
// 같은 사람인가(상자 둘로 판정). 미리 분석(sameRider)과 재생 중 분석(app.js 의 resultAt)이 이 함수 하나를 같이 쓴다.
//   A, B: { x, y, R }  gap: 두 장면 사이의 칸 수(1/30초 단위)  va: A 까지 오던 한 칸당 속도, vb: B 에서 나가는 한 칸당 속도(모르면 0)
export function sameBox(A, B, gap, va = { x: 0, y: 0 }, vb = { x: 0, y: 0 }){
  if(!(gap >= 1)) return false;
  if(gap < 1.5) return adj(A, B);                               // 바로 이웃한 장면: 이 판정 하나로 끝낸다(4차. 여기서 벗어난 것을 아래 속도 추정이 다시 이어 주지 않는다 → 구간 나누기와 추적 번호가 늘 같다)
  const r0 = Math.min(A.R, B.R), r1 = Math.max(A.R, B.R);
  if(r1 > r0*Math.min(2.2, 1.35 + 0.05*gap)) return false;
  const d = Math.hypot(B.x - A.x, B.y - A.y); if(d > (1.5 + 0.4*gap)*r0) return false;
  const e1 = Math.hypot(B.x - (A.x + va.x*gap), B.y - (A.y + va.y*gap)), e2 = Math.hypot(A.x - (B.x - vb.x*gap), A.y - (B.y - vb.y*gap));
  return Math.min(d, e1, e2) < (0.5 + 0.25*gap)*r0;
}
export function sameRider(T, ia, ib){
  if(ib - ia < 1) return false;
  return sameBox(boxOf(T[ia]), boxOf(T[ib]), ib - ia, velAt(T, ia, -1), velAt(T, ib, +1));
}
// 고친 자세(고스트 교정)를 다른 추적 대상에 옮겨 쓰지 않는다: 장면 i 에 쓸 수 있는 것은 i 와 같은 추적 번호의 장면에서 고친 것뿐이다.
//   ks: 고친 장면 번호들, tid: 추적 번호 배열(없으면 가리지 않는다)
export const keysOnTrack = (ks, tid, i) => !tid ? ks : tid[i] < 0 ? [] : ks.filter(k => tid[k] === tid[i]);
// 그 장면에서 찾은 상자들(사람·자전거)로 '자전거 탄 사람'이 몇 명 보이는지 센다. 화면을 조각내 찾기 때문에 같은 사람이 여러 번 잡힌다 → 가운데가 가까운 상자는 하나로 친다.
export function countRiders(boxes){
  const cen = b => ({ x: b.x + b.w/2, y: b.y + b.h/2 });
  const uniq = name => { const out = []; for(const b of boxes.filter(x => x.name === name).sort((p, q) => q.score - p.score)){ const c = cen(b); if(!out.some(o => { const k = cen(o); return Math.hypot(c.x - k.x, c.y - k.y) < 0.5*Math.max(b.w, b.h, o.w, o.h); })) out.push(b); } return out; };
  const people = uniq('person'), bikes = uniq('bicycle'), used = new Set(); let n = 0;
  for(const p of people){
    const pc = cen(p); let best = -1, bd = 1e9;
    bikes.forEach((b, i) => { if(used.has(i)) return; const bc = cen(b), d = Math.hypot(pc.x - bc.x, pc.y - bc.y); if(d <= Math.max(p.w, p.h, b.w, b.h)*1.3 && d < bd){ bd = d; best = i; } });
    if(best >= 0){ used.add(best); n++; }
  }
  return n;
}

// 이어진 구간으로 나눈다: 자리나 크기가 확 바뀌면 다른 사람으로 보고 끊는다(adj). trackIds 와 같은 기준이다.
export function buildSegs(T){
  const n = T.length, segs = []; let cur = null, pb = null;
  for(let i = 0; i < n; i++){
    const c = T[i]; if(!c){ cur = null; pb = null; continue; }
    const b = boxOf(c);
    if(cur && !adj(pb, b)) cur = null;
    if(!cur){ cur = { a: i, sx: b.x, sy: b.y, pairs: 0, keep: false }; segs.push(cur); }
    cur.b = i; cur.ex = b.x; cur.ey = b.y; cur.R = b.R; if(c.pair) cur.pairs++; pb = b;
  }
  return segs;
}
// 어느 구간을 남길지 정한다(keep). iS: 쓰는 사람이 라이더를 고른 장면 번호(안 골랐으면 -1). 돌려주는 값: 고른 사람이 들어 있는 구간(없으면 null)
//   라이더를 골랐을 때: 고른 구간 + 그 구간과 이어지는 구간(sameRider)만 남긴다. 이어지지 않는 구간은 남기지 않는다(선을 그리지 않는다).
//     (3차까지는 "한 명만 본 장면(riders === 1)이 양쪽에 있으면 남김"이었다. 4차에서 없앴다: 그것은 같은 선수라는 근거가 아니다.)
//   고르지 않았을 때: 자전거와 두 번 이상 같이 잡힌 구간 + 그와 이어지는 구간.
// pick: 직접 고를 때 누른 자리 { x, y }(T 의 좌표와 같은 단위). 없으면 자리 근거 없이 판단한다.
// 직접 골랐을 때(iS >= 0)의 기준 구간(root):
//   ① 고른 장면이 들어 있는 구간. 단, 누른 자리(pick)를 알면 그 장면의 자세가 누른 자리에 있어야 한다.
//   ② 고른 장면에서는 자세를 못 잡았을 때: 가까운 장면(앞뒤 10칸 안)에서 "누른 자리에 있던" 구간이 하나뿐이면 그 구간(5차). 둘이면 그 둘이 같은 사람으로 이어질 때만(6차에 규칙을 글로 밝힘. 5차 보고서는 "둘 이상이면 안 쓴다"고 잘못 적었다). 누른 자리라는 독립된 근거가 있을 때만이다.
//      앞뒤에 후보가 있다는 것만으로는 고르지 않는다(먼저 나온 쪽·가까운 쪽을 임의로 정하지 않는다).
//   ③ 그래도 없으면 아무 구간도 남기지 않는다. 자동 규칙으로 돌아가지 않는다(5차: 고른 사람을 못 찾았는데 다른 사람에게 선을 넘기지 않으려고). 다시 고르게 안내하는 것은 app.js.
export function chooseSegs(segs, iS, T, pick){
  let root = null;
  if(iS >= 0){
    // 누른 자리에 있는가: 몸통 상자의 가운데에서 1.5R 안(R 은 몸 크기. 머리·자전거를 눌러도 들어오고, 화면 반대쪽 사람은 들어오지 않는다)
    const at = i => { const b = boxOf(T[i]); return Math.hypot(b.x - pick.x, b.y - pick.y) <= 1.5*b.R; };
    root = segs.find(g => g.a <= iS && iS <= g.b) || null;
    // 고른 장면에 자세가 잡혔더라도 그것이 "누른 자리의 사람"이 아니면 기준으로 삼지 않는다(사람 찾기가 누른 자리에서 아무도 못 찾았을 때, 자세 추정이 화면의 다른 사람을 잡아 오는 일이 있다. 5차 실제 영상 검사에서 드러남)
    if(root && pick && !at(iS)) root = null;
    else if(!root && pick){
      const c = segs.filter(g => g.a <= iS + 10 && iS - 10 <= g.b).filter(g => at(g.b < iS ? g.b : g.a));
      // 후보가 하나면 그 구간. 둘이면 "둘이 같은 사람으로 이어질 때만"(sameRider: 끊긴 사이가 짧고 자리·크기가 이어진다) 쓴다 → 같은 사람이 잠깐 끊긴 것으로 본다.
      //   앞뒤에 하나씩(고른 장면이 그 사이의 빈칸): 앞 구간을 기준으로 삼고 뒤 구간은 아래 "이어지는 구간" 규칙이 붙인다.
      //   둘 다 앞에(또는 둘 다 뒤에) 있을 때: 고른 장면에 가까운 쪽을 기준으로 삼는다.
      //   둘이 이어지지 않으면(누른 자리를 서로 다른 두 사람이 지나갔다) 어느 쪽인지 모른다 → 고르지 않는다. 셋 이상도 고르지 않는다.
      if(c.length === 1) root = c[0];
      else if(c.length === 2 && sameRider(T, c[0].b, c[1].a)) root = c[1].b < iS ? c[1] : c[0];
    }
    if(!root){ segs.forEach(g => g.keep = false); return null; }
  }
  if(root || segs.some(g => g.pairs >= 3)){
    // 직접 골랐을 때(4차): 고른 구간에서 시작해 "이어지는 구간"만 남긴다. 떨어진 구간은 앞뒤에 한 명씩만 보였더라도 같은 선수라는 근거가 아니다
    //   (앞 선수가 나가고 다른 선수가 들어와도 장면마다 한 명씩이다) → 남기지 않는다. 그 구간의 선수는 다시 고르거나, 혼자 찍힌 영상이면 고르지 않고 자동으로 둔다.
    segs.forEach(g => g.keep = root ? g === root : g.pairs >= 2);   // 자동: 한 번은 우연히 겹칠 수 있어 자전거와 두 번 이상 같이 잡힌 구간만 라이더로 본다
    for(let again2 = true; again2; ){
      again2 = false;
      for(const g of segs) if(!g.keep) for(const k of segs) if(k.keep){
        const after = g.a > k.b, gap = after ? g.a - k.b : k.a - g.b; if(gap < 1 || gap > 20) continue;
        if(after ? sameRider(T, k.b, g.a) : sameRider(T, g.b, k.a)){ g.keep = true; again2 = true; break; }
      }
    }
  }else segs.forEach(g => g.keep = true);
  return root;
}
// 사람 찾기 결과(boxes: { name: 'person'|'bicycle', score, x, y, w, h })에서 라이더를 고른다. app.js 의 pickRider 가 쓴다(화면을 만지지 않는 순수 계산).
//   hint: 직접 고를 때 누른 자리 { x, y }. 있으면 "그 자리에 있는" 사람(또는 자전거)만 고른다.
//         그 자리에 아무도 없으면 아무도 고르지 않는다({ person: null, bike: null, lost: true }). 멀리 있는 다른 사람으로 돌리지 않는다(5차).
//   hint 가 없으면(자동) 사람+자전거가 가장 그럴듯한 쌍 → 자전거만 → 사람만 순서로 고른다(예전과 같다).
const cenB = b => ({ x: b.x + b.w/2, y: b.y + b.h/2 });
export function pickFrom(boxes, hint){
  const people = boxes.filter(b => b.name === 'person'), bikes = boxes.filter(b => b.name === 'bicycle');
  const bikeOf = p => { let bb = null, bd = 1e9; for(const b of bikes){ const pc = cenB(p), bc = cenB(b), d = Math.hypot(pc.x-bc.x, pc.y-bc.y), m = Math.max(p.w, p.h, b.w, b.h); if(d <= m*1.3 && d < bd){ bd = d; bb = b; } } return bb; };
  if(hint){
    const nearOf = list => list.map(p => ({ p, d: Math.hypot(cenB(p).x - hint.x, cenB(p).y - hint.y) / Math.max(p.w, p.h) })).sort((a, b) => a.d - b.d)[0];
    const near = nearOf(people);
    if(near && near.d < 0.8) return { person: near.p, bike: bikeOf(near.p) };
    // 사람 대신 자전거를 눌렀을 수 있다: 누른 자리에 자전거가 있으면 그 자전거와 그 자전거에 탄 사람
    const nb = nearOf(bikes);
    if(nb && nb.d < 0.8){
      let pp = null, pd = 1e9; for(const p of people){ const pc = cenB(p), bc = cenB(nb.p), d = Math.hypot(pc.x-bc.x, pc.y-bc.y), m = Math.max(p.w, p.h, nb.p.w, nb.p.h); if(d <= m*1.3 && d < pd){ pd = d; pp = p; } }
      return { person: pp, bike: nb.p };
    }
    return { person: null, bike: null, lost: true };
  }
  let best = null;
  for(const p of people) for(const b of bikes){
    const pc = cenB(p), bc = cenB(b), d = Math.hypot(pc.x-bc.x, pc.y-bc.y), m = Math.max(p.w, p.h, b.w, b.h);
    if(d > m * 1.3) continue;
    const sc = p.score + b.score + Math.sqrt(p.w*p.h) / 400 - d / m * 0.3;
    if(!best || sc > best.s) best = { s: sc, person: p, bike: b };
  }
  if(best) return best;
  const bike = bikes.slice().sort((a,b) => b.score - a.score)[0] || null;
  if(bike) return { person: null, bike };
  const person = people.filter(p => p.score > 0.4).sort((a,b) => b.w*b.h - a.w*a.h)[0] || null;
  return { person, bike: null };
}
export function fillGaps(T){
  const n = T.length;
  for(let i = 1; i < n; i++){
    if(T[i] || !T[i-1]) continue;
    let e = i; while(e < n && !T[e]) e++;
    const len = e - i; if(e >= n || len > 8){ i = e; continue; }
    const a = T[i-1], b = T[e], R = coreBox(a.lm).ext/0.8;
    if(sameRider(T, i - 1, e) && (len <= 3 || agree(a.lm, b.lm, R*0.35, true))) for(let k = i; k < e; k++) T[k] = { lm: lerpLm(a.lm, b.lm, (k - i + 1)/(len + 1)), gv: null, fill: true };
    i = e;
  }
  return T;
}
// 시각 t 의 자세를 미리 분석한 칸에서 꺼낼 때: 몇 번째 칸(i)과 다음 칸 사이의 어디(k: 0~1)인가.
//   칸 i 는 a + (i + 0.5)×step 시각의 장면으로 분석한다. 다만 마지막 칸은 정한 구간(과 영상)의 끝을 넘지 않게 lastT 에서 분석한다(4차) → 마지막 두 칸 사이는 그 실제 간격으로 나눈다.
export function cellAt(t, a, n, step, lastT){
  const x = (t - a)/step - 0.5, i = Math.max(0, Math.min(n - 1, Math.floor(x)));
  let k = Math.max(0, Math.min(1, x - i));
  if(i === n - 2 && typeof lastT === 'number'){ const c = a + (i + 0.5)*step, w = lastT - c; k = w > 1e-6 ? Math.max(0, Math.min(1, (t - c)/w)) : (t >= lastT ? 1 : 0); }
  return { i, k };
}
// 미리 분석에서 칸 i 를 실제로 볼 시각: 칸의 가운데. 정한 구간의 끝(bEnd)과 영상의 끝(dur)을 넘지 않는다.
export const cellTime = (i, a, step, bEnd, dur) => Math.max(a, Math.min(a + (i + 0.5)*step, bEnd - 0.0005, (isFinite(dur) ? dur : bEnd) - 0.001));
// 장면마다 '몇 번째 추적 대상'인지 번호를 붙인다. 못 찾은 장면은 -1. 번호가 다른 장면끼리는 섞거나 잇지 않는다.
// 바로 앞 장면과 같은 사람(sameRider: 자리·크기·속도)일 때만 같은 번호, 아니면 새 번호. 구간 나누기(buildSegs)와 같은 기준을 쓴다.
export function trackIds(T){
  const tid = new Array(T.length).fill(-1); let id = -1;
  for(let i = 0; i < T.length; i++){
    if(!T[i]) continue;
    if(!(T[i-1] && sameRider(T, i - 1, i))) id++;
    tid[i] = id;
  }
  return tid;
}
// 이웃한 두 장면(i, i+1)을 이어서 그려도 되는가: 둘 다 찾았고 같은 추적 대상일 때만.
export const joined = (tid, i) => !tid || (tid[i] >= 0 && tid[i] === tid[i + 1]);
// 떨림 줄이기(앞뒤 장면과 섞기)와 머리 방향 정하기(앞이나 뒤 장면과 방향이 이어질 때만). 추적 대상이 다른 장면과는 섞지 않는다.
export function smoothOut(T, tid){
  return T.map((c, i) => {
    if(!c) return null;
    const a = tid[i-1] === tid[i] ? T[i-1] : null, b = tid[i+1] === tid[i] ? T[i+1] : null;
    const lm = (a && b) ? c.lm.map((p, k) => ({ x: p.x*0.5 + (a.lm[k].x + b.lm[k].x)*0.25, y: p.y*0.5 + (a.lm[k].y + b.lm[k].y)*0.25, v: p.v })) : c.lm;
    const near = q => q && q.gv && c.gv && q.gv.x*c.gv.x + q.gv.y*c.gv.y > 0.8;
    return { lm, gaze: (near(a) || near(b)) ? c.gv : null };
  });
}
