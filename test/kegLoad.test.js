import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vehicle,neutralInput,stepSize} from '../src/physics.js'
import {stages} from '../src/stages.js'
import {cars,inLivery} from '../src/cars/index.js'
import {RallyTape,TapeReader,forkVehicle} from '../src/replay.js'
import {settleWreck} from '../src/runOut.js'
import {parts} from '../src/parts.js'
import {shadeLoose,shadowUniforms} from '../src/world/vehicleShadows.js'
import {half,radius} from '../src/cars/dacia1300/kegLayout.js'
import {Vector3} from 'three'
import {build} from './stageWorld.js'

const wagon=cars.find(c=>c.id==='1300-break')
const delivery=inLivery(wagon,'delta-beer')
const input=neutralInput()
function start(track,s,d,u,car=delivery){
  const v=new Vehicle(track,car.dynamics,undefined,null,car.livery)
  v.recover(s,d)
  v.u=u
  v.gear=u<0?-1:3
  v.rpm=v.wheelRpm(u,v.gear)
  for(const t of v.tyres)t.speed=u
  return v
}
function hole(speed,car){
  const track=stages.find(t=>t.id==='santa')
  const h=track.potholes.find(h=>h.s===712)
  return start(track,h.s-5,h.d-Math.sign(h.d)*.5*wagon.dynamics.track,speed,car)
}
function slide(){
  const v=start(stages.find(t=>t.id==='apuseni'),473,0,-10.6)
  v.yaw=111*Math.PI/180
  v.v=8
  v.rate=-1.7
  return v
}
function advance(v,n){
  for(let i=0;i<n;i++)v.advance(input)
}

test('only Delta Beer carries kegs and a hard wheel strike can break individual straps',()=>{
  assert.equal(delivery.dynamics,wagon.dynamics)
  assert.equal(delivery.livery.number,'14')
  const slow=hole(8)
  advance(slow,150)
  assert.ok(slow.bumpCount>=2)
  assert.equal(slow.kegs.released,0)
  const hard=hole(20),plain=hole(20,inLivery(wagon,'carpati'))
  assert.equal(plain.kegs,null)
  advance(plain,150)
  advance(hard,150)
  assert.equal(hard.kegs.loose.length,2)
  assert.ok(hard.kegs.loose.every(b=>b.roof&&b.side===-1))
  const u=shadowUniforms(hard.track),first=hard.kegs.loose[0]
  shadeLoose(u,hard,null,first.x)
  assert.equal(u.rollerCount.value,2)
  assert.equal(u.rollerHub.value[0].w,radius)
  assert.equal(u.rollerAxis.value[0].w,half)
  assert.ok(new Vector3(0,1,0).applyQuaternion(first.q).distanceTo(u.rollerAxis.value[0])<1e-8)
  assert.equal(hard.condition.missing&parts.boot,0)
  for(const key of ['s','offset','yaw','u','v','roll','pitch','heave','time'])
    assert.equal(hard[key],plain[key],key)
})

test('a fast glancing guardrail crash can tear the near straps in successive contacts',()=>{
  const track=stages.find(t=>t.id==='balea')
  const v=new Vehicle(track,delivery.dynamics,undefined,build(track).course,delivery.livery)
  v.recover(130)
  v.u=28
  v.gear=3
  v.rpm=v.wheelRpm(v.u,v.gear)
  for(const tyre of v.tyres)tyre.speed=v.u
  const steer={...input,analog:true,turn:-.45,gas:1}
  for(let i=0;i<120;i++)v.advance(steer)
  assert.equal(v.kegs.released,0)
  for(let i=0;i<100;i++)v.advance(steer)
  const hits=v.condition.events.filter(e=>e.material==='steel')
  assert.ok(hits.length>=2&&hits.every(e=>e.delta<3))
  assert.deepEqual(v.kegs.loose.map(b=>b.slot).sort(),[0,2])
  v.recover(90)
  assert.equal(v.kegs.impact,0)
})

test('small contacts, bridge joints and separated knocks do not tear a strap',()=>{
  const v=hole(0)
  for(let i=0;i<3;i++){
    const id=++v.condition.serial
    v.condition.events=[{id,delta:2,closing:5,x:-.81,z:-2,nx:1,nz:0}]
    v.knocks[v.bumpCount++]={id,side:-1,front:true,level:1,joint:true}
    advance(v,170)
  }
  assert.equal(v.kegs.released,0)
})

test('a hard landing is read once even after the contact log rolls over',()=>{
  const v=hole(0)
  for(let i=0;i<20;i++)v.roadContacts.add(0,'stone',-1,true,1)
  v.roadContacts.add(0,'landing',-1,true,.83)
  advance(v,1)
  assert.deepEqual(v.kegs.loose.map(b=>b.slot),[2])
  v.condition.missing|=parts.boot
  advance(v,60)
  assert.equal(v.kegs.loose.length,1)
  assert.ok(v.kegs.slide.every(d=>!d))
})

test('rear kegs need both a missing hatch and a jolt, and slide over the sill in rows',()=>{
  const latched=hole(24)
  latched.condition.trunk=.22
  advance(latched,150)
  assert.equal(latched.kegs.loose.length,4)
  assert.ok(latched.kegs.loose.every(b=>b.roof))
  const missing=hole(15)
  missing.condition.missing|=parts.boot
  advance(missing,18)
  assert.equal(missing.kegs.released,0)
  advance(missing,132)
  assert.deepEqual(missing.kegs.loose.map(b=>b.slot),[4,5])
  const fast=hole(24)
  fast.condition.missing|=parts.boot
  advance(fast,150)
  const cargo=fast.kegs.loose.filter(b=>!b.roof)
  assert.equal(cargo.length,4)
  assert.ok(cargo[2].at>cargo[1].at)
})

test('rear guardrail crash, recovery and replay share the same 120 Hz spill',()=>{
  const v=slide(),tape=new RallyTape(),saved=new Map()
  tape.mark(v)
  for(let tick=1;tick<=680;tick++){
    tape.advance(v,input)
    if([29,45,95,300,680].includes(tick))saved.set(tick,structuredClone(v.kegs))
  }
  assert.ok(v.condition.missing&parts.boot)
  assert.equal(saved.get(29).loose.length,4)
  assert.ok(saved.get(29).slide[4]>0)
  assert.equal(saved.get(45).loose.length,6)
  assert.equal(v.kegs.released,255)
  assert.equal(new Set(v.kegs.loose.map(b=>b.slot)).size,8)
  assert.ok(v.kegs.loose.every(b=>b.rest>=18&&b.knocks.length&&Math.abs(b.q.length()-1)<1e-6))
  const reader=new TapeReader(tape)
  for(const tick of [680,45,300,29,95,680]){
    const state=reader.atTick(tick)
    assert.deepEqual(structuredClone(state.kegs),saved.get(tick))
  }
  assert.equal(reader.atTick(0).kegs.loose.length,0)
  const parked=v.kegs.loose.map(b=>b.x.clone())
  v.recover(400)
  advance(v,30)
  assert.deepEqual(v.kegs.loose.map(b=>b.x),parked)
  assert.equal(slide().kegs.released,0)
})

test('a stopped wreck keeps spilling and a recovery leaves a slide at the crash site',()=>{
  const v=slide()
  advance(v,30)
  const wreck=forkVehicle(v)
  for(let i=0;i<60;i++)settleWreck(wreck,stepSize)
  assert.equal(wreck.kegs.loose.length,8)
  assert.equal(v.kegs.loose.length,4)
  v.recover(100)
  assert.equal(v.kegs.loose.length,8)
  assert.ok(v.kegs.loose.every(b=>b.s>460))
})
