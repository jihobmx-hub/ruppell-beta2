// Ruppell 4차 추가 검사. Node 내장 도구만 사용하며 기기, 영상, 네트워크가 필요 없다.
// tests/unit/review4.test.mjs 로 복사한 뒤 node --test tests/unit/review4.test.mjs
// 아래 [정책]은 새로 제안하는 기본 저장 정책이다. 현재의 예외 동작을 과거의 합의로 간주하지 않는다.
// 저장 단계에서 대체 경로를 선택하는 것은 허용한다. 이 모듈에서 확인 없이 성공시키는 것은 막는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {planFor} from '../../video/save-plan.js';
import {seekShown, seekSave} from '../../video/save-seek.js';
import {trackIds,buildSegs,keysOnTrack,joined} from '../../video/track-math.js';

const span = b => ({a:0,b,n:Math.ceil(30*b),step:1/30});
function plan(fps, b, table=true) {
  const times = table ? Array.from({length: Math.ceil(fps*b)+2},(_,i)=>[i/fps,1/fps]) : null;
  return planFor({w:720,h:1280,fps,times,trust:table},span(b),'high',0.5,false);
}
const p8 = () => plan(120,8/120);
const at = rate => t => Math.floor(t*rate+1e-9)/rate;
function run(p, sd, report, api=true) {
  const v = {__n: api?0:undefined, __mt:null};
  let ms=0, calls=0;
  const added=[], shown=[];
  const io = {
    now:()=>ms, sleep:async x=>{ms+=x;},
    waitSeek:async (el,t)=>{
      ms+=3;
      const value=report(t,++calls);
      if(api && value!=null){ el.__mt=value; el.__n++; }
    }
  };
  return seekSave(p.list,p,{
    v,sd,check(){},seek:(t,ok,w)=>seekShown(v,t,ok,w,io),
    draw:(f,mt)=>shown.push(mt),add:async (t,d)=>added.push([t,d])
  }).then(st=>({st,added,shown}));
}
async function mustStop(promise){
  await assert.rejects(promise,e=>e?.code==='verify','이 경로에서 검증할 수 없으면 verify 오류로 상위 저장 함수에 알려야 한다');
}
test('[기준] 120fps 정상 알림이면 8장 모두 확인한다',async()=>{
  const r=await run(p8(),1/120,at(120));
  assert.equal(r.st.verified,8);
  assert.deepEqual(r.shown,Array.from({length:8},(_,i)=>i/120));
  assert.equal(r.added.length,8);
});
test('[기준] 120fps인데 장면 시각이 계속 0이면 실패한다',async()=>{
  await mustStop(run(p8(),1/120,()=>0));
});
test('[정책] 장면 알림 기능 자체가 없으면 확인 없는 저장 성공을 막는다',async()=>{
  await mustStop(run(p8(),1/120,()=>null,false));
});
test('[정책] 장면 알림 기능이 있지만 응답이 전혀 없으면 저장 성공을 막는다',async()=>{
  await mustStop(run(p8(),1/120,()=>null));
});
test('[정책] 첫 3회 무응답 후 매번 잘못된 0초 알림이 와도 성공하면 안 된다',async()=>{
  await mustStop(run(p8(),1/120,(_t,n)=>n<=3?null:0));
});
test('[정책] fps 미상에서 중간 0.2초 동안 잘못된 한 시각이 반복되면 그대로 성공시키지 않는다',async()=>{
  const p=plan(null,2,false), normal=at(30);
  assert.equal(p.list.length,60);
  await mustStop(run(p,0,t=>t>=0.5 && t<0.7 ? 0.5 : normal(t)));
});
test('[기준] 정상 15fps를 30칸으로 읽을 때 중복을 만들지 않고 끝 길이를 지킨다',async()=>{
  const p=plan(null,8/30,false);
  const r=await run(p,0,at(15));
  assert.deepEqual(r.shown,[0,1/15,2/15,3/15]);
  assert.ok(Math.abs(r.added.at(-1).reduce((t,d)=>t+d)-8/15)<1e-8);
});
for (const [rate,n] of [[30000/1001,60],[60000/1001,120],[120000/1001,240]]) {
  test('[시간] '+rate.toFixed(3)+'fps의 0~2초, 마지막 중심도 구간 안이면 '+n+'장',()=>{
    // 화면 첫 시각 0, 일정한 간격인 시험 원본. 마지막 중심과 그다음 중심을 따로 확인한다.
    assert.ok((n-.5)/rate<2 && (n+.5)/rate>=2);
    const ref=plan(rate,2), grid=plan(rate,2,false);
    assert.equal(ref.list.length,n);
    assert.equal(grid.list.length,n);
    assert.ok(Math.abs(grid.list.at(-1).ts-(n-1)/rate)<1e-7);
  });
}
test('[기준] 무조건 올림도 금지. 중앙이 구간 밖이거나 정확히 끝에 걸리면 빼기',()=>{
  for(const b of [2+0.1/30,2+0.5/30]) assert.equal(plan(30,b,false).list.length,60);
});
const pose=(x,R=100)=>({lm:Array.from({length:33},(_,i)=>({x,y:400+(i%2?-.4:.4)*R,v:1})),pair:true,riders:0});
test('[기준] 2.3배 크기 변화는 별도 추적 번호다',()=>{
  const T=[pose(100),pose(100),pose(130,230),pose(130,230)];
  assert.deepEqual(trackIds(T),[0,0,1,1]);
});
test('[추적] 1.2R를 넘는 즉시 이동은 구간과 추적 번호가 함께 끊기고 앞 교정도 넘어가지 않는다',()=>{
  const T=[100,200,330,430].map(x=>pose(x));
  assert.deepEqual(buildSegs(T).map(g=>[g.a,g.b]),[[0,1],[2,3]]);
  const ids=trackIds(T);
  assert.deepEqual(keysOnTrack([1],ids,2),[]);
  assert.equal(joined(ids,1),false);
  assert.deepEqual(ids,[0,0,1,1]);
});
