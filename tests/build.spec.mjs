// 만들기(build.sh) 검사: 저장소의 index.html 이 src 에서 다시 만든 것과 같은지, 채워지지 않은 {{이름}} 이 없는지.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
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
