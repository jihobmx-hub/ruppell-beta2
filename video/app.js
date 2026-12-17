// RUPPELL VIDEO SYSTEM. 구조와 고칠 때 주의할 점은 저장소의 CLAUDE.md · ARCHITECTURE.md 를 먼저 읽는다.
import { SAVE_Q, SAVE_MAX_MB, settle, timeOff, canDirect, poseTime, routeGuard, routeOf } from './save-plan.js';
import { SAVE_ERR, SaveError, errOf, errText, whyText } from './save-err.js';
import { watchFrames, closeV, seekShown as seekShown0, seekSave } from './save-seek.js';
import { DKEYS, angd, mixD } from './fix-math.js';
import { CORE, KEY, coreBox, agree, lerpLm, buildSegs, chooseSegs, pickFrom, fillGaps, trackIds, smoothOut, joined, countRiders, boxOf, sameBox, keysOnTrack, cellAt, cellTime } from './track-math.js';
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
let preNote = '';   // 미리 분석이 남긴 안내(고른 라이더를 못 찾음 등). 다른 안내가 없을 때 계속 보인다 → 재생·넘기기로 지워지지 않는다(5차: 뜨자마자 지워지던 것). 분석을 다시 하면 지운다
const msg = t => $('msg').textContent = t || window.__lerrShort || preNote || '';   // 오류가 난 적이 있으면 그 안내는 지우지 않는다
let pose, detector, ready = false, lastT = -1;
const fresh = () => ({ det:null, detMiss:99, scanWait:0, solo:0, box:null, rot:0, lm:null, raw:null, gv:null, miss:99, bike:null, bikeMiss:99, tryIdx:0, wh:null, c:null, rotV:0, chk:0 });
let st = fresh();
const SHOW_BIKE = false; // 자전거 선(바퀴·상자·핸들/페달)은 감독님 결정으로 끔(2026-12-08). 몸·관절·시선에 집중한다. 코드는 남겨 둔다.
let prev = null; // 그 앞 결과 (재생 중 선을 부드럽게 잇는 데 쓴다)
let last = null; // 마지막 분석 결과 (표시 켜고 끄기 때 다시 분석하지 않고 다시 그리기만 한다)

// ---------- 분석 도구(라이브러리·모델) 받기 ----------
// 이 화면을 열기만 해서는 아무것도 받지 않는다. 영상(사진)을 고르면 그때 받는다. 한 번 받은 모델은 브라우저 보관함(Cache Storage)에 두고 다시 쓴다.
// 주소·버전·파일 크기·지문(sha256)은 여기 한 곳에서 관리한다. 모델 파일을 바꾸면 bytes 와 sha 를 같이 바꾼다(바꾸면 보관함의 옛 파일은 자동으로 안 쓰인다).
const LIB = {
  ort:     'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.min.mjs',
  ortWasm: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/',
  mp:      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/vision_bundle.mjs',
  mpWasm:  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm',
};
let ort = null, FilesetResolver = null, ObjectDetector = null;
// 모델 파일이 있는 곳. 이 app.js 파일 옆의 models/ 폴더를 가리킨다(화면 주소가 아니라 이 파일 기준이라, 다른 화면에 넣어도 그대로 동작한다).
// 모델을 다른 저장소(예: Cloudflare R2)로 옮기면 이 한 줄을 그 주소로 바꾸고(끝에 / 를 붙인다), index.html 의 connect-src 에도 그 주소를 넣는다.
const MODEL_BASE = new URL('models/', import.meta.url).href;
const MODEL_CACHE = 'ruppell-models-2', MODEL_CACHE_OLD = ['ruppell-models-1'];
const MODELS = {
  // 빠른 모델(rtmpose-m, 입력 192x256)
  m:   { name: 'm-256', url: MODEL_BASE + 'rtmpose-m-halpe26.onnx', bytes: 55685444, sha: '26f3a19e61304a600dfb82d1001d41d24343b89fc70a33ffc84657e0b0bf2ecf', size: [192, 256] },
  // 정밀 모델(rtmpose-l, 입력 288x384): 거꾸로 된 자세·가려진 자세를 더 잘 찾는다. 깃허브는 파일 하나가 100MB 를 넘으면 올릴 수 없어 두 조각(.part1, .part2)으로 나눠 두고 받아서 붙인다.
  l:   { name: 'l-384', url: MODEL_BASE + 'rtmpose-l-384.onnx', bytes: 112923563, parts: [56461782, 56461781], sha: '8c55b463b44072d68c890e495f670163ced979c4049ed2c599a7f0077670879c', size: [288, 384] },
  // 사람·자전거 찾기 모델(MediaPipe EfficientDet-Lite0)
  det: { name: 'det', url: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite', bytes: 7254339, sha: '4b59100025bea1235a84c1038879a6cccc9f6c49f5e41144e91e74d99e780993' },
};
const sleep = ms => new Promise(z => setTimeout(z, ms));
const sha256 = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
const sameFile = async (buf, m) => buf.byteLength === m.bytes && (!(window.crypto && crypto.subtle) || (await sha256(buf)) === m.sha);   // 지문을 잴 수 없는 환경(http)에서는 크기만 본다
const cacheKey = m => m.url + '?v=' + m.sha.slice(0, 12);
const openCache = async () => { try{ return await caches.open(MODEL_CACHE); }catch(e){ return null; } };   // 보관함을 못 쓰는 브라우저(사생활 보호 모드 등)에서도 분석은 된다
// 주소 하나를 받아 out 의 off 자리부터 채운다. 끊기면 받은 데서 이어받고(서버가 지원하면), 안 되면 처음부터 다시 받는다.
// (이 노트북의 백신은 처음 보는 큰 파일의 전송을 끝에서 붙잡다가 끊는 일이 있어 여러 번 다시 시도한다. 2026-12-08 확인)
async function fetchInto(url, out, off, len, onGot, signal){
  let got = 0, err = null;
  for(let i = 0; i < 8; i++){
    if(signal && signal.aborted) throw new Error('stop');
    const from = got;
    try{
      const r = await fetch(url, { cache: 'no-store', signal, headers: got ? { Range: 'bytes=' + got + '-' } : undefined });
      if(r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) throw Object.assign(new Error('HTTP ' + r.status), { fatal: true });   // 없는 파일은 다시 해도 없다
      if(!r.ok) throw new Error('HTTP ' + r.status);
      if(got && r.status !== 206){ got = 0; onGot(0); }
      const rd = r.body.getReader();
      for(;;){
        const { done, value } = await rd.read(); if(done) break;
        if(got + value.length > len) throw Object.assign(new Error('크기가 다릅니다'), { fatal: true });
        out.set(value, off + got); got += value.length; onGot(got);
      }
      if(got === len) return;
      throw new Error('중간에 끊겼습니다');
    }catch(e){
      if((signal && signal.aborted) || (e && e.name === 'AbortError')) throw new Error('stop');
      if(e && e.fatal) throw e;
      if(from && got === from){ got = 0; onGot(0); }   // 이어받기를 청했는데 한 글자도 못 받았다: 이어받기를 막는 서버·브라우저일 수 있으니 다음에는 처음부터 받는다
      err = e; await sleep(Math.min(5000, 600*Math.pow(1.6, i)));
    }
  }
  throw Object.assign(new Error('net'), { cause: err });
}
// 모델 하나를 가져온다: 보관함 → (예전 보관함에서 옮기기) → 새로 받기. 받은 파일은 지문을 확인한 뒤에만 보관한다.
async function getModel(m, onGot, signal){
  const store = await openCache(), key = cacheKey(m);
  if(store){
    try{
      const hit = await store.match(key);
      if(hit){ const buf = await hit.arrayBuffer(); if(buf.byteLength === m.bytes){ onGot(m.bytes); return { buf, from: 'cache' }; } await store.delete(key); }   // 크기가 다르면 깨진 것: 지우고 새로 받는다
      for(const name of MODEL_CACHE_OLD){
        if(!(await caches.has(name))) continue;
        const old = await caches.open(name), h = await old.match(m.url); if(!h) continue;
        const buf = await h.arrayBuffer(); await old.delete(m.url);
        if(await sameFile(buf, m)){ try{ await store.put(key, new Response(buf, { headers: { 'Content-Type': 'application/octet-stream' } })); }catch(e){} onGot(m.bytes); return { buf, from: 'cache' }; }
      }
    }catch(e){ console.warn('보관함을 읽지 못했습니다. 새로 받습니다.', e); }
  }
  for(let round = 0; round < 2; round++){   // 받은 파일이 원본과 다르면 한 번만 더 받는다(끝없이 되풀이하지 않는다)
    const out = new Uint8Array(m.bytes);      // 조각을 따로 들고 있다가 붙이지 않고, 처음부터 한 덩어리에 채워 넣는다(메모리를 한 벌만 쓴다)
    if(m.parts){ let off = 0; for(let i = 0; i < m.parts.length; i++){ const base = off; await fetchInto(m.url + '.part' + (i + 1), out, off, m.parts[i], g => onGot(base + g), signal); off += m.parts[i]; } }
    else await fetchInto(m.url, out, 0, m.bytes, onGot, signal);
    if(await sameFile(out.buffer, m)){
      let kept = false;
      if(store){ try{ await store.put(key, new Response(out.buffer, { headers: { 'Content-Type': 'application/octet-stream' } })); kept = true; }catch(e){ console.warn('모델을 보관하지 못했습니다(저장 공간이 부족할 수 있습니다). 분석은 계속하고, 다음에 다시 받습니다.', e); } }
      return { buf: out.buffer, from: 'net', kept };
    }
    console.warn('받은 모델 파일이 원본과 다릅니다. 다시 받습니다.'); onGot(0);
  }
  throw new Error('badfile');
}
// 폰 크기의 손가락 화면은 빠른 모델(55MB), 그 밖에는 정밀 모델(113MB)이 기본이다. 화면의 [분석 모델]에서 직접 고를 수 있다(주소에 ?model=l / ?model=m 도 된다).
// 손가락 화면이라는 이유만으로 정하지 않는다: 화면이 큰 기기는 정밀 모델을 쓰고, 그래픽 가속(WebGPU)이 없고 메모리가 작은 기기는 빠른 모델을 쓴다.
const PHONE = matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 820;
const qs0 = new URLSearchParams(location.search);
// 시험 환경: 이 컴퓨터 안에서 연 주소(자동 검사가 쓰는 주소)일 때만 참. 시험용 강제 설정(?save=…)과 검사용으로 내놓는 값은 여기서만 켠다. 올린 사이트·폰 시험 주소에서는 꺼져 있다(5차).
const TEST_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
// (6차) 실행 단계 기록: 처음 열었을 때 어디까지 갔고 어디서 막혔는지 가리기 위한 것. 단계 코드와 걸린 시간만 적는다(오류 문장·파일 이름·좌표는 적지 않는다). 화면의 오류 안내와 저장 진단 글에 쓴다.
const STAGE = { open: '앱 열림', file: '영상 넣음', engine_load: '분석 도구 받는 중', engine_ok: '분석 도구 준비됨', engine_fail: '분석 도구 준비 실패', pre_start: '미리 분석 시작', pre_ok: '미리 분석 끝', pre_fail: '미리 분석 실패', pre_skip: '미리 분석 건너뜀', pre_off: '미리 분석 안 함', save_start: '저장 시작', save_ok: '저장 파일 만듦', save_fail: '저장 실패', save_stop: '저장 취소', error: '오류' };
const stages = [];
function stage(code, why){ stages.push([code, Math.round(performance.now()), why || '']); if(stages.length > 40) stages.splice(1, 1); window.__stage = code; window.__stages = stages.map(x => x[0] + (x[2] ? ':' + x[2] : '')).join(' > '); }
const stageNow = () => stages.length ? stages[stages.length - 1][0] : 'open';
const stageText = () => stages.map(x => x[0] + (x[2] ? '(' + x[2] + ')' : '') + ' ' + (x[1]/1000).toFixed(1) + '초').join(' → ');
stage('open');
// 검사용으로 내놓는 값은 시험 주소(이 컴퓨터 안)에서만 window 에 올린다. 관절 좌표가 들어 있는 값(__dbg, __raw, __preObj)을 올린 사이트에서 내놓지 않는다(6차).
let dbg = null;
const setDbg = o => { dbg = o; if(TEST_HOST) window.__dbg = o; };
let modelPick = qs0.get('model') === 'l' || qs0.get('model') === 'm' ? qs0.get('model') : 'auto';
// 정밀 모델을 여는 도중에 브라우저가 꺼진 적이 있으면(메모리가 모자란 기기), 다음부터 '자동'은 빠른 모델을 고른다. 표시는 이 기기의 브라우저에만 남는다(개인정보 아님).
const OPENING = 'ruppell-model-opening';
const opening = v => { try{ if(v === undefined) return localStorage.getItem(OPENING); if(v) localStorage.setItem(OPENING, v); else localStorage.removeItem(OPENING); }catch(e){} return null; };
const autoModel = () => PHONE ? 'm' : (!('gpu' in navigator) && (navigator.deviceMemory || 8) <= 4) ? 'm' : opening() === 'l' ? 'm' : 'l';
const wantModel = () => modelPick === 'auto' ? autoModel() : modelPick;
const LIB_BYTES = 9.4e6;   // 라이브러리(코드)를 받는 양(2026-12-15 에 잰 값, 압축 전송 기준). 모델 용량에 더해 안내한다
const mbOf = k => Math.round((MODELS[k].bytes + MODELS.det.bytes + LIB_BYTES)/1e6);   // 처음 한 번 받는 양(MB)
let engine = null, engineStop = null, engineNote = '';
function engineUI(state){   // 'idle' | 'load' | 'fail' | 'ok'
  $('mact').hidden = !(state === 'load' || state === 'fail');
  $('mstop').hidden = state !== 'load'; $('mretry').hidden = state !== 'fail';
  window.__engine = state;
}
async function createSession(buf, big){
  const eps = qs0.get('ep') === 'wasm' ? ['wasm'] : ['webgpu', 'wasm'];
  if(big) opening('l');                                   // 여는 도중에 브라우저가 꺼지면 이 표시가 남는다
  try{
    try{ const s = await ort.InferenceSession.create(buf, { executionProviders: eps }); window.__ep = eps[0]; return s; }
    catch(e){ console.warn('그래픽 가속(WebGPU)으로 열지 못해 일반 방식(WASM)으로 엽니다.', e); const s = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] }); window.__ep = 'wasm(fallback)'; return s; }
  }finally{ if(big) opening(''); }                        // 열었거나, 꺼지지 않고 오류로 끝났으면 표시를 지운다
}
// 모델을 열어 본다. 못 열면 파일이 깨진 것인지(→ 지우고 한 번만 다시 받기) 기기 문제인지(→ 파일은 그대로 둔다) 가린다.
async function openModel(m, onGot, signal){
  let got = await getModel(m, onGot, signal);
  const big = m === MODELS.l;
  try{ return await createSession(got.buf, big); }
  catch(e){
    if(got.from === 'cache' && !(await sameFile(got.buf, m))){
      console.warn('보관해 둔 모델이 깨져 있어 지우고 다시 받습니다.');
      const store = await openCache(); if(store) await store.delete(cacheKey(m));
      got = null; got = await getModel(m, onGot, signal);
      try{ return await createSession(got.buf, big); }catch(e2){ throw Object.assign(new Error('device'), { cause: e2 }); }
    }
    throw Object.assign(new Error('device'), { cause: e });
  }
}
async function init(signal){
  const stop = () => { if(signal && signal.aborted) throw new Error('stop'); };
  let want = wantModel(), m = MODELS[want];
  const say = (got, total) => msg('분석 도구를 받는 중입니다. ' + Math.floor(got/total*100) + '% (' + Math.round(got/1e6) + '/' + Math.round(total/1e6) + 'MB) · 처음 한 번만 받습니다.');
  if(modelPick === 'auto' && want === 'm' && opening() === 'l') engineNote = '지난번에 정밀 모델을 열다가 멈춰서 빠른 모델로 엽니다. ';
  msg('분석 도구를 준비하는 중입니다.');
  try{
    if(!ort){ const o = await import(LIB.ort); o.env.wasm.wasmPaths = LIB.ortWasm; ort = o; }
    if(!FilesetResolver){ const mp = await import(LIB.mp); FilesetResolver = mp.FilesetResolver; ObjectDetector = mp.ObjectDetector; }
  }catch(e){ throw Object.assign(new Error('lib'), { cause: e }); }
  stop();
  if(window.__modelBuf){ pose = await createSession(window.__modelBuf); if(qs0.get('big')) m = MODELS.l; else m = MODELS.m; }   // 시험용: 밖에서 넣어 준 모델
  else{
    const total = () => m.bytes + MODELS.det.bytes;
    try{ pose = await openModel(m, g => say(g, total()), signal); }
    catch(e){
      if(e.message === 'stop' || want !== 'l') throw e;
      console.warn('정밀 모델을 열지 못해 빠른 모델로 분석합니다.', e); engineNote = '정밀 모델을 열지 못해 빠른 모델로 분석합니다. ';
      want = 'm'; m = MODELS.m; pose = await openModel(m, g => say(g, total()), signal);
    }
  }
  stop();
  setPoseSize(m.size[0], m.size[1]);
  window.__model = m.name;
  const det = await getModel(MODELS.det, g => say(m.bytes + g, m.bytes + MODELS.det.bytes), signal);
  stop();
  msg('분석 도구를 여는 중입니다.');
  let vision;
  try{ vision = await FilesetResolver.forVisionTasks(LIB.mpWasm); }catch(e){ throw Object.assign(new Error('lib'), { cause: e }); }
  const make = async (Cls, opts) => {
    try{ return await Cls.createFromOptions(vision, { ...opts, baseOptions:{ ...opts.baseOptions, delegate:'GPU' } }); }
    catch(e){ return await Cls.createFromOptions(vision, { ...opts, baseOptions:{ ...opts.baseOptions, delegate:'CPU' } }); }
  };
  try{
    if(detector){ try{ detector.close(); }catch(e){} detector = null; }      // 다시 열 때는 앞의 것을 닫고 연다(모델을 바꾸거나 다시 시도할 때 쌓이지 않게)
    detector = await make(ObjectDetector, { baseOptions:{ modelAssetBuffer: new Uint8Array(det.buf) }, runningMode:'IMAGE', scoreThreshold:0.25, maxResults:10, categoryAllowlist:['person','bicycle'] });
  }catch(e){ throw Object.assign(new Error('device'), { cause: e }); }
  stop();
  try{ for(const name of MODEL_CACHE_OLD) caches.delete(name).catch(() => {}); }catch(e){}   // 예전 보관함 정리(보관함이 없는 브라우저에서는 넘어간다)
}
// 분석 도구를 받기 시작한다. 이미 받는 중이거나 다 받았으면 다시 시작하지 않는다(같은 모델을 두 번 받거나 두 번 열지 않는다).
function startEngine(){
  if(engine) return engine;
  const ac = engineStop = new AbortController();
  ready = false; window.__ready = false; engineNote = ''; engineUI('load'); stage('engine_load');
  return engine = init(ac.signal).then(() => {
    if(ac.signal.aborted) throw new Error('stop');
    ready = true; window.__ready = true; engineUI('ok'); stage('engine_ok');
    msg(engineNote + (img || video.videoWidth ? '' : '준비됐습니다. 영상을 넣어 주세요.'));
    if(img || video.videoWidth) analyze().then(maybePre);
  }).catch(e => {
    engine = null; ready = false; engineUI('fail');
    const why = e && e.message; if(why !== 'stop') console.error(e, e && e.cause);
    window.__engineErr = why; stage('engine_fail', /^(stop|lib|net|badfile|device)$/.test(why) ? why : 'etc');
    const code = ' (단계 코드: engine_fail/' + (/^(lib|net|badfile|device)$/.test(why) ? why : 'etc') + ')';
    msg(why === 'stop' ? '받기를 멈췄습니다. [다시 시도]를 누르면 이어서 받습니다.'
      : why === 'lib' || why === 'net' ? '분석 도구를 받지 못했습니다. 인터넷 연결을 확인한 뒤 [다시 시도]를 눌러 주세요.' + code
      : why === 'badfile' ? '받은 파일이 원본과 달라 쓰지 않았습니다. 잠시 뒤 [다시 시도]를 눌러 주세요.' + code
      : why === 'device' ? '이 기기에서 분석 도구를 열지 못했습니다. 다른 앱과 탭을 닫고 [다시 시도]를 눌러 주세요. 계속 안 되면 브라우저를 최신으로 올려 주세요.' + code
      : '분석 도구를 준비하지 못했습니다. [다시 시도]를 눌러 주세요.' + code);
  });
}
$('mstop').onclick = () => { if(engineStop) engineStop.abort(); };
$('mretry').onclick = () => startEngine();
// 분석 모델을 바꾸면: 열어 둔 모델을 닫고 새 모델로 다시 연 뒤, 넣어 둔 영상을 다시 분석한다.
$('mdl').value = modelPick;
$('mdl').onchange = async () => {
  if(saving){ $('mdl').value = modelPick; return; }
  modelPick = $('mdl').value;
  if(!engine && !ready){ idleHint(); return; }                 // 아직 받기 전이면 골라 두기만 한다
  if(ready && MODELS[wantModel()].name === window.__model) return;   // 같은 모델이면 그대로
  const cur = engine; if(engineStop) engineStop.abort(); try{ await cur; }catch(e){}
  const redo = hasVideo() && !trimming; video.pause(); cancelPre(); stopSmooth();
  ready = false; window.__ready = false; engine = null;
  await window.__wait(); await poseQ;                                // 하던 분석이 끝난 뒤에 모델을 닫는다
  st = fresh(); last = prev = null; lastT = -1;
  const old = pose; pose = null;
  try{ if(old && old.release) await old.release(); }catch(e){}
  if(redo) needPre = true;
  startEngine();
};
// 처음 화면의 안내: 아직 안 받았으면 얼마나 받는지 알리고, 이미 보관되어 있으면 바로 쓸 수 있다고 알린다.
async function idleHint(){
  if(engine || ready) return;
  const k = wantModel(); let have = false;
  try{ const c = await openCache(); have = !!(c && await c.match(cacheKey(MODELS[k]))); if(!have) for(const n of MODEL_CACHE_OLD) if(await caches.has(n) && await (await caches.open(n)).match(MODELS[k].url)) have = true; }catch(e){}
  if(engine || ready) return;
  msg(have ? '영상을 넣어 주세요.' : '영상을 넣으면 분석 도구를 받습니다. 처음 한 번만 약 ' + mbOf(k) + 'MB 를 받으니 와이파이에서 쓰시기를 권합니다.');
}
engineUI('idle'); idleHint();
window.__start = startEngine;   // 시험용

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
    if(vidUrl){ video.removeAttribute('src'); video.load(); URL.revokeObjectURL(vidUrl); vidUrl = null; curFile = null; }   // 앞에 넣었던 영상을 놓아 준다(메모리)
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
  if(!/^(video|image)\//.test(file.type) && !/\.(mp4|mov|m4v|webm|jpe?g|png|webp|heic)$/i.test(file.name || '')){ msg('영상이나 사진 파일만 넣을 수 있습니다. mp4 또는 mov 영상을 넣어 주세요.'); return; }
  if(saving) saveStop = true;                              // 저장하는 중에 다른 파일을 넣으면 저장을 그만둔다
  window.__lerrShort = ''; window.__lerr = ''; $('saveT').textContent = SAVE_TEXT; dropSrc(); videoN++; resetSaveDiag(); if($('saveDT')) $('saveDT').hidden = true;   // 앞 영상의 오류 문구·저장 안내·원본 정보는 지운다
  stage('file'); startEngine();   // 분석 도구는 여기서 처음 받는다(이미 받았으면 아무 일도 하지 않는다)
  if(file.type.startsWith('image/')) return loadImage(URL.createObjectURL(file), true);
  img = null; if(imgUrl){ URL.revokeObjectURL(imgUrl); imgUrl = null; }
  if(vidUrl) URL.revokeObjectURL(vidUrl);
  cancelPre(); stopSmooth(); st = fresh(); last = prev = null; lastT = -1; pic.style.display = 'none'; video.style.display = 'block';
  curFile = file; recovering = null;
  vidUrl = URL.createObjectURL(file);
  video.src = vidUrl;
  video.load();
}
video.addEventListener('loadedmetadata', () => {
  if(!video.videoWidth){   // 소리만 읽히고 화면을 풀 수 없는 영상(이 브라우저가 지원하지 않는 방식, 예: PC 의 HEVC). 예전에는 아무 안내 없이 멈춰 있었다
    if(video.getAttribute('src') && !img) msg('이 영상은 이 브라우저에서 화면을 열 수 없습니다. mp4(H.264) 영상을 넣어 주세요. 아이폰에서 찍은 영상은 아이폰에서 여는 것이 가장 잘 됩니다.');
    window.__nopic = true; return;
  }
  window.__nopic = false;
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
video.addEventListener('error', () => {
  if(!video.getAttribute('src')) return;
  cancelPre(); stopSmooth(); ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0, 0, cv.width, cv.height);   // 앞 영상의 선이 남지 않게 지운다
  msg('이 영상은 이 브라우저에서 열 수 없습니다. mp4(H.264) 영상을 넣어 주세요. 아이폰에서 찍은 영상은 아이폰에서 여는 것이 가장 잘 됩니다.');
});

const drop = $('drop');
drop.onclick = () => $('file').click();
$('other').onclick = () => $('file').click();
$('file').onchange = e => { load(e.target.files[0]); e.target.value = ''; };
['dragover','dragenter'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave','drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
document.addEventListener('drop', e => load(e.dataTransfer.files[0]));

const hasVideo = () => !img && video.videoWidth > 0 && isFinite(video.duration);
$('play').onclick = () => {
  if(hold){ cancelPre(); stage('pre_skip'); st = fresh(); last = prev = null; lastT = -1; preNote = sel ? '미리 분석을 건너뛰어 선을 그리지 않습니다.' + BLOCK_NOTE : ''; msg(sel ? '' : '미리 분석을 건너뛰었습니다. 재생하면서 분석합니다.'); render(); video.currentTime = tA + 0.001; return; }   // 분석 건너뛰기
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
function oops(where, e){
  console.error(where, e); window.__lerr = where + ': ' + (e && e.stack || e);   // 자세한 내용은 개발자 도구에만 남긴다
  const at = stageNow(); stage('error', where);
  // 화면에는 "어느 단계에서, 어디서"만 보인다(오류 원문에는 파일 이름이 섞일 수 있어 싣지 않는다. 6차)
  window.__lerrShort = '오류가 났습니다. 단계: ' + (STAGE[at] || at) + ' · 위치: ' + where + ' · 종류: ' + String(e && e.name || 'Error').replace(/[^A-Za-z]/g, '').slice(0, 24) + '. 새로고침하기 전에 이 글을 캡처해 주세요.'; msg('');
}
function loop(){
  requestAnimationFrame(loop);
  try{
    watchdog();
    if(!video.paused && drag) drag = null;
    if(!video.paused && zoomIdx !== -1) setZoom();   // 재생을 시작하면 크게 보기를 푼다
    if(!img && !video.paused && !hold && tB && tB < video.duration - 0.03 && video.currentTime >= tB) video.pause();   // 정한 구간의 끝에서 멈춘다
    if(!img && !video.paused && !video.ended && !window.__noauto && !hold){
      if(smoothOn()){ pump(); renderSmooth(); }
      else { if(pre || pickBlocked()) tick(); else if(video.currentTime !== lastT) analyze(); render(); }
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
let poseQ = Promise.resolve();
const runPose = (...a) => { const p = poseQ.then(() => runPose1(...a)); poseQ = p.catch(() => {}); return p; };   // 한 번에 하나씩만 실행한다
async function runPose1(c, S, rot, min){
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
function sane(lm, t){
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for(const i of CORE){ const p = lm[i]; if(p.x < x0) x0 = p.x; if(p.x > x1) x1 = p.x; if(p.y < y0) y0 = p.y; if(p.y > y1) y1 = p.y; }
  const ext = Math.max(x1-x0, y1-y0);
  if(ext < t.R * t.lo || ext > t.R * t.hi) return false;
  if(dist(mid(lm[11],lm[12]), mid(lm[23],lm[24])) < ext * 0.12) return false;
  if(Math.hypot((x0+x1)/2 - t.x, (y0+y1)/2 - t.y) > t.R * t.cd) return false;
  return true;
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
let ridersSeen = 0;   // 가장 최근에 화면을 훑었을 때 본 '자전거 탄 사람' 수(다른 선수가 같이 있는 영상인지 가리는 데 쓴다)
function pickRider(boxes){
  ridersSeen = countRiders(boxes);
  return pickFrom(boxes, hint);   // 고르는 규칙은 track-math.js(순수 계산, 단위 검사)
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
if(TEST_HOST) window.__step = async (bmp, t) => {
  await window.__wait(); busy = true; window.__forcePlay = true;
  try{ await analyze1({ bmp, t }); }finally{ busy = false; window.__forcePlay = false; }
  return dbg;
};
if(TEST_HOST) window.__runPose = runPose;
if(TEST_HOST) window.__reset = () => { st = fresh(); last = prev = null; lastT = -1; results = []; };

// ---------- 미리 분석 ----------
// 영상을 넣으면 처음부터 끝까지 한 장면씩 먼저 분석해 둔다(재생 중에 급하게 분석하지 않는다).
// 1) 앞에서 뒤로 따라가며 분석  2) 놓친 구간은 그 뒤에 잡힌 장면에서 거꾸로 따라가며 메운다
// 3) 한 장면만 잡힌 선은 버리고, 아주 짧게 놓친 곳은 앞뒤 사이를 잇고, 앞뒤 장면으로 떨림을 줄인다
const PSTEP = 1/30;
let pre = null, preRun = 0, hold = false, needPre = false;
let fix = { ranges: [] }, drag = null;                   // 관절 고치기: 고친 구간들과, 지금 끌고 있는 관절
let undoS = []; const UNDO_MAX = 100;                    // 되돌리기(Ctrl+Z)용으로 쌓아 둔 예전 상태
let sel = null;                                         // 직접 고른 라이더: { x, y (0~1, 화면 비율), t (초) }
// (6차) 라이더를 직접 골랐는데 미리 분석 결과가 없으면(분석 오류·건너뛰기·분석 안 함) 재생하면서 하는 자동 찾기를 돌리지 않는다.
//   자동 찾기는 고른 자리를 모른다 → 다른 사람에게 선이 붙을 수 있다. 다시 고르거나, 고르기를 취소하고 분석할 때까지 선·고스트·고치기를 내놓지 않는다.
//   처음부터 고르지 않았으면(sel 없음) 예전처럼 재생하면서 분석한다.
const pickBlocked = () => !!sel && !pre && !hold && !img;
const BLOCK_NOTE = ' 라이더를 직접 고르셨기 때문에 다른 사람을 자동으로 찾지 않습니다. [구간 다시 정하기]를 눌러 다시 고르거나, 고르기를 취소하고 분석해 주세요.';
let tA = 0, tB = 0, trimming = false;                    // 분석할 구간(초)과, 지금 구간을 정하는 중인지
const T1 = () => tB > 0 ? tB : (video.duration || 0);
const tick = () => { if(video.duration){ const a = tA, b = T1(); $('seek').value = Math.round((video.currentTime - a) / Math.max(0.01, b - a) * 1000); $('time').textContent = Math.max(0, video.currentTime - a).toFixed(2) + ' / ' + (b - a).toFixed(2) + '초'; } };
function cancelPre(){ preRun++; pre = null; preNote = ''; if(TEST_HOST){ window.__preObj = null; window.__raw = null; } needPre = false; resetFix(); if(hold){ hold = false; deep = force = false; busy = false; again = false; $('play').textContent = '재생'; if(!saving) keepAwake(false); } }   // 미리 분석을 그만두면 화면 켜 두기도 푼다(예전에는 켜진 채로 남았다)
function maybePre(){
  if(!needPre || trimming || !ready || img || hold || window.__noauto || !isFinite(video.duration)) return;
  // ?pre=0(미리 분석 안 함)은 시험 주소에서만 듣는다(6차). 그때도 라이더를 직접 골랐으면 자동으로 찾지 않는다(pickBlocked).
  if(TEST_HOST && new URLSearchParams(location.search).get('pre') === '0'){ needPre = false; stage('pre_off'); if(sel){ preNote = '미리 분석을 하지 않아 선을 그리지 않습니다.' + BLOCK_NOTE; last = prev = null; msg(''); render(); } return; }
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
// 장면 넘기기가 8초 안에 끝나지 않으면 그만둔다(끝없이 기다리지 않는다). 미리 분석에서는 '재생하면서 분석'으로 넘어가고, 저장에서는 안내하고 멈춘다.
// 화면이 가려져 있던 동안(다른 앱에 갔다 옴, 화면 꺼짐)은 브라우저가 쉬므로 그 시간은 세지 않는다.
let shownAt = performance.now();
document.addEventListener('visibilitychange', () => { if(!document.hidden){ shownAt = performance.now(); if(awake.on) keepAwake(true); } });
const waitSeek = (v, t) => new Promise((res, rej) => {
  let to = 0;
  const h = () => { clearTimeout(to); v.removeEventListener('seeked', h); res(); };
  const arm = () => { to = setTimeout(() => { if(document.hidden || performance.now() - shownAt < 8000){ arm(); return; } v.removeEventListener('seeked', h); rej(new Error('장면 넘기기가 멈췄습니다. 다시 해 주세요.')); }, 8000); };
  v.addEventListener('seeked', h); arm(); v.currentTime = t;
});
const seekTo = t => waitSeek(video, t);
// 미리 분석·저장처럼 오래 걸리는 일을 하는 동안 화면이 꺼지지 않게 한다(지원하는 브라우저에서만. 안 되면 그냥 넘어간다).
const awake = { on: false, lock: null };
async function keepAwake(on){
  awake.on = on;
  try{
    if(on){
      if(!awake.lock && !awake.asking && navigator.wakeLock && !document.hidden){
        awake.asking = true; let l = null;
        try{ l = await navigator.wakeLock.request('screen'); }finally{ awake.asking = false; }
        if(!awake.on){ try{ await l.release(); }catch(e){} return; }      // 승인을 기다리는 사이에 그만뒀다: 켜 두지 않는다
        awake.lock = l; l.addEventListener('release', () => { if(awake.lock === l) awake.lock = null; });
      }
    }
    else if(awake.lock){ const l = awake.lock; awake.lock = null; await l.release(); }
  }catch(e){ awake.lock = null; }
}
async function prepass(){
  const my = ++preRun; pre = null;
  await window.__wait(); if(my !== preRun) return;
  hold = true; busy = true; deep = force = true; video.pause(); stopSmooth(); $('play').textContent = '분석 건너뛰기'; keepAwake(true); stage('pre_start');
  // 칸 수는 올림: 구간 끝의 1/30초가 안 되는 자투리도 한 칸으로 분석한다(내림하면 저장할 때 구간 끝이 최대 1/30초 잘린다)
  const A = tA, Bend = T1(), t0 = performance.now(), n = Math.max(1, Math.ceil((Bend - A) / PSTEP - 1e-6)), F = new Array(n).fill(null), B = new Array(n).fill(null);
  // 칸 i 를 볼 시각: 칸의 가운데. 마지막 칸은 정한 구간의 끝과 영상의 끝을 넘지 않는다(4차: 0~2.004초를 골랐는데 2.0167초를 보던 것을 막는다). 계산은 track-math.js 의 cellTime.
  const at = i => cellTime(i, A, PSTEP, Bend, video.duration), cellEnd = at(n - 1); let reqMax = -1;
  const multiAt = new Set(), seenAt = new Map();   // 자전거 탄 사람이 둘 이상 보인 장면 번호들(같은 장면을 거꾸로 다시 봐도 한 번으로 센다), 장면마다 사람 찾기로 본 사람 수
  const say = k => { msg('영상을 먼저 분석하고 있습니다. ' + Math.round(k*100) + '% · 끝나면 선이 끊기지 않고 재생됩니다.'); };
  const stepAt = async (i, vt) => {
    reqMax = Math.max(reqMax, at(i)); await seekTo(at(i)); if(my !== preRun) throw new Error('cancel');
    await analyze1({ bmp: video, t: vt }); if(my !== preRun) throw new Error('cancel');
    render(); tick();
    const d = dbg || {};
    if(d.det){ if(ridersSeen >= 2) multiAt.add(i); seenAt.set(i, Math.max(seenAt.get(i) || 0, ridersSeen)); }
    // riders: 0 = 이 장면에서는 사람 찾기를 돌리지 않았다(모름), 1 = 돌려서 한 명만 봤다, 2 이상 = 둘 이상 봤다
    return last && last.lm ? { lm: last.raw, gv: gazeVec(last.raw), pair: !!(d.person && d.bike), det: !!d.det, riders: d.det ? ridersSeen : 0 } : null;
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
    const riders2 = multiAt.size;
    T.forEach((c, i) => { if(c) c.riders = seenAt.get(i) || 0; });
    if(riders2 >= 2){ const c = T.find(Boolean); if(c) c.riders = Math.max(2, c.riders); }   // 선이 안 잡힌 장면에서 봤어도 '둘 이상 보인 영상'으로 친다
    else T.forEach(c => { if(c && c.riders >= 2) c.riders = 0; });                        // 한 장면에서만 둘로 보였으면 잘못 본 것일 수 있다 → '모름'으로 둔다(한 명이라고도, 둘이라고도 하지 않는다)
    if(TEST_HOST) window.__raw = T.slice();   // 시험 주소에서만(6차). 앱은 이 값을 읽지 않는다(tests/tools/trackcmp.mjs 가 쓴다)
    // 자전거 없이 잡힌 사람(그림자·구경꾼) 걸러 내기: 이어진 구간마다 '사람+자전거'로 잡힌 적이 있는지 본다.
    // 영상 어딘가에 자전거 탄 사람이 분명히 있을 때만, 자전거가 한 번도 없었고 그 라이더 구간과 이어지지도 않는 구간을 버린다.
    const segs = buildSegs(T), root = chooseSegs(segs, iS, T, iS >= 0 ? { x: sel.x*acv.width, y: sel.y*acv.height } : null);
    const lost = iS >= 0 && !root;   // 직접 골랐는데 고른 자리의 라이더를 찾지 못했다(5차): 아무 선도 그리지 않고 다시 고르게 안내한다
    const hid = root ? segs.filter(g => !g.keep && g.pairs >= 2).length : 0;   // 라이더를 직접 골랐는데 이어지지 않아 숨긴 구간 수(자전거 탄 사람으로 보이는 것만)
    for(const g of segs) if(!g.keep) for(let i = g.a; i <= g.b; i++) T[i] = null;
    window.__still = dropStill(T, { keep: root ? [root.a, root.b] : null });
    window.__tid = null; window.__riders2 = riders2;
    window.__segs = segs.map(g => [g.a, g.b, g.pairs, g.keep ? 1 : 0].join('/')).join(' ');
    for(let i = 0; i < n; i++) if(T[i] && !T[i-1] && !T[i+1]) T[i] = null;      // 한 장면만 잡힌 선은 버린다
    fillGaps(T);                                   // 짧게 놓친 곳 잇기(track-math.js)
    const tid = trackIds(T), out = smoothOut(T, tid);   // 떨림 줄이기. 다른 사람끼리는 섞지 않는다
    if(my !== preRun) return;
    pre = { T: out, n, a: A, b: Math.max(Bend, A + PSTEP*0.5), tid, tl: cellEnd, hid, lost }; window.__tid = tid.join(',');
    if(TEST_HOST) window.__preObj = pre;   // (시험 환경에서만. 다른 영상을 넣거나 분석을 다시 하면 지운다) 검사용으로 내놓는 값(window.__raw 와 같은 성격). 앱은 이 값을 읽지 않는다. tests/video-review4.spec.mjs 가 "알려진 시각마다 위치가 정해진 관절"을 넣어 저장 파일의 그림과 대조한다
    window.__pre = { n, lastT: +cellEnd.toFixed(4), reqMax: +reqMax.toFixed(4), hid, lost, iS, ok: out.filter(Boolean).length, fwd: F.filter(Boolean).length, back: B.filter(Boolean).length, fill: T.filter(c => c && c.fill).length, sec: +((performance.now() - t0)/1000).toFixed(1), line: out.map(c => c ? '#' : '.').join(''), sc: T.map(c => !c ? '.' : c.fill ? 'f' : String(Math.min(9, Math.floor((c.lm.score || 0)*10)))).join('') };
  }catch(e){ hint = null; if(my !== preRun) return; console.error(e); window.__aerr = String(e); pre = null; }
  hint = null; if(!saving) keepAwake(false); stage(pre ? 'pre_ok' : 'pre_fail');
  hold = false; busy = false; again = false; deep = force = false; $('play').textContent = '재생';
  st = fresh(); last = prev = null; lastT = -1; results = [];
  // 직접 골랐는데 미리 분석이 안 됐으면: 재생하면서 하는 분석은 고른 자리를 따르지 않는다 → 자동으로 찾지 않고(pickBlocked) 그 사실을 알린다. 고르기는 그대로 둔다(5차에는 고르기를 풀고 자동으로 찾았다. 6차에 바꿈: 고른 사람이 아닌 사람에게 선을 넘기지 않으려고).
  preNote = !pre ? (sel ? '미리 분석하지 못해 선을 그리지 않습니다. (단계 코드: pre_fail)' + BLOCK_NOTE : '미리 분석하지 못했습니다. 재생하면서 분석합니다. (단계 코드: pre_fail)')
    : pre.lost ? '고른 자리에서 라이더를 찾지 못해 선을 그리지 않았습니다. [구간 다시 정하기]를 눌러 라이더가 또렷하게 보이는 장면에서 다시 골라 주세요. 혼자 찍힌 영상이면 고르지 않아도 됩니다.'
    : pre.hid ? '고른 라이더와 이어지지 않는 구간에는 선을 그리지 않았습니다. 그 구간의 라이더는 다시 골라 주세요. 혼자 찍힌 영상이면 라이더를 고르지 않아도 됩니다.' : '';
  msg('');
  video.currentTime = tA + 0.001;
}
function preAt(t){
  const { i, k } = cellAt(t, pre.a, pre.n, PSTEP, pre.tl), a = pre.T[i], b = pre.T[i+1];
  if(a && b && joined(pre.tid, i)){                       // 같은 추적 대상일 때만 두 장면 사이를 잇는다(다른 사람 사이에 가짜 자세를 만들지 않는다)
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
  grabBmp().then(b => { if(clock === null || video.paused){ b.close(); return; } f.bmp = b; frames.push(f); frames.sort((a, b) => a.t - b.t); if(frames.length > 24){ const o = frames.shift(); if(o.using) o.dead = true; else o.bmp.close(); } }).catch(() => {});
}
// 받아 두는 장면(최대 24장)은 화면에 그리는 크기면 충분하다. 원본이 그보다 크면(4K 등) 줄여서 받는다: 4K 는 한 장 33MB → 8MB.
// 원본이 화면 크기 이하이면 예전과 똑같이 그대로 받는다. 저장할 때는 이 장면들을 쓰지 않고 원본에서 다시 꺼낸다.
const grabBmp = () => (video.videoWidth > cv.width + 1)
  ? createImageBitmap(video, { resizeWidth: cv.width, resizeHeight: cv.height, resizeQuality: 'medium' }).catch(() => createImageBitmap(video))
  : createImageBitmap(video);
if(HAS_VFC) video.requestVideoFrameCallback(onFrame);
// 지금 화면에 보여 줄 시각(영상 시간). 받아 둔 가장 새 장면보다 조금 뒤처지게 잡는다.
function showTime(){
  if(!clock) return null;
  const r = video.playbackRate || 1;
  return clock.t + (performance.now() - clock.now)/1000*r - (fdur*1.6 + (pre ? 0.05*r : Math.max(0.28*r, 0.15)));   // 0.15초: 잠깐 놓친 장면을 앞뒤로 이어 그리려면 뒤 장면 결과가 먼저 나와 있어야 한다
}
// 아직 분석하지 않은 장면 중, 곧 보여 줄 가장 이른 장면을 분석한다 (이미 지나간 장면은 건너뛴다)
async function pump(){
  if(pre || pickBlocked()){ tick(); return; }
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
// 재생하면서 분석한 두 결과가 같은 사람인가. 미리 분석과 같은 판정(track-math.js 의 sameBox)을 쓴다. 속도는 바로 앞·뒤 결과로 잰다(없으면 0).
function liveSame(a, b){
  const gap = Math.max(1, (b.tv - a.tv)/PSTEP), A = boxOf(a), B = boxOf(b), ia = results.indexOf(a), ib = results.indexOf(b);
  const vel = (p, q) => { if(!(p && q && p.lm && q.lm)) return { x: 0, y: 0 }; const g = (q.tv - p.tv)/PSTEP, P = boxOf(p), Q = boxOf(q); return g > 0 && g < 3 ? { x: (Q.x - P.x)/g, y: (Q.y - P.y)/g } : { x: 0, y: 0 }; };
  return sameBox(A, B, gap, vel(results[ia - 1], a), vel(b, results[ib + 1]));
}
function resultAt(td){
  let a = null, b = null;
  for(const r of results){ if(r.tv <= td) a = r; else { b = r; break; } }
  if(!a) return null;                                   // 아직 분석이 안 된 구간: 선 없이 영상만
  // 잠깐(0.3초 안) 놓친 장면은 건너뛰고, 그 앞뒤로 실제로 찾은 두 위치 사이를 이어 그린다
  if(!a.lm || (b && !b.lm)){
    let a2 = null, b2 = null;
    for(const r of results){ if(!r.lm) continue; if(r.tv <= td) a2 = r; else { b2 = r; break; } }
    if(a2 && b2 && b2.tv - a2.tv <= 0.3 && liveSame(a2, b2)){ a = a2; b = b2; }      // 0.3초 안이라도 같은 사람일 때만 잇는다
  }
  // 앞뒤 장면 어디에서도 못 찾고 한 장면에서만 잡힌 선은 그리지 않는다 (구경꾼 등에 한 번 번쩍이는 선을 막는다)
  if(a.lm && (!b || !b.lm)){ const i = results.indexOf(a), p = results[i-1]; if(!(p && p.lm) && !(b && b.lm)) return { ...a, lm: null, gaze: null }; }
  if(!b || !a.lm || !b.lm || b.tv - a.tv > 0.4) return (td - a.tv < fdur*1.5) ? a : { ...a, lm: null, gaze: null };
  if(!liveSame(a, b)) return (td - a.tv < fdur*1.5) ? a : { ...a, lm: null, gaze: null };   // 자리·크기가 다르면 다른 사람이다 → 사이를 잇지 않는다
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
  // (6차) 직접 골랐는데 미리 분석 결과가 없다: 멈춘 화면·재생·매끄러운 재생 어디서도 자동으로 찾지 않는다(선을 그리지 않는다)
  if(pickBlocked()){ prev = null; last = { lm: null, gaze: null, tv: src ? src.t : video.currentTime }; setDbg({ ok: false, blocked: true }); render(); return; }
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
      setDbg({ ok: true, pre: true, refined: !!okNow, lm: last.lm, score: lm ? lm.score : 0 });
      msg(''); render(); return;
    }
    // 미리 분석에서 선이 없던 장면은 멈춰도 그리지 않는다(재생 때와 같게. 여기서 새로 찾으면 구경꾼에 선이 붙곤 했다)
    prev = null; last = { lm: null, gaze: null, tv }; setDbg({ ok: false, pre: true }); msg(''); render(); return;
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
  if(TEST_HOST) window.__acv = acv; setDbg({ det: useDet, person, bike, target: t, ok: !!res, rot: res && res.rot, gaze: res && res.gaze, lm: res && res.lm, passes, runs, detectIn, wheels, score: res && res.raw.score, poseMs: poseN ? poseMs/poseN : 0 });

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
    const ks = keysOnTrack(Object.keys(g.keys).map(Number).sort((a, b) => a - b), pre && pre.tid, i); if(!ks.length) continue;   // 다른 추적 대상(다른 선수)에서 고친 것은 이 장면에 쓰지 않는다
    const e = g.e == null ? 1e9 : g.e; if(i <= g.s - RAMP || i >= e + RAMP) continue;
    let w = i < g.s ? (i - (g.s - RAMP))/RAMP : i > e ? ((e + RAMP) - i)/RAMP : 1; w = w*w*(3 - 2*w);
    let a = ks[0], b = ks[ks.length - 1];
    for(const k of ks) if(k <= i) a = k;
    for(let q = ks.length - 1; q >= 0; q--) if(ks[q] >= i) b = ks[q];
    if(i <= ks[0]) a = b = ks[0]; else if(i >= ks[ks.length - 1]) a = b = ks[ks.length - 1];
    const t = a === b ? 0 : (i - a)/(b - a), A = g.keys[a], B = g.keys[b];
    const M = mixD(A, B, t);
    out = out || zeroD(); for(const k of DKEYS) out[k] += M[k]*w;
  }
  return out;
}
const idxAt = t => Math.max(0, Math.min(pre.n - 1, Math.round((t - pre.a)/PSTEP - 0.5)));
function ghostScale(){   // 고스트를 얼마나 띄울지 정하는 크기: 앞뒤 10장면의 몸통 길이 평균(자세가 바뀔 때 고스트가 좌우로 흔들리지 않게)
  if(pre.gs) return pre.gs;
  const n = pre.n, raw = pre.T.map(c => c ? bodyR(c.lm) : 0), gs = new Array(n).fill(0), same = (i, j) => !pre.tid || pre.tid[i] === pre.tid[j];   // 다른 추적 대상의 크기와는 평균 내지 않는다
  for(let i = 0; i < n; i++){ let s = 0, c = 0; for(let j = Math.max(0, i - 10); j <= Math.min(n - 1, i + 10); j++) if(raw[j] && same(i, j)){ s += raw[j]; c++; } gs[i] = c ? s/c : 0; }
  return pre.gs = gs;
}
// 고스트 자리(자동): 장면마다 정한다. 옆에서 찍힌 장면이고 뒤쪽(얼굴이 향한 쪽의 반대)에 자리가 있으면 뒤에 따로 세우고,
// 자리가 모자라면 그만큼 당겨 오고, 자리가 거의 없거나 앞·뒤에서 찍힌 장면이면 라이더 위에 겹친다. 자리가 바뀔 때는 몇 장면에 걸쳐 옮겨 간다.
function ghostOff(){
  if(pre.go) return pre.go;
  const n = pre.n, gs = ghostScale(), W = acv.width, raw = new Array(n).fill(0);
  const avg = (arr, i, r) => { let s = 0, c = 0; for(let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) if(pre.T[j] && (!pre.tid || pre.tid[j] === pre.tid[i])){ s += arr[j]; c++; } return c ? s/c : 0; };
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
  const { i, k } = cellAt(t, pre.a, pre.n, PSTEP, pre.tl), a = ghostLm(i), b = i + 1 < pre.n ? ghostLm(i + 1) : null;
  if(a && b && joined(pre.tid, i)) return { lm: lerpLm(a.lm, b.lm, k), on: a.on || b.on, s: a.s + (b.s - a.s)*k, off: a.off + (b.off - a.off)*k };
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
  if(saving) return false;                                 // 저장하는 중에는 되돌리지 않는다(파일 중간부터 고스트가 달라지지 않게)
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
  const g = fix.ranges.find(g => g.e == null); if(!g || !pre || saving) return;
  pushUndo(); g.e = Math.max(idxAt(video.currentTime), ...Object.keys(g.keys).map(Number)); fixUI(); render();
};
$('fixClear').onclick = () => { if(saving) return; if(fix.ranges.length) pushUndo(); resetFix(true); render(); };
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

// ---------- 고스트 영상 저장 (2026-12-11, 2026-12-15 화질 개선) ----------
// 정한 구간의 "원본 장면"을 하나씩 다시 꺼내, 그 위에 뼈대 선 + 시선 + 고스트를 저장 크기에 맞춰 새로 그려 mp4 로 묶는다.
// 세 가지 크기는 서로 따로다:  분석용(acv, 긴 변 960)  ·  화면용(frame/cv, 긴 변 1920)  ·  저장용(save-plan.js 의 SAVE_Q, 원본 크기 기준).
//   - 화면에 보이는 캔버스나 분석용으로 줄인 그림을 저장에 쓰지 않는다. 저장할 때마다 원본에서 다시 꺼낸다.
//   - 원본에 실제로 있는 장면만 쓴다. 앞뒤 장면을 섞어 새 장면을 만들지 않는다(잔상이 생겨서 2026-12-15 에 뺐다).
//     느린 속도로 저장하면 같은 장면을 그만큼 오래 보여 준다. 원본이 60fps 면 0.5배에서도 장면이 다 살아 있다.
//   - 장면 시각은 원본 파일에 적힌 값을 그대로 쓴다(24fps·60fps·간격이 들쭉날쭉한 영상도 빠지거나 겹치지 않게).
// 장면을 꺼내는 길은 둘이다.  ① 바로 풀기(빠르고 정확. 브라우저가 그 형식을 풀 수 있을 때)  ② 영상 요소로 한 장면씩 넘기기(예전 방식. ①이 안 되면 자동으로).
// 화면에 켜 둔 표시(몸 뼈대·시선·고스트)를 그대로 따른다. 영상은 이 기기 안에서만 만들어진다. 소리는 넣지 않는다(느린 재생용이라).
const MB_URL = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.7/+esm';
const SAVE_TEXT = $('saveT').textContent;
let saving = false, saveStop = false, mbMod = null, srcInfo = null, videoN = 0;   // videoN: 지금까지 넣은 영상 수(진단 정보에서 '지금 영상'과 '앞 영상의 작업'을 가린다)
// 앞 영상의 원본 정보를 버린다. 파일을 읽으려고 열어 둔 것(Input)도 닫아 메모리를 돌려준다.
// 저장이 그 파일을 쓰고 있는 중이면(busy) 지금 닫지 않고 표시만 해 둔다 → 저장이 멈춘 뒤 freeSrc 가 닫는다(닫힌 것을 다시 쓰는 일이 없게).
function freeSrc(i){ if(i && i.input && !i.busy){ try{ i.input.dispose(); }catch(e){} i.input = i.track = null; } }
function dropSrc(){ const i = srcInfo; srcInfo = null; if(i){ i.dead = true; freeSrc(i); } }
// 저장 도구(인터넷에서 받는다). 한 번 못 받으면 1초 뒤 한 번 더 받아 본다(6차: 전체 검사에서 받기가 한 번 끊겨 저장이 바로 실패한 일이 있었다. 폰에서 처음 열 때도 같은 일이 날 수 있다).
//   두 번째는 주소 끝에 표시를 붙인다(브라우저가 실패한 받기를 기억해 두고 같은 주소는 다시 받지 않는 일이 있어서). 받는 파일은 같다. 다시 받은 횟수는 진단 글에 나온다.
//   받는 일은 한 번에 하나만 한다(mbLoading): 주소가 다르면 브라우저가 서로 다른 모듈로 보므로, 두 곳에서 따로 받으면 한쪽이 만든 것을 다른 쪽이 알아보지 못한다.
let mbRetry = 0, mbLoading = null;
const loadMB = () => mbMod ? Promise.resolve(mbMod) : mbLoading || (mbLoading = (async () => {
  try{
    try{ return mbMod = await import(MB_URL); }
    catch(e){
      mbRetry++; console.warn('저장 도구를 받지 못해 한 번 더 받습니다.', e);
      await new Promise(r => setTimeout(r, 1000));
      try{ return mbMod = await import(MB_URL + '?retry=' + mbRetry); }catch(e2){ mbMod = null; throw new Error('nolib'); }
    }
  }finally{ mbLoading = null; }
})());

// 넣은 영상 파일을 읽어 원본의 크기·fps·장면 시각을 알아낸다(파일 안의 표만 읽는다. 장면을 풀지는 않는다).
let srcP = null;   // 읽는 중인 작업. 저장 전 안내와 저장이 동시에 불러도 파일을 한 번만 연다
async function readSource(){
  const file = curFile;
  // 미리보기에서 저장 도구를 못 받았지만 저장 시점에 복구됐다면, 원본 시각표를 다시 읽는다.
  // 이미 도구로 열어 본 파일과 아직 연결이 끊긴 동안에는 같은 정보를 재사용한다.
  if(srcInfo && srcInfo.file === file && !srcInfo.MB && mbMod) dropSrc();
  if(srcInfo && srcInfo.file === file) return srcInfo;
  if(srcP && srcP.file === file) return srcP.p;
  const p = readSource1(file); srcP = { file, p };
  try{ return await p; }finally{ if(srcP && srcP.p === p) srcP = null; }
}
async function readSource1(file){
  const info = { file, w: video.videoWidth, h: video.videoHeight, fps: null, times: null, trust: false, hdr: false, canDecode: false, track: null, input: null, MB: null, why: '' };
  if(file){
    try{
      const MB = info.MB = await loadMB();
      const input = info.input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS });
      const track = await input.getPrimaryVideoTrack();
      if(track){
        const ts = [];
        for await (const p of new MB.EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) ts.push([p.timestamp, p.duration]);
        ts.sort((x, y) => x[0] - y[0]);
        for(let i = 0; i < ts.length - 1; i++) ts[i][1] = ts[i+1][0] - ts[i][0];   // 장면 길이는 다음 장면까지의 간격으로 본다
        info.times = ts.filter(x => x[1] > 0.0005);
        info.first = ts.length ? ts[0][0] : null;
        info.trust = !!ts.length && Math.abs(ts[0][0]) < 0.002;   // 첫 장면이 0초가 아니면 화면(영상 요소)의 시각과 어긋나 있을 수 있다 → 아래에서 실제로 재 본다(calibrate)
        const m = await track.computeFrameRateMetrics();
        info.fps = m.bestGuessFrameRate || null;
        info.hdr = await track.hasHighDynamicRange();
        info.canDecode = await track.canDecode();
        info.dw = await track.getDisplayWidth(); info.dh = await track.getDisplayHeight();
        info.track = track;
      }
    }catch(e){ info.why = 'read_fail'; console.warn('원본 정보를 읽지 못했습니다(예전 방식으로 저장합니다).', e); }
    if(info.times && info.times.length > 4 && !info.trust && file === curFile) info.offsetSec = await calibrate(info);
  }
  if(file !== curFile){ info.dead = true; freeSrc(info); return info; }   // 읽는 사이에 다른 영상으로 바뀌었다: 열어 둔 것을 닫는다
  window.__srcInfo = { w: info.w, h: info.h, fps: info.fps, frames: info.times ? info.times.length : null, first: info.first ?? null, trust: info.trust, offsetSec: info.offsetSec ?? null, hdr: info.hdr, canDecode: info.canDecode, why: info.why };
  return srcInfo = info;
}
// 저장하면 어떻게 나올지 미리 계산한다(크기·fps·길이·용량). 계산은 save-plan.js 에 있다.
// 저장 전 안내(saveInfo)와 실제 저장(saveGhost)이 똑같이 settle() 을 쓴다. 한쪽만 다르게 계산하지 않는다.
const saveEnv = () => ({ handheld: matchMedia('(pointer:coarse)').matches, roomy: (navigator.deviceMemory || 8) >= 8, test: TEST_HOST, forced: TEST_HOST ? new URLSearchParams(location.search).get('save') : null });   // forced 는 시험용: ?save=seek | ?save=direct
const envOf = info => ({ ...saveEnv(), lastResort: !!(info && info.seekDead) });   // 이 영상은 넘기기로 장면을 확인할 수 없다는 것이 드러났으면(seekDead) 바로 풀기를 마지막 수단으로 쓴다
const saveSpan = () => ({ a: pre.a, n: pre.n, step: PSTEP, b: pre.b, fromStart: pre.a <= 0.001, toEnd: isFinite(video.duration) && pre.b >= video.duration - 0.001 });   // b: 정한 구간의 끝(초). 분석 칸(1/30초)에 맞춰 잘라 내지 않는다
// 시험용 ?save=grid : 시각표를 못 쓰는 기기처럼(고른 간격으로 넘기기) 저장해 본다
const srcFor = (info, env) => env.forced === 'grid' ? { ...info, trust: false, offsetSec: null, offset: true } : info;
const canEnc = MB => async p => { try{ return await MB.canEncodeVideo('avc', { width: p.W, height: p.H, bitrate: p.bitrate }); }catch(e){ return false; } };
const fitText = (fit, tail) => fit ? '이 기기는 ' + fit.from.join('×') + ' 저장을 지원하지 않아 ' + fit.to.join('×') + ' 로 ' + tail : '';
const fpsText = f => (Math.abs(f - Math.round(f)) < 0.05 ? Math.round(f) : f.toFixed(1)) + 'fps';
let infoRun = 0;   // 저장 전 안내 계산의 번호. 화질·속도를 빠르게 바꾸면 계산이 겹치는데, 가장 나중에 시작한 계산만 화면을 바꾼다
async function saveInfo(){
  const el = $('saveI'); if(!el || saving || !pre || img || !hasVideo()) return;
  const my = ++infoRun, P = pre, info = await readSource(); if(my !== infoRun || pre !== P || saving || info.dead) return;
  const qKey = $('saveQ').value, sp = parseFloat($('saveSp').value) || 0.5, env = envOf(info);
  let S;
  try{ S = await settle(srcFor(info, env), saveSpan(), qKey, sp, env, info.MB && 'VideoEncoder' in window ? { can: canEnc(info.MB) } : {}); }
  catch(e){ S = await settle(srcFor(info, env), saveSpan(), qKey, sp, env); }      // 인코더를 못 쓰는 기기: 크기를 낮추지 않은 계획만 보여 준다(저장을 누르면 안내가 나온다)
  if(my !== infoRun || pre !== P || saving || info.dead) return;
  const p = S.plan;
  // 원본 fps 를 모르면(파일 정보를 못 읽음) 30fps 라고 적지 않는다. 1/30초 간격으로 넘겨 저장한다는 것만 알린다.
  let t = '원본 ' + p.sw + '×' + p.sh + ' · ' + (p.fpsKnown ? fpsText(p.srcFps) : 'fps 확인 못 함') + ' → 저장 ' + p.W + '×' + p.H + ' · ' + (p.fpsKnown ? '' : '약 ') + fpsText(p.fps) + ' · ' + p.seconds.toFixed(1) + '초 · 약 ' + (p.mb < 10 ? p.mb.toFixed(1) : Math.round(p.mb)) + 'MB';
  t += ' · 소리 없이 저장됩니다';
  if(sp === 1) t += ' · 1배는 불러온 영상의 속도 그대로입니다(이미 느리게 찍힌 영상은 느린 그대로)';
  if(S.fit) t += ' · ' + fitText(S.fit, '저장합니다.');
  if(p.smaller) t += ' (원본보다 낮춰 저장합니다. 화질을 올리면 원본에 가깝게 저장합니다.)';
  if(Math.min(p.sw, p.sh) < 700) t += ' · 넣은 영상 자체가 작습니다. 메신저로 받은 영상은 화질이 줄어 있을 수 있으니, 촬영한 원본을 넣으면 더 선명합니다.';
  if(S.tooBig) t += ' · 파일이 너무 커서 저장할 수 없습니다. 구간을 줄이거나 화질을 낮춰 주세요.';
  el.textContent = t; window.__savePlan = { W: p.W, H: p.H, fps: +p.fps.toFixed(2), seconds: +p.seconds.toFixed(2), mb: +p.mb.toFixed(1), real: p.real, shots: p.shots, srcCount: p.srcCount, srcFps: +p.srcFps.toFixed(2), fpsKnown: p.fpsKnown, sw: p.sw, sh: p.sh, bitrate: p.bitrate, direct: S.direct, why: S.why, grid: p.grid, off: p.off, a: p.a, b: p.b, sp, q: qKey };
}
let saveInfoFor = null, saveUrl = null;
function saveUI(){
  const c = $('saveC'); if(!c) return;
  c.hidden = !(pre && !img && hasVideo());
  $('saveGo').textContent = saving ? '저장 취소' : '영상 저장';
  $('saveSp').disabled = $('saveQ').disabled = saving;
  document.body.classList.toggle('saving', saving);   // 저장하는 동안에는 선·고스트를 바꾸지 못하게 한다(파일 중간부터 달라지지 않게)
  document.querySelectorAll('#wrap,#ctl,.side .card:not(.savec),#retrim,#other').forEach(e => { e.inert = saving; });   // 손가락·마우스뿐 아니라 키보드(Tab·Space)로도 못 바꾸게 한다
  if(c.hidden){ saveInfoFor = null; return; }
  const key = pre; if(saveInfoFor !== key){ saveInfoFor = key; saveInfo().catch(e => console.warn(e)); }
}
// 장면 넘기기·확인은 save-seek.js 에 있다(가짜 영상 요소로 따로 검사한다). 여기서는 이 화면의 시계와 넘기기 함수를 이어 준다.
const seekIO = { waitSeek: (v, t) => waitSeek(v, t), sleep, now: () => performance.now() };
const seekShown = (v, t, ok, wait) => seekShown0(v, t, ok, wait, seekIO);
// 화면(영상 요소)의 시각과 파일 시각표의 차이를 실제로 잰다: 맨 앞 장면이 화면에서 몇 초로 나오는지 보고, 앞·중간·끝 다섯 군데를 더 넘겨 맞는지 확인한다.
// 잴 수 없거나(알림 기능이 없는 브라우저) 한 군데라도 맞지 않으면 null → 시각표를 쓰지 않고 고른 간격으로 넘긴다.
// 여기서 맞았더라도 실제 저장 때는 장면마다 다시 확인한다(seekSave). 그때 어긋나면 그 저장은 버리고 고른 간격으로 다시 만든다.
async function calibrate(info){
  if(!HAS_VFC) return null;
  const T = info.times; let v = null;
  try{
    v = await openV2();
    // (6차) 기다리는 시간을 실제 저장(seekSave: 0.4초·1초·2초)과 같게 맞췄다. 예전에는 0.4초·1초 두 번뿐이라, 컴퓨터가 바쁠 때 재기에 실패해 시각표를 버리고 느린 길(고른 간격)로 갔다(6차 전체 검사에서 드러남: 240장 저장에 244초).
    //   확인 기준(0.0006초 안)은 그대로다. 실패하면 어디서 실패했는지 적어 둔다(진단 글에 나온다).
    info.calFail = null;
    const r0 = await seekShown(v, 0, () => true, 2000); if(r0.mt === null){ info.calFail = { at: 0, got: null, waited: r0.waited, why: 'first' }; return null; }
    const off = r0.mt - T[0][0]; if(Math.abs(off) > 1){ info.calFail = { at: 0, got: r0.mt, waited: r0.waited, why: 'far' }; return null; }
    for(const j of [...new Set([1, Math.floor((T.length - 1)*0.25), Math.floor((T.length - 1)*0.5), Math.floor((T.length - 1)*0.75), T.length - 2])]){
      const x = T[j]; if(!x) continue;
      let r = await seekShown(v, x[0] + off + x[1]/2, mt => Math.abs(mt - off - x[0]) < 0.0006);
      if(!r.ok) r = await seekShown(v, x[0] + off + x[1]/2 + 0.0002, mt => Math.abs(mt - off - x[0]) < 0.0006, 1000);
      if(!r.ok) r = await seekShown(v, x[0] + off + x[1]/2 + 0.0004, mt => Math.abs(mt - off - x[0]) < 0.0006, 2000);
      if(!r.ok){ info.calFail = { at: +x[0].toFixed(4), got: r.mt, n0: r.n0, n1: r.n1, waited: r.waited, why: 'point' }; return null; }
    }
    return off;
  }catch(e){ info.calFail = { at: -1, got: null, waited: 0, why: 'error' }; return null; }finally{ closeV(v); }
}
const lumaOf = (cx, w, h) => { const d = cx.getImageData(0, 0, w, h).data, o = new Float32Array(w*h); for(let i = 0; i < o.length; i++) o[i] = 0.299*d[i*4] + 0.587*d[i*4+1] + 0.114*d[i*4+2]; return o; };
const lumaDiff = (x, y) => { let s = 0; for(let i = 0; i < x.length; i++) s += Math.abs(x[i] - y[i]); return s/x.length; };
// 영상 요소를 저장용으로 하나 더 연다(화면의 영상은 건드리지 않는다). 20초 안에 안 열리면 그만둔다.
async function openV2(){
  const v2 = document.createElement('video'); v2.muted = true; v2.playsInline = true; v2.preload = 'auto';
  await new Promise((res, rej) => {
    const to = setTimeout(() => rej(new SaveError('open_slow')), 20000);
    v2.onloadeddata = () => { clearTimeout(to); res(); }; v2.onerror = () => { clearTimeout(to); rej(new SaveError('open_fail')); };
    watchFrames(v2);
    v2.src = video.currentSrc || video.src; v2.load();
  });
  return v2;
}
// 돌려주는 값: '' 이면 통과, 아니면 이유 코드(save-err.js 의 d_…).
// 바로 풀기가 화면과 같은 그림·같은 시각을 주는지 세 군데에서 확인한다. 색·방향이 다르거나 한 장면씩 밀려 있으면 예전 방식으로 저장한다.
// 먼저 화면(영상 요소) 쪽 그림 세 장을 작게 떠 두고 영상 요소를 닫은 뒤, 디코더 하나로 앞에서부터 한 번만 훑으며 견준다(4K 에서 메모리와 시간을 아낀다).
async function directOk(info, plan, v2){
  const MB = info.MB, L = plan.list, S = 48, T = Math.round(48*plan.H/plan.W);   // 화면 쪽은 화면 시각(ts)으로 넘기고, 디코더 쪽은 파일 시각(t)으로 찾는다
  const c = document.createElement('canvas'); c.width = S; c.height = T; const cx = c.getContext('2d', { willReadFrequently: true });
  const spots = [];
  for(const at of [0.25, 0.5, 0.75]){
    const m = Math.floor((L.length - 1)*at); if(m < 1 || m > L.length - 2 || spots.some(x => x.m >= m - 2)) continue;
    await seekShown(v2, L[m].ts + L[m].d/2);
    cx.drawImage(v2, 0, 0, S, T); spots.push({ m, ref: lumaOf(cx, S, T), dif: [] });
  }
  closeV(v2);                                           // 화면 쪽 디코더를 먼저 놓아 준다
  if(!spots.length) return '';
  const want = spots.flatMap(x => [x.m - 1, x.m, x.m + 1]); let n = 0;
  for await (const s of new MB.VideoSampleSink(info.track).samplesAtTimestamps(want.map(j => L[j].t + L[j].d/2))){
    const spot = spots[Math.floor(n/3)]; n++;
    if(!s) return 'd_decode';
    try{
      if(Math.abs(s.displayWidth/s.displayHeight - plan.sw/plan.sh) > 0.02) return 'd_aspect';
      s.draw(cx, 0, 0, S, T); spot.dif.push(lumaDiff(lumaOf(cx, S, T), spot.ref));
    }finally{ s.close(); }
  }
  c.width = c.height = 0;
  for(const { dif } of spots){
    if(dif.length < 3) return 'd_decode';
    if(dif[1] > 28) return 'd_color';
    const best = Math.min(dif[0], dif[2]); if(best + 1.5 < dif[1] && best < dif[1]*0.6) return 'd_offset';
  }
  return '';
}
// 저장 작업의 기록(진단 정보용). 저장을 시작할 때 새로 만들고, 영상을 바꾸면 지운다 → 앞 작업·앞 영상의 결과가 지금 것처럼 보이지 않는다.
let saveJob = null, saveJobN = 0;
function resetSaveDiag(){ saveJob = null; window.__saved = null; window.__saveFail = null; window.__savePlan = null; window.__job = null; infoRun++; }
async function saveGhost(){
  if(saving || !pre || img || !hasVideo()) return;
  saving = true; saveStop = false; saveUI(); video.pause(); keepAwake(true); stage('save_start');
  if(saveUrl){ URL.revokeObjectURL(saveUrl); saveUrl = null; }   // 앞에 저장한 파일을 메모리에서 놓아 준다(저장을 되풀이해도 쌓이지 않게)
  stopSmooth();                                                  // 매끄러운 재생이 들고 있던 장면(최대 24장)도 놓아 준다
  const P = pre, t0 = performance.now(), say = t => { if(saveJob === job) $('saveT').textContent = t; };   // 영상을 바꾼 뒤에는 앞 저장이 새 화면의 글을 바꾸지 못한다
  const job = saveJob = { id: ++saveJobN, video: videoN, state: 'run', stage: 'load', sp: null, q: null, tries: [], error: '', errText: '', sec: 0 };
  let step = 'load';   // 지금 하는 일. 이유를 모르는 오류가 나면 "어느 단계에서 났는지"만 기록한다(오류 문장은 기록하지 않는다)
  window.__saved = null; window.__saveFail = null; window.__serr = null; window.__job = job;      // 새 저장을 시작하면 앞 저장의 결과는 지운다
  let out = null, v2 = null, oc = null, note = '', info = null;
  window.__saveLog = [];
  const check = () => { if(saveStop) throw new SaveError('stop'); if(pre !== P || saveJob !== job) throw new SaveError('changed'); };
  try{
    if(!('VideoEncoder' in window)) throw new Error('noenc');
    say('저장 도구를 불러오는 중입니다.');
    const MB = await loadMB(); check();
    step = job.stage = 'read';
    info = await readSource(); if(info.dead) throw new SaveError('stop'); info.busy = (info.busy || 0) + 1; check();
    const qKey = job.q = $('saveQ').value, sp = job.sp = parseFloat($('saveSp').value) || 0.5;
    // 확인하다 오류가 나면 그 문장은 버리고 코드(d_error)만 돌려준다(개발자 도구에는 남긴다)
    const checkDirect = async plan => { let v = null; try{ v = await openV2(); return await directOk(info, plan, v); }catch(e){ console.warn('바로 풀기 확인 중 오류', e); return 'd_error'; }finally{ closeV(v); } };
    let done = null, note0 = '', lastFail = null; const routes = routeGuard(3);   // 한 번의 저장에서 같은 방식을 두 번 쓰지 않고, 모두 3번까지만 해 본다
    for(let attempt = 0; !done; attempt++){
      // ① 경로·장면 목록·크기·비트레이트·예상 용량을 먼저 확정한다. 인코더는 그 뒤에, 확정된 값으로만 만든다.
      step = job.stage = 'plan';
      const env = envOf(info), S = await settle(srcFor(info, env), saveSpan(), qKey, sp, env, { can: canEnc(MB), checkDirect }); check();
      const plan = S.plan, direct = S.direct, L = plan.list, W = plan.W, H = plan.H, s = W / acv.width;
      if(!routes.enter(routeOf(direct, plan))) throw new SaveError(lastFail ? lastFail.code : 'verify', lastFail ? lastFail.nums : undefined);   // 이미 버린 방식밖에 남지 않았다(또는 3번을 다 썼다) → 되풀이하지 않고 끝낸다
      const tr = { path: direct ? '바로 풀기' : plan.grid ? '넘기기(고른 간격)' : '넘기기(시각표)', why: S.why, src: plan.srcCount, planned: L.length, added: 0, verified: 0, failed: 0, dups: 0, retries: 0, maxWait: 0, verify: direct ? '시각 일치' : '', note: '', reason: '', result: '진행 중', W, H, off: plan.off };
      job.tries.push(tr);
      if(S.tooBig) throw new SaveError('too_big', { mb: Math.round(plan.mb) });
      if(!L.length) throw new SaveError('empty');
      if(S.why === 'last') note0 = ' 넘기기로는 장면을 확인할 수 없어 다른 방식(바로 풀기)으로 저장했습니다.';
      note = (S.fit ? ' ' + fitText(S.fit, '저장했습니다.') : '') + note0;
      if(S.changed) note += ' 이 영상은 장면 시각을 그대로 쓸 수 없어 ' + fpsText(plan.fps) + ' 로 저장했습니다.';
      oc = document.createElement('canvas'); oc.width = W; oc.height = H;
      const octx = oc.getContext('2d');
      octx.imageSmoothingQuality = 'high';
      step = job.stage = 'enc_start';
      out = new MB.Output({ format: new MB.Mp4OutputFormat(), target: new MB.BufferTarget() });
      const src = new MB.CanvasSource(oc, { codec: 'avc', bitrate: plan.bitrate, keyFrameInterval: 1 });
      out.addVideoTrack(src);
      await out.start(); check();
      step = job.stage = 'frames';
      let k = 0, lastOt = 0, lastOd = 0;
      window.__saveLog = [];
      // 저장용 캔버스에 원본 장면이 그려진 상태에서, 그 장면의 "화면 시각"에 맞는 선·고스트를 저장 크기로 그린다.
      //   관절은 화면 시각으로 분석했다 → 파일 시각(f.t)이 아니라 화면 시각(f.ts, 넘기기에서 확인된 시각이 있으면 그 시각)으로 가져온다.
      const overlay = (f, mt) => {
        // 관절·고스트를 가져올 시각 = 그 장면이 화면에 보이는 시간의 가운데(save-plan.js 의 poseTime).
        //   시각표로 저장할 때는 그 장면의 실제 표시 시간(f.d)을 쓴다. 고른 간격일 때만 원본 장면 길이(1/fps)로 묶는다.
        const shown = typeof mt === 'number' ? mt : f.ts, te = poseTime(f, mt, plan.grid, info.fps), keep = ctx; ctx = octx;
        try{ ctx.setTransform(s,0,0,s,0,0); drawOverlay(acv.width, preAt(te)); drawGhost(te, false); }finally{ ctx = keep; }
        if(window.__saveLog.length < 5000) window.__saveLog.push([+f.t.toFixed(4), +f.ot.toFixed(4), +te.toFixed(4), +shown.toFixed(4)]);
      };
      // 시험 주소에서만: 검사가 걸어 둔 문(window.__saveGate)이 있으면 첫 장면을 넣기 전에 기다린다(저장 중 잠금을 타이밍에 기대지 않고 확인하려고. 6차)
      const add = async (ot, od) => { if(TEST_HOST && !k && window.__saveGate){ window.__atGate = true; await window.__saveGate; window.__atGate = false; check(); } await src.add(ot, od); k++; lastOt = ot; lastOd = od; tr.added = k; if(k % 5 === 0) say('영상을 만드는 중입니다. ' + Math.round(k/L.length*100) + '% · 끝날 때까지 이 창을 닫지 마세요.'); };
      const redo = async (why, code, nums) => {      // 이 시도는 버린다(파일을 만들지 않는다). 다른 방식이 남아 있으면 그쪽으로 다시 만든다. why: 이유 코드, code: 더 해 볼 수 없을 때의 오류 코드
        try{ await out.cancel(); }catch(_){} out = null; oc.width = oc.height = 0; oc = null; closeV(v2); v2 = null;
        tr.reason = why; tr.result = '버림: ' + whyText(why); lastFail = { code, nums };
        note = ''; say('다른 방식으로 다시 만드는 중입니다.');
      };
      if(direct){
        // ② 바로 풀기: 원본 장면을 파일 시각으로 찾아 차례대로 풀어서 쓴다. 한 번에 한 장면만 들고 있다. 계획한 장면이 하나라도 안 나오면 실패로 본다.
        let i = 0;
        for await (const smp of new MB.VideoSampleSink(info.track).samples(L[0].t, L[L.length - 1].t + L[L.length - 1].d)){
          try{
            check();
            while(i < L.length && L[i].t < smp.timestamp - 0.0006) i++;        // 걸러 낸 장면은 건너뛴다(계획한 장면이 안 나온 것도 여기서 지나가므로 아래에서 수를 센다)
            if(i < L.length && Math.abs(L[i].t - smp.timestamp) <= 0.0006){
              octx.setTransform(1,0,0,1,0,0); octx.globalAlpha = 1; smp.draw(octx, 0, 0, W, H);
              overlay(L[i]); await add(L[i].ot, L[i].od); tr.verified++; i++;
            }
          }finally{ smp.close(); }
          if(i >= L.length) break;
        }
        check();
        if(k !== L.length){
          // 하나라도 빠졌으면 그 파일은 버리고, 넘기기로 처음부터 다시 만든다(다음 저장 전 안내도 넘기기 기준이 된다)
          tr.failed = L.length - k;
          info.directBad = 'd_short';
          await redo('d_short', 'direct_short', { k, n: L.length });
          continue;
        }
      }else{
        // ③ 영상 요소로 한 장면씩 넘기기(save-seek.js 의 seekSave). 넘긴 뒤 올라온 장면의 시각(mediaTime)이 원하는 장면인지 확인하고, 확인된 장면만 넣는다.
        //    화면이 가려져 있으면(다른 앱·탭) 브라우저가 장면 알림을 멈춘다 → 그동안은 실패로 세지 않고 기다린다.
        v2 = await openV2(); check();
        const seek = async (T, ok, wait) => {
          for(;;){
            while(document.hidden){ check(); await sleep(300); }
            const r = await seekShown(v2, T, ok, wait);
            if(ok && !r.ok && document.hidden) continue;
            return r;
          }
        };
        let st = null, bad = null;
        try{
          st = await seekSave(L, plan, { v: v2, sd: info.fps > 0 ? 1/info.fps : 0, seek, check, add,
            draw: (f, mt) => { octx.setTransform(1,0,0,1,0,0); octx.globalAlpha = 1; octx.drawImage(v2, 0, 0, W, H); overlay(f, mt); } });
        }catch(e){ if(e && e.code === 'verify'){ bad = e; st = e.detail; } else throw e; }
        Object.assign(tr, { verified: st.verified, dups: st.dups, retries: st.retries, detours: st.detours || 0, maxWait: st.maxWait, failed: st.fails.length, verify: ({ on: '시각 일치', weak: '느슨하게(원본 fps 모름)', none: '확인 불가(' + whyText('v_' + st.reason) + ')' })[st.verify], fails: st.fails.slice(0, 5) });
        window.__seekLog = st.log;
        closeV(v2); v2 = null;
        if(bad){
          // 확인에 실패한 장면이 있으면 파일을 만들지 않는다(확인 없이 끝까지 가는 길은 없다).
          const f = st.fails[0];
          tr.reason = 'v_' + (bad.reason || 'mismatch');
          if(f) tr.note = '바란 시각 ' + f.want + '초, 올라온 시각 ' + (f.got === null ? '모름' : f.got + '초') + ', 알림 번호 ' + f.n0 + '→' + f.n1 + ', 기다린 시간 ' + f.waited + 'ms, 넘긴 횟수 ' + f.tries;
          const dead = bad.reason === 'no_api' || bad.reason === 'no_callback';     // 이 브라우저는 넘기기로 장면을 확인할 길이 없다(고른 간격으로 바꿔도 같다)
          if(plan.grid || dead){
            info.seekBad = tr.reason;
            // 마지막 수단: 장면을 파일 시각으로 직접 찾는 바로 풀기(원본이 크지 않을 때만. save-plan.js 의 canDirect). 그것도 안 되면 내려받지 않고 알린다.
            if(!info.seekDead && canDirect(info, { ...env, lastResort: true })){ info.seekDead = true; await redo(tr.reason, 'verify'); continue; }
            tr.result = '실패: ' + whyText(tr.reason); throw new SaveError('verify');
          }
          // 시각표로 넘기던 중이면 이 브라우저에서는 시각표가 화면과 맞지 않는 것이므로 고른 간격으로 한 번 더 해 본다.
          info.offset = true; info.seekBad = 'table_off';
          await redo(tr.reason, 'verify');
          continue;
        }
        if(k !== L.length - st.dups) throw new SaveError('count', { k, n: L.length - st.dups });
      }
      step = job.stage = 'finalize';
      say('파일로 묶는 중입니다.');
      await out.finalize();
      check();                                              // 묶는 동안 [저장 취소]를 눌렀거나 영상이 바뀌었으면 내려받지 않는다
      const blob = new Blob([out.target.buffer], { type: 'video/mp4' });
      out = null;                                           // 묶은 파일은 blob 하나만 들고 있게 한다
      tr.result = '성공'; step = job.stage = 'download';
      done = { blob, plan, direct, why: S.why, k, tr, end: lastOt + lastOd };
    }
    const { blob, plan, tr } = done, fps = done.k/plan.seconds;
    const url = URL.createObjectURL(blob), el = document.createElement('a'), d = new Date(), p2 = x => String(x).padStart(2, '0');
    el.href = url; el.download = 'ruppell-ghost-' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes()) + '.mp4';
    document.body.appendChild(el); el.click(); el.remove();
    saveUrl = url; setTimeout(() => { if(saveUrl === url){ URL.revokeObjectURL(url); saveUrl = null; } }, 120000);   // 내려받기가 끝날 시간을 준 뒤 놓아 준다. 그 전에 다시 저장하면 그때 놓는다
    if(tr.dups) note += ' 같은 장면 ' + tr.dups + '개는 한 번만 넣었습니다.';
    stage('save_ok'); job.state = 'ok'; job.sec = +((performance.now() - t0)/1000).toFixed(1);
    job.out = { bytes: blob.size, w: plan.W, h: plan.H, fps: +fps.toFixed(2), seconds: +plan.seconds.toFixed(3), bitrate: plan.bitrate, mbps: +(blob.size*8/plan.seconds/1e6).toFixed(2) };
    window.__saved = { job: job.id, bytes: blob.size, frames: done.k, real: done.k, planned: tr.planned, src: tr.src, verified: tr.verified, dups: tr.dups, misses: tr.failed, retries: tr.retries, maxWait: tr.maxWait, verify: tr.verify, path: tr.path, grid: plan.grid, off: plan.off, seekOff: plan.off, w: plan.W, h: plan.H, sp: plan.sp, q: plan.qKey, fps: +fps.toFixed(2), seconds: +plan.seconds.toFixed(3), end: +done.end.toFixed(3), bitrate: plan.bitrate, mbps: job.out.mbps, direct: done.direct, how: done.why, tries: job.tries.length, sec: job.sec, name: el.download };
    say('저장 파일을 만들어 내려받기를 요청했습니다. ' + plan.W + '×' + plan.H + ' · ' + fpsText(fps) + ' · ' + plan.seconds.toFixed(1) + '초 · ' + (blob.size/1048576).toFixed(1) + 'MB.' + note + ' 파일이 실제로 열리고 끝까지 재생되는지 확인해 주세요.');   // 5차: 여기까지는 "브라우저에 내려받기를 요청했다"는 것이다. 파일이 기기에 저장돼 재생되는지는 앱이 알 수 없다
  }catch(e){
    // 오류는 코드로만 남긴다(save-err.js). 브라우저·라이브러리의 오류 문장에는 파일 이름·경로가 들어 있을 수 있어 화면 글·진단 글에 옮기지 않는다.
    const E = saveStop ? { code: 'stop', nums: {} } : errOf(e, step), stopped = E.code === 'stop';       // 취소했거나 다른 영상을 넣어 멈춘 경우: 그 뒤에 난 오류(닫힌 파일 읽기 등)는 취소로 본다
    if(!stopped){ console.error(e); window.__serr = String(e && e.stack || e); }                          // 개발자 도구에서만 본다(복사하는 글에는 들어가지 않는다)
    stage(stopped ? 'save_stop' : 'save_fail', step); job.state = stopped ? 'stop' : 'fail'; job.error = stopped ? '' : E.code; job.errText = stopped ? '' : errText(E.code, E.nums); job.stage = step; job.sec = +((performance.now() - t0)/1000).toFixed(1);
    const tr = job.tries[job.tries.length - 1]; if(tr && tr.result === '진행 중') tr.result = stopped ? '취소' : '실패: 오류 코드 ' + E.code;
    if(saveJob === job){                                 // 그 사이 영상을 바꿨으면(새 화면) 앞 저장의 글·실패를 새 화면에 적지 않는다
      const why = tr && E.code === 'verify' && tr.reason ? ' (' + whyText(tr.reason) + ')' : '';
      say(stopped ? SAVE_ERR.stop
        : E.code === 'noenc' || E.code === 'nolib' ? job.errText
        : E.code === 'verify' ? job.errText + why
        : '저장하지 못했습니다. ' + job.errText + (E.code.startsWith('e_') ? ' (오류 코드 ' + E.code + ')' : '') + ' [영상 저장]을 다시 눌러 주세요.');
      window.__saveFail = stopped ? null : E.code;
    }
    try{ if(out && out.state !== 'finalized') await out.cancel(); }catch(_){}
  }finally{
    closeV(v2);
    if(oc){ oc.width = oc.height = 0; }                   // 저장용 캔버스의 그래픽 메모리를 바로 돌려준다(청소를 기다리지 않는다)
    out = null;
    if(info){ info.busy--; if(info.dead) freeSrc(info); }  // 저장하는 동안 영상이 바뀌었으면, 미뤄 둔 닫기를 지금 한다
    saving = false; saveStop = false; keepAwake(false); saveUI(); saveInfo().catch(() => {});
  }
}
// 진단 정보: 이 기기에서 영상을 어떻게 읽었고 어떻게 저장했는지를 글로 모은다. 문제가 있을 때 복사해 보내는 용도.
// 넣지 않는 것: 파일 이름, 영상·사진, 관절 좌표, 오류의 원래 문장·스택. 넣는 것: 크기·fps·장면 수·시각 차이·저장 경로와 수치, 정해 둔 오류 코드와 설명(save-err.js).
// 글로 들어가는 이유·오류는 모두 save-err.js 의 표에서 꺼낸다(whyText·errText). 표에 없는 값은 '기타'로만 적힌다.
function saveDiag(){
  const i = srcInfo, p = window.__savePlan, j = saveJob, e = saveEnv(), L = [];
  L.push('RUPPELL 저장 진단 ' + new Date().toISOString().slice(0, 16).replace('T', ' '));
  L.push('브라우저: ' + navigator.userAgent);
  L.push('기기: 손가락 화면 ' + (e.handheld ? '예' : '아니오') + ' · 메모리 ' + (navigator.deviceMemory || '모름') + 'GB · 장면 알림 ' + (HAS_VFC ? '있음' : '없음') + ' · 인코더 ' + ('VideoEncoder' in window ? '있음' : '없음') + ' · 보안 연결 ' + (window.isSecureContext ? '예' : '아니오') + ' · 클립보드 ' + (navigator.clipboard && navigator.clipboard.writeText ? '있음' : '없음'));
  L.push('실행 단계: ' + stageText());
  if(mbRetry) L.push('저장 도구 다시 받음: ' + mbRetry + '번');
  L.push('[지금 영상] ' + videoN + '번째로 넣은 영상');
  if(i){
    L.push('원본 크기: ' + i.w + '×' + i.h + ' · 장면 ' + (i.times ? i.times.length + '개' : '확인 못 함') + ' · HDR ' + (i.hdr ? '예' : '아니오') + ' · 바로 풀기 ' + (i.canDecode ? '가능' : '불가') + (i.file ? ' · 파일 ' + (i.file.size/1048576).toFixed(1) + 'MB' : ''));
    L.push('원본 fps: ' + (i.fps ? i.fps.toFixed(3) + ' (파일의 장면 시각으로 계산한 값)' : '확인 못 함 (저장할 때는 1/30초 간격으로 넘기며, 이때의 fps 는 어림값)'));
    L.push('파일 시각과 화면 시각의 차이: ' + (!i.times ? '확인 못 함(시각표 없음)' : i.trust ? '0초 (첫 장면이 0초에서 시작)' : typeof i.offsetSec === 'number' ? i.offsetSec.toFixed(4) + '초 (실제로 재서 확인. 파일의 첫 장면 ' + (i.first ?? 0).toFixed(4) + '초)' : '확인 못 함 (파일의 첫 장면 ' + (i.first ?? 0).toFixed(4) + '초. 고른 간격으로 넘김)' + (i.calFail ? ' · 재다가 어긋난 곳 ' + i.calFail.at + '초, 올라온 시각 ' + i.calFail.got + ', 알림 ' + i.calFail.n0 + '→' + i.calFail.n1 : '')));
    if(i.calFail) L.push('시각 차이 재기 실패: ' + ({ first: '첫 장면 알림이 오지 않음', far: '차이가 1초를 넘음', point: '확인 지점에서 맞는 장면이 올라오지 않음', error: '재는 중 오류' }[i.calFail.why] || '-') + ' · 지점 ' + i.calFail.at + '초 · 올라온 시각 ' + (i.calFail.got === null ? '없음' : (+i.calFail.got).toFixed(4) + '초') + ' · 기다림 ' + (i.calFail.waited || 0) + 'ms');
    if(i.directBad || i.seekBad || i.seekDead || i.why) L.push('이 영상에서 있었던 일: ' + [i.directBad && '바로 풀기 못 씀(' + whyText(i.directBad) + ')', i.seekBad && '넘기기: ' + whyText(i.seekBad), i.seekDead && '넘기기로 확인하지 못해 바로 풀기를 마지막 수단으로 씀', i.why && whyText('read_fail')].filter(Boolean).join(' · '));
  }else L.push('원본: 아직 읽지 않음');
  if(pre) L.push('분석 구간: ' + pre.a.toFixed(3) + '초 ~ ' + pre.b.toFixed(3) + '초 (' + pre.n + '칸) · 영상 길이 ' + (isFinite(video.duration) ? video.duration.toFixed(3) + '초' : '모름') + (saveSpan().toEnd ? ' · 끝까지' : '') + (saveSpan().fromStart ? ' · 처음부터' : ''));
  if(p) L.push('저장 전 안내(지금 고른 값): ' + p.sp + '배 · ' + p.q + ' · 출력 ' + p.W + '×' + p.H + ' · ' + (p.fpsKnown ? '' : '약 ') + p.fps + 'fps · ' + p.seconds + '초 · 구간 안 원본 장면 ' + p.srcCount + '장 · 넣을 장면 ' + p.real + '장 · 약 ' + p.mb + 'MB · ' + (p.direct ? '바로 풀기' + (p.why ? '(' + whyText(p.why) + ')' : '') : '넘기기(' + whyText(p.why) + ')') + (p.grid ? ' · 고른 간격' : ' · 시각표'));
  if(!j) L.push('[저장 작업] 이 영상으로는 아직 저장하지 않음');
  else{
    L.push('[저장 작업 ' + j.id + '번] ' + ({ run: '진행 중', ok: '파일을 만들어 내려받기 요청함(재생 확인은 사람이)', fail: '실패', stop: '취소함' })[j.state] + (j.video !== videoN ? ' (앞 영상의 작업)' : '') + ' · ' + (j.sp ?? '?') + '배 · ' + (j.q || '?') + ' · 걸린 시간 ' + j.sec + '초' + (j.error ? ' · 오류 코드 ' + j.error + ' (' + (j.errText || errText(j.error)) + ')' : ''));
    j.tries.forEach((t, n) => L.push('  시도 ' + (n + 1) + ': ' + t.path + (t.why ? ' (' + whyText(t.why) + ')' : '') + ' · 출력 ' + t.W + '×' + t.H + ' · 구간 안 원본 장면 ' + t.src + ' · 계획 ' + t.planned + ' · 인코더에 넣음 ' + t.added + ' · 확인 성공 ' + t.verified + ' · 확인 실패 ' + t.failed + ' · 같은 장면이라 뺌 ' + t.dups + ' · 다시 넘김 ' + t.retries + '회 · 보조 이동 ' + (t.detours || 0) + '회 · 가장 오래 기다림 ' + t.maxWait + 'ms · 장면 확인 ' + (t.verify || '-') + ' · 시각 차이 ' + (t.off || 0).toFixed(4) + '초 · 결과 ' + t.result + (t.note ? ' · ' + t.note : '')));
    if(j.out) L.push('  저장 파일: ' + j.out.w + '×' + j.out.h + ' · ' + j.out.fps + 'fps · ' + j.out.seconds + '초 · ' + (j.out.bytes/1048576).toFixed(1) + 'MB · 정한 화질 ' + (j.out.bitrate/1e6).toFixed(2) + 'Mbps, 실제 ' + j.out.mbps + 'Mbps');
  }
  return L.join('\n');
}
if($('saveD')) $('saveD').onclick = async () => {
  const t = saveDiag(), b = $('saveD'); window.__diagText = t;
  let ok = false; try{ await navigator.clipboard.writeText(t); ok = true; }catch(e){}
  const box = $('saveDT'); box.value = t; box.hidden = ok;          // 복사가 막힌 브라우저에서는 글 상자를 보여 준다(길게 눌러 복사)
  b.textContent = ok ? '복사했습니다' : '아래 글을 복사해 주세요'; setTimeout(() => { b.textContent = '저장 진단 정보 복사'; }, 2500);
};
$('saveGo').onclick = () => { if(saving){ saveStop = true; $('saveT').textContent = '저장을 멈추는 중입니다.'; } else saveGhost(); };
$('saveQ').onchange = $('saveSp').onchange = () => saveInfo().catch(e => console.warn(e));
