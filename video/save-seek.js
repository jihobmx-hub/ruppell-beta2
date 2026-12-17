// 넘기기 저장(영상 요소로 한 장면씩 넘겨 가며 저장)의 장면 확인 로직. 화면을 직접 만지지 않는다(영상 요소와 시계는 밖에서 받는다).
// app.js 가 불러 쓰고, tests/unit/save-seek.test.mjs 가 가짜 영상 요소로 검사한다.

// 영상 요소에 올라오는 장면의 시각(mediaTime)을 계속 적어 둔다. __n: 지금까지 온 알림 수(알림 기능이 없으면 undefined). 요소를 닫으면(__off) 뒤늦게 오는 알림은 버린다.
export function watchFrames(v){
  if(!v.requestVideoFrameCallback) return;
  v.__mt = null; v.__n = 0;
  const f = (now, m) => { if(v.__off) return; v.__mt = m.mediaTime; v.__n++; if(v.__wake){ const w = v.__wake; v.__wake = null; w(); } v.requestVideoFrameCallback(f); };
  v.requestVideoFrameCallback(f);
}
export const closeV = v => { if(!v) return; v.__off = true; if(v.__wake){ v.__wake(); v.__wake = null; } v.removeAttribute('src'); v.load(); };

// 장면을 넘기고, 원하는 장면이 실제로 올라올 때까지 기다린다. 넘기기가 끝났다는 신호(seeked)만 믿으면 앞 장면이 그대로 찍히는 일이 있다.
//   ok(mt, fresh): 올라온 장면의 시각이 원하는 장면이 맞는가(fresh: 넘긴 뒤 새 알림이 왔는가). 주면 맞는 장면이 올라올 때까지(wait ms, 기본 400) 기다린다. 안 주면 새 알림 하나를 기다린다(기본 120).
//   io: { waitSeek(v, t), sleep(ms), now() }
// 돌려주는 값: { mt: 올라온 장면의 시각(모르면 null), ok: 맞았는가(확인 안 했으면 null), n0·n1: 넘기기 전·후의 알림 번호, waited: 기다린 ms }
//   n1 === n0 이면 넘긴 뒤 새 알림이 하나도 오지 않은 것이다(늦게 온 앞 요청의 알림과, 이번 요청의 알림을 가릴 수 있다).
export async function seekShown(v, t, ok, wait, io){
  if(v.__n === undefined){ await io.waitSeek(v, t); await io.sleep(30); return { mt: null, ok: null, n0: null, n1: null, waited: 30 }; }
  const n0 = v.__n, t0 = io.now();
  await io.waitSeek(v, t);
  // ok 의 둘째 값: 이번에 넘긴 뒤 새 알림이 왔는가(앞 장면의 시각이 그대로 남아 있는 것과 가린다)
  const good = () => v.__mt !== null && ok(v.__mt, v.__n > n0), end = io.now() + (wait || (ok ? 400 : 120));
  while(!v.__off && !(ok ? good() : v.__n > n0)){
    const left = end - io.now(); if(left <= 0) break;
    await Promise.race([new Promise(r => { v.__wake = r; }), io.sleep(left)]);
  }
  v.__wake = null;
  return { mt: v.__mt, ok: ok ? good() : null, n0, n1: v.__n, waited: Math.round(io.now() - t0) };
}

export class VerifyError extends Error {
  // reason: 'no_api'(장면 알림 기능 없음) | 'no_callback'(알림이 오지 않음) | 'mismatch'(다른 장면이 올라옴) | 'stall'(장면 시각이 비정상적으로 멈춤). message 는 정해 둔 문장만 쓴다(브라우저의 오류 원문을 넣지 않는다).
  constructor(message, detail, reason){ super(message); this.code = 'verify'; this.detail = detail; this.reason = reason || 'mismatch'; }
}

// 장면 목록 L 을 차례로 넘기며 저장한다.
//   plan: { grid, seconds }   L 의 장면: { ts: 화면 시각, d: 길이, tol: 앞 장면과의 간격, ot: 저장 시각 }
//   o: { v: 영상 요소, sd: 원본 한 장면의 길이(모르면 0),
//        seek(T, ok, wait) → seekShown 의 결과, draw(f, mt): 지금 올라온 장면과 선을 저장용 캔버스에 그린다, add(ot, od): 캔버스를 파일에 넣는다,
//        check(): 취소·영상 교체를 확인(그만둘 때는 던진다), progress(k) }
// 장면 확인(verify). 확인하지 못한 장면은 넣지 않는다. 확인 없이 끝까지 가는 길은 없다(4차. 예전의 'none' 은 없앴다).
//   'on'   : 올라온 장면의 시각이 원하는 장면과 맞아야만 넣는다. 세 번(0.4초·1초·2초) 넘겨도 아니면 그만둔다(VerifyError).
//   'weak' : 알림은 오지만 원본 fps 를 몰라 "어느 장면이어야 하는지"를 정확히 모른다. 시각이 거꾸로 가거나 0.25초 넘게 벗어나면 그만둔다.
//            같은 시각이 "지금까지 본 장면 간격"보다 훨씬 오래 되풀이되면(장면 시각이 멈춤) 다시 넘겨 확인하고, 그래도 같으면 그만둔다(근거 부족).
//            맨 처음 구간은 장면 간격을 모르는 채로 지나가므로 길이만 적어 두고, 간격을 알게 된 뒤 같은 기준으로 다시 본다(5차).
//            실제로 fps 가 낮은 영상(15fps 를 1/30초 칸으로 읽음)은 장면 간격 자체가 길어서 걸리지 않는다 → 겹친 장면만 빼고 길이는 지킨다.
//   장면 알림 기능이 없거나(no_api), 서로 다른 장면으로 세 번 넘겨도 알림이 한 번도 안 오면(no_callback) 이 방식으로는 확인할 수 없다 → 한 장도 넣지 않고 VerifyError.
//   다른 방식(바로 풀기)으로 다시 해 볼지는 부르는 쪽(app.js)이 정한다.
// 캔버스를 파일에 넣는 일은 "다음 장면이 확인된 뒤"에 한다 → 한 장면이 보이는 시간 = 다음에 넣는 장면까지. 같은 장면이 또 올라와 건너뛰어도(겹침) 전체 길이는 줄지 않는다.
export async function seekSave(L, plan, o){
  const v = o.v, sd = o.sd || 0, grid = !!plan.grid, can = v.__n !== undefined;
  const st = { k: 0, dups: 0, verified: 0, retries: 0, waited: 0, maxWait: 0, verify: !can ? 'none' : grid && !sd ? 'weak' : 'on', why: '', reason: '', fails: [], log: [] };
  const stop = (reason, text) => { st.reason = reason; st.why = text; if(reason === 'no_api' || reason === 'no_callback') st.verify = 'none'; throw new VerifyError(text, st, reason); };
  if(!can) stop('no_api', '이 브라우저에는 장면 알림 기능이 없어 장면을 확인할 수 없습니다.');
  // 알림이 실제로 오는 브라우저인지 먼저 본다: 서로 다른 두 장면으로 넘겨 보고, 새 알림이 한 번도 안 오면 확인할 수 없는 브라우저다.
  if(can && L.length > 1){
    let came = false;
    for(const f of [L[Math.min(L.length - 1, 3)], L[0], L[Math.min(L.length - 1, 3)]]){ o.check(); const r = await o.seek(f.ts + f.d/2, null, 400); if(r.n1 > r.n0){ came = true; break; } }
    if(!came) stop('no_callback', '장면 알림이 오지 않아 장면을 확인할 수 없습니다.');
  }
  let pending = null, lastMt = null, ph = null, minGap = 0, firstHold = 0, firstMt = null;   // firstHold: 맨 처음 올라온 장면 시각이 되풀이된 길이(초). 그때는 장면 간격을 몰라 판단하지 못하므로 적어 두었다가 간격을 알게 되면 다시 본다(5차)   // minGap: 지금까지 본, 서로 다른 장면 사이의 가장 짧은 간격('weak' 에서 멈춤을 가리는 기준)
  // 같은 시각이 너무 오래 되풀이되는가: 앞에서 본 장면 간격의 2.5배, 그리고 (간격 + 두 칸)보다 길게. 한두 장면 빠진 영상은 걸리지 않는다. 간격을 아직 모르면(첫 장면) 판단하지 않는다.
  const stalled = (mt, T, step) => minGap > 0 && mt === lastMt && T - mt > Math.max(2.5*minGap, minGap + 2*step) + 0.0005;
  const flush = async until => { if(!pending) return; await o.add(pending.ot, until - pending.ot); st.k++; if(o.progress) o.progress(st.k); };
  for(let i = 0; i < L.length; i++){
    const f = L[i]; o.check();
    const T = f.ts + f.d/2 + (ph || 0), mode = st.verify;
    const ok = mode === 'on' ? (grid ? (mt => mt <= T + 0.001 && mt > T - sd - 0.001) : (mt => Math.abs(mt - f.ts) <= Math.max(0.0006, Math.min(f.d, f.tol || f.d)*0.45)))
      // 느슨한 확인(5차에 조임): 원하는 시각에서 반 칸 안쪽의 장면이면 바로 받는다(처음에는 한 칸까지 봐줬는데, 컴퓨터가 바쁠 때 바로 앞 장면이 그대로 받아들여져 90장 중 1장이 빠졌다). 그보다 오래된 장면(실제로 fps 가 낮은 영상일 수 있다)은 "이번에 넘긴 뒤 새 알림이 왔을 때"만 받는다.
      //   예전에는 넘기자마자 남아 있던 앞 장면의 시각도 받아서, 실제 브라우저에서 30fps 영상 90장 가운데 62장만 들어간 채 성공했다(5차 실제 영상 검사에서 드러남).
      //   세 번째로 넘겼을 때(앞에서 1.4초를 기다린 뒤)는 새 알림이 없어도 받는다: 같은 장면으로 넘기면 알림을 주지 않는 브라우저가 있을 수 있다.
      : ((mt, fresh) => mt <= T + 0.001 && mt > T - 0.25 && (lastMt === null || mt >= lastMt - 0.0005) && !stalled(mt, T, f.d) && (mt > T - f.d/2 || fresh || tries === 3));
    let r = null, tries = 0, spent = 0;
    for(const [dt, wait] of [[0, 400], [0.0002, 1000], [0.0004, 2000]]){
      tries++; r = await o.seek(T + dt, ok, wait); spent += r.waited || 0;
      if(r.ok) break;
      o.check();
    }
    st.retries += tries - 1; st.waited += spent; st.maxWait = Math.max(st.maxWait, spent);
    if(!r.ok){
      const fail = { i, want: +f.ts.toFixed(4), asked: +T.toFixed(4), got: r.mt === null ? null : +r.mt.toFixed(4), n0: r.n0, n1: r.n1, waited: spent, tries, cb: r.n1 > r.n0 };
      st.fails.push(fail);
      const held = mode === 'weak' && r.mt !== null && stalled(r.mt, T, f.d);
      st.reason = held ? 'stall' : 'mismatch';
      throw new VerifyError(held ? '장면 시각이 멈춰 있어 맞는 장면인지 확인할 수 없습니다(' + (i + 1) + '번째 장면).' : fail.cb || r.mt !== null ? '원하는 장면이 올라오지 않았습니다(' + (i + 1) + '번째 장면).' : '장면이 올라왔는지 알 수 없습니다(' + (i + 1) + '번째 장면).', st, st.reason);
    }
    const mt = r.mt;
    // 고른 간격: 첫 장면이 실제로 몇 초짜리 장면이었는지 보고, 그 뒤로는 장면의 가운데를 겨냥하도록 넘기는 시각을 맞춘다
    if(grid && sd && ph === null) ph = mt !== null ? mt + sd/2 - T : 0;
    if(st.log.length < 5000) st.log.push([i, +f.ts.toFixed(4), mt === null ? null : +mt.toFixed(4), tries]);
    if(mode === 'weak' && mt !== null && (firstMt === null || mt === firstMt)){ firstMt = mt; firstHold = Math.max(firstHold, T - mt); }
    if(grid && mt !== null && mt === lastMt){ st.dups++; continue; }      // 같은 장면이 또 올라왔다: 다시 넣지 않는다(앞 장면이 그만큼 오래 보인다)
    if(mt !== null){
      if(lastMt !== null && mt - lastMt > 0.0005 && (!minGap || mt - lastMt < minGap)){
        minGap = mt - lastMt;
        // 장면 간격을 알게 됐다(또는 더 짧은 간격을 봤다) → 맨 처음 구간을 같은 기준으로 다시 본다. 처음부터 장면 시각이 멈춰 있었으면 그 사이의 장면이 빠진 것이므로 그만둔다(이미 넣은 장면이 있어도 이 시도는 버려진다).
        if(mode === 'weak' && firstHold > Math.max(2.5*minGap, minGap + 2*f.d) + 0.0005){
          st.fails.push({ i: 0, want: +L[0].ts.toFixed(4), asked: +(L[0].ts + L[0].d/2).toFixed(4), got: +firstMt.toFixed(4), n0: null, n1: null, waited: 0, tries: 0, cb: true, held: +firstHold.toFixed(4) });
          st.reason = 'stall';
          throw new VerifyError('영상 시작 부분에서 장면 시각이 멈춰 있어 맞는 장면인지 확인할 수 없습니다.', st, 'stall');
        }
      }
      lastMt = mt;
    }
    await flush(f.ot);
    o.draw(f, mt); pending = f;
    st.verified++;
  }
  await flush(plan.seconds);
  return st;
}
