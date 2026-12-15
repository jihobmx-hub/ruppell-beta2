# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: build.spec.mjs >> index.html 은 src 를 그대로 만든 결과다(직접 고친 흔적 없음)
- Location: tests\build.spec.mjs:8:1

# Error details

```
Error: index.html 이 src 와 다릅니다. bash build.sh 를 돌린 뒤 올리세요.

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  1  | // 만들기(build.sh) 검사: 저장소의 index.html 이 src 에서 다시 만든 것과 같은지, 채워지지 않은 {{이름}} 이 없는지.
  2  | import { test, expect } from '@playwright/test';
  3  | import { execFileSync } from 'node:child_process';
  4  | import fs from 'node:fs';
  5  | import path from 'node:path';
  6  | import { ROOT } from './helpers.mjs';
  7  | 
  8  | test('index.html 은 src 를 그대로 만든 결과다(직접 고친 흔적 없음)', () => {
  9  |   const file = path.join(ROOT, 'index.html');
  10 |   const before = fs.readFileSync(file);
  11 |   try {
  12 |     execFileSync('bash', ['build.sh'], { cwd: ROOT, stdio: 'pipe' });
  13 |     const after = fs.readFileSync(file);
> 14 |     expect(after.equals(before), 'index.html 이 src 와 다릅니다. bash build.sh 를 돌린 뒤 올리세요.').toBe(true);
     |                                                                                         ^ Error: index.html 이 src 와 다릅니다. bash build.sh 를 돌린 뒤 올리세요.
  15 |   } finally { fs.writeFileSync(file, before); }
  16 | });
  17 | 
  18 | test('index.html 에 채워지지 않은 {{이름}} 과 옛 주소가 없다', () => {
  19 |   const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  20 |   expect(html).not.toMatch(/\{\{[^}]*\}\}/);
  21 |   expect(html, '사이트 주소를 코드에 직접 적지 않는다').not.toMatch(/github\.io/);
  22 | });
  23 | 
```