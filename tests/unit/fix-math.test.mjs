// 관절 고치기 계산 검사.  실행: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mixD, angd, DKEYS, ANGLE_KEYS } from '../../video/fix-math.js';

const deg = d => d*Math.PI/180, D = o => Object.fromEntries(DKEYS.map(k => [k, o[k] || 0]));
const near = (a, b) => Math.abs(angd(a, b)) < 1e-9;

test('고친 각도 사이 잇기: 170° 와 -170° 사이는 180° 쪽 짧은 길로 간다(0° 를 거쳐 한 바퀴 돌지 않는다)', () => {
  const A = D({ ua0: deg(170) }), B = D({ ua0: deg(-170) });
  assert.ok(near(mixD(A, B, 0.5).ua0, deg(180)), '가운데는 180° 여야 한다. 실제: ' + (mixD(A, B, 0.5).ua0*180/Math.PI).toFixed(1) + '°');
  assert.ok(near(mixD(A, B, 0.25).ua0, deg(175)));
  assert.ok(near(mixD(A, B, 0).ua0, deg(170)) && near(mixD(A, B, 1).ua0, deg(-170)), '양 끝은 그대로');
});
test('고친 각도 사이 잇기: 보통 범위에서는 예전과 같은 값이다', () => {
  const A = D({ ua0: deg(10), sh1: deg(-40), px: 0.2, py: -0.1 }), B = D({ ua0: deg(50), sh1: deg(20), px: 0.6, py: 0.3 });
  const M = mixD(A, B, 0.5);
  assert.ok(near(M.ua0, deg(30)) && near(M.sh1, deg(-10)));
  assert.ok(Math.abs(M.px - 0.4) < 1e-12 && Math.abs(M.py - 0.1) < 1e-12, '골반 이동은 직선으로 잇는다');
  for (const k of ANGLE_KEYS) assert.ok(Number.isFinite(M[k]));
});
test('고친 각도 사이 잇기: 한 걸음마다 도는 양이 고르다(갑자기 튀지 않는다)', () => {
  const A = D({ th0: deg(150) }), B = D({ th0: deg(-150) });   // 짧은 길은 60°
  let prev = mixD(A, B, 0).th0;
  for (let i = 1; i <= 10; i++){ const v = mixD(A, B, i/10).th0; assert.ok(Math.abs(Math.abs(angd(v, prev)) - deg(6)) < 1e-9, i + '번째 걸음: ' + (angd(v, prev)*180/Math.PI).toFixed(1) + '°'); prev = v; }
});
