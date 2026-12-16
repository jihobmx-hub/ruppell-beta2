// 비교용: 2차 교차 검토(2026-12-15)에서 고치기 전의 추적 다듬기 계산. 사이트에는 쓰이지 않는다(tests/tools/trackcmp.mjs 가 새 계산과 견줄 때만 쓴다).
import { coreBox, agree, lerpLm } from '/video/track-math.js';
export { buildSegs } from '/video/track-math.js';
export function chooseSegs(segs, iS, T){
  const root = iS >= 0 ? (segs.find(g => g.a <= iS && iS <= g.b) || segs.find(g => g.a <= iS + 10 && iS - 10 <= g.b)) : null;
  if(root || segs.some(g => g.pairs >= 3)){
    segs.forEach(g => g.keep = g === root || g.pairs >= 2);
    for(let again2 = true; again2; ){
      again2 = false;
      for(const g of segs) if(!g.keep) for(const k of segs) if(k.keep){
        const after = g.a > k.b, gap = after ? g.a - k.b : k.a - g.b; if(gap < 0 || gap > 20) continue;
        const d = after ? Math.hypot(g.sx - k.ex, g.sy - k.ey) : Math.hypot(g.ex - k.sx, g.ey - k.sy);
        const r0 = Math.min(g.R, k.R), r1 = Math.max(g.R, k.R);
        if(r1 < r0*2.2 && d < (1.5 + 0.4*gap)*r0){ g.keep = true; again2 = true; break; }
      }
    }
  }else segs.forEach(g => g.keep = true);
  return root;
}
export function fillGaps(T){
  const n = T.length;
  for(let i = 1; i < n; i++){
    if(T[i] || !T[i-1]) continue;
    let e = i; while(e < n && !T[e]) e++;
    const len = e - i; if(e >= n || len > 8){ i = e; continue; }
    const a = T[i-1], b = T[e], R = coreBox(a.lm).ext/0.8;
    if(len <= 3 || agree(a.lm, b.lm, R*0.35, true)) for(let k = i; k < e; k++) T[k] = { lm: lerpLm(a.lm, b.lm, (k - i + 1)/(len + 1)), gv: null, fill: true };
    i = e;
  }
  return T;
}
export function trackIds(T){ return T.map(c => c ? 0 : -1); }
