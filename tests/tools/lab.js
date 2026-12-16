// 테스트 전용 도구. 사이트에는 쓰이지 않는다.
//  makeVideo  : 넣은 영상으로 해상도·fps·회전·길이를 바꾼 시험 영상을 만든다. 장면마다 왼쪽 위에 번호 무늬(흑백 16칸)를 넣는다.
//  inspect    : 영상의 실제 장면을 하나씩 풀어서 해상도·fps·시간·번호 무늬(빠짐·겹침·섞임)를 잰다.
//  compare    : 저장된 영상과 원본의 같은 번호 장면을 비교해 화질(PSNR)을 잰다.
import * as MB from '/node_modules/mediabunny/dist/bundles/mediabunny.min.mjs';

const CELLS = 16, SYNC = [1, 0, 1, 0];
const cell = W => W / 40;
function drawCode(ctx, W, k){
  const c = cell(W), bits = [...SYNC]; for(let i = 11; i >= 0; i--) bits.push((k >> i) & 1);
  ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.globalAlpha = 1;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c*CELLS + c/2, c*1.5);
  bits.forEach((b, i) => { ctx.fillStyle = b ? '#fff' : '#000'; ctx.fillRect(i*c, 0, c, c); });
  ctx.restore();
}
function readCode(ctx, W){
  const c = cell(W), w = Math.ceil(c*CELLS), h = Math.max(2, Math.floor(c));
  const d = ctx.getImageData(0, 0, w, h).data, lum = [];
  for(let i = 0; i < CELLS; i++){
    let s = 0, n = 0;
    for(let y = Math.floor(h*0.3); y < Math.ceil(h*0.7); y++) for(let x = Math.floor(i*c + c*0.3); x < Math.ceil(i*c + c*0.7); x++){ const p = (y*w + x)*4; s += 0.299*d[p] + 0.587*d[p+1] + 0.114*d[p+2]; n++; }
    lum.push(s/Math.max(1, n));
  }
  const bits = lum.map(v => v > 128 ? 1 : 0), ok = SYNC.every((b, i) => bits[i] === b);
  let code = 0; for(let i = 4; i < CELLS; i++) code = code*2 + bits[i];
  const blend = lum.some(v => v > 64 && v < 192);
  return { code: ok ? code : -1, ok, blend };
}
// 16x16 밝기 요약(번호 무늬가 있는 맨 윗줄은 뺀다): 번호 무늬가 없는 영상에서도 '거의 같은 장면'을 찾는 데 쓴다
const sigCv = new OffscreenCanvas(16, 18), sigCtx = sigCv.getContext('2d', { willReadFrequently: true });
function signature(source, W, H){
  sigCtx.drawImage(source, 0, 0, W, H, 0, 0, 16, 18);
  const d = sigCtx.getImageData(0, 2, 16, 16).data, out = new Uint8Array(256);
  for(let i = 0; i < 256; i++) out[i] = Math.round(0.299*d[i*4] + 0.587*d[i*4+1] + 0.114*d[i*4+2]);
  return out;
}
const open = async file => {
  const input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if(!track) throw new Error('영상 트랙이 없습니다');
  return { input, track };
};
const fileOf = id => document.getElementById(id).files[0];

window.makeVideo = async (o) => {
  const { track } = await open(fileOf('a'));
  const srcDur = await track.computeDuration(), first = await track.getFirstTimestamp();
  const W = o.w, H = o.h, fps = o.fps, n = Math.round(o.dur*fps);
  const disp = new OffscreenCanvas(W, H), dctx = disp.getContext('2d');
  const coded = o.rot === 90 ? new OffscreenCanvas(H, W) : disp, cctx = coded.getContext('2d');
  const out = new MB.Output({ format: new MB.Mp4OutputFormat(), target: new MB.BufferTarget() });
  const src = new MB.CanvasSource(coded, { codec: 'avc', bitrate: o.bitrate || Math.round(20e6*Math.pow(W*H/2073600, 0.85)*Math.pow(fps/30, 0.7)), keyFrameInterval: 1 });
  out.addVideoTrack(src, o.rot === 90 ? { rotation: 90 } : {});
  await out.start();
  // 장면 시각: 일정한 간격, 또는 vfr 이면 간격이 들쭉날쭉(1, 1.5, 0.5, 1 배)
  const times = [], durs = []; let t = 0; const pat = o.vfr ? [1, 1.5, 0.5, 1] : [1];
  for(let k = 0; k < n; k++){ const d = pat[k % pat.length]/fps; times.push(t); durs.push(d); t += d; }
  const span = Math.max(0.2, srcDur - first - 0.05);
  const sink = new MB.VideoSampleSink(track);
  let k = 0;
  for await (const s of sink.samplesAtTimestamps(times.map(x => first + (x % span)))){
    dctx.fillStyle = '#000'; dctx.fillRect(0, 0, W, H);
    if(s){
      const sw = s.displayWidth, sh = s.displayHeight, sc = (W/H > sw/sh) ? H/sh : W/sw;   // 비율이 다르면 잘리지 않게 안에 넣는다(남는 곳은 검정)
      const scale = (Math.abs(W/H - sw/sh) < 0.02) ? Math.max(W/sw, H/sh) : sc;
      s.draw(dctx, (W - sw*scale)/2, (H - sh*scale)/2, sw*scale, sh*scale); s.close();
    }
    drawCode(dctx, W, k);
    if(coded !== disp){ cctx.setTransform(0, -1, 1, 0, 0, W); cctx.drawImage(disp, 0, 0); cctx.setTransform(1,0,0,1,0,0); }
    await src.add((o.t0 || 0) + times[k], durs[k]);
    k++;
  }
  await out.finalize();
  const blob = new Blob([out.target.buffer], { type: 'video/mp4' }), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = o.name || 'gen.mp4'; document.body.appendChild(a); a.click(); a.remove();
  return { frames: k, bytes: blob.size, seconds: t };
};

window.inspect = async (o = {}) => {
  const file = fileOf(o.slot || 'a'), { track } = await open(file);
  const W = await track.getDisplayWidth(), H = await track.getDisplayHeight();
  const stats = await track.computePacketStats(), fr = await track.computeFrameRateMetrics();
  const info = { bytes: file.size, width: W, height: H, codedWidth: await track.getCodedWidth(), codedHeight: await track.getCodedHeight(), rotation: await track.getRotation(),
    codec: await track.getCodec(), codecString: await track.getCodecParameterString(), hdr: await track.hasHighDynamicRange(),
    first: await track.getFirstTimestamp(), duration: await track.computeDuration(), packets: stats.packetCount, avgFps: +stats.averagePacketRate.toFixed(3), bitrate: Math.round(stats.averageBitrate),
    fps: fr.bestGuessFrameRate, underlyingFps: fr.underlyingFrameRate, audioTracks: (await (await open(file)).input.getAudioTracks()).length, canDecode: await track.canDecode() };
  if(o.infoOnly || !info.canDecode) return { info, frames: [] };
  const cv = new OffscreenCanvas(W, H), ctx = cv.getContext('2d', { willReadFrequently: true });
  const frames = []; let prevSig = null;
  for await (const s of new MB.VideoSampleSink(track).samples()){
    s.draw(ctx, 0, 0, W, H);
    const r = readCode(ctx, W), sig = signature(cv, W, H);
    let diff = null; if(prevSig){ let a = 0; for(let i = 0; i < 256; i++) a += Math.abs(sig[i] - prevSig[i]); diff = +(a/256).toFixed(2); }
    prevSig = sig;
    frames.push({ t: +s.timestamp.toFixed(5), d: +s.duration.toFixed(5), code: r.code, blend: r.blend, diff });
    s.close();
  }
  return { info, frames };
};

// 저장본(a)과 원본(b)에서 같은 번호의 장면을 찾아 화질을 잰다. 저장본이 작으면 원본 크기로 늘려서 비교한다(작게 저장한 만큼 점수가 떨어진다).
window.compare = async (codes) => {
  const A = await open(fileOf('a')), B = await open(fileOf('b'));
  const W = await B.track.getDisplayWidth(), H = await B.track.getDisplayHeight();
  const aw = await A.track.getDisplayWidth(), ah = await A.track.getDisplayHeight();
  const pick = async (track, w, h) => {
    const cv = new OffscreenCanvas(w, h), ctx = cv.getContext('2d', { willReadFrequently: true }), got = new Map();
    for await (const s of new MB.VideoSampleSink(track).samples()){
      s.draw(ctx, 0, 0, w, h); const r = readCode(ctx, w); s.close();
      if(r.ok && !r.blend && codes.includes(r.code) && !got.has(r.code)){ const big = new OffscreenCanvas(W, H), b = big.getContext('2d', { willReadFrequently: true }); b.imageSmoothingQuality = 'high'; b.drawImage(cv, 0, 0, W, H); got.set(r.code, b.getImageData(0, 0, W, H).data); }
      if(got.size === codes.length) break;
    }
    return got;
  };
  const ga = await pick(A.track, aw, ah), gb = await pick(B.track, W, H), res = [];
  const y0 = Math.ceil(cell(W)*2);
  for(const c of codes){
    const x = ga.get(c), y = gb.get(c); if(!x || !y){ res.push({ code: c, psnr: null }); continue; }
    let se = 0, n = 0;
    for(let p = y0*W*4; p < x.length; p += 4){ const la = 0.299*x[p] + 0.587*x[p+1] + 0.114*x[p+2], lb = 0.299*y[p] + 0.587*y[p+1] + 0.114*y[p+2]; se += (la - lb)*(la - lb); n++; }
    // 선명도: 이웃한 점끼리의 밝기 차이(가로·세로)의 평균. 저장본 ÷ 원본 이 1 에 가까우면 흐려지지 않은 것이다.
    const edge = d => { let e = 0, m = 0; for(let yy = y0; yy < H - 1; yy += 2) for(let xx = 0; xx < W - 1; xx += 2){ const q = (yy*W + xx)*4, l = 0.299*d[q] + 0.587*d[q+1] + 0.114*d[q+2], r = 0.299*d[q+4] + 0.587*d[q+5] + 0.114*d[q+6], u = 0.299*d[q+W*4] + 0.587*d[q+W*4+1] + 0.114*d[q+W*4+2]; e += Math.abs(l - r) + Math.abs(l - u); m++; } return e/m; };
    res.push({ code: c, psnr: +(10*Math.log10(255*255/Math.max(1e-9, se/n))).toFixed(2), sharp: +(edge(x)/Math.max(1e-9, edge(y))).toFixed(3) });
  }
  return res;
};
// 저장본(a)의 장면마다, 같은 번호의 원본(b) 장면과 다른 점(= 앱이 그려 넣은 선)의 가로 가운데를 잰다. 4차: 저장 파일의 "그림"으로 관절 시각을 확인하는 데 쓴다.
//   o: { y0, y1 }  볼 세로 범위(0~1). 돌려주는 값: [{ code, t, d, cx(선의 가로 가운데, 픽셀. 없으면 null), n(다른 점 수) }], 그리고 저장본 크기
window.overlayX = async (o = {}) => {
  const A = await open(fileOf('a')), B = await open(fileOf('b'));
  const W = await A.track.getDisplayWidth(), H = await A.track.getDisplayHeight();
  if(W !== await B.track.getDisplayWidth() || H !== await B.track.getDisplayHeight()) throw new Error('저장본과 원본의 크기가 달라 견줄 수 없습니다');
  const y0 = Math.floor(H*(o.y0 ?? 0.35)), y1 = Math.ceil(H*(o.y1 ?? 0.65)), h = y1 - y0;
  const cv = new OffscreenCanvas(W, H), ctx = cv.getContext('2d', { willReadFrequently: true }), src = new Map();
  for await (const s of new MB.VideoSampleSink(B.track).samples()){
    s.draw(ctx, 0, 0, W, H); const r = readCode(ctx, W); s.close();
    if(r.ok && !r.blend && !src.has(r.code)) src.set(r.code, ctx.getImageData(0, y0, W, h).data);
  }
  const out = [];
  for await (const s of new MB.VideoSampleSink(A.track).samples()){
    s.draw(ctx, 0, 0, W, H); const r = readCode(ctx, W), t = s.timestamp, d = s.duration; s.close();
    const ref = src.get(r.code); if(!r.ok || !ref){ out.push({ code: r.code, t, d, cx: null, n: 0 }); continue; }
    const x = ctx.getImageData(0, y0, W, h).data; let sw = 0, sx = 0, n = 0;
    for(let p = 0, i = 0; p < x.length; p += 4, i++){
      const df = Math.abs(x[p] - ref[p]) + Math.abs(x[p+1] - ref[p+1]) + Math.abs(x[p+2] - ref[p+2]);
      if(df > 90){ sw += df; sx += df*(i % W + 0.5); n++; }
    }
    out.push({ code: r.code, t: +t.toFixed(5), d: +d.toFixed(5), cx: n > 40 ? sx/sw : null, n });
  }
  return { W, H, frames: out };
};
window.__labReady = true;
