import test from 'node:test'
import assert from 'node:assert/strict'
import {Vehicle,stepSize as dt} from '../src/physics.js'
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
  for(const a of [transalpina,balea]){
    assert.ok(average(a.silt)>.24&&average(a.silt)>average(a.mud)*4)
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
  assert.ok(d.burst[3]>.18&&d.silt[3]>.12)
  assert.equal(d.silt[2],0)
  assert.equal(d.mud[3],0)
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
  }
  for(const k of Object.keys(before))other.film.deposits[k].fill(0)
  assert.deepEqual(v.film.deposits,before)
  loadCoat(u)
  for(const k of Object.keys(before))assert.deepEqual(u['coat_'+k].value.toArray(),[0,0,0,0])
  assert.equal(u.roadPattern.value,coatUniforms(cars[4].livery).roadPattern.value)
})
