// 루펠 6차 검토. 2026-12-17. 모델·개인 영상·네트워크 없이 실행.
// 이 검사는 장면 목록, 확인 시각, 인코더에 전달한 횟수만 본다. 실제 MP4와 화면은 따로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planFor } from '../../video/save-plan.js';
import { seekSave, seekShown } from '../../video/save-seek.js';

function table(fps, n, a, b, speed, w=2160, h=3840) {
  const times = Array.from({length:n}, (_,i)=>[i/fps,1/fps]);
  return planFor({w,h,fps,times,trust:true},{a,b,step:1/30},'high',speed,false);
}
// 폰에서 전해 받은 초 단위 구간을 일정한 30fps로 계산. 원본 파일의 실제 시각표 검사는 아니다.
for(const [n,a,b,sp,expected,sec] of [
  [173,3.846,5.484,.25,50,6.667],[173,3.846,5.484,.5,50,3.333],
  [474,5.954,9.839,.5,116,7.733],[474,5.954,9.839,.25,116,15.467],
  [474,4.880,9.286,1,133,4.433]
]){
  test('아이폰 보고 구간 '+a+'초, '+sp+'배의 계획',()=>{
    const p=table(30,n,a,b,sp);
    assert.deepEqual([p.W,p.H,p.shots],[1080,1920,expected]);
    assert.ok(Math.abs(p.seconds-sec)<.00051);
    assert.ok(Math.abs(p.fps-30*sp)<1e-6);
  });
}
for(const [sp,count,fps,seconds] of [[1,120,60,2],[.5,240,60,4],[.25,240,30,8]]){
  test('진짜 120fps 2초, 고화질 '+sp+'배의 계획과 원본 순서',()=>{
    const p=table(120,240,0,2,sp,720,1280);
    assert.equal(p.shots,count);
    assert.ok(Math.abs(p.fps-fps)<1e-6 && Math.abs(p.seconds-seconds)<1e-6);
    const ids=p.list.map(x=>Math.round(x.t*120));
    assert.ok(ids.every((x,i)=>x>=0 && x<240 && (!i || x>ids[i-1])));
    if(sp!==1) assert.deepEqual(ids,Array.from({length:240},(_,i)=>i));
  });
}

// 원본은 우리가 정확히 아는 3초 영상. 앱에만 fps와 시각표를 주지 않는다.
// 0부터 세었을 때 45번을 요청하는 동안 지정 횟수만큼 알림이 오지 않는다.
// 이전 시각은 그대로 남고 알림 번호는 바뀌지 않는다. 다른 칸에서는 항상 정상 알림이 온다.
async function run(fps,miss=0,at=45){
  const p=planFor({w:720,h:1280,fps:null,times:null},{a:0,b:3,n:90,step:1/30},'high',.5,false);
  const v={__n:0,__mt:null}, frames=[],added=[];
  let ms=0, dropped=0, drawing;
  const io={now:()=>ms,sleep:async m=>{ms+=m;},waitSeek:async(el,t)=>{
    ms+=2;
    const bucket=Math.floor(t*30+1e-8);
    if(bucket===at && dropped<miss){dropped++;return;}
    el.__n++; el.__mt=Math.floor(t*fps+1e-8)/fps;
  }};
  const result=await seekSave(p.list,p,{v,sd:0,check(){},
    seek:(t,ok,wait)=>seekShown(v,t,ok,wait,io),
    draw:(f,mt)=>{drawing=Math.round(mt*fps);},
    add:async(t,d)=>{frames.push(drawing);added.push([t,d]);}
  });
  return {frames,added,result};
}
const complete=(x,fps)=>{
  assert.deepEqual(x.frames,Array.from({length:3*fps},(_,i)=>i));
  const [t,d]=x.added.at(-1); assert.ok(Math.abs(t+d-6)<1e-6);
};
for(const fps of [10,15,30]){
  test('정상 알림 '+fps+'fps는 같은 장면을 복제하지 않고 6초로 저장',async()=>complete(await run(fps),fps));
}
for(const missed of [1,2]){
  test('45번 요청에서 알림 '+missed+'회 누락 뒤 복구되면 0~89 유지',async()=>complete(await run(30,missed),30));
}
for(const at of [45,89]){
  test('30fps의 '+at+'번에서 새 알림이 끝까지 없으면 89장으로 정상 반환하지 않는다',async()=>{
    let x;
    try {x=await run(30,Infinity,at);}
    catch(e){assert.equal(e.code,'verify');return;}
    assert.equal(x.frames.length,90,'장면 번호 '+at+' 누락, 실제 '+x.frames.length+'장, 중복 처리 '+x.result.dups+'장, 재시도 '+x.result.retries+'회');
    complete(x,30);
  });
}
