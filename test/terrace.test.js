import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {tricolour,fly} from '../src/world/terrace.js'
import {CrowdSound,crowdLevel} from '../src/crowdSound.js'
import {Course} from '../src/scenery.js'
import {crowdPlan} from '../src/spectators.js'
import {audience,scatter} from '../src/scatter.js'

test('all flag seams share a position, the hoist stays pinned and the cloth does not stretch',()=>{
  const g=tricolour(),pos=g.attributes.position
  const p=i=>new T.Vector3().fromBufferAttribute(pos,i)
  assert.equal(pos.count,3*8*8)
  const rows=8
  let rise=0
  for(let t=0;t<42;t++){
    fly(g,t*.39,1+t*.1,t/41,t%2)
    assert.ok(g.attributes.normal.array.every(Number.isFinite))
    for(let i=0;i<rows;i++){
      assert.ok(Math.abs(p(i).x-.007)<.00001&&p(i).z===0)
      for(const band of [1,2])assert.deepEqual(p(band*64+i),p(band*64-8+i))
      let width=0
      for(let j=1;j<24;j++)width+=p(j*8+i).distanceTo(p((j-1)*8+i))
      assert.ok(Math.abs(width-.87)<1e-5)
    }
    rise=Math.max(rise,p(pos.count-1).z)
  }
  assert.ok(rise>.05)
  g.dispose()
})

test('an approaching car triggers one reaction per group and a single shutter on a clean pass',()=>{
  const track={id:'apuseni',width:6,length:3700,sample:s=>({x:0,y:0,z:-s,slope:0,bank:0,heading:0,curvature:0})}
  const course=new Course(()=>0),plan=course.crowd=crowdPlan(track,course)
  const v={s:-40,offset:0,u:28,v:0,rate:0,yaw:0,track,course,audience:audience(plan),elapsed:0}
  const claps=new Set(),shots=new Set()
  assert.ok(plan.people.filter(p=>p.flag).length>4)
  assert.ok(plan.people.every(p=>!p.flag||p.role==='wave'))
  for(;v.s<3600;v.s+=v.u/120){
    v.elapsed+=1/120
    scatter(v,1/120)
    for(const [id,a] of v.audience.entries()){
      if(a.shotAt===v.elapsed){
        assert.equal(plan.people[id].role,'camera')
        assert.ok(!shots.has(id))
        shots.add(id)
      }
      if(a.cheerAt===v.elapsed){
        assert.ok(!claps.has(id))
        claps.add(id)
      }
    }
  }
  assert.ok(shots.size>=5&&claps.size>12)
})
test('cheers stay by the road as the listener turns and drop away with distance or cabin insulation',()=>{
  const cam=new T.PerspectiveCamera(),a={x:5,y:0,z:-2,shotAt:1,cheerAt:1}
  cam.updateMatrixWorld()
  const front=crowdLevel(cam,a,false)
  assert.ok(crowdLevel(cam,a,true).gain<front.gain&&front.pan>.5)
  cam.rotation.y=Math.PI;cam.updateMatrixWorld()
  assert.ok(crowdLevel(cam,a,false).pan<-.5)
  cam.position.z=75
  assert.ok(crowdLevel(cam,a,false).gain<front.gain*.06)
  const calls=[],mix=new CrowdSound()
  mix.play=(snd,cam,point,inside,when,name)=>calls.push(name)
  const snd={ctx:{currentTime:0}}
  const v={course:{crowd:{groups:[{ids:[0],seed:42}]}},audience:[a],elapsed:.97}
  mix.update(snd,v,cam,false)
  for(const time of [1.01,1.05,1.05,1.09,1.5]){
    v.elapsed=time;mix.update(snd,v,cam,false)
  }
  assert.deepEqual(calls,['whoop','shutter'])
})
