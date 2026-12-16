// 루펠 3차 검토. 순수 계산만 사용한다. 실제 MP4 저장 및 실기기 검증은 별도로 시행한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planFor } from '../../video/save-plan.js';
import {buildSegs, chooseSegs, fillGaps, trackIds, joined, smoothOut, coreBox, sameRider} from '../../video/track-math.js';

const span = {a:0, n:60, step:1/30};
function input(fps, start=0, correction=0) {
  return {w:1080,h:1920,fps,trust:start===0,offsetSec:correction,
    times:Array.from({length:fps*2},(_,i)=>[start+i/fps,1/fps])};
}
for (const [fps,sp] of [[30,.5],[30,.25],[60,.25],[90,.25],[120,.5]]) {
  test('장면 복제 없이 저장 '+fps+'fps × '+sp,()=>{
    const p=planFor(input(fps),span,'high',sp,false);
    assert.equal(p.real,2*fps);
    assert.equal(p.shots,2*fps);
    assert.ok(p.list.every(f=>(f.rep??1)===1));
    assert.ok(Math.abs(p.seconds-2/sp)<1e-6);
    assert.ok(Math.abs(p.fps-fps*sp)<.001);
  });
}
for(const [start,direct] of [[.005,false],[.125,false],[.125,true]]) {
  test('화면상 0~2초에 240장이 모두 있는 영상, 파일 첫 시각 '+start+'초, 직접 디코드 '+direct,()=>{
    // 파일 시각에서 start를 빼면 화면 시각이다. 원본 장면의 중심이 모두 선택 구간 안에 있다.
    const info=input(120,start,-start);
    const p=planFor(info,span,'max',.5,direct);
    assert.equal(p.real,240);
    assert.equal(p.shots,240);
    assert.ok(Math.abs(p.seconds-4)<1e-6);
  });
}

function pose(x,R=100) {
  return {lm:Array.from({length:33},(_,i)=>({x,y:400+(i%2?-.4:.4)*R,v:1})),pair:true,riders:0};
}
test('인원 정보가 없고 첫 선수를 직접 선택했으면 멀리 떨어진 미확인 대상은 숨긴다',()=>{
  const t=[pose(100),pose(100),null,pose(800),pose(800)];
  const s=buildSegs(t);
  chooseSegs(s,0,t);
  const keep=t.map((p,i)=>!!p&&s.some(g=>g.keep&&i>=g.a&&i<=g.b));
  assert.deepEqual(keep,[true,true,false,false,false]);
});
test('같은 선수라는 근거 없이 바로 다음 장면에서 몸 크기가 2.3배로 변하면 두 대상을 섞지 않는다',()=>{
  const t=[pose(100),pose(100),pose(130,230),pose(130,230)];
  assert.equal(sameRider(t,1,2),false);
  const ids=trackIds(t);
  assert.equal(joined(ids,1),false);
  assert.deepEqual(smoothOut(t,ids).map(p=>coreBox(p.lm).x),[100,100,130,130]);
});
test('기존 개선 유지. 멀리 떨어진 두 구간의 공백은 채우지 않는다',()=>{
  const t=[pose(100),pose(100),null,pose(800),pose(800)];
  fillGaps(t);
  assert.equal(t[2],null);
  assert.deepEqual(smoothOut(t,trackIds(t)).map(p=>p?coreBox(p.lm).x:null),[100,100,null,800,800]);
});
