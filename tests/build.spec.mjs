// 만들기(build.sh) 검사: 저장소의 index.html 이 src 에서 다시 만든 것과 같은지, 채워지지 않은 {{이름}} 이 없는지.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './helpers.mjs';

test('index.html 은 src 를 그대로 만든 결과다(직접 고친 흔적 없음)', () => {
  // 4차: 저장소의 index.html 을 덮어썼다 되돌리지 않고, 임시 폴더에 복사해 만든 뒤 견준다. 견줄 build.sh 를 바꿨을 때(RUPPELL_BUILD_SH)도 이 검사에 똑같이 적용된다.
  const before = fs.readFileSync(path.join(ROOT, 'index.html'));
  const r = sandbox(() => {});
  expect(r.code, r.out).toBe(0);
  expect(Buffer.from(r.html, 'utf8').equals(before), 'index.html 이 src 와 다릅니다. bash build.sh 를 돌린 뒤 올리세요.').toBe(true);
});

test('index.html 에 채워지지 않은 {{이름}} 과 옛 주소가 없다', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  expect(html).not.toMatch(/\{\{[^}]*\}\}/);
  expect(html, '사이트 주소를 코드에 직접 적지 않는다').not.toMatch(/github\.io/);
});

// ---- 2026-12-15 교차 검토: 원본 파일이 빠졌는데도 "만들었습니다"라고 하던 문제 ----
// 저장소를 건드리지 않게 임시 폴더에 build.sh 와 src 를 복사해서 돌린다.
// RUPPELL_BUILD_SH(고치기 전 build.sh 로 같은 검사를 돌려 볼 때 쓴다)는 이 파일의 "build.sh 를 실행하는 모든 검사"에 적용된다(4차: 예전에는 두 검사가 저장소의 build.sh 를 직접 돌렸다).
function sandbox(change, env){
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ruppell-build-'));
  fs.cpSync(path.join(ROOT, 'src'), path.join(dir, 'src'), { recursive: true });
  fs.copyFileSync(process.env.RUPPELL_BUILD_SH || path.join(ROOT, 'build.sh'), path.join(dir, 'build.sh'));   // RUPPELL_BUILD_SH: 고치기 전 build.sh 로 같은 검사를 돌려 볼 때만 쓴다
  fs.writeFileSync(path.join(dir, 'index.html'), 'OLD');
  change(dir);
  let code = 0, out = '';
  const e2 = env ? env(dir) : {};
  try { out = execFileSync('bash', ['build.sh'], { cwd: dir, stdio: 'pipe', env: { ...process.env, ...e2 } }).toString(); } catch (e) { code = e.status; out = String(e.stdout || '') + String(e.stderr || ''); }
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const made = e2.OUT && fs.existsSync(e2.OUT) ? fs.readFileSync(e2.OUT) : null;
  fs.rmSync(dir, { recursive: true, force: true });
  return { code, out, html, made };
}
test('임시 폴더에서도 정상 원본은 그대로 만들어진다', () => {
  const r = sandbox(() => {});
  expect(r.code).toBe(0);
  expect(r.html).toBe(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'));
});
for (const f of ['src/app.js', 'src/styles.css', 'src/head.html', 'src/pages/10-home.html', 'src/pages/40-apply-offline.html']){
  test('원본 파일이 없으면 만들기를 멈추고 index.html 을 바꾸지 않는다: ' + f, () => {
    const r = sandbox(dir => fs.rmSync(path.join(dir, f)));
    expect(r.code, r.out).not.toBe(0);
    expect(r.html, '실패했는데 index.html 이 바뀌었다').toBe('OLD');
  });
}
test('원본 파일이 비어 있어도 만들기를 멈춘다', () => {
  const r = sandbox(dir => fs.writeFileSync(path.join(dir, 'src/app.js'), ''));
  expect(r.code, r.out).not.toBe(0);
  expect(r.html).toBe('OLD');
});
test('data.txt 가 없으면 만들기를 멈춘다', () => {
  const r = sandbox(dir => fs.rmSync(path.join(dir, 'src/data.txt')));
  expect(r.code, r.out).not.toBe(0);
  expect(r.html).toBe('OLD');
});

// ---- 2026-12-15 2차 교차 검토: 메뉴·바닥글이 빠져도, data.txt 가 잘못돼도 만들어지던 문제 ----
for (const f of ['src/pages/00-menu.html', 'src/pages/90-footer.html', 'src/pages/20-offline.html', 'src/pages/30-online.html', 'src/pages/50-apply-online.html']){
  test('화면 파일 7개 가운데 하나라도 없으면 멈춘다: ' + f, () => {
    const r = sandbox(dir => fs.rmSync(path.join(dir, f)));
    expect(r.code, r.out).not.toBe(0);
    expect(r.html, 'index.html 을 건드리면 안 된다').toBe('OLD');
    expect(r.out).toContain(path.basename(f));
  });
}
const DATA_BAD = [
  ['같은 이름이 두 번',           t => t + '\n정규_입문_가격=25\n'],
  ['가격에 숫자가 아닌 값',       t => t.replace(/^정규_입문_가격=.*$/m, '정규_입문_가격=이십')],
  ['최소 인원에 숫자가 아닌 값',  t => t.replace(/^레이싱_입문_최소=.*$/m, '레이싱_입문_최소=4명쯤')],
  ['값에 큰따옴표(자바스크립트를 깨뜨림)', t => t.replace(/^정규_기간=.*$/m, '정규_기간=5주";alert(1);"')],
  ['값에 꺾쇠(HTML 을 깨뜨림)',   t => t.replace(/^설정_사이트_제목=.*$/m, '설정_사이트_제목=<script>alert(1)</script>')],
  ['값에 작은따옴표',             t => t.replace(/^정규_입문_수업=.*$/m, "정규_입문_수업=2시간'")],
  ['값이 비어 있음',              t => t.replace(/^온라인_1건=.*$/m, '온라인_1건=')],
  ['현재 인원 주소가 https 가 아님', t => t.replace(/^설정_현재인원_주소=.*$/m, '설정_현재인원_주소=javascript:alert(1)')],
  ['검색 노출 값이 정해진 둘 중 하나가 아님', t => t.replace(/^설정_검색_노출=.*$/m, '설정_검색_노출=index')],
  ['이름에 쓸 수 없는 글자',      t => t + '\n가격.*=1\n'],
];
for (const [name, change] of DATA_BAD){
  test('data.txt 가 잘못되면 멈춘다: ' + name, () => {
    const r = sandbox(dir => { const f = path.join(dir, 'src', 'data.txt'); fs.writeFileSync(f, change(fs.readFileSync(f, 'utf8'))); });
    expect(r.code, r.out).not.toBe(0);
    expect(r.html, 'index.html 을 건드리면 안 된다').toBe('OLD');
  });
}

// ---- 2026-12-16 3차 교차 검토 ----
// ① 정상 값인데 막히던 것: 작은따옴표가 든 제목, &가 든 주소. → 들어가는 자리(HTML·자바스크립트)에 맞게 바꿔 넣는다.
const setData = (k, v) => dir => { const f = path.join(dir, 'src', 'data.txt'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(new RegExp('^' + k + '=.*$', 'm'), () => k + '=' + v)); };
test("data.txt: 작은따옴표가 든 제목(Ruppell's BMX)은 만들어지고, HTML 자리에 안전하게 들어간다", () => {
  const r = sandbox(setData('설정_사이트_제목', "Ruppell's BMX & Friends"));
  expect(r.code, r.out).toBe(0);
  expect(r.html).toContain('<title>Ruppell&#39;s BMX &amp; Friends</title>');
});
test('data.txt: &가 든 https 주소(a=1&b=2)는 만들어지고, 자바스크립트 글자열 안에 그대로 들어간다', () => {
  const url = 'https://script.google.com/macros/s/abc/exec?a=1&b=2';
  const r = sandbox(setData('설정_현재인원_주소', url));
  expect(r.code, r.out).toBe(0);
  expect(r.html).toContain('fetch("' + url + '")');
});
test('data.txt: 큰따옴표·작은따옴표가 든 제목도 자바스크립트나 HTML 을 깨뜨리지 않는다', () => {
  const r = sandbox(setData('설정_사이트_제목', 'A "B" \'C\''));
  expect(r.code, r.out).toBe(0);
  expect(r.html).toContain('<title>A &quot;B&quot; &#39;C&#39;</title>');
});
// ② 잘못된 값인데 통과하던 것
const DATA_BAD3 = [
  ['주소에 사이트 이름이 없음(https://?)', setData('설정_현재인원_주소', 'https://?')],
  ['주소에 빈칸',                          setData('설정_현재인원_주소', 'https://a.com/x y')],
  ['주소에 따옴표',                        setData('설정_현재인원_주소', 'https://a.com/");alert(1);("')],
  ['온라인 가격의 쉼표가 잘못됨(1,,000)',  setData('온라인_1건', '1,,000')],
  ['온라인 가격의 쉼표 자리가 틀림(99,00)', setData('온라인_1건', '99,00')],
  ['전화번호가 줄표뿐(---)',               setData('설정_문의_전화', '---')],
  ['전화번호 자릿수가 모자람',             setData('설정_문의_전화', '010-12-34')],
  ['사업자번호가 줄표뿐(--)',              setData('설정_사업자번호', '--')],
  ['사업자번호 자릿수가 틀림',             setData('설정_사업자번호', '6755401021')],
  ['수업 시간에 기호',                     setData('정규_입문_수업', '2시간;alert(1)')],
  ['값에 역슬래시',                        setData('설정_사이트_제목', 'A\\B')],
];
for (const [name, change] of DATA_BAD3){
  test('data.txt 가 잘못되면 멈춘다(3차): ' + name, () => {
    const r = sandbox(change);
    expect(r.code, r.out).not.toBe(0);
    expect(r.html, 'index.html 을 건드리면 안 된다').toBe('OLD');
  });
}
// ③ 화면 확인이 app.js 의 띄어쓰기에 기대던 것: "var views=" 를 "var views = " 로 쓰면 확인이 통째로 빠졌다
const editFile = (rel, fn) => dir => { const f = path.join(dir, rel); fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8'))); };
test('화면 목록을 띄어 쓰고(var views = [ … ]) 화면 id 를 바꿔도 멈춘다', () => {
  const r = sandbox(dir => {
    editFile('src/app.js', t => { expect(t).toContain('var views=['); return t.replace('var views=[', 'var views = [ ').replace('"home",', "'home' ,\n   "); })(dir);
    editFile('src/pages/10-home.html', t => { expect(t).toContain('id="v-home"'); return t.replace('id="v-home"', 'id="v-first"'); })(dir);
  });
  expect(r.code, r.out).not.toBe(0);
  expect(r.out).toContain('v-home');
  expect(r.html).toBe('OLD');
});
test('화면 목록을 띄어 써도 화면이 다 있으면 만들어진다', () => {
  const r = sandbox(editFile('src/app.js', t => t.replace('var views=[', 'var views = [ ')));
  expect(r.code, r.out).toBe(0);
});
test('app.js 에서 화면 목록을 찾지 못하면 통과시키지 않고 멈춘다', () => {
  const r = sandbox(editFile('src/app.js', t => t.replace('var views=[', 'var pages=[')));
  expect(r.code, r.out).not.toBe(0);
  expect(r.html).toBe('OLD');
});
test('OUT 을 주면 그 자리에 만들고 작업 폴더의 index.html 은 건드리지 않는다', () => {
  const r = sandbox(() => {}, dir => ({ OUT: path.join(dir, 'x.html').replace(/\\/g, '/') }));
  expect(r.code, r.out).toBe(0);
  expect(r.made && r.made.equals(fs.readFileSync(path.join(ROOT, 'index.html'))), 'OUT 에 만든 것이 저장소의 index.html 과 같다').toBe(true);
  expect(r.html, '작업 폴더의 index.html 은 그대로').toBe('OLD');
});

