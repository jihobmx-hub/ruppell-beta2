// 루펠5 검토 후 추가한 합성 검사. 실제 파일, 모델, 브라우저, 외부 접속이 필요 없다.
// 테스트 범위는 선수를 고른 뒤의 구간 판정과 fps 미상 저장 경로다.
// 선수를 직접 골랐을 때 기준 구간이 없으면 자동 선택으로 돌아가지 않는 정책을 제안한다.
// 더 믿을 수 있는 별도 판정으로 선택을 복원할 때는 그 근거를 독립된 검사로 남겨야 한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSegs, chooseSegs, trackIds, cellAt} from '../../video/track-math.js';
import {planFor} from '../../video/save-plan.js';
import {seekSave, seekShown} from '../../video/save-seek.js';

const pose = x => x === null ? null : ({
  lm:Array.from({length:33},(_,i)=>({x,y:400+(i%2?40:-40),v:1})),
  pair:true,riders:1
});
function kept(xs,iS) {
  const T=xs.map(pose), groups=buildSegs(T);
  chooseSegs(groups,iS,T);
  return groups.filter(g=>g.keep).map(g=>[g.a,g.b]);
}
const far=[...Array(15).fill(null),800,800,800];
test('직접 선택을 안 했으면 자동 탐색으로 끝부분 후보를 유지한다',()=>{
  assert.deepEqual(kept(far,-1),[[15,17]]);
});
test('선택 장면에서 놓치고 15칸 뒤 나타난 후보는 자동으로 살리지 않는다',()=>{
  assert.deepEqual(kept(far,0),[]);
});
test('선택 장면이 비었고 앞뒤가 다른 선수일 수 있으면 먼저 나온 쪽으로 결정하지 않는다',()=>{
  assert.deepEqual(kept([100,100,100,null,800,800,800],3),[]);
});
test('직접 선택한 위치가 확인된 구간만 유지하고 멀리 떨어진 구간은 제외한다',()=>{
  assert.deepEqual(kept([100,100,100,null,800,800,800],5),[[4,6]]);
});
test('연속 네 칸에서 두 구간이 분리되는 기존 판단을 유지한다',()=>{
  assert.deepEqual(trackIds([100,200,330,430].map(pose)),[0,0,1,1]);
});
test('마지막 칸의 1.99초 계수는 독립적으로 계산한 0.2다',()=>{
  const c=cellAt(1.99,0,60,1/30,59.5/30);
  assert.equal(c.i,59);
  assert.ok(Math.abs(c.k-0.2)<1e-9,'실제 계수 '+c.k);
});

// fps와 장면 시각표를 읽지 못한 2초 시험 영상. 알림과 시간 경과만 흉내 낸다.
function simulate(read) {
  const p=planFor({w:720,h:1280,fps:null,times:null},{a:0,b:2,n:60,step:1/30},'high',0.5,false);
  assert.equal(p.grid,true);
  assert.equal(p.list.length,60);
  let ms=0;
  const v={__n:0,__mt:null};
  const io={
    now:()=>ms,
    sleep:async dt=>{ms+=dt;},
    waitSeek:async(el,t)=>{ms+=2;el.__mt=read(t); el.__n++;}
  };
  const stamps=[],written=[];
  return seekSave(p.list,p,{
    v,sd:0,check(){},
    seek:(t,ok,wait)=>seekShown(v,t,ok,wait,io),
    draw:(f,mt)=>stamps.push(mt),
    add:async(t,d)=>written.push([t,d])
  }).then(()=>({stamps,written}));
}
const clock=fps=>t=>Math.floor(t*fps+1e-8)/fps;
for (const fps of [10,15,30]) test('정상 '+fps+'fps는 중복 없이 4초로 마친다',async()=>{
  const r=await simulate(clock(fps));
  assert.deepEqual(r.stamps,Array.from({length:fps*2},(_,i)=>i/fps));
  assert.ok(Math.abs(r.written.at(-1).reduce((t,d)=>t+d)-4)<1e-7);
});
test('중간 0.2초가 계속 0.5초로 보이는 경우 기존 중단을 유지한다',async()=>{
  const normal=clock(30);
  await assert.rejects(simulate(t=>t>=.5 && t<.7 ? .5 : normal(t)),e=>e?.code==='verify');
});
test('첫 0.2초가 계속 0초로 보이고 그 뒤는 30fps인 경우 다섯 장 누락을 성공으로 넘기지 않는다',async()=>{
  const normal=clock(30);
  await assert.rejects(simulate(t=>t<.2 ? 0 : normal(t)),e=>e?.code==='verify');
});
