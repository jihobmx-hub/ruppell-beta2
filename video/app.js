import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.min.mjs";
ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
import { FilesetResolver, ObjectDetector } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/vision_bundle.mjs";

const $ = id => document.getElementById(id);
const video = $('vid'), pic = $('pic'), cv = $('cv');
let ctx = cv.getContext('2d');   // 선을 그리는 곳. 고스트 영상 저장 때만 잠깐 저장용 캔버스로 바꿔 끼운다
// cv: 영상 위에 겹쳐 놓은 투명한 캔버스(선만 그린다). acv: 분석용으로만 쓰는 보이지 않는 캔버스(긴 변 960).
const acv = document.createElement('canvas'), actx = acv.getContext('2d');
// frame: 원본에 가까운 해상도로 현재 장면을 한 번만 복사해 둔다. 뼈대 인식은 화면용(960px) 캔버스가 아니라 여기서 잘라 쓴다.
const frame = document.createElement('canvas'), fctx = frame.getContext('2d');
let fs = 1; // frame 픽셀 / 화면 캔버스 픽셀
const N = 384, crop = document.createElement('canvas'); crop.width = crop.height = N;
const cctx = crop.getContext('2d');
const msg = t => $('msg').textContent = t || window.__lerrShort || '';   // 오류가 난 적이 있으면 그 안내는 지우지 않는다
let pose, detector, ready = false, lastT = -1;
const fresh = () => ({ det:null, detMiss:99, scanWait:0, solo:0, box:null, rot:0, lm:null, raw:null, gv:null, miss:99, bike:null, bikeMiss:99, tryIdx:0, wh:null, c:null, rotV:0, chk:0 });
let st = fresh();
const SHOW_BIKE = false; // 자전거 선(바퀴·상자·핸들/페달)은 감독님 결정으로 끔(2026-12-08). 몸·관절·시선에 집중한다. 코드는 남겨 둔다.
let prev = null; // 그 앞 결과 (재생 중 선을 부드럽게 잇는 데 쓴다)
let last = null; // 마지막 분석 결과 (표시 켜고 끄기 때 다시 분석하지 않고 다시 그리기만 한다)

// 뼈대 모델 파일(55MB)을 받는다. 한 번 받으면 브라우저에 보관해 다음부터는 다시 받지 않고, 받다가 끊기면 몇 번 다시 시도한다.
// 이 노트북의 백신은 처음 보는 큰 파일의 전송을 끝에서 20초쯤 붙잡다가 끊는다(몇 번 뒤에는 통과). 그래서 여러 번 다시 시도한다.
// (작은 조각으로 나눠 받는 방법은 조각마다 다시 붙잡혀 더 느렸다. 2026-12-08 확인)
// 모델 파일이 있는 곳. 이 app.js 파일 옆의 models/ 폴더를 가리킨다(화면 주소가 아니라 이 파일 기준이라, 다른 화면에 넣어도 그대로 동작한다).
// 모델을 다른 저장소(예: Cloudflare R2)로 옮기면 이 한 줄만 그 주소로 바꾼다. 끝에 / 를 붙인다.
const MODEL_BASE = new URL('models/', import.meta.url).href;
async function getModel(url, tries, nostore){
  let store = null;
  try{ store = await caches.open('ruppell-models-1'); const hit = await store.match(url); if(hit) return await hit.arrayBuffer(); }catch(e){}
  if(nostore) store = null;
  let err;
  for(let i = 0; i < (tries || 4); i++){
    try{
      const r = await fetch(url, { cache: 'no-store' }); if(!r.ok) throw new Error('HTTP ' + r.status);
      const buf = await r.arrayBuffer();
      try{ if(store) await store.put(url, new Response(buf.slice(0), { headers:{ 'Content-Type':'application/octet-stream' } })); }catch(e){}
      return buf;
    }catch(e){ err = e; await new Promise(z => setTimeout(z, 600)); }
  }
  throw err;
}
// 깃허브(홈페이지)는 파일 하나가 100MB를 넘으면 올릴 수 없어서, 큰 모델(113MB)은 두 조각(.part1, .part2)으로 나눠 두고 받아서 붙인다. (2026-12-14)
// 붙인 것은 원래 이름으로 한 번만 보관한다(조각은 따로 보관하지 않는다).
async function getParts(url, n, tries){
  let store = null;
  try{ store = await caches.open('ruppell-models-1'); const hit = await store.match(url); if(hit) return await hit.arrayBuffer(); }catch(e){}
  const bufs = []; for(let i = 1; i <= n; i++) bufs.push(await getModel(url + '.part' + i, tries, true));
  const out = new Uint8Array(bufs.reduce((s, b) => s + b.byteLength, 0)); let o = 0;
  for(const b of bufs){ out.set(new Uint8Array(b), o); o += b.byteLength; }
  try{ if(store) await store.put(url, new Response(out.slice(0), { headers:{ 'Content-Type':'application/octet-stream' } })); }catch(e){}
  return out.buffer;
}
// 폰(손가락 화면)은 작은 모델(55MB)을 쓴다. 113MB를 폰 데이터로 받게 하지 않으려고. 주소에 ?model=l 이면 폰에서도 큰 모델.
const PHONE = matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 820;
async function init(){
  try{
    const vision = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm");
    const make = async (Cls, opts) => {
      try{ return await Cls.createFromOptions(vision, { ...opts, baseOptions:{ ...opts.baseOptions, delegate:'GPU' } }); }
      catch(e){ return await Cls.createFromOptions(vision, { ...opts, baseOptions:{ ...opts.baseOptions, delegate:'CPU' } }); }
    };
    const qs = new URLSearchParams(location.search), eps = qs.get('ep') === 'wasm' ? ['wasm'] : ['webgpu', 'wasm'];
    const open = async buf => {
      try{ pose = await ort.InferenceSession.create(buf, { executionProviders: eps }); window.__ep = eps[0]; }
      catch(e){ pose = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] }); window.__ep = 'wasm(fallback)'; }
    };
    // 큰 모델(rtmpose-l, 113MB): 거꾸로 된 자세·가려진 자세를 더 잘 찾는다. 주소에 ?model=m 을 붙이면 작은 모델만 쓴다.
    let big = window.__modelBuf ? !!qs.get('big') : qs.get('model') === 'l' || (qs.get('model') !== 'm' && !PHONE);
    if(window.__modelBuf){ await open(window.__modelBuf); }
    else{
      if(big){ try{ msg('분석 도구를 불러오는 중입니다. 처음 한 번은 시간이 걸립니다.'); await open(await getParts(MODEL_BASE + 'rtmpose-l-384.onnx', 2, 8)); }catch(e){ console.warn('큰 모델을 불러오지 못해 작은 모델을 씁니다', e); big = false; } }
      if(!big) await open(await getModel(MODEL_BASE + 'rtmpose-m-halpe26.onnx'));
    }
    if(big) setPoseSize(288, 384);
    window.__model = big ? 'l-384' : 'm-256';
    detector = await make(ObjectDetector, {
      baseOptions:{ modelAssetPath:"https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite" },
      runningMode:'IMAGE', scoreThreshold:0.25, maxResults:10, categoryAllowlist:['person','bicycle']
    });
    ready = true; window.__ready = true;
    msg('준비됐습니다. 영상을 넣어 주세요.');
    if(img || video.videoWidth) analyze().then(maybePre);
  }catch(e){ console.error(e); msg('분석 도구를 불러오지 못했습니다. 인터넷 연결을 확인하고 새로 고침해 주세요.'); }
}
if(new URLSearchParams(location.search).get("wait")){ window.__start = init; } else init();

let img = null, imgUrl = null, vidUrl = null;
function sizeCanvases(sw, sh){
  const s = Math.min(1, 960 / Math.max(sw, sh));
  acv.width = Math.round(sw * s); acv.height = Math.round(sh * s);
  const f = Math.min(1, 1920 / Math.max(sw, sh));
  frame.width = Math.round(sw * f); frame.height = Math.round(sh * f);
  fs = frame.width / acv.width;
  cv.width = frame.width; cv.height = frame.height;
  $('wrap').style.setProperty('--ar', (sw/sh).toFixed(4));   // 화면에 보이는 크기는 style.css 가 이 비율로 정한다(한 화면에 다 들어오게)
  $('drop').style.display = 'none'; $('stage').style.display = 'block';
}
function loadImage(url, isBlob){
  const im = new Image();
  im.onload = () => {
    video.pause(); $('play').textContent = '재생';
    if(imgUrl) URL.revokeObjectURL(imgUrl);
    imgUrl = isBlob ? url : null;
    cancelPre(); closeTrim(); stopSmooth(); img = im; st = fresh(); last = prev = null; pic.src = im.src; pic.style.display = 'block'; video.style.display = 'none';
    sizeCanvases(im.naturalWidth, im.naturalHeight);
    analyze();
  };
  im.onerror = () => { if(isBlob) URL.revokeObjectURL(url); msg('이 사진은 열 수 없습니다. 다른 파일을 넣어 주세요.'); };
  im.src = url;
}
// 영상이 굳었을 때 되살리기: 장면을 여러 번 넘기다 보면 브라우저의 영상 재생기가 굳어서(재생 단추는 '정지'인데 시간이 안 가거나, 장면 넘기기가 끝나지 않음)
// 새로고침 전까지 풀리지 않는 일이 있었다. 그때는 같은 파일을 다시 열고 보던 자리로 돌아간다. 분석 결과와 고친 관절은 그대로 둔다.
let curFile = null, recovering = null, wd = { t: -1, at: 0, seekAt: 0, last: 0, n: 0 };
function recover(why){
  if(!curFile || img || hold || recovering || performance.now() - wd.last < 4000) return;
  wd.last = performance.now(); wd.n++; window.__rec = { n: wd.n, why, t: video.currentTime };
  recovering = { t: video.currentTime, play: !video.paused && why === 'play' };
  stopSmooth(); if(vidUrl) URL.revokeObjectURL(vidUrl);
  vidUrl = URL.createObjectURL(curFile); video.src = vidUrl; video.load();
}
function watchdog(){
  const now = performance.now();
  if(img || hold || recovering || !hasVideo()){ wd.t = -1; wd.at = now; wd.seekAt = 0; return; }
  if(video.seeking){ if(!wd.seekAt) wd.seekAt = now; else if(now - wd.seekAt > 4000){ wd.seekAt = 0; recover(video.paused ? 'seek' : 'play'); } wd.at = now; return; }
  wd.seekAt = 0;
  if(video.paused || video.ended || video.currentTime !== wd.t){ wd.t = video.currentTime; wd.at = now; return; }
  if(now - wd.at > 2500){ wd.at = now; recover('play'); }
}
window.__recover = why => { wd.last = 0; recover(why || 'play'); };
function load(file){
  if(!file) return;
  if(file.type.startsWith('image/')) return loadImage(URL.createObjectURL(file), true);
  img = null; if(imgUrl){ URL.revokeObjectURL(imgUrl); imgUrl = null; }
  if(vidUrl) URL.revokeObjectURL(vidUrl);
  cancelPre(); stopSmooth(); st = fresh(); last = prev = null; lastT = -1; pic.style.display = 'none'; video.style.display = 'block';
  curFile = file; recovering = null;
  vidUrl = URL.createObjectURL(file);
  video.src = vidUrl;
  video.load();
}
const q = new URLSearchParams(location.search).get('src');
if(q){ if(/\.(jpe?g|png|webp)$/i.test(q)) loadImage(q, false); else { video.src = q; video.load(); } }
video.addEventListener('loadedmetadata', () => {
  if(!video.videoWidth) return;
  if(recovering){   // 굳은 영상을 다시 연 것: 구간·분석 결과·고친 관절은 그대로 두고 보던 자리로 돌아간다
    const r = recovering; recovering = null; video.playbackRate = parseFloat($('speed').value);
    video.currentTime = Math.max(tA, Math.min(T1(), r.t)) + 0.001;
    if(r.play) video.play().catch(() => {});
    return;
  }
  sizeCanvases(video.videoWidth, video.videoHeight);
  video.playbackRate = parseFloat($('speed').value);
  sel = null; tA = 0; tB = isFinite(video.duration) ? video.duration : 0;
  if(window.__noauto || window.__notrim || !tB || new URLSearchParams(location.search).get('trim') === '0') needPre = true; else openTrim();
  video.currentTime = 0.001;
});
video.addEventListener('seeked', () => { if(img || hold || window.__noauto) return; if(!video.paused && smoothOn()){ stopSmooth(); st = fresh(); return; } analyze().then(maybePre); });
video.addEventListener('ended', () => $('play').textContent = '재생');
video.addEventListener('pause', () => { if(!hold) $('play').textContent = '재생'; if(hold || window.__noauto) return; stopSmooth(); if(!img) analyze(); }); // 멈춘 그 장면으로 다시 분석해 선을 정확히 맞춘다
video.addEventListener('play', () => $('play').textContent = '정지');
video.addEventListener('error', () => { if(video.getAttribute('src')) msg('이 영상은 열 수 없습니다. 다른 형식(mp4)으로 넣어 주세요.'); });

const drop = $('drop');
drop.onclick = () => $('file').click();
$('other').onclick = () => $('file').click();
$('file').onchange = e => { load(e.target.files[0]); e.target.value = ''; };
['dragover','dragenter'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave','drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
document.addEventListener('drop', e => load(e.dataTransfer.files[0]));

const hasVideo = () => !img && video.videoWidth > 0 && isFinite(video.duration);
$('play').onclick = () => {
  if(hold){ cancelPre(); st = fresh(); last = prev = null; lastT = -1; msg('미리 분석을 건너뛰었습니다. 재생하면서 분석합니다.'); video.currentTime = tA + 0.001; return; }   // 분석 건너뛰기
  if(!hasVideo()) return;
  if(video.paused){ if(video.ended || video.currentTime >= T1() - 0.03) video.currentTime = tA; video.play().then(() => $('play').textContent = '정지').catch(e => { if(!e || e.name !== 'AbortError') oops('재생 시작', e); }); }
  else video.pause();
};
$('speed').onchange = e => video.playbackRate = parseFloat(e.target.value);
const step = d => { if(!hasVideo() || hold) return; video.pause(); video.currentTime = Math.max(tA, Math.min(T1(), video.currentTime + d/30)); };
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
$('seek').oninput = e => { if(hasVideo() && !hold) video.currentTime = tA + e.target.value / 1000 * (T1() - tA); };
// ---------- 확대 단추 ----------
$('zoom').onclick = () => { const on = $('wrap').classList.toggle('big'); $('zoom').textContent = on ? '축소' : '확대'; };
// ---------- 분석 전에 앞뒤 자르기 ----------
// 영상을 넣으면 먼저 분석할 구간(시작·끝)을 정한다. 그 구간만 미리 분석하고, 재생도 그 구간 안에서만 한다.
const MINLEN = 0.3;
const trimText = () => { $('taT').textContent = tA.toFixed(1) + '초'; $('tbT').textContent = tB.toFixed(1) + '초'; $('trimLen').textContent = '분석할 길이 ' + (tB - tA).toFixed(1) + '초 (전체 ' + video.duration.toFixed(1) + '초)'; };
function openTrim(){
  trimming = true; selShow(); $('trim').hidden = false; $('ctl').hidden = true; $('retrim').hidden = true;
  $('ta').value = Math.round(tA / video.duration * 1000); $('tb').value = Math.round(tB / video.duration * 1000); trimText();
}
const selShow = () => {
  const p = $('pin'); p.hidden = !(sel && trimming); if(sel){ p.style.left = (sel.x*100) + '%'; p.style.top = (sel.y*100) + '%'; }
  $('selT').textContent = sel ? '골랐습니다. 이 사람부터 따라갑니다.' : '고르지 않으면 자동으로 찾습니다.'; $('selX').hidden = !sel; $('wrap').classList.toggle('picking', trimming);
};
$('wrap').addEventListener('click', e => {
  if(!trimming || e.target.id === 'zoom') return;
  const r = $('wrap').getBoundingClientRect(); sel = { x: (e.clientX - r.left)/r.width, y: (e.clientY - r.top)/r.height, t: video.currentTime }; selShow();
});
$('selX').onclick = () => { sel = null; selShow(); };
function closeTrim(){ trimming = false; selShow(); $('trim').hidden = true; $('ctl').hidden = false; }
$('ta').oninput = e => { if(!trimming) return; tA = Math.max(0, Math.min(e.target.value / 1000 * video.duration, tB - MINLEN)); e.target.value = Math.round(tA / video.duration * 1000); trimText(); sel = null; selShow(); video.currentTime = tA + 0.001; };
$('tb').oninput = e => { if(!trimming) return; tB = Math.min(video.duration, Math.max(e.target.value / 1000 * video.duration, tA + MINLEN)); e.target.value = Math.round(tB / video.duration * 1000); trimText(); sel = null; selShow(); video.currentTime = Math.max(tA, tB - 0.04); };
$('go').onclick = () => { if(!trimming) return; closeTrim(); $('retrim').hidden = false; needPre = true; video.currentTime = tA + 0.001; };
$('retrim').onclick = () => { if(!hasVideo()) return; video.pause(); cancelPre(); stopSmooth(); st = fresh(); last = prev = null; lastT = -1; msg(''); sel = null; openTrim(); video.currentTime = tA + 0.001; };
['tBody','tGaze'].forEach(id => $(id).onchange = () => { if(img || video.paused) render(); });
$('tSmooth').onchange = () => { stopSmooth(); st = fresh(); render(); };

// 화면을 그리다가 오류가 나도 재생이 통째로 멈추지 않게 한다. 오류 내용은 화면 아래 안내 줄에 보여 준다.
function oops(where, e){ console.error(where, e); window.__lerr = where + ': ' + (e && e.stack || e); window.__lerrShort = '오류가 났습니다(' + where + '): ' + String(e && e.message || e).slice(0, 120); msg(''); }
function loop(){
  requestAnimationFrame(loop);
  try{
    watchdog();
    if(!video.paused && drag) drag = null;
    if(!video.paused && zoomIdx !== -1) setZoom();   // 재생을 시작하면 크게 보기를 푼다
    if(!img && !video.paused && !hold && tB && tB < video.duration - 0.03 && video.currentTime >= tB) video.pause();   // 정한 구간의 끝에서 멈춘다
    if(!img && !video.paused && !video.ended && !window.__noauto && !hold){
      if(smoothOn()){ pump(); renderSmooth(); }
      else { if(pre) tick(); else if(video.currentTime !== lastT) analyze(); render(); }
    }
  }catch(e){ oops('재생', e); }
}
window.addEventListener('error', e => oops('페이지', e.error || e.message));
window.addEventListener('unhandledrejection', e => oops('페이지', e.reason));
requestAnimationFrame(loop);

// ---------- 뼈대 인식 ----------
const mid = (a,b) => ({ x:(a.x+b.x)/2, y:(a.y+b.y)/2 });
const dist = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);

// c: 화면 캔버스 좌표의 중심, S: 한 변 길이, rot: 몸통이 위를 향하도록 돌리는 각도
// 뼈대 모델 입력 크기. 큰 모델(288x384)을 기본으로 쓰고, 못 불러오면 작은 모델(192x256)로 돌아간다. init() 에서 정한다.
let PW = 192, PH = 256, pin = new Float32Array(3*PW*PH);
const pcv = document.createElement('canvas'); pcv.width = PW; pcv.height = PH;
const pctx = pcv.getContext('2d', { willReadFrequently: true });
function setPoseSize(w, h){ PW = w; PH = h; pcv.width = w; pcv.height = h; pin = new Float32Array(3*w*h); }
// halpe26 번호 -> 지금 코드의 번호
const MAP = { 0:0, 2:1, 5:2, 7:3, 8:4, 11:5, 12:6, 13:7, 14:8, 15:9, 16:10, 23:11, 24:12, 25:13, 26:14, 27:15, 28:16, 29:24, 30:25, 31:20, 32:21 };
let poseMs = 0, poseN = 0;
async function runPose(c, S, rot, min){
  const k = PW / (S * 0.85);
  pctx.setTransform(1,0,0,1,0,0); pctx.fillStyle = '#000'; pctx.fillRect(0,0,PW,PH);
  pctx.translate(PW/2, PH/2); pctx.rotate(-rot); pctx.scale(k/fs, k/fs); pctx.drawImage(frame, -c.x*fs, -c.y*fs);
  const d = pctx.getImageData(0,0,PW,PH).data, n = PW*PH;
  for(let i = 0, j = 0; i < n; i++, j += 4){ pin[i] = (d[j]-123.675)/58.395; pin[n+i] = (d[j+1]-116.28)/57.12; pin[2*n+i] = (d[j+2]-103.53)/57.375; }
  const t0 = performance.now();
  const out = await pose.run({ input: new ort.Tensor('float32', pin, [1,3,PH,PW]) });
  poseMs += performance.now() - t0; poseN++;
  const sx = out.simcc_x.data, sy = out.simcc_y.data, K = out.simcc_x.dims[1], NX = out.simcc_x.dims[2], NY = out.simcc_y.dims[2];
  const kp = [];
  for(let j = 0; j < K; j++){
    let bx = 0, vx = -1e9, by = 0, vy = -1e9;
    for(let i = 0; i < NX; i++){ const v = sx[j*NX+i]; if(v > vx){ vx = v; bx = i; } }
    for(let i = 0; i < NY; i++){ const v = sy[j*NY+i]; if(v > vy){ vy = v; by = i; } }
    kp.push({ x: bx/2, y: by/2, v: Math.min(vx, vy) });
  }
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const lm = [];
  for(let i = 0; i < 33; i++){
    const p = kp[MAP[i] ?? 0], qx = (p.x - PW/2) / k, qy = (p.y - PH/2) / k;
    lm.push({ x: c.x + qx*cs - qy*sn, y: c.y + qx*sn + qy*cs, v: (i in MAP) ? p.v : 0 });
  }
  let m = 0; for(const i of CORE) m += lm[i].v; lm.score = m / CORE.length;
  window.__ls = +lm.score.toFixed(2);
  return lm.score >= (window.__mins ?? min ?? MINS) ? lm : null;
}
const MINS = parseFloat(new URLSearchParams(location.search).get('mins') || '0.45');

// 모델의 visibility 값은 엉뚱한 결과에도 1.0 가까이 나오므로 믿지 않는다. 대신 모양과 크기로 걸러 낸다.
const CORE = [11,12,13,14,15,16,23,24,25,26,27,28], KEY = [11,12,23,24,25,26];
function sane(lm, t){
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for(const i of CORE){ const p = lm[i]; if(p.x < x0) x0 = p.x; if(p.x > x1) x1 = p.x; if(p.y < y0) y0 = p.y; if(p.y > y1) y1 = p.y; }
  const ext = Math.max(x1-x0, y1-y0);
  if(ext < t.R * t.lo || ext > t.R * t.hi) return false;
  if(dist(mid(lm[11],lm[12]), mid(lm[23],lm[24])) < ext * 0.12) return false;
  if(Math.hypot((x0+x1)/2 - t.x, (y0+y1)/2 - t.y) > t.R * t.cd) return false;
  return true;
}
// 두 결과가 같은 자세인지. rel=true 면 위치 이동은 빼고 모양만 비교한다(앞 장면과 비교할 때).
function agree(a, b, tol, rel){
  let ox = 0, oy = 0;
  if(rel){ for(const i of KEY){ ox += (b[i].x - a[i].x); oy += (b[i].y - a[i].y); } ox /= KEY.length; oy /= KEY.length; }
  let s = 0; for(const i of KEY) s += Math.hypot(a[i].x + ox - b[i].x, a[i].y + oy - b[i].y);
  return s / KEY.length < tol;
}
// 머리 방향(코 - 두 귀의 가운데). 머리 점이 그럴듯할 때만 방향을 돌려준다.
function gazeVec(lm){
  const n = lm[0], eL = lm[7], eR = lm[8], ear = mid(eL, eR), sh = mid(lm[11], lm[12]);
  const body = Math.max(dist(lm[11], lm[12]), dist(sh, mid(lm[23], lm[24])));
  const dx = n.x - ear.x, dy = n.y - ear.y, d = Math.hypot(dx, dy);
  if(n.v < 0.5 || Math.max(eL.v, eR.v) < 0.5) return null;
  if(d < body * 0.08 || d > body * 0.9) return null;
  if(d < dist(eL, eR) * 0.6) return null;            // 카메라 정면/뒤통수: 2D로는 방향을 알 수 없다
  const hd = dist(n, sh); if(hd < body * 0.12 || hd > body * 1.6) return null;
  return { x: dx/d, y: dy/d };
}
const SCALES = [1.25, 1.1, 1.45];
// 이보다 작게 찍힌 사람은 뼈대를 그리지 않는다. 원본이 또렷할수록(fs 가 클수록) 더 작은 사람까지 본다.
const rmin = () => fs >= 1.9 ? 26 : fs >= 1.3 ? 32 : 40;
let deep = false, force = false;   // deep: 미리 분석 중(시간을 더 써서 꼼꼼히). force: 멈춰 있어도 재생 중처럼 따라가기
const SOLO = 0.6, COAST = 6, LOW = 0.38;   // LOW: 앞 장면과 모양이 이어질 때만 받아 주는 낮은 점수   // SOLO: 혼자서도 믿는 점수. COAST: 놓친 뒤에도 움직임을 이어 따라가 보는 장면 수
const coreBox = lm => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for(const i of CORE){ const p = lm[i]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } return { x:(x0+x1)/2, y:(y0+y1)/2, ext: Math.max(x1-x0, y1-y0) }; };
const angd = (a, b) => { let d = (a - b) % (2*Math.PI); if(d > Math.PI) d -= 2*Math.PI; if(d < -Math.PI) d += 2*Math.PI; return d; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
async function search(t, playing){ window.__diag = [];
  let rots = [0, Math.PI, Math.PI/2, -Math.PI/2];
  if(playing && !deep){ st.tryIdx = (st.tryIdx + 1) % 3; rots = [0, rots[1 + st.tryIdx]]; } // 재생 중에는 한 장면에 드는 시간을 줄인다
  const cands = []; let runs = 0;
  for(const d of rots) for(const s of SCALES){
    const rot = st.rot + d, lm = await runPose(t, t.S * s, rot); runs++; (window.__diag = window.__diag || []).push([+d.toFixed(1), s, window.__ls, lm ? (sane(lm, t) ? 1 : 0) : -1]);
    if(!lm || !sane(lm, t)) continue;
    for(const c of cands) if(agree(c.lm, lm, t.R * 0.2, false)){
      const g1 = gazeVec(c.lm), g2 = gazeVec(lm);
      const gaze = (g1 && g2 && g1.x*g2.x + g1.y*g2.y > 0.82) ? g2 : null;
      return { lm: lm.map((p,i) => ({ x:(p.x + c.lm[i].x)/2, y:(p.y + c.lm[i].y)/2, v:Math.min(p.v, c.lm[i].v) })), raw: lm, rot, gaze, gv: g2, runs };
    }
    cands.push({ lm, rot });
  }
  if(playing && cands.length){ // 재생 중(공중 동작 등): 두 번 맞지 않아도 아주 뚜렷한 결과 하나면 받아들인다
    const b = cands.reduce((a, c) => c.lm.score > a.lm.score ? c : a);
    if(b.lm.score >= SOLO) return { lm: b.lm, raw: b.lm, rot: b.rot, gaze: null, gv: gazeVec(b.lm), runs };
  }
  return { lm:null, runs, single: cands.length };
}

// ---------- 라이더·자전거 찾기 ----------
const DN = 384, dcv = document.createElement('canvas'); dcv.width = dcv.height = DN;
const dctx = dcv.getContext('2d');
function detectIn(x, y, T){
  dctx.fillStyle = '#000'; dctx.fillRect(0,0,DN,DN);
  dctx.drawImage(frame, x*fs, y*fs, T*fs, T*fs, 0, 0, DN, DN);   // 화면용(960)이 아니라 더 또렷한 장면에서 잘라 본다(멀리 있는 라이더)
  const k = T / DN;
  return detector.detect(dcv).detections.map(d => ({ name:d.categories[0].categoryName, score:d.categories[0].score, x:x + d.boundingBox.originX*k, y:y + d.boundingBox.originY*k, w:d.boundingBox.width*k, h:d.boundingBox.height*k }));
}
const cen = b => ({ x:b.x + b.w/2, y:b.y + b.h/2 });
let hint = null;   // 감독님(쓰는 사람)이 영상에서 누른 자리(분석용 화면 좌표). 있으면 그 자리의 사람을 라이더로 고른다
function pickRider(boxes){
  let people = boxes.filter(b => b.name === 'person'); const bikes = boxes.filter(b => b.name === 'bicycle');
  if(hint){
    const near = people.map(p => ({ p, d: Math.hypot(cen(p).x - hint.x, cen(p).y - hint.y) / Math.max(p.w, p.h) })).sort((a, b) => a.d - b.d)[0];
    if(near && near.d < 0.8){
      const p = near.p; let bb = null, bd = 1e9;
      for(const b of bikes){ const pc = cen(p), bc = cen(b), d = Math.hypot(pc.x-bc.x, pc.y-bc.y), m = Math.max(p.w, p.h, b.w, b.h); if(d <= m*1.3 && d < bd){ bd = d; bb = b; } }
      return { person: p, bike: bb };
    }
  }
  let best = null;
  for(const p of people) for(const b of bikes){
    const pc = cen(p), bc = cen(b), d = Math.hypot(pc.x-bc.x, pc.y-bc.y), m = Math.max(p.w, p.h, b.w, b.h);
    if(d > m * 1.3) continue;
    const s = p.score + b.score + Math.sqrt(p.w*p.h) / 400 - d / m * 0.3;
    if(!best || s > best.s) best = { s, person:p, bike:b };
  }
  if(best) return best;
  const bike = bikes.sort((a,b) => b.score - a.score)[0] || null;
  if(bike) return { person:null, bike };
  const person = people.filter(p => p.score > 0.4).sort((a,b) => b.w*b.h - a.w*a.h)[0] || null;
  return { person, bike:null };
}
let passes = 0;
function findRider(W, H, playing){
  passes = 0;
  // 추적 중: 앞 장면 위치 주변만 한 번 본다. 자전거 없이 사람만 잡힌 상태(구경꾼일 수 있음)면 가끔 전체를 다시 훑는다.
  if(st.det && st.detMiss < 8 && !(st.solo >= 15)){
    const T = Math.min(Math.max(st.det.S * 2.6, 140), Math.max(W, H));
    passes++;
    const r = pickRider(detectIn(st.det.x - T/2, st.det.y - T/2, T));
    if(r.person || r.bike){ st.solo = (r.person && r.bike) ? 0 : (st.solo || 0) + 1; return r; }
  }
  if(playing && st.scanWait > 0){ st.scanWait--; return { person:null, bike:null }; }
  st.solo = 0;
  const M = Math.max(W, H), all = detectIn(0, 0, M); passes++;
  const tiles = f => { const T = Math.round(M * f), stp = T * 0.7; for(let y = 0; y < H - T*0.3; y += stp) for(let x = 0; x < W - T*0.3; x += stp){ all.push(...detectIn(x, y, T)); passes++; } };
  tiles(0.4);
  let r = pickRider(all);
  if(!playing ? !(r.person && r.bike) : (deep && !r.person && !r.bike)){ tiles(0.26); r = pickRider(all); } // 멈춘 장면에서는 더 잘게 나눠 한 번 더 찾는다
  if(!r.person && !r.bike) st.scanWait = deep ? 3 : 5; // 아무도 없으면 재생 중에는 몇 장면 쉬었다가 다시 찾는다
  return r;
}


// ---------- 바퀴 찾기 ----------
// 타이어는 "안쪽(바퀴살)과 바깥(배경)보다 어두운 둥근 띠"라는 점을 이용한다. 감독님 영상 20개의 장면 202장으로 조건을 맞췄다.
// 옆에서 찍힌 바퀴만 찾는다. 비스듬하거나 흐린 바퀴, 확실하지 않은 바퀴는 그리지 않는다.
const WN = 256, wcv = document.createElement('canvas'); wcv.width = wcv.height = WN;
const wctx = wcv.getContext('2d', { willReadFrequently: true });
const WA = 48, WC = new Float32Array(WA), WS = new Float32Array(WA);
for(let i = 0; i < WA; i++){ WC[i] = Math.cos(i/WA*2*Math.PI); WS[i] = Math.sin(i/WA*2*Math.PI); }
const wg = new Float32Array(WN*WN), wtmp = new Float32Array(WN*WN), wacc = new Float32Array(WN*WN);
const WR0 = Math.floor(WN*0.07), WR1 = Math.floor(WN*0.155);
function wring(x, y, r, i){
  let px = Math.round(x + r*WC[i]), py = Math.round(y + r*WS[i]);
  px = px < 0 ? 0 : px > WN-1 ? WN-1 : px; py = py < 0 ? 0 : py > WN-1 ? WN-1 : py;
  return wg[py*WN + px];
}
function wscore(x, y, r){
  let n = 0;
  for(let i = 0; i < WA; i++){
    const tire = Math.min(wring(x,y,r*0.84,i), wring(x,y,r*0.92,i), wring(x,y,r,i));
    const inn = (wring(x,y,r*0.5,i) + wring(x,y,r*0.68,i))/2, out = (wring(x,y,r*1.18,i) + wring(x,y,r*1.3,i))/2;
    if(tire < inn - 16 && tire < out - 16) n++;
  }
  return n/WA;
}
function findWheels(reg){ // reg: 화면 좌표의 정사각형 {x, y, S} (가운데와 한 변)
  wctx.fillStyle = '#000'; wctx.fillRect(0, 0, WN, WN);
  const sx = (reg.x - reg.S/2)*fs, sy = (reg.y - reg.S/2)*fs, sS = reg.S*fs;
  const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(frame.width, sx + sS), y1 = Math.min(frame.height, sy + sS);
  if(x1 - x0 < 8 || y1 - y0 < 8) return null;
  const k = WN/sS;
  wctx.drawImage(frame, x0, y0, x1-x0, y1-y0, (x0-sx)*k, (y0-sy)*k, (x1-x0)*k, (y1-y0)*k);
  const d = wctx.getImageData(0, 0, WN, WN).data;
  for(let i = 0, j = 0; i < WN*WN; i++, j += 4) wtmp[i] = 0.299*d[j] + 0.587*d[j+1] + 0.114*d[j+2];
  wg.set(wtmp);
  for(let y = 1; y < WN-1; y++) for(let x = 1; x < WN-1; x++){
    const i = y*WN + x;
    wg[i] = (wtmp[i]*4 + (wtmp[i-1] + wtmp[i+1] + wtmp[i-WN] + wtmp[i+WN])*2 + wtmp[i-WN-1] + wtmp[i-WN+1] + wtmp[i+WN-1] + wtmp[i+WN+1])/16;
  }
  wacc.fill(0);
  for(let y = 1; y < WN-1; y++) for(let x = 1; x < WN-1; x++){
    const i = y*WN + x;
    const gx = wg[i-WN+1] + 2*wg[i+1] + wg[i+WN+1] - wg[i-WN-1] - 2*wg[i-1] - wg[i+WN-1];
    const gy = wg[i+WN-1] + 2*wg[i+WN] + wg[i+WN+1] - wg[i-WN-1] - 2*wg[i-WN] - wg[i-WN+1];
    const m = Math.hypot(gx, gy); if(m <= 60) continue;
    const ux = gx/m, uy = gy/m;
    for(let r = WR0; r <= WR1; r += 2) for(let sg = -1; sg <= 1; sg += 2){
      const cx = Math.round(x + sg*r*ux), cy = Math.round(y + sg*r*uy);
      if(cx >= 0 && cx < WN && cy >= 0 && cy < WN) wacc[cy*WN + cx]++;
    }
  }
  // 5x5 평균
  wtmp.fill(0);
  for(let y = 2; y < WN-2; y++) for(let x = 2; x < WN-2; x++){ const i = y*WN + x; wtmp[i] = wacc[i-2] + wacc[i-1] + wacc[i] + wacc[i+1] + wacc[i+2]; }
  wacc.fill(0);
  for(let y = 2; y < WN-2; y++) for(let x = 2; x < WN-2; x++){ const i = y*WN + x; wacc[i] = wtmp[i-2*WN] + wtmp[i-WN] + wtmp[i] + wtmp[i+WN] + wtmp[i+2*WN]; }
  const cands = [];
  for(let n = 0; n < 14; n++){
    let v = 0, pi = -1;
    for(let i = 0; i < WN*WN; i++) if(wacc[i] > v){ v = wacc[i]; pi = i; }
    if(pi < 0) break;
    const px = pi % WN, py = (pi - px)/WN;
    for(let y = Math.max(0, py-7); y <= Math.min(WN-1, py+7); y++) for(let x = Math.max(0, px-7); x <= Math.min(WN-1, px+7); x++) if((x-px)*(x-px) + (y-py)*(y-py) <= 49) wacc[y*WN + x] = 0;
    let b = { s:0, x:px, y:py, r:WR0 };
    for(let dx = -3; dx <= 3; dx += 3) for(let dy = -3; dy <= 3; dy += 3) for(let r = WR0; r <= WR1; r++){
      const s = wscore(px+dx, py+dy, r); if(s > b.s + 1e-9) b = { s, x:px+dx, y:py+dy, r };
    }
    if(b.s < 0.66) continue;
    for(let it = 0; it < 2; it++){
      const c = b;
      for(let dx = -1; dx <= 1; dx++) for(let dy = -1; dy <= 1; dy++) for(let dr = -1; dr <= 1; dr++){
        const s = wscore(c.x+dx, c.y+dy, c.r+dr); if(s > b.s) b = { s, x:c.x+dx, y:c.y+dy, r:c.r+dr };
      }
    }
    cands.push(b);
  }
  cands.sort((a, b) => b.s - a.s);
  const keep = [];
  for(const c of cands) if(keep.every(q => Math.hypot(c.x-q.x, c.y-q.y) > 0.8*Math.max(c.r, q.r))) keep.push(c);
  let best = null;
  for(let i = 0; i < keep.length; i++) for(let j = i+1; j < keep.length; j++){
    const a = keep[i], b = keep[j], dd = Math.hypot(a.x-b.x, a.y-b.y), rm = Math.max(a.r, b.r), rn = Math.min(a.r, b.r);
    const mx = (a.x+b.x)/2, my = (a.y+b.y)/2;
    if(rm/rn <= 1.35 && dd >= 1.7*rm && dd <= 4.0*rm && Math.abs(mx - WN/2) < 0.27*WN && Math.abs(my - WN*0.56) < 0.3*WN){
      if(!best || a.s + b.s > best[0].s + best[1].s) best = [a, b];
    }
  }
  if(!best){ const one = keep.find(q => q.s >= 0.85 && Math.abs(q.x - WN/2) < 0.3*WN && Math.abs(q.y - WN*0.58) < 0.3*WN); best = one ? [one] : null; }
  if(!best) return null;
  return best.map(q => ({ x: reg.x - reg.S/2 + q.x/k/fs, y: reg.y - reg.S/2 + q.y/k/fs, r: q.r/k/fs, s: q.s }));
}
// 라이더(와 자전거) 상자로 바퀴를 찾을 구역을 정하고, 영상에서는 앞 장면과 이어지거나 아주 뚜렷할 때만 받아들인다
function wheelsFor(a, b){
  if(!a && !b){ st.wh = null; return null; }
  let x0, y0, x1, y1;
  if(a && b){ x0 = Math.min(a.x, b.x); y0 = Math.min(a.y, b.y); x1 = Math.max(a.x+a.w, b.x+b.w); y1 = Math.max(a.y+a.h, b.y+b.h); }
  else if(b){ x0 = b.x; y0 = b.y - b.h*0.6; x1 = b.x + b.w; y1 = b.y + b.h; }
  else { x0 = a.x - a.w*0.2; y0 = a.y; x1 = a.x + a.w*1.2; y1 = a.y + a.h*1.25; }
  const S = Math.max(x1-x0, y1-y0)*1.25;
  const cur = S < 60 ? null : findWheels({ x:(x0+x1)/2, y:(y0+y1)/2, S });
  const prev = st.wh; st.wh = cur;
  if(!cur) return null;
  if(img) return cur;
  const near = (c, p) => Math.hypot(c.x-p.x, c.y-p.y) < 1.5*c.r && Math.abs(c.r-p.r) < 0.35*c.r;
  if(prev && cur.every(c => prev.some(p => near(c, p)))) return cur.map(c => { const p = prev.find(q => near(c, q)); return { x:(c.x+p.x)/2, y:(c.y+p.y)/2, r:(c.r+p.r)/2, s:c.s }; });
  return cur.every(c => c.s >= 0.8) ? cur : null;
}

let busy = false, again = false;
window.__wait = async () => { while(busy || again) await new Promise(r => setTimeout(r, 5)); };
async function analyze(){
  if(busy){ again = true; return; }
  busy = true;
  try{ await analyze1(); }catch(e){ console.error(e); window.__aerr = String(e); }
  busy = false;
  if(again){ again = false; if(img || video.paused) analyze(); }
}

// 시험용: 받아 둔 장면을 재생 중인 것처럼 차례로 분석한다 (work/exp/_track.js 가 쓴다)
window.__step = async (bmp, t) => {
  await window.__wait(); busy = true; window.__forcePlay = true;
  try{ await analyze1({ bmp, t }); }finally{ busy = false; window.__forcePlay = false; }
  return window.__dbg;
};
window.__runPose = runPose;
window.__reset = () => { st = fresh(); last = prev = null; lastT = -1; results = []; };

// ---------- 미리 분석 ----------
// 영상을 넣으면 처음부터 끝까지 한 장면씩 먼저 분석해 둔다(재생 중에 급하게 분석하지 않는다).
// 1) 앞에서 뒤로 따라가며 분석  2) 놓친 구간은 그 뒤에 잡힌 장면에서 거꾸로 따라가며 메운다
// 3) 한 장면만 잡힌 선은 버리고, 아주 짧게 놓친 곳은 앞뒤 사이를 잇고, 앞뒤 장면으로 떨림을 줄인다
const PSTEP = 1/30;
let pre = null, preRun = 0, hold = false, needPre = false;
let fix = { ranges: [] }, drag = null;                   // 관절 고치기: 고친 구간들과, 지금 끌고 있는 관절
let undoS = []; const UNDO_MAX = 100;                    // 되돌리기(Ctrl+Z)용으로 쌓아 둔 예전 상태
let sel = null;                                         // 직접 고른 라이더: { x, y (0~1, 화면 비율), t (초) }
let tA = 0, tB = 0, trimming = false;                    // 분석할 구간(초)과, 지금 구간을 정하는 중인지
const T1 = () => tB > 0 ? tB : (video.duration || 0);
const tick = () => { if(video.duration){ const a = tA, b = T1(); $('seek').value = Math.round((video.currentTime - a) / Math.max(0.01, b - a) * 1000); $('time').textContent = Math.max(0, video.currentTime - a).toFixed(2) + ' / ' + (b - a).toFixed(2) + '초'; } };
function cancelPre(){ preRun++; pre = null; needPre = false; resetFix(); if(hold){ hold = false; deep = force = false; busy = false; again = false; $('play').textContent = '재생'; } }
function maybePre(){
  if(!needPre || trimming || !ready || img || hold || window.__noauto || !isFinite(video.duration)) return;
  if(new URLSearchParams(location.search).get('pre') === '0'){ needPre = false; return; }
  needPre = false; prepass();
}
// 가만히 있는 대상 걸러 내기: 구경꾼·벽에 걸린 사람 그림은 0.5초 넘게 지나도 같은 자리, 같은 크기, 같은 자세로 있다.
// 그런 장면이 1초 넘게 이어지고 그동안 자전거와 짝지어진 적이 한 번도 없으면 라이더가 아니라고 보고 선을 지운다.
const SJ = [11,12,13,14,15,16,23,24,25,26,27,28];
function dropStill(T, P){
  P = P || {};
  const n = T.length, near = P.near || 15, far = P.far || 45, dpos = P.dpos || 0.3, dsc = P.dsc || 1.15, dsh = P.dsh || 0.12, minSpan = P.minSpan || 30, dry = !!P.dry;
  const B = T.map(c => c && coreBox(c.lm)), still = new Array(n).fill(false);
  const shape = (i, j) => { const a = T[i].lm, b = T[j].lm, ra = B[i].ext/0.8, rb = B[j].ext/0.8; let d = 0;
    for(const k of SJ) d += Math.hypot((a[k].x - B[i].x)/ra - (b[k].x - B[j].x)/rb, (a[k].y - B[i].y)/ra - (b[k].y - B[j].y)/rb);
    return d/SJ.length; };
  for(let i = 0; i < n; i++){
    if(!T[i]) continue; const R = B[i].ext/0.8;
    for(let j = i + near; j <= Math.min(n - 1, i + far); j++){
      if(!T[j]) continue;
      const sc = B[j].ext/B[i].ext;
      if(Math.hypot(B[j].x - B[i].x, B[j].y - B[i].y) < dpos*R && sc < dsc && sc > 1/dsc && shape(i, j) < dsh){
        for(let k = i; k <= j; k++) if(T[k] && Math.hypot(B[k].x - B[i].x, B[k].y - B[i].y) < dpos*1.5*R) still[k] = true;
        break;
      }
    }
  }
  const dropped = [];
  for(let i = 0; i < n; i++){
    if(!still[i]) continue;
    let e = i, gap = 0, pairs = 0, cnt = 0, mx = 0, my = 0, mr = 0;
    for(let k = i; k < n && gap <= 12; k++){ if(still[k]){ e = k; gap = 0; cnt++; mx += B[k].x; my += B[k].y; mr += B[k].ext/0.8; if(T[k].pair) pairs++; } else gap++; }
    if(e - i + 1 >= minSpan && pairs === 0 && !(P.keep && i <= P.keep[1] && e >= P.keep[0])){   // 직접 고른 사람이 들어 있는 구간은 지우지 않는다
      mx /= cnt; my /= cnt; mr /= cnt;
      for(let k = i; k <= e; k++) if(T[k] && (still[k] || Math.hypot(B[k].x - mx, B[k].y - my) < 0.6*mr)){ if(!dry) T[k] = null; dropped.push(k); }
    }
    i = e;
  }
  return dropped.length ? dropped[0] + '-' + dropped[dropped.length - 1] + ' (' + dropped.length + ')' : '';
}
window.__dropStill = dropStill;
const seekTo = t => new Promise(res => { const h = () => { video.removeEventListener('seeked', h); res(); }; video.addEventListener('seeked', h); video.currentTime = t; });
const lerpLm = (a, b, k) => a.map((p, i) => ({ x: p.x + (b[i].x - p.x)*k, y: p.y + (b[i].y - p.y)*k, v: Math.min(p.v, b[i].v) }));
async function prepass(){
  const my = ++preRun; pre = null;
  await window.__wait(); if(my !== preRun) return;
  hold = true; busy = true; deep = force = true; video.pause(); stopSmooth(); $('play').textContent = '분석 건너뛰기';
  const A = tA, t0 = performance.now(), n = Math.max(1, Math.floor((T1() - A) / PSTEP)), F = new Array(n).fill(null), B = new Array(n).fill(null);
  const say = k => { msg('영상을 먼저 분석하고 있습니다. ' + Math.round(k*100) + '% · 끝나면 선이 끊기지 않고 재생됩니다.'); };
  const stepAt = async (i, vt) => {
    await seekTo(A + (i + 0.5)*PSTEP); if(my !== preRun) throw new Error('cancel');
    await analyze1({ bmp: video, t: vt }); if(my !== preRun) throw new Error('cancel');
    render(); tick();
    const d = window.__dbg || {};
    return last && last.lm ? { lm: last.raw, gv: gazeVec(last.raw), pair: !!(d.person && d.bike), det: !!d.det } : null;
  };
  try{
    const iS = sel ? Math.max(0, Math.min(n - 1, Math.round((sel.t - A)/PSTEP - 0.5))) : -1;
    const seed = () => {
      st = fresh(); last = prev = null; lastT = -1; results = [];
      if(iS >= 0){ hint = { x: sel.x*acv.width, y: sel.y*acv.height }; st.det = { x: hint.x, y: hint.y, S: Math.max(acv.width, acv.height)*0.12 }; st.detMiss = 0; }
    };
    seed();
    if(iS < 0){ for(let i = 0; i < n; i++){ F[i] = await stepAt(i, i*PSTEP); if(i % 5 === 0) say(i/n*0.85); } }
    else{
      const tot = n + iS;
      for(let i = iS; i < n; i++){ F[i] = await stepAt(i, (i - iS)*PSTEP); hint = null; if(i % 5 === 0) say((i - iS)/tot*0.85); }
      seed(); let vt0 = n*PSTEP + 50;
      for(let j = iS; j >= 0; j--){ vt0 += PSTEP; const r = await stepAt(j, vt0); hint = null; if(j < iS) F[j] = r; if(j % 5 === 0) say((n - j)/tot*0.85); }
    }
    // 거꾸로 메우기: 놓친 구간의 끝(바로 뒤 장면은 잡힌 곳)에서 시작해 앞으로 거슬러 올라간다
    let vt = n*PSTEP + 100, gaps = 0, done = 0;
    for(let i = n-2; i >= 0; i--) if(!F[i] && F[i+1]) gaps++;
    for(let i = n-2; i >= 0; i--){
      if(F[i] || !F[i+1]) continue;
      st = fresh(); last = prev = null; lastT = -1; vt += 10;
      let miss = 0, j = Math.min(n-1, i+3);
      for(; j >= 0; j--){
        if(j <= i && F[j]) break;
        vt += PSTEP; const r = await stepAt(j, vt);
        if(j > i) continue;                    // 따라가기를 붙이려고 먼저 본 장면들
        if(r){ B[j] = r; miss = 0; } else if(++miss > COAST + 1) break;
      }
      say(0.85 + 0.15*(++done)/gaps); i = Math.max(j, 0);
    }
    const T = F.map((f, i) => f || B[i]);
    window.__raw = T.slice();
    // 자전거 없이 잡힌 사람(그림자·구경꾼) 걸러 내기: 이어진 구간마다 '사람+자전거'로 잡힌 적이 있는지 본다.
    // 영상 어딘가에 자전거 탄 사람이 분명히 있을 때만, 자전거가 한 번도 없었고 그 라이더 구간과 이어지지도 않는 구간을 버린다.
    const segs = []; let cur = null;
    for(let i = 0; i < n; i++){
      const c = T[i]; if(!c){ cur = null; continue; }
      const b = coreBox(c.lm);
      if(cur && Math.hypot(b.x - cur.ex, b.y - cur.ey) > 1.2*b.ext/0.8) cur = null;   // 자리가 확 바뀌면 다른 사람
      if(!cur){ cur = { a: i, sx: b.x, sy: b.y, pairs: 0, keep: false }; segs.push(cur); }
      cur.b = i; cur.ex = b.x; cur.ey = b.y; cur.R = b.ext/0.8; if(c.pair) cur.pairs++;
    }
    const root = iS >= 0 ? (segs.find(g => g.a <= iS && iS <= g.b) || segs.find(g => g.a <= iS + 10 && iS - 10 <= g.b)) : null;   // 고른 사람이 들어 있는 구간
    if(root || segs.some(g => g.pairs >= 3)){
      segs.forEach(g => g.keep = g === root || g.pairs >= 2);   // 한 번은 우연히 겹칠 수 있어 두 번 이상일 때만 라이더로 본다
      for(let again2 = true; again2; ){
        again2 = false;
        for(const g of segs) if(!g.keep) for(const k of segs) if(k.keep){
          const after = g.a > k.b, gap = after ? g.a - k.b : k.a - g.b; if(gap < 0 || gap > 20) continue;
          const d = after ? Math.hypot(g.sx - k.ex, g.sy - k.ey) : Math.hypot(g.ex - k.sx, g.ey - k.sy);
          const r0 = Math.min(g.R, k.R), r1 = Math.max(g.R, k.R);
          if(r1 < r0*2.2 && d < (1.5 + 0.4*gap)*r0){ g.keep = true; again2 = true; break; }   // 크기가 비슷하고 자리가 이어질 때만 같은 사람으로 본다
        }
      }
      for(const g of segs) if(!g.keep) for(let i = g.a; i <= g.b; i++) T[i] = null;
    }
    window.__still = dropStill(T, { keep: root ? [root.a, root.b] : null });
    window.__segs = segs.map(g => [g.a, g.b, g.pairs, g.keep ? 1 : 0].join('/')).join(' ');
    for(let i = 0; i < n; i++) if(T[i] && !T[i-1] && !T[i+1]) T[i] = null;      // 한 장면만 잡힌 선은 버린다
    // 짧게 놓친 곳 잇기: 3장면까지는 그냥, 8장면까지는 앞뒤 모양이 비슷할 때만(도는 중이면 잇지 않는다)
    for(let i = 1; i < n; i++){
      if(T[i] || !T[i-1]) continue;
      let e = i; while(e < n && !T[e]) e++;
      const len = e - i; if(e >= n || len > 8){ i = e; continue; }
      const a = T[i-1], b = T[e], R = coreBox(a.lm).ext/0.8;
      if(len <= 3 || agree(a.lm, b.lm, R*0.35, true)) for(let k = i; k < e; k++) T[k] = { lm: lerpLm(a.lm, b.lm, (k - i + 1)/(len + 1)), gv: null, fill: true };
      i = e;
    }
    // 떨림 줄이기(앞뒤 장면과 섞기)와 머리 방향 정하기(앞이나 뒤 장면과 방향이 이어질 때만)
    const out = T.map((c, i) => {
      if(!c) return null;
      const a = T[i-1], b = T[i+1];
      const lm = (a && b) ? c.lm.map((p, k) => ({ x: p.x*0.5 + (a.lm[k].x + b.lm[k].x)*0.25, y: p.y*0.5 + (a.lm[k].y + b.lm[k].y)*0.25, v: p.v })) : c.lm;
      const near = q => q && q.gv && c.gv && q.gv.x*c.gv.x + q.gv.y*c.gv.y > 0.8;
      return { lm, gaze: (near(a) || near(b)) ? c.gv : null };
    });
    if(my !== preRun) return;
    pre = { T: out, n, a: A };
    window.__pre = { n, ok: out.filter(Boolean).length, fwd: F.filter(Boolean).length, back: B.filter(Boolean).length, fill: T.filter(c => c && c.fill).length, sec: +((performance.now() - t0)/1000).toFixed(1), line: out.map(c => c ? '#' : '.').join(''), sc: T.map(c => !c ? '.' : c.fill ? 'f' : String(Math.min(9, Math.floor((c.lm.score || 0)*10)))).join('') };
  }catch(e){ hint = null; if(my !== preRun) return; console.error(e); window.__aerr = String(e); pre = null; }
  hint = null;
  hold = false; busy = false; again = false; deep = force = false; $('play').textContent = '재생';
  st = fresh(); last = prev = null; lastT = -1; results = [];
  msg(pre ? '' : '미리 분석하지 못했습니다. 재생하면서 분석합니다.');
  video.currentTime = tA + 0.001;
}
function preAt(t){
  const x = (t - pre.a)/PSTEP - 0.5, i = Math.max(0, Math.min(pre.n - 1, Math.floor(x))), k = Math.max(0, Math.min(1, x - i)), a = pre.T[i], b = pre.T[i+1];
  if(a && b){
    const out = { lm: lerpLm(a.lm, b.lm, k), gaze: null, tv: t };
    if(a.gaze && b.gaze){ const gx = a.gaze.x + (b.gaze.x - a.gaze.x)*k, gy = a.gaze.y + (b.gaze.y - a.gaze.y)*k, d = Math.hypot(gx, gy) || 1; out.gaze = { x: gx/d, y: gy/d }; }
    else out.gaze = (k < 0.5 ? a : b).gaze;
    return out;
  }
  const c = k < 0.5 ? a : b;
  return c ? { lm: c.lm, gaze: c.gaze, tv: t } : { lm: null, gaze: null, tv: t };
}

// ---------- 매끄러운 느린 재생 ----------
// 영상은 1초에 24~30장면뿐이라 0.25배로 틀면 1초에 6~7장면만 바뀌어 끊겨 보인다.
// 그래서 장면을 조금 미리 받아 두고(0.3초쯤 늦게 보여 준다), 앞 장면과 뒤 장면을 섞어 가며 이어 보여 준다.
// 뼈대 선도 앞뒤 두 장면에서 찾은 위치 사이를 이어서 그린다(짐작이 아니라 실제로 찾은 두 위치 사이).
const HAS_VFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
const smoothOn = () => HAS_VFC && $('tSmooth').checked;
let frames = [], results = [], clock = null, fdur = 1/30;
function clearSmooth(){ frames.forEach(f => { if(f.using) f.dead = true; else f.bmp.close(); }); frames = []; results = []; clock = null; }
function onFrame(now, meta){
  video.requestVideoFrameCallback(onFrame);
  if(img || video.paused || !smoothOn() || !acv.width || window.__noauto) return;
  const t = meta.mediaTime, lastF = frames[frames.length - 1];
  if(lastF && t <= lastF.t) return;
  if(lastF && t - lastF.t < 0.2) fdur = fdur*0.7 + (t - lastF.t)*0.3;
  clock = { now: performance.now(), t };
  const f = { t, bmp: null, done: false };
  createImageBitmap(video).then(b => { if(clock === null || video.paused){ b.close(); return; } f.bmp = b; frames.push(f); frames.sort((a, b) => a.t - b.t); if(frames.length > 24){ const o = frames.shift(); if(o.using) o.dead = true; else o.bmp.close(); } }).catch(() => {});
}
if(HAS_VFC) video.requestVideoFrameCallback(onFrame);
// 지금 화면에 보여 줄 시각(영상 시간). 받아 둔 가장 새 장면보다 조금 뒤처지게 잡는다.
function showTime(){
  if(!clock) return null;
  const r = video.playbackRate || 1;
  return clock.t + (performance.now() - clock.now)/1000*r - (fdur*1.6 + (pre ? 0.05*r : Math.max(0.28*r, 0.15)));   // 0.15초: 잠깐 놓친 장면을 앞뒤로 이어 그리려면 뒤 장면 결과가 먼저 나와 있어야 한다
}
// 아직 분석하지 않은 장면 중, 곧 보여 줄 가장 이른 장면을 분석한다 (이미 지나간 장면은 건너뛴다)
async function pump(){
  if(pre){ tick(); return; }
  if(busy || !ready) return;
  const td = showTime(); if(td === null) return;
  const f = frames.find(q => !q.done && q.t >= td - fdur); if(!f) return;
  busy = true; f.using = true;
  try{ await analyze1(f); }catch(e){ console.error(e); window.__aerr = String(e); }
  f.done = true; f.using = false; if(f.dead) f.bmp.close();
  busy = false;
  if(again){ again = false; if(img || video.paused) analyze(); }
}
const lerpP = (p, q, a) => ({ ...p, x: p.x + (q.x - p.x)*a, y: p.y + (q.y - p.y)*a });
function resultAt(td){
  let a = null, b = null;
  for(const r of results){ if(r.tv <= td) a = r; else { b = r; break; } }
  if(!a) return null;                                   // 아직 분석이 안 된 구간: 선 없이 영상만
  // 잠깐(0.3초 안) 놓친 장면은 건너뛰고, 그 앞뒤로 실제로 찾은 두 위치 사이를 이어 그린다
  if(!a.lm || (b && !b.lm)){
    let a2 = null, b2 = null;
    for(const r of results){ if(!r.lm) continue; if(r.tv <= td) a2 = r; else { b2 = r; break; } }
    if(a2 && b2 && b2.tv - a2.tv <= 0.3){ a = a2; b = b2; }
  }
  // 앞뒤 장면 어디에서도 못 찾고 한 장면에서만 잡힌 선은 그리지 않는다 (구경꾼 등에 한 번 번쩍이는 선을 막는다)
  if(a.lm && (!b || !b.lm)){ const i = results.indexOf(a), p = results[i-1]; if(!(p && p.lm) && !(b && b.lm)) return { ...a, lm: null, gaze: null }; }
  if(!b || !a.lm || !b.lm || b.tv - a.tv > 0.4) return (td - a.tv < fdur*1.5) ? a : { ...a, lm: null, gaze: null };
  const k = (td - a.tv)/(b.tv - a.tv), out = { ...a, lm: a.lm.map((p, i) => lerpP(p, b.lm[i], k)) };
  if(a.gaze && b.gaze){ const x = a.gaze.x + (b.gaze.x - a.gaze.x)*k, y = a.gaze.y + (b.gaze.y - a.gaze.y)*k, d = Math.hypot(x, y) || 1; out.gaze = { x: x/d, y: y/d }; }
  return out;
}
function renderSmooth(){
  const td = showTime(); if(td === null || !frames.length) return;
  while(frames.length > 2 && frames[1].t <= td){ const o = frames.shift(); if(o.using) o.dead = true; else o.bmp.close(); }
  const a = frames[0], b = frames[1];
  if(a.t > td && !renderSmooth.started) return;          // 아직 보여 줄 장면이 안 찼다: 원래 영상이 그대로 보인다
  renderSmooth.started = true;
  ctx.setTransform(1,0,0,1,0,0); ctx.globalAlpha = 1;
  ctx.drawImage(a.bmp, 0, 0, cv.width, cv.height);
  if(b && td > a.t){ ctx.globalAlpha = Math.max(0, Math.min(1, (td - a.t)/(b.t - a.t))); ctx.drawImage(b.bmp, 0, 0, cv.width, cv.height); ctx.globalAlpha = 1; }
  ctx.setTransform(fs,0,0,fs,0,0);
  const r = pre ? preAt(td) : resultAt(td); if(r) drawOverlay(acv.width, r);
  drawGhost(td, false);
  window.__sm = { td, n: frames.length, res: results.length, fdur };
}
function stopSmooth(){ clearSmooth(); renderSmooth.started = false; }

async function analyze1(src){   // src: 매끄러운 재생에서 미리 받아 둔 장면 { bmp, t }. 없으면 지금 화면의 장면을 본다.
  if(!img && !video.videoWidth) return;
  const W = acv.width, H = acv.height, tv = img ? 0 : (src ? src.t : video.currentTime);
  const playing = !img && (!video.paused || force || !!window.__forcePlay);
  if(!img){
    const t = tv, dt = t - lastT;
    if(dt < -0.001 || dt > 1){ st = fresh(); }                                   // 멀리 건너뜀: 처음부터 다시 찾는다
    else if(dt > 0.25){ st.lm = null; st.raw = null; st.gv = null; st.miss = Math.max(st.miss, 1); } // 조금 건너뜀: 선을 끌고 오지 않는다
    lastT = t;
  }
  fctx.drawImage(src ? src.bmp : (img || video), 0, 0, frame.width, frame.height);
  actx.drawImage(frame, 0, 0, W, H);
  if(!img) tick();
  if(!ready) return;
  if(pre && !src && !playing){
    const p = preAt(tv);
    if(p.lm){
      const cb = coreBox(p.lm), R = cb.ext/0.8, s = mid(p.lm[11], p.lm[12]), h = mid(p.lm[23], p.lm[24]);
      const rot = dist(s, h) > 4 ? Math.atan2(s.x - h.x, -(s.y - h.y)) : 0, pr = pre;
      const lm = await runPose(cb, R*SCALES[0], rot, LOW);
      if(pr !== pre) return;
      const okNow = lm && agree(p.lm, lm, R*0.3, false), g = okNow ? gazeVec(lm) : null;
      prev = null; last = { lm: okNow ? lm : p.lm, gaze: (g && p.gaze) ? g : p.gaze, tv };
      window.__dbg = { ok: true, pre: true, refined: !!okNow, lm: last.lm, score: lm ? lm.score : 0 };
      msg(''); render(); return;
    }
    // 미리 분석에서 선이 없던 장면은 멈춰도 그리지 않는다(재생 때와 같게. 여기서 새로 찾으면 구경꾼에 선이 붙곤 했다)
    prev = null; last = { lm: null, gaze: null, tv }; window.__dbg = { ok: false, pre: true }; msg(''); render(); return;
  }
  const st0 = st; // 분석하는 동안 영상이 바뀌거나 건너뛰면 st 가 새로 만들어진다. 그때는 이 결과를 버린다.

  // 따라가기: 재생 중에는 라이더 찾기(상자) 대신 앞 장면 뼈대의 위치·속도·도는 속도로 다음 위치를 짐작한다.
  // 라이더 찾기는 서 있는 사람에 맞춰져 있어 점프·플립에서 자주 놓치기 때문이다. 가끔(12장면마다)만 확인용으로 돌린다.
  const dtp = st.c ? tv - st.c.t : 0;
  let tracking = playing && !!st.c && !!st.raw && st.miss <= COAST && dtp > 0 && dtp < 0.35;
  st.chk = tracking ? (st.chk + 1) % 12 : 0;
  const useDet = !tracking || st.chk === 0;
  const { person, bike } = useDet ? findRider(W, H, playing) : { person:null, bike:null };
  if(useDet){
    if(person || bike){ const b = person || bike; st.det = { x:b.x + b.w/2, y:b.y + b.h/2, S:Math.max(b.w, b.h) }; st.detMiss = 0; } else st.detMiss++;
    if(bike){ st.bike = bike; st.bikeMiss = 0; } else if(++st.bikeMiss > 4) st.bike = null;
  }
  const pc = tracking ? { x: st.c.x + st.c.vx*dtp, y: st.c.y + st.c.vy*dtp } : null;
  // 놓치고 있는데 라이더(사람+자전거)가 다른 곳에서 잡히면 따라가기를 그만두고 그쪽으로 간다
  if(tracking && st.miss > 0 && person && bike && Math.hypot(person.x + person.w/2 - pc.x, person.y + person.h/2 - pc.y) > st.c.R) tracking = false;
  if(tracking && st.det){ st.det.x = pc.x; st.det.y = pc.y; }

  const wheels = SHOW_BIKE ? wheelsFor(person, bike || st.bike) : null;

  // target: 어디를(x,y) 얼마 크기로(S) 잘라 볼지와, 그 안에서 몸이 어느 정도 크기(R)로 나와야 정상인지
  let t;
  if(tracking) t = { x: pc.x, y: pc.y, R: st.c.R, S: st.c.R, lo:0.5, hi:1.7, cd:0.6, person:true };
  else if(person){
    const R = Math.max(person.w, person.h);
    t = { x: person.x + person.w/2, y: person.y + person.h/2, R, S: R, lo:0.5, hi:1.7, cd:0.5 };
    if(st.box && st.box.person && st.miss < 3){ const a = 0.6, b = st.box; t.x = b.x + (t.x - b.x)*a; t.y = b.y + (t.y - b.y)*a; t.R = t.S = b.R + (t.R - b.R)*a; }
    t.person = true;
  }
  else if(st.box && st.miss < 3) t = st.box;
  else if(bike){ const m = Math.max(bike.w, bike.h); t = { x: bike.x + bike.w/2, y: bike.y + bike.h*0.2, R: m, S: m*1.5, lo:0.35, hi:1.9, cd:0.9 }; }
  else if(st.detMiss > 0 && playing) t = null;                                    // 재생 중 아무것도 못 찾음: 이 장면은 건너뛴다
  else { const m = Math.max(W, H); t = { x: W/2, y: H/2, R: m, S: m*0.8, lo:0.2, hi:1.2, cd:0.5 }; }
  if(t && t.R < rmin()) t = null;                                                     // 너무 작게 찍힌 사람은 뼈대를 믿을 수 없다 (멀리 있는 구경꾼 등)

  let res = null, runs = 0;
  if(t){
    // 추적 중: 한 번만 돌리고, 모양이 정상이며 바로 앞 장면과 이어지면 받아들인다
    if(tracking){
      // 도는 속도만큼 미리 돌려 놓고 한 번 본다. 안 맞으면 각도·크기·위치를 조금씩 바꿔 몇 번 더 본다.
      const rp = st.rot + st.rotV*dtp, tol = t.R * (0.3 + 0.08*st.miss);
      const good = l => l && sane(l, t), firm = l => l.score >= MINS;
      let lm = await runPose(t, t.S * SCALES[0], rp, LOW); runs++;
      if(st !== st0) return;
      window.__why1 = !lm ? 'score' + window.__ls : !sane(lm, t) ? 'sane' : 'agree';
      let pick = null;
      if(good(lm) && agree(st.raw, lm, tol, true)) pick = { lm, rot: rp };
      else{
        let best = good(lm) ? { lm, rot: rp } : null;
        const alts = [[t, 1.25, rp + 0.5], [t, 1.25, rp - 0.5], [st.c, 1.45, rp]];
        if(st.miss > 0 || deep) alts.push([t, 1.45, rp + 1.05], [t, 1.45, rp - 1.05]);
        for(const [c, sc, r] of alts){
          const l = await runPose(c, t.S * sc, r, LOW); runs++;
          if(st !== st0) return;
          if(good(l) && (!best || l.score > best.lm.score)) best = { lm: l, rot: r };
          if(best && best.lm.score >= 0.7 && agree(st.raw, best.lm, tol, true)) break;
        }
        if(best && (agree(st.raw, best.lm, firm(best.lm) ? tol*1.5 : tol, true) || best.lm.score >= SOLO)) pick = best;
      }
      if(pick){
        const g = gazeVec(pick.lm);
        res = { lm: pick.lm, raw: pick.lm, rot: pick.rot, gv: g, gaze: (g && st.gv && g.x*st.gv.x + g.y*st.gv.y > 0.8) ? g : null };
      }
      else{
        // 짐작한 자리에서 못 찾았다: 바로 라이더 찾기를 돌려, 사람이 잡히면 그 자리에서 다시 찾는다 (짐작이 빗나간 경우)
        const r = findRider(W, H, playing);
        if(r.person){
          const p = r.person, R = Math.max(p.w, p.h), t2 = { x: p.x + p.w/2, y: p.y + p.h/2, R, S: R, lo:0.5, hi:1.7, cd:0.5, person:true };
          st.det = { x: t2.x, y: t2.y, S: R }; st.detMiss = 0;
          if(R >= rmin()){ const q = await search(t2, playing); if(st !== st0) return; runs += q.runs; if(q.lm){ res = q; t = t2; } }
        }
      }
    }
    else if(st.raw && st.miss === 0 && !img){
      const lm = await runPose(t, t.S * SCALES[0], st.rot); runs++;
      if(st !== st0) return;
      window.__why1 = !lm ? 'score' + window.__ls : !sane(lm, t) ? 'sane' : 'agree';
      if(lm && sane(lm, t) && agree(st.raw, lm, t.R * 0.3, true)){
        const g = gazeVec(lm);
        res = { lm, raw: lm, rot: st.rot, gv: g, gaze: (g && st.gv && g.x*st.gv.x + g.y*st.gv.y > 0.8) ? g : null };
      }
    }
    window.__why = res ? 'track' : ((tracking || (st.raw && st.miss === 0 && !img)) ? window.__why1 : 'new');
    if(!res && !(tracking && st.miss < COAST)){ const r = await search(t, playing); if(st !== st0) return; runs += r.runs; if(r.lm) res = r; }
  }
  window.__acv = acv; window.__dbg = { det: useDet, person, bike, target: t, ok: !!res, rot: res && res.rot, gaze: res && res.gaze, lm: res && res.lm, passes, runs, detectIn, wheels, score: res && res.raw.score, poseMs: poseN ? poseMs/poseN : 0 };

  if(res){
    let lm = res.lm;
    if(st.lm && st.miss === 0) lm = lm.map((p,i) => ({ x: st.lm[i].x + (p.x - st.lm[i].x)*0.65, y: st.lm[i].y + (p.y - st.lm[i].y)*0.65, v: p.v }));
    st.lm = lm; st.raw = res.raw; st.gv = res.gv; st.miss = 0; st.box = t;
    const s = mid(res.raw[11], res.raw[12]), h = mid(res.raw[23], res.raw[24]);
    const rot = dist(s, h) > 4 ? Math.atan2(s.x - h.x, -(s.y - h.y)) : res.rot;
    // 다음 장면을 위한 위치·속도·크기·도는 속도
    const cb = coreBox(res.raw), o = st.c, d = o ? tv - o.t : 0, Rn = cb.ext / 0.8;
    if(o && d > 0 && d < 0.35){
      const vx = (cb.x - o.x)/d, vy = (cb.y - o.y)/d, w = angd(rot, st.rot)/d;
      st.c = { x: cb.x, y: cb.y, t: tv, vx: o.vx*0.4 + vx*0.6, vy: o.vy*0.4 + vy*0.6, R: clamp(Rn, o.R*0.96, o.R*1.15) };
      st.rotV = clamp(st.rotV*0.4 + w*0.6, -14, 14);
    }else{ st.c = { x: cb.x, y: cb.y, t: tv, vx: 0, vy: 0, R: Math.max(Rn, t.R*0.8) }; st.rotV = 0; }
    st.rot = rot;
    prev = last; last = { lm, raw: res.raw, gaze: res.gaze, bike: st.bike, wheels, tv };
    if(!hold) msg('');
  }else{
    st.miss++; if(!(tracking && st.miss <= COAST)){ st.raw = null; st.gv = null; st.c = null; }
    if(st.miss > 20){ st.rot = 0; st.lm = null; }
    prev = last; last = { lm: null, gaze: null, bike: bike, wheels, tv };
    if(!src) msg('이 장면에서는 몸을 찾지 못했습니다.');
  }
  if(src){ results.push(last); if(results.length > 40) results.shift(); } else render();
}

// 표시만 다시 그린다 (분석은 다시 하지 않는다)
function render(){
  if(!acv.width) return;
  ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.setTransform(fs,0,0,fs,0,0);   // 선은 분석용 좌표(긴 변 960)로 그리고, 화면에는 원본 크기로 또렷하게 나온다
  drawOverlay(acv.width, shown());
  drawGhost(video.currentTime, video.paused);
  setZoom();
  saveUI();
}
// 재생 중에는 분석이 영상보다 조금 늦으므로, 앞의 두 결과로 움직임을 이어서 지금 장면의 위치를 짐작해 그린다
function shown(){
  if(pre && !img && !video.paused) return preAt(video.currentTime);
  if(!last || img || video.paused || !prev) return last;
  const gap = last.tv - prev.tv; if(!(gap > 0.01 && gap < 0.4)) return last;
  const a = Math.max(0, Math.min(1.5, (video.currentTime - last.tv) / gap)); if(a === 0) return last;
  const mv = (p, q) => ({ ...p, x: p.x + (p.x - q.x)*a, y: p.y + (p.y - q.y)*a });
  const out = { ...last };
  if(last.lm && prev.lm) out.lm = last.lm.map((p, i) => mv(p, prev.lm[i]));
  if(last.wheels && prev.wheels && last.wheels.length === prev.wheels.length) out.wheels = last.wheels.map((p, i) => mv(p, prev.wheels[i]));
  if(last.bike && prev.bike) out.bike = mv(last.bike, prev.bike);
  return out;
}

// ---------- 관절 고치기와 고스트 ----------
// 분석이 끝난 뒤 멈춘 장면에서 관절 점을 끌면 각도가 바뀐다(선 길이는 그대로). 고친 자세는 '고스트'(주황 선)로 따로 그린다.
// 관절을 처음 움직인 장면부터 "여기까지 고치기"를 누른 장면까지만 고친 각도로 움직이고, 그 앞뒤는 라이더와 똑같이 움직인다.
// 고친 내용은 "원래 동작에서 얼마나 달라졌는지"(골반 자리, 뼈마다 돌린 각도)로 기억해서, 구간 안의 다른 장면에도 같은 만큼 적용한다.
const HEAD = [0,1,2,3,4,5,6,7,8,9,10];
const ARM = [{ s:11, e:13, w:15, h:[17,19,21] }, { s:12, e:14, w:16, h:[18,20,22] }];
const LEG = [{ h:23, k:25, a:27, f:[29,31] }, { h:24, k:26, a:28, f:[30,32] }];
const DKEYS = ['px','py','sp','hd','ua0','fa0','ua1','fa1','th0','sh0','th1','sh1'];
const HANDLES = [0,11,12,13,14,15,16,23,24,25,26,27,28];
const RAMP = 6;                                          // 구간의 시작과 끝에서 이 장면 수만큼에 걸쳐 부드럽게 바뀐다
const okP = p => !!p && isFinite(p.x) && isFinite(p.y);
const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const rotP = (p, c, t) => { const s = Math.sin(t), k = Math.cos(t), x = p.x - c.x, y = p.y - c.y; return { ...p, x: c.x + x*k - y*s, y: c.y + x*s + y*k }; };
const bodyR = lm => Math.max(20, dist(mid(lm[11], lm[12]), mid(lm[23], lm[24])));   // 몸통 길이(크기 기준)
const zeroD = () => Object.fromEntries(DKEYS.map(k => [k, 0]));
const O0 = { x: 0, y: 0 };

// 원래 자세 lm 에 고친 만큼 D 를 적용한 자세. 뼈 길이는 lm 의 길이 그대로다.
function applyD(lm, D){
  const R = bodyR(lm), J = lm.map(p => okP(p) ? { ...p } : p), P = mid(lm[23], lm[24]), N = mid(lm[11], lm[12]);
  const d = { x: D.px*R, y: D.py*R }, mv = (i, v) => { if(okP(J[i])){ J[i].x = v.x; J[i].y = v.y; } };
  const P2 = { x: P.x + d.x, y: P.y + d.y }, N2 = rotP({ x: N.x + d.x, y: N.y + d.y }, P2, D.sp);
  for(const i of [23,24]) if(okP(lm[i])) mv(i, { x: lm[i].x + d.x, y: lm[i].y + d.y });
  for(const i of [11,12]) if(okP(lm[i])){ const v = rotP({ x: lm[i].x - N.x, y: lm[i].y - N.y }, O0, D.sp); mv(i, { x: N2.x + v.x, y: N2.y + v.y }); }
  for(const i of HEAD) if(okP(lm[i])){ const v = rotP({ x: lm[i].x - N.x, y: lm[i].y - N.y }, O0, D.hd); mv(i, { x: N2.x + v.x, y: N2.y + v.y }); }
  const chain = (a, b, t) => { if(!okP(lm[a]) || !okP(lm[b])) return; const v = rotP({ x: lm[b].x - lm[a].x, y: lm[b].y - lm[a].y }, O0, t); mv(b, { x: J[a].x + v.x, y: J[a].y + v.y }); };
  ARM.forEach((m, k) => { chain(m.s, m.e, D['ua'+k]); chain(m.e, m.w, D['fa'+k]); m.h.forEach(i => chain(m.w, i, D['fa'+k])); });
  LEG.forEach((m, k) => { chain(m.h, m.k, D['th'+k]); chain(m.k, m.a, D['sh'+k]); m.f.forEach(i => chain(m.a, i, D['sh'+k])); });
  return J;
}
// 고친 자세 J 가 원래 자세 lm 에서 얼마나 달라졌는지
function deriveD(lm, J){
  const R = bodyR(lm), P = mid(lm[23], lm[24]), N = mid(lm[11], lm[12]), P2 = mid(J[23], J[24]), N2 = mid(J[11], J[12]);
  const da = (a0, b0, a1, b1) => angd(ang(a1, b1), ang(a0, b0));
  const D = { px: (P2.x - P.x)/R, py: (P2.y - P.y)/R, sp: da(P, N, P2, N2), hd: da(N, lm[0], N2, J[0]) };
  ARM.forEach((m, k) => { D['ua'+k] = da(lm[m.s], lm[m.e], J[m.s], J[m.e]); D['fa'+k] = da(lm[m.e], lm[m.w], J[m.e], J[m.w]); });
  LEG.forEach((m, k) => { D['th'+k] = da(lm[m.h], lm[m.k], J[m.h], J[m.k]); D['sh'+k] = da(lm[m.k], lm[m.a], J[m.k], J[m.a]); });
  return D;
}
// i 번째 장면에 적용할 '고친 만큼'. 고친 구간 밖이면 null.
function dAt(i){
  let out = null;
  for(const g of fix.ranges){
    const ks = Object.keys(g.keys).map(Number).sort((a, b) => a - b); if(!ks.length) continue;
    const e = g.e == null ? 1e9 : g.e; if(i <= g.s - RAMP || i >= e + RAMP) continue;
    let w = i < g.s ? (i - (g.s - RAMP))/RAMP : i > e ? ((e + RAMP) - i)/RAMP : 1; w = w*w*(3 - 2*w);
    let a = ks[0], b = ks[ks.length - 1];
    for(const k of ks) if(k <= i) a = k;
    for(let q = ks.length - 1; q >= 0; q--) if(ks[q] >= i) b = ks[q];
    if(i <= ks[0]) a = b = ks[0]; else if(i >= ks[ks.length - 1]) a = b = ks[ks.length - 1];
    const t = a === b ? 0 : (i - a)/(b - a), A = g.keys[a], B = g.keys[b];
    out = out || zeroD(); for(const k of DKEYS) out[k] += (A[k] + (B[k] - A[k])*t)*w;
  }
  return out;
}
const idxAt = t => Math.max(0, Math.min(pre.n - 1, Math.round((t - pre.a)/PSTEP - 0.5)));
function ghostScale(){   // 고스트를 얼마나 띄울지 정하는 크기: 앞뒤 10장면의 몸통 길이 평균(자세가 바뀔 때 고스트가 좌우로 흔들리지 않게)
  if(pre.gs) return pre.gs;
  const n = pre.n, raw = pre.T.map(c => c ? bodyR(c.lm) : 0), gs = new Array(n).fill(0);
  for(let i = 0; i < n; i++){ let s = 0, c = 0; for(let j = Math.max(0, i - 10); j <= Math.min(n - 1, i + 10); j++) if(raw[j]){ s += raw[j]; c++; } gs[i] = c ? s/c : 0; }
  return pre.gs = gs;
}
// 고스트 자리(자동): 장면마다 정한다. 옆에서 찍힌 장면이고 뒤쪽(얼굴이 향한 쪽의 반대)에 자리가 있으면 뒤에 따로 세우고,
// 자리가 모자라면 그만큼 당겨 오고, 자리가 거의 없거나 앞·뒤에서 찍힌 장면이면 라이더 위에 겹친다. 자리가 바뀔 때는 몇 장면에 걸쳐 옮겨 간다.
function ghostOff(){
  if(pre.go) return pre.go;
  const n = pre.n, gs = ghostScale(), W = acv.width, raw = new Array(n).fill(0);
  const avg = (arr, i, r) => { let s = 0, c = 0; for(let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) if(pre.T[j]){ s += arr[j]; c++; } return c ? s/c : 0; };
  const wide = pre.T.map(c => c ? dist(c.lm[11], c.lm[12]) / bodyR(c.lm) : 0), face = pre.T.map(c => c ? Math.sign(c.lm[0].x - mid(c.lm[11], c.lm[12]).x) : 0);
  for(let i = 0; i < n; i++){
    const c = pre.T[i]; if(!c) continue;
    if(avg(wide, i, 10) > 0.5) continue;                       // 앞·뒤에서 찍힌 장면(어깨가 넓게 보임): 겹친다
    const dir = avg(face, i, 20) >= 0 ? -1 : 1;                // 얼굴이 향한 쪽의 반대(뒤)
    let x0 = 1e9, x1 = -1e9; for(const k of HANDLES){ x0 = Math.min(x0, c.lm[k].x); x1 = Math.max(x1, c.lm[k].x); }
    const room = dir < 0 ? x0 - W*0.02 : W*0.98 - x1, off = Math.min(2.3*gs[i], room);
    raw[i] = off >= 1.2*gs[i] ? dir*off : 0;                   // 이보다 가까우면 반쯤 겹쳐 헷갈리므로 아예 겹친다
  }
  return pre.go = raw.map((_, i) => avg(raw, i, 6));
}
function offAt(i){ const v = $('gPos').value, s = ghostScale()[i]; return v === 'over' ? 0 : v === 'L' ? -2.3*s : v === 'R' ? 2.3*s : ghostOff()[i]; }
function ghostLm(i){ const c = pre.T[i]; if(!c) return null; const D = dAt(i); return { lm: D ? applyD(c.lm, D) : c.lm, on: !!D, s: ghostScale()[i], off: offAt(i) }; }
function ghostAt(t){
  const x = (t - pre.a)/PSTEP - 0.5, i = Math.max(0, Math.min(pre.n - 1, Math.floor(x))), k = Math.max(0, Math.min(1, x - i)), a = ghostLm(i), b = i + 1 < pre.n ? ghostLm(i + 1) : null;
  if(a && b) return { lm: lerpLm(a.lm, b.lm, k), on: a.on || b.on, s: a.s + (b.s - a.s)*k, off: a.off + (b.off - a.off)*k };
  return k < 0.5 ? a : b;
}
function drawGhost(t, paused){
  if(!pre || img || !fix.ranges.length || !$('tGhost').checked) return;
  const g = paused ? ghostLm(idxAt(t)) : ghostAt(t); if(!g || !g.lm) return;
  const w = Math.max(2.5, acv.width/260), c1 = '#FFB020', c2 = '#FFE2A8', apart = Math.abs(g.off) > 0.3*g.s;
  const draw = (lm, dash) => {
    [...BONES_C, ...BONES_L, ...BONES_R].forEach(([a, b]) => { if(okP(lm[a]) && okP(lm[b])) line(lm[a], lm[b], c1, w, dash); });
    line(mid(lm[11], lm[12]), lm[0], c1, w, dash);
    [11,12,13,14,15,16,23,24,25,26,27,28].forEach(i => dot(lm[i], c2, w*1.2)); dot(lm[0], c2, w*1.9);
  };
  if(apart) draw(g.lm.map(p => okP(p) ? { ...p, x: p.x + g.off } : p));     // 라이더 뒤에 따로
  if(g.on && (!apart || paused)) draw(g.lm, [w*2.5, w*2]);                  // 겹쳐 보기, 또는 멈춰서 고치는 중: 라이더 위에 고친 자세를 점선으로
}

// 고친 내용 기억하기
function fixUI(){
  const open = fix.ranges.some(g => g.e == null), n = fix.ranges.length;
  $('fixEnd').hidden = !open; $('fixClear').hidden = !n;
  $('fixT').textContent = (open ? '고치는 중입니다. 원래 동작으로 돌아와도 되는 장면에서 "여기까지 고치기"를 눌러 주세요.' : n ? '고친 구간 ' + n + '개. 재생하면 고스트가 고친 자세로 움직입니다.' : '재생을 멈추고 관절 점을 끌면 각도가 바뀝니다. 선 길이는 바뀌지 않습니다.')
    + (undoS.length ? ' 잘못 움직였으면 Ctrl+Z 로 한 단계씩 되돌립니다.' : '');
}
// 되돌리기(Ctrl+Z): 관절을 한 번 끌 때마다(누르고 떼기까지가 한 단계), "여기까지 고치기", "고친 것 지우기"를 누르기 직전의 상태를 쌓아 두고 하나씩 꺼낸다.
function pushUndo(){ undoS.push(JSON.stringify(fix.ranges)); if(undoS.length > UNDO_MAX) undoS.shift(); }
function undoFix(){
  if(!undoS.length || drag) return false;
  fix = { ranges: JSON.parse(undoS.pop()) }; fixUI();
  if(video.paused){ zoomIdx = -2; render(); }
  return true;
}
function resetFix(keepUndo){ fix = { ranges: [] }; drag = null; if(!keepUndo) undoS = []; fixUI(); }
function setKey(i, D){
  let g = fix.ranges.find(g => i >= g.s && i <= (g.e == null ? 1e9 : g.e));
  if(!g){ g = fix.ranges.find(g => g.e == null); if(g) g.s = Math.min(g.s, i); else { g = { s: i, e: null, keys: {} }; fix.ranges.push(g); } }
  g.keys[i] = D; fixUI();
}
$('fixEnd').onclick = () => {
  const g = fix.ranges.find(g => g.e == null); if(!g || !pre) return;
  pushUndo(); g.e = Math.max(idxAt(video.currentTime), ...Object.keys(g.keys).map(Number)); fixUI(); render();
};
$('fixClear').onclick = () => { if(fix.ranges.length) pushUndo(); resetFix(true); render(); };
document.addEventListener('keydown', e => {
  if(!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || (e.key || '').toLowerCase() !== 'z' && e.code !== 'KeyZ') return;
  const t = e.target; if(t && (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' && /^(text|search|number|email|url|password)$/i.test(t.type))) return;
  if(undoFix()) e.preventDefault();
});
['tGhost','gPos'].forEach(id => $(id).onchange = () => { if(video.paused) render(); });

// 끌기: 팔꿈치·손목·무릎·발목·머리는 위쪽 관절을 축으로 돈다. 어깨는 골반을 축으로 몸통이 돌고, 골반은 통째로 옮겨진다.
// 어깨·골반을 움직일 때는 손(핸들)과 발(페달)의 자리를 그대로 두고 팔꿈치·무릎이 따라 굽는다. 닿지 않을 만큼 멀어지면 손·발이 따라온다.
function ik(J, lm, r, m, e, tgt, side, foll){
  if(!okP(J[r]) || !okP(J[m]) || !okP(J[e])) return;
  const l1 = dist(lm[r], lm[m]), l2 = dist(lm[m], lm[e]), R = J[r], dx = tgt.x - R.x, dy = tgt.y - R.y, d = Math.hypot(dx, dy) || 1e-6, ux = dx/d, uy = dy/d;
  const dd = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(l1 + l2 - 0.01, d)), a = (l1*l1 - l2*l2 + dd*dd)/(2*dd), h = Math.sqrt(Math.max(0, l1*l1 - a*a));
  const oe = { x: J[e].x, y: J[e].y }, oa = ang(J[m], J[e]);
  J[m].x = R.x + ux*a - uy*h*side; J[m].y = R.y + uy*a + ux*h*side;
  J[e].x = R.x + ux*dd; J[e].y = R.y + uy*dd;
  const t = angd(ang(J[m], J[e]), oa);
  foll.forEach(i => { if(okP(J[i])){ const v = rotP({ x: J[i].x - oe.x, y: J[i].y - oe.y }, O0, t); J[i].x = J[e].x + v.x; J[i].y = J[e].y + v.y; } });
}
function dragTo(p){
  if(!drag.moved) pushUndo();                            // 한 번 끌기(누르고 떼기까지)를 되돌리기 한 단계로
  const { J, lm, h } = drag, P = mid(J[23], J[24]), N = mid(J[11], J[12]);
  const rotSet = (ids, c0, t) => { const c = { x: c0.x, y: c0.y }; ids.forEach(i => { if(okP(J[i])){ const q = rotP(J[i], c, t); J[i].x = q.x; J[i].y = q.y; } }); };
  const turn = (c, grab) => angd(ang(c, p), ang(c, grab));
  const armIK = () => ARM.forEach((m, k) => ik(J, lm, m.s, m.e, m.w, drag.wr[k], drag.as[k], m.h));
  if(h === 23 || h === 24){
    const dx = p.x - drag.last.x, dy = p.y - drag.last.y;
    [23,24,11,12,...HEAD].forEach(i => { if(okP(J[i])){ J[i].x += dx; J[i].y += dy; } });
    LEG.forEach((m, k) => ik(J, lm, m.h, m.k, m.a, drag.an[k], drag.ls[k], m.f)); armIK();
  }
  else if(h === 11 || h === 12){ rotSet([11,12,...HEAD], P, turn(P, J[h])); armIK(); }
  else if(h === 0) rotSet(HEAD, N, turn(N, J[0]));
  else for(let k = 0; k < 2; k++){
    const a = ARM[k], l = LEG[k];
    if(h === a.e) rotSet([a.e, a.w, ...a.h], J[a.s], turn(J[a.s], J[a.e]));
    if(h === a.w) rotSet([a.w, ...a.h], J[a.e], turn(J[a.e], J[a.w]));
    if(h === l.k) rotSet([l.k, l.a, ...l.f], J[l.h], turn(J[l.h], J[l.k]));
    if(h === l.a) rotSet([l.a, ...l.f], J[l.k], turn(J[l.k], J[l.a]));
  }
  drag.last = p; drag.moved = true; setKey(drag.i, deriveD(lm, J)); render();
}
// 라이더 크게 보기: 멈춘 장면에서 라이더가 작게 찍혔으면 관절을 집기 어렵다. 라이더를 화면 가운데로 크게 당겨 보여 준다(재생하면 원래대로).
let zoomOn = false, zoomIdx = -1;
function setZoom(){
  const off = () => { if(zoomIdx !== -1){ zoomIdx = -1; video.style.transform = cv.style.transform = ''; } };
  if(!zoomOn || !pre || img || !video.paused || hold || trimming) return off();
  const i = idxAt(video.currentTime), c = pre.T[i]; if(!c) return off();
  if(drag || i === zoomIdx) return; zoomIdx = i;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for(const k of HANDLES){ const p = c.lm[k]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const r = $('wrap').getBoundingClientRect(), u = r.width/acv.width, S = Math.max(1, Math.min(6, 0.55*acv.height/Math.max(20, y1 - y0), 0.7*acv.width/Math.max(20, x1 - x0)));
  const tx = Math.min(0, Math.max(r.width*(1 - S), r.width/2 - (x0 + x1)/2*u*S)), ty = Math.min(0, Math.max(r.height*(1 - S), r.height/2 - (y0 + y1)/2*u*S));
  video.style.transformOrigin = cv.style.transformOrigin = '0 0';
  video.style.transform = cv.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + S.toFixed(3) + ')';
}
$('zoomR').onclick = () => { zoomOn = !zoomOn; zoomIdx = -2; $('zoomR').textContent = zoomOn ? '원래 크기로 보기' : '라이더 크게 보기'; if(zoomOn && !video.paused) video.pause(); setZoom(); };
const evPt = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left)/r.width*acv.width, y: (e.clientY - r.top)/r.height*acv.height, k: acv.width/r.width }; };
$('wrap').addEventListener('pointerdown', e => {
  if(trimming || hold || img || !pre || !video.paused || e.target.id === 'zoom') return;
  const i = idxAt(video.currentTime), c = pre.T[i]; if(!c) return;
  const p = evPt(e), J = applyD(c.lm, dAt(i) || zeroD()); let best = -1, bd = Math.max(22*p.k, bodyR(c.lm)*0.18);
  for(const h of HANDLES){ const d = dist(p, J[h]); if(d < bd){ bd = d; best = h; } }
  if(best < 0) return;
  const side = (r, m, q) => Math.sign((J[q].x - J[r].x)*(J[m].y - J[r].y) - (J[q].y - J[r].y)*(J[m].x - J[r].x)) || 1;
  drag = { i, h: best, J, lm: c.lm, last: p, moved: false,
    wr: ARM.map(m => ({ x: J[m.w].x, y: J[m.w].y })), an: LEG.map(m => ({ x: J[m.a].x, y: J[m.a].y })),
    as: ARM.map(m => side(m.s, m.e, m.w)), ls: LEG.map(m => side(m.h, m.k, m.a)) };
  try{ $('wrap').setPointerCapture(e.pointerId); }catch(_){}
  e.preventDefault();
});
$('wrap').addEventListener('pointermove', e => { if(!drag) return; if(!video.paused || !(e.buttons & 1) && e.pointerType === 'mouse'){ drag = null; return; } const p = evPt(e); if(!drag.moved && dist(p, drag.last) < 1) return; dragTo(p); e.preventDefault(); });
['pointerup','pointercancel'].forEach(ev => $('wrap').addEventListener(ev, e => { drag = null; try{ $('wrap').releasePointerCapture(e.pointerId); }catch(_){} }));
$('wrap').addEventListener('touchmove', e => { if(drag) e.preventDefault(); }, { passive: false });
window.__fix = () => fix; window.__undo = () => undoS.length; window.__ghost = { applyD, deriveD, dAt, ghostLm, ghostOff, setKey, ghostAt, drawGhost, renderSmooth: () => renderSmooth(), loop: () => loop };

// ---------- 그리기 ----------
const BONES_L = [[11,13],[13,15],[23,25],[25,27],[27,31]];
const BONES_R = [[12,14],[14,16],[24,26],[26,28],[28,32]];
const BONES_C = [[11,12],[23,24],[11,23],[12,24]];
function line(a, b, color, w, dash){ ctx.beginPath(); ctx.setLineDash(dash || []); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.stroke(); ctx.setLineDash([]); }
function dot(p, color, r){ ctx.beginPath(); ctx.arc(p.x,p.y,r,0,Math.PI*2); ctx.fillStyle = color; ctx.fill(); }

function drawBikeBox(b, W){
  const c = '#FFB020', l = Math.min(b.w, b.h) * 0.18, w = Math.max(2, W/400);
  [[b.x,b.y,1,1],[b.x+b.w,b.y,-1,1],[b.x,b.y+b.h,1,-1],[b.x+b.w,b.y+b.h,-1,-1]].forEach(([x,y,dx,dy]) => { line({x,y},{x:x+dx*l,y},c,w); line({x,y},{x,y:y+dy*l},c,w); });
}
const inBox = (p, b, m) => p.x > b.x - b.w*m && p.x < b.x + b.w*(1+m) && p.y > b.y - b.h*m && p.y < b.y + b.h*(1+m);

function drawOverlay(W, last){
  if(!last) return;
  // 자전거 상자는 확신이 낮으면(뒤집힌 자전거에서 바퀴 하나만 잡히는 경우 등) 그리지 않는다
  const lm = last.lm, bike = last.bike && last.bike.score >= 0.4 ? last.bike : null;
  if(SHOW_BIKE && bike) drawBikeBox(bike, W);
  if(SHOW_BIKE && last.wheels){
    // 바퀴: 영상에서 직접 찾은 원. 밝은 배경에서도 보이게 어두운 선을 먼저 깐다
    const c = '#FFB020', ww = Math.max(2.5, W/260), wl = last.wheels;
    const circ = (q, col, lw) => { ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI*2); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke(); };
    if(wl.length === 2){ line(wl[0], wl[1], 'rgba(5,7,13,.55)', ww*2); line(wl[0], wl[1], c, ww); }
    wl.forEach(q => { circ(q, 'rgba(5,7,13,.55)', ww*2.2); circ(q, c, ww*1.2); dot(q, c, ww*1.6); });
  }
  if(!lm) return;
  const w = Math.max(2.5, W/260), r = w*1.2;
  if(SHOW_BIKE && bike){
    // 핸들·페달 추정선은 자전거가 실제로 잡혔고, 손과 발이 그 자전거 근처에 있을 때만 그린다
    const c = '#FFB020', hands = mid(lm[15], lm[16]), feet = mid(lm[31], lm[32]);
    const ext = (a,b,f) => [{ x:a.x + (a.x-b.x)*f, y:a.y + (a.y-b.y)*f }, { x:b.x + (b.x-a.x)*f, y:b.y + (b.y-a.y)*f }];
    const hOk = inBox(hands, bike, 0.35), fOk = inBox(feet, bike, 0.35);
    if(hOk){ const [a,b] = ext(lm[15], lm[16], 0.25); line(a,b,c,w*1.3); dot(hands, c, r*1.3); }
    if(fOk){ const [a,b] = ext(lm[31], lm[32], 0.15); line(a,b,c,w*1.3); dot(feet, c, r*1.3); }
    if(hOk && fOk) line(hands, feet, c, w, [w*3, w*2.5]);
  }
  if($('tBody').checked){
    BONES_C.forEach(([a,b]) => line(lm[a], lm[b], '#D9EBFD', w));
    BONES_L.forEach(([a,b]) => line(lm[a], lm[b], '#A2CAFC', w));
    BONES_R.forEach(([a,b]) => line(lm[a], lm[b], '#3D6BFF', w));
    const neck = mid(lm[11], lm[12]); line(neck, lm[0], '#D9EBFD', w);
    [11,12,13,14,15,16,23,24,25,26,27,28].forEach(i => dot(lm[i], '#f4f8ff', r));
    dot(lm[0], '#f4f8ff', r*1.6);
  }
  if($('tGaze').checked && last.gaze){
    const body = dist(mid(lm[11], lm[12]), mid(lm[23], lm[24]));
    const L = Math.max(body * 2.2, 60), ux = last.gaze.x, uy = last.gaze.y, s = lm[0], e = { x: s.x + ux*L, y: s.y + uy*L };
    line(s, e, '#5fe3a1', w, [w*2.5, w*2]);
    const hx = -uy, hy = ux, hl = w*4;
    ctx.beginPath(); ctx.moveTo(e.x + ux*hl, e.y + uy*hl); ctx.lineTo(e.x + hx*hl*0.6, e.y + hy*hl*0.6); ctx.lineTo(e.x - hx*hl*0.6, e.y - hy*hl*0.6); ctx.closePath(); ctx.fillStyle = '#5fe3a1'; ctx.fill();
  }
}

// ---------- 고스트 영상 저장 (2026-12-11) ----------
// 정한 구간을 처음부터 끝까지 한 장면씩 넘기며, 영상 + 뼈대 선 + 시선 + 고스트를 한 장에 그려 mp4 로 묶는다.
// 화면 녹화가 아니라서 원본 화질(긴 변 1920까지)이고 끊기지 않는다. 느린 속도로 저장할 때는 앞뒤 장면을 섞어 부드럽게 잇는다.
// 화면에 켜 둔 표시(몸 뼈대·시선·고스트)를 그대로 따른다. 영상은 이 기기 안에서만 만들어진다.
const MB_URL = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.7/+esm';
let saving = false;
function saveUI(){ const c = $('saveC'); if(!c) return; c.hidden = !(pre && !img && hasVideo()); $('saveGo').disabled = saving; $('saveGo').textContent = saving ? '만드는 중' : '영상 저장'; }
const seekV = (v, t) => new Promise((res, rej) => {
  const done = () => { v.removeEventListener('seeked', done); clearTimeout(to); res(); };
  const to = setTimeout(() => { v.removeEventListener('seeked', done); rej(new Error('장면 넘기기가 멈췄습니다. 새로 고침한 뒤 다시 해 주세요.')); }, 8000);
  v.addEventListener('seeked', done); v.currentTime = t;
});
async function saveGhost(){
  if(saving || !pre || img || !hasVideo()) return;
  saving = true; saveUI(); video.pause();
  const P = pre, sp = parseFloat($('saveSp').value) || 0.5, a = P.a, n = P.n, t0 = performance.now();
  const say = t => $('saveT').textContent = t;
  let out = null, v2 = null; const cache = new Map();
  try{
    if(!('VideoEncoder' in window)) throw new Error('noenc');
    say('저장 도구를 불러오는 중입니다.');
    const MB = await import(MB_URL);
    if(!(await MB.canEncode('avc'))) throw new Error('noenc');
    const W = frame.width & ~1, H = frame.height & ~1, s = W / acv.width;   // mp4 는 가로세로가 짝수여야 한다
    const oc = document.createElement('canvas'); oc.width = W; oc.height = H;
    const octx = oc.getContext('2d');
    out = new MB.Output({ format: new MB.Mp4OutputFormat(), target: new MB.BufferTarget() });
    const src = new MB.CanvasSource(oc, { codec: 'avc', bitrate: MB.QUALITY_MEDIUM || new MB.Quality('medium') });   // high 는 720x1280 15초에 25MB 라 손님 폰으로 받기 무겁다
    out.addVideoTrack(src);
    await out.start();
    v2 = document.createElement('video'); v2.muted = true; v2.playsInline = true; v2.preload = 'auto';
    const opened = new Promise((res, rej) => { v2.onloadeddata = res; v2.onerror = () => rej(new Error('영상을 다시 열지 못했습니다.')); });
    v2.src = video.currentSrc || video.src; await opened;
    const grab = async j => {   // j 번째 장면(분석과 같은 1/30초 칸)의 그림
      if(cache.has(j)) return cache.get(j);
      await seekV(v2, a + (j + 0.5)*PSTEP);
      const bm = await createImageBitmap(v2); cache.set(j, bm);
      for(const k of [...cache.keys()]) if(k < j - 1){ cache.get(k).close(); cache.delete(k); }
      return bm;
    };
    const FPS = 30, dt = 1/FPS, du = dt*sp/PSTEP;          // 저장 영상 한 장면마다 원본에서 나아가는 칸 수
    const total = Math.floor((n - 1)/du) + 1;
    for(let k = 0; k < total; k++){
      if(pre !== P) throw new Error('저장하는 중에 영상이나 분석이 바뀌었습니다. 다시 해 주세요.');
      const u = k*du, j = Math.min(n - 1, Math.floor(u)), f = u - j, te = a + (u + 0.5)*PSTEP;
      octx.setTransform(1,0,0,1,0,0); octx.globalAlpha = 1;
      octx.drawImage(await grab(j), 0, 0, W, H);
      if(f > 0.01 && j + 1 < n){ const B = await grab(j + 1); octx.globalAlpha = f; octx.drawImage(B, 0, 0, W, H); octx.globalAlpha = 1; }
      const keep = ctx; ctx = octx;
      try{ ctx.setTransform(s,0,0,s,0,0); drawOverlay(acv.width, preAt(te)); drawGhost(te, false); }finally{ ctx = keep; }
      await src.add(k*dt, dt);
      if(k % 10 === 0) say('영상을 만드는 중입니다. ' + Math.round(k/total*100) + '% · 끝날 때까지 이 창을 닫지 마세요.');
    }
    say('파일로 묶는 중입니다.');
    await out.finalize();
    const blob = new Blob([out.target.buffer], { type: 'video/mp4' });
    const url = URL.createObjectURL(blob), el = document.createElement('a'), d = new Date(), p2 = x => String(x).padStart(2, '0');
    el.href = url; el.download = 'ruppell-ghost-' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes()) + '.mp4';
    document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(url), 120000);
    window.__saved = { bytes: blob.size, frames: total, w: W, h: H, sp, sec: +((performance.now() - t0)/1000).toFixed(1), name: el.download };
    say('저장했습니다(' + (blob.size/1048576).toFixed(1) + 'MB, ' + (total/FPS).toFixed(1) + '초). 내려받은 파일을 확인해 주세요.');
  }catch(e){
    console.error(e); window.__serr = String(e && e.stack || e);
    say(e && e.message === 'noenc' ? '이 브라우저에서는 영상을 저장할 수 없습니다. 크롬에서 열어 주세요.' : '저장하지 못했습니다. ' + String(e && e.message || e).slice(0, 100));
    try{ if(out && out.state !== 'finalized') await out.cancel(); }catch(_){}
  }finally{
    cache.forEach(b => b.close()); cache.clear();
    if(v2){ v2.removeAttribute('src'); v2.load(); }
    saving = false; saveUI();
  }
}
$('saveGo').onclick = () => saveGhost();
