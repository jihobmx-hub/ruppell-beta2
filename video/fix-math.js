// 관절 고치기 계산 가운데 화면을 쓰지 않는 순수 계산. app.js 가 불러 쓰고, tests/unit/fix-math.test.mjs 가 검사한다.
export const DKEYS = ['px','py','sp','hd','ua0','fa0','ua1','fa1','th0','sh0','th1','sh1'];   // 고친 만큼: 골반 이동 2개 + 각도 10개
export const ANGLE_KEYS = DKEYS.filter(k => k !== 'px' && k !== 'py');
// 두 각도의 차이를 -180°~180° 로
export const angd = (a, b) => { let d = (a - b) % (2*Math.PI); if(d > Math.PI) d -= 2*Math.PI; if(d < -Math.PI) d += 2*Math.PI; return d; };
// 고친 장면 A 와 B 사이(t: 0~1)의 '고친 만큼'. 돌려주는 각도는 180° 를 넘을 수 있다(돌리는 데 쓰는 값이라 문제없다).
export function mixD(A, B, t){
  const out = {};
  for(const k of DKEYS) out[k] = (k === 'px' || k === 'py') ? A[k] + (B[k] - A[k])*t     // 골반 이동: 직선으로
                                                            : A[k] + angd(B[k], A[k])*t;   // 각도: 짧은 쪽으로 돈다(170° → -170° 는 20° 만 돈다. 0° 를 거쳐 340° 를 돌지 않는다)
  return out;
}
