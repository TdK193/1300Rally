import test from 'node:test'
import assert from 'node:assert/strict'
import {Vehicle,neutralInput,stepSize as dt} from '../src/physics.js'
import {stages} from '../src/stages.js'
import {cars} from '../src/cars/index.js'
import {raceWeather} from '../src/forecast.js'
import {RallyTape,TapeReader,forkVehicle} from '../src/replay.js'
import {driverInput} from '../tools/pilot.js'
import {Deposits} from '../src/deposits.js'
import {coatUniforms,loadCoat} from '../src/cars/roadCoat.js'

const average=a=>a.reduce((sum,n)=>sum+n,0)/a.length
function passage(){
  const v=new Vehicle(stages[2],cars[0].dynamics)
  v.climate={...v.climate,rain:0}
  v.u=20
  for(const t of v.tyres)Object.assign(t,{vx:20,vy:0,speed:20,normal:1,shoulder:0,loose:0,
    lift:0,freeDepth:0,wash:0,wet:0,water:0,coating:0})
  return v
}
function roll(v,count){
  for(let i=0;i<count;i++){
    v.elapsed+=dt
    v.film.advance(v,dt)
    v.roadContacts.step(v,dt)
  }
}

test('the first 220 metres pick up different layers on real roads under the same driver',()=>{
  const results={}
  for(const i of [0,1,2,4,5]){
    const t=stages[i],v=new Vehicle(t,cars[0].dynamics,raceWeather(t,false))
    for(let n=0;n<3600&&v.s<220;n++)v.advance(driverInput(v,21),{})
    assert.ok(v.s>=220)
    results[t.id]=v.view.film.deposits
  }
  const {santa,dobrogea,apuseni,transalpina,balea}=results
  assert.ok(average(dobrogea.dust)>.4&&average(dobrogea.grit)>.18)
  assert.ok(average(santa.mud)>.45&&average(santa.damp)>.86)
  assert.equal(average(dobrogea.mud),0)
  assert.ok(average(apuseni.dust)<.055&&average(apuseni.mud)===0)
  // The wet, clear roads carry a trace of silt, much less than the mud
  // stage. The drizzle and standing pools on Bâlea remove more of it.
  assert.ok(average(balea.silt)>0&&average(balea.silt)<average(transalpina.silt))
  assert.ok(average(transalpina.silt)<average(santa.silt))
  for(const a of [transalpina,balea]){
    assert.ok(average(a.damp)>.65&&average(a.silt)>4*average(a.mud))
  }
})

test('mud, gravel strikes and a wave follow only loaded wheels, even after cutting back onto asphalt',()=>{
  const v=passage(),d=v.film.deposits
  for(const t of v.tyres)Object.assign(t,{loose:1,wet:1,shoulder:.8,normal:0})
  Object.assign(v.tyres[2],{normal:1,bare:true})
  roll(v,240)
  assert.deepEqual(d,new Deposits())
  v.tyres[0].normal=1
  roll(v,180)
  assert.ok(d.mud[0]>.18&&d.grit[0]>.04)
  assert.ok(d.burst[0]>0)
  assert.deepEqual(d.mud.slice(1),[0,0,0])
  const prior=d.mud[0]
  Object.assign(v.tyres[0],{loose:0,shoulder:0,coating:.86})
  roll(v,35)
  assert.ok(d.mud[0]>prior)
  Object.assign(v.tyres[3],{normal:1,loose:0,shoulder:0,wash:1,freeDepth:10,water:.9})
  v.waterByWheel[3]=.9
  roll(v,8)
  assert.ok(d.damp[3]>.5&&d.scour[3]>.15)
  assert.ok(d.silt[3]<.001&&d.burst[3]===0)
  assert.equal(d.silt[2],0)
  assert.equal(d.mud[3],0)
})

function dirty(v){
  const d=v.film.deposits
  for(const k of ['dust','mud','grit','silt','nose','burst'])d[k].fill(.8)
  v.film.arch.fill(.8)
  v.film.rear=.8
  return d
}

test('rain exposes paint progressively, even when parked, but stops under the Bâlea gallery',()=>{
  const v=new Vehicle(stages[0],cars[0].dynamics)
  v.climate={...v.climate,rain:1}
  const d=dirty(v),before=d.snapshot()
  v.recover(380)
  assert.equal(v.cover,1)
  roll(v,1200)
  assert.deepEqual(d.snapshot(),before)
  v.recover(450)
  assert.equal(v.cover,0)
  roll(v,1200)
  assert.ok(d.dust[0]<d.silt[0]&&d.silt[0]<d.grit[0]&&d.grit[0]<d.mud[0])
  assert.ok(d.mud[0]>.2&&d.mud[0]<.5&&d.runoff[0]>.5)
  assert.equal(d.scour[0],0)
  roll(v,2400)
  for(const k of ['dust','mud','grit','silt','nose','burst']){
    assert.ok(d[k].every(x=>x<.08),k)
    assert.deepEqual(before[k],[.8,.8,.8,.8])
  }
  assert.ok(v.film.arch.every(x=>x<.08)&&v.film.rear<.08)
  const washed=d.snapshot()
  v.climate.rain=0
  roll(v,7200)
  assert.ok(d.damp[0]<.2)
  for(const k of Object.keys(d))if(k!=='damp')assert.deepEqual(d[k],washed[k])
})

test('a changing squall clears real gravel dust and glass with the car parked and the wipers off',()=>{
  const t=stages.find(stage=>stage.id==='dobrogea')
  const v=new Vehicle(t,cars[1].dynamics,raceWeather(t,true))
  for(let i=0;i<15/dt;i++)v.advance(driverInput(v,19))
  const d=v.film.deposits,screen=v.wiper.edge
  assert.ok(average(d.dust)>.35&&average(d.mud)===0&&screen>.05)
  v.recover(v.s)
  v.wiper.mode=2
  const parked=v.s,hold={...neutralInput(),hand:true}
  for(let i=0;i<15/dt;i++)v.advance(hold)
  assert.ok(v.climate.rain>.8&&average(d.mud)>.025)
  assert.ok(average(d.dust)<.2&&average(d.runoff)>.45)
  for(let i=0;i<30/dt;i++)v.advance(hold)
  assert.equal(v.s,parked)
  assert.equal(v.wiper.strokes,0)
  assert.equal(v.climate.rain,0)
  assert.ok(average(d.dust)<.01&&average(d.mud)<.035)
  assert.ok(v.wiper.edge<screen*.4&&v.wiper.edge>0)
  assert.equal(v.wiper.cleared,v.wiper.edge)
  assert.equal(v.wiper.ahead,v.wiper.edge)
})

test('only clean water displaced under load rinses that corner and its side of the nose',()=>{
  const v=passage(),d=dirty(v)
  v.wiper.deposit(.7)
  v.waterByWheel.fill(1)
  for(const t of v.tyres)Object.assign(t,{wet:1,water:1,wash:1,freeDepth:8})
  v.tyres[1].bare=true
  v.tyres[2].normal=0
  v.tyres[3].loose=1
  roll(v,30)
  assert.ok(d.mud[0]<.45&&d.grit[0]<.35&&d.dust[0]<.15&&d.silt[0]<.25)
  assert.ok(d.scour[0]>.7&&d.damp[0]>.95&&d.burst[0]<.35)
  assert.deepEqual(d.scour.slice(1),[0,0,0])
  assert.deepEqual(d.mud.slice(1,3),[.8,.8])
  assert.ok(d.mud[3]>.8&&d.silt[3]>.8&&d.burst[3]>.8)
  assert.ok(d.nose[0]<.45&&d.nose[1]<.45)
  assert.deepEqual(d.nose.slice(2),[.8,.8])
  assert.ok(v.wiper.edge<.7&&v.wiper.edge>0)
  const clear=d.scour[0]
  v.tyres[0].loose=1
  roll(v,120)
  assert.ok(d.scour[0]<clear*.5&&d.mud[0]>.55)
})

test('the spring on Transalpina rinses a moving car in dry weather and recovery keeps the result',()=>{
  const t=stages[5],v=new Vehicle(t,cars[0].dynamics)
  v.recover(3515)
  const d=dirty(v)
  v.u=20;v.gear=3;v.rpm=v.wheelRpm(v.u,3)
  for(const tyre of v.tyres)tyre.speed=v.u
  for(let n=0;n<150;n++)v.advance(driverInput(v,20))
  assert.ok(v.s>3530&&v.climate.rain===0)
  assert.ok(average(d.mud)<.73&&average(d.dust)<.6&&average(d.scour)>.18)
  assert.ok(d.scour[0]>d.scour[1]&&d.scour[2]>d.scour[3])
  const after=d.fork()
  v.recover(3550)
  assert.deepEqual(v.film.deposits,after)
})

test('parking, washing the windscreen, recovery and a fresh start have distinct effects',()=>{
  const v=passage(),d=v.film.deposits
  for(const t of v.tyres)t.loose=1
  roll(v,1200)
  const before=d.fork()
  v.wiper.wash()
  v.recover(100)
  assert.deepEqual(v.view.film.deposits,before)
  roll(v,120)
  assert.deepEqual(d,before)
  v.climate.rain=1
  roll(v,1200)
  assert.ok(d.dust[0]<before.dust[0]*.6&&d.mud[0]>.03)
  assert.ok(d.damp[0]>.95&&d.grit[0]>0)
  v.climate.rain=0
  roll(v,5400)
  assert.ok(d.damp[0]<.31&&d.mud[0]>0)
  assert.deepEqual(passage().view.film.deposits,new Deposits())
})

test('replay cuts and rewinds reproduce every layer without changing the live car or its renderer',()=>{
  const t=stages[4],v=new Vehicle(t,cars[0].dynamics,raceWeather(t,true))
  const tape=new RallyTape(),saved=new Map()
  for(let i=0;i<3950;i++){
    if(i===550||i===2284||i===3670)saved.set(i,v.film.deposits.fork())
    tape.advance(v,driverInput(v,19))
  }
  const before=v.film.deposits.fork(),other=forkVehicle(v)
  const reader=new TapeReader(tape)
  const u=coatUniforms(cars[0].livery)
  for(const [tick,state] of [...saved].reverse()){
    const seek=reader.atTick(tick)
    assert.deepEqual(seek.film.deposits,state)
    loadCoat(u,seek.view.film)
    assert.deepEqual(u.coat_mud.value.toArray(),state.mud)
    assert.deepEqual(u.coat_dust.value.toArray(),state.dust)
    assert.deepEqual(u.coat_runoff.value.toArray(),state.runoff)
    assert.deepEqual(u.coat_scour.value.toArray(),state.scour)
  }
  for(const k of Object.keys(before))other.film.deposits[k].fill(0)
  assert.deepEqual(v.film.deposits,before)
  loadCoat(u)
  for(const k of Object.keys(before))assert.deepEqual(u['coat_'+k].value.toArray(),[0,0,0,0])
  assert.equal(u.roadPattern.value,coatUniforms(cars[4].livery).roadPattern.value)
})
