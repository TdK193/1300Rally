import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V,Quaternion} from 'three'
import {looseBox,copyBox} from '../src/debris.js'
import {movePanels,resolvePanels} from '../src/droppedPanel.js'
import {panelOverlap} from '../src/panelContact.js'
import {collidePanels} from '../src/panelPairs.js'
import {Vehicle,neutralInput,stepSize as dt} from '../src/physics.js'
import {strike} from '../src/damage.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {moveBattleParts} from '../src/battle/race.js'
import {forkVehicle} from '../src/replay.js'

const flat={width:10,length:500,surface:'asphalt',
  sample:s=>({s,x:0,y:0,z:-s,slope:0,bank:0,heading:0})}
function sheet(y,h,mass,x=0,z=-4){
  const b=looseBox(.68,h,.6,new V(x,y,z),new Quaternion(),new V(),new V())
  return Object.assign(b,{at:0,s:4,mass,radius:b.corners[7].length(),contacts:b.corners,scrapes:[],knocks:[]})
}
const linear=b=>b.velocity.clone().multiplyScalar(b.mass)
const energy=b=>{
  const m=b.momentum.clone().applyQuaternion(b.q.clone().conjugate())
  return .5*b.mass*(b.velocity.lengthSq()+m.dot(m.clone().multiply(b.inverseI)))
}
const floor=b=>Math.min(...b.contacts.map(p=>p.clone().applyQuaternion(b.q).add(b.x).y))

test('high-speed thin sheets cannot trade sides between ticks and exchange opposite impulses',()=>{
  const a=sheet(1.84,.018,8),b=sheet(2,.012,21)
  a.velocity.y=-32
  b.velocity.y=9
  const p=linear(a).add(linear(b)),before=energy(a)+energy(b)
  assert.equal(panelOverlap(a,b,0,new V()),0)
  assert.ok(collidePanels(a,b,dt))
  assert.ok(a.x.y>b.x.y+.03)
  assert.ok(a.velocity.y>b.velocity.y)
  assert.ok(linear(a).add(linear(b)).distanceTo(p)<1e-10)
  assert.ok(energy(a)+energy(b)<before)
  assert.ok(a.momentum.length()+b.momentum.length()<1e-9)
  b.x.x+=1.38
  assert.ok(!collidePanels(a,b,dt))
})

test('an offset strike spins the two assemblies and emits one knock at the common contact',()=>{
  const a=sheet(1.155,.082,21,-.37),b=sheet(1,.08,9,.46)
  a.velocity.set(-3,-8,2)
  b.velocity.set(1,1,1)
  const p=linear(a).add(linear(b)),before=energy(a)+energy(b)
  const knocks=[],sparks=[]
  assert.ok(collidePanels(a,b,dt,(...k)=>knocks.push(k),(...k)=>sparks.push(k)))
  assert.equal(knocks.length,1)
  assert.ok(Math.abs(knocks[0][0])<.31&&knocks[0][1]>1.03&&knocks[0][1]<1.13)
  assert.equal(knocks[0][5],'steel')
  assert.equal(sparks.length,1)
  assert.ok(a.momentum.length()>.1&&b.momentum.length()>.1)
  assert.ok(linear(a).add(linear(b)).distanceTo(p)<1e-9)
  assert.ok(energy(a)+energy(b)<before)
})

test('a seated bonnet settles on a bent bumper and drops again if the bumper is knocked clear',()=>{
  const base=sheet(.125,.125,18),top=sheet(.99,.035,11,.35)
  base.rest=18;base.grounded=true
  top.velocity.y=-3.3
  const v={elapsed:0,condition:{panels:[base,top]},track:flat}
  function step(){
    v.elapsed+=dt
    movePanels(v,dt,null,false)
    assert.ok(floor(top)>-.006&&floor(base)>-.006)
  }
  for(let i=0;i<410;i++)step()
  assert.equal(base.rest,18)
  assert.equal(top.rest,18)
  assert.ok(floor(top)>.23&&floor(top)<.27)
  assert.equal(top.support,base.contacts)
  const saved=[copyBox(base),copyBox(top)]
  for(let i=0;i<120;i++)step()
  assert.ok(top.x.equals(saved[1].x)&&base.x.equals(saved[0].x))
  base.x.x=2;base.rest=0
  for(let i=0;i<200;i++)step()
  assert.equal(top.rest,18)
  assert.ok(floor(top)<.003)
  assert.ok(floor(saved[1])>.23)
})

test('parts from eliminated donors in the same field can hit one another without touching a replay fork',()=>{
  const entries=[0,1].map(index=>{
    const v=new Vehicle(battleTracks[0],battleCars[index].dynamics)
    v.track=flat;v.s=40;v.elapsed=1
    const panel=sheet(index?1:1.24,.05,index?21:8)
    panel.age=1
    panel.velocity.y=index?4:-18
    panel.bit=index?1:16
    v.condition.panels=[panel]
    return {vehicle:v,status:'eliminated',outAt:0,index}
  })
  const forks=entries.map(e=>forkVehicle(e.vehicle))
  for(const entry of entries)entry.vehicle.elapsed+=dt
  moveBattleParts(entries,dt)
  const [a,b]=entries.map(e=>e.vehicle.condition.panels[0])
  assert.ok(a.x.y>b.x.y&&a.velocity.y>b.velocity.y)
  assert.equal(a.knocks.length+b.knocks.length,1)
  assert.ok(forks.every(f=>!f.condition.panels[0].knocks.length))
  const [u,v]=forks
  for(const f of forks){f.elapsed+=dt;movePanels(f,dt,entries)}
  resolvePanels(u,v,dt)
  assert.deepEqual(u.condition.panels[0],a)
  assert.deepEqual(v.condition.panels[0],b)
})

test('both circuits leave the bonnet and push bar separate after a front-corner loss',()=>{
  for(const track of battleTracks)for(const car of battleCars){
    const v=new Vehicle(track,car.dynamics)
    v.recover(track===battleTracks[1]?474:0,0)
    v.heave=0
    strike(v,{x:.55,y:.56,z:-2.06,nx:-.27,nz:1,closing:23,delta:17,along:13,material:'rock'})
    const [bar,lid]=v.condition.panels
    let clang=false
    for(let i=0;i<600;i++){
      if(!v.retired)v.advance(neutralInput(),{},dt)
      else {v.elapsed+=dt;movePanels(v,dt)}
      if(!clang)clang=[bar,lid].some(p=>p.knocks.some(k=>k.material==='steel'))
      if(bar.rest===18&&lid.rest===18)break
    }
    const label=track.name+' '+car.number
    assert.ok(clang,label)
    assert.equal(bar.rest,18,label)
    assert.equal(lid.rest,18,label)
    assert.ok(panelOverlap(bar,lid,0,new V())<.009,label)
  }
})
