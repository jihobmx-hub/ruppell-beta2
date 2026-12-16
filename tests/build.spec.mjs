// 만들기(build.sh) 검사: 저장소의 index.html 이 src 에서 다시 만든 것과 같은지, 채워지지 않은 {{이름}} 이 없는지.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './helpers.mjs';

test('index.html 은 src 를 그대로 만든 결과다(직접 고친 흔적 없음)', () => {
  const file = path.join(ROOT, 'index.html');
  const before = fs.readFileSync(file);
  try {
    execFileSync('bash', ['build.sh'], { cwd: ROOT, stdio: 'pipe' });
    const after = fs.readFileSync(file);
    expect(after.equals(before), 'index.html 이 src 와 다릅니다. bash build.sh 를 돌린 뒤 올리세요.').toBe(true);
  } finally { fs.writeFileSync(file, before); }
});

test('index.html 에 채워지지 않은 {{이름}} 과 옛 주소가 없다', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  expect(html).not.toMatch(/\{\{[^}]*\}\}/);
  expect(html, '사이트 주소를 코드에 직접 적지 않는다').not.toMatch(/github\.io/);
});

// ---- 2026-12-15 교차 검토: 원본 파일이 빠졌는데도 "만들었습니다"라고 하던 문제 ----
// 저장소를 건드리지 않게 임시 폴더에 build.sh 와 src 를 복사해서 돌린다.
function sandbox(change){
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ruppell-build-'));
  fs.cpSync(path.join(ROOT, 'src'), path.join(dir, 'src'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'build.sh'), path.join(dir, 'build.sh'));
  fs.writeFileSync(path.join(dir, 'index.html'), 'OLD');
  change(dir);
  let code = 0, out = '';
  try { out = execFileSync('bash', ['build.sh'], { cwd: dir, stdio: 'pipe' }).toString(); } catch (e) { code = e.status; out = String(e.stdout || '') + String(e.stderr || ''); }
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  fs.rmSync(dir, { recursive: true, force: true });
  return { code, out, html };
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
