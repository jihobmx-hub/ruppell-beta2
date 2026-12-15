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
