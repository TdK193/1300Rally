import test from 'node:test'
import assert from 'node:assert/strict'
import {Vehicle} from '../src/physics.js'
import {stages} from '../src/stages.js'
import {cars} from '../src/cars/index.js'
import {floorCurves,floorPosition,floorNode,underbodyMix} from '../src/underbodySound.js'
import {underbody} from '../src/floorCues.js'
import {traction} from '../src/tractionCues.js'
import {detailSound} from '../src/soundscape.js'
import {RallyTape,TapeReader,forkVehicle} from '../src/replay.js'
import {driverInput} from '../tools/pilot.js'

function car(speed=20){
  const v=new Vehicle(stages[4],cars[0].dynamics)
  v.u=speed
  for(const w of v.tyres)Object.assign(w,{vx:speed,speed,vy:0,normal:1,wet:0,loose:1})
  return v
}
const contact=(v,values={})=>({at:v.elapsed,front:true,side:-1,force:.82,kind:'stone',seed:.03,...values})
const launch=(v,values)=>v.roadContacts.floor.step(v,[contact(v,values)])

test('packed ruts shed fewer stones than ridges and sliding carries more under the car',()=>{
  function pickups(rut,vy,seed=0){
    const v=car(),floor=v.roadContacts.floor,hits=[]
    v.soundSeed=seed
    v.tyres[0].bed.rut=rut
    v.tyres[0].vy=vy
    for(let i=1;i<=200;i++){
      v.elapsed=i
      floor.stone=null
      launch(v,{seed:i/201,force:.65})
      if(floor.events.at(-1)?.at===i)hits.push(i)
    }
    return hits
  }
  const packed=pickups(.9,0),ridge=pickups(0,0),slide=pickups(0,6)
  assert.ok(packed.length>0&&packed.length<ridge.length*.92)
  assert.ok(slide.length>ridge.length*1.08&&slide.length<200)
  assert.deepEqual(slide,pickups(0,6))
  assert.notDeepEqual(slide,pickups(0,6,371))
})

test('fine grit is sparse, damped in wet ruts and suppressed by recent strikes on that side',()=>{
  function grit({wet=0,rut=0,strikes=[],roadDetail=1,fps=60}={}){
    const v=car(26),hits=[]
    const audio=detailSound({settings:{roadDetail},sampler:{pick:name=>name},
      hit(name,gain,rate,lag,pan,bus,duration,arch,seed){
        if(name==='stones'||name==='grit')hits.push([arch,seed])
      }})
    for(const w of v.tyres){w.wet=wet;w.bed.rut=rut}
    for(let i=0;i<=25*fps;i++){
      v.elapsed=v.wiper.clock=i/fps
      for(const side of strikes)v.roadContacts.archAt[side]=v.elapsed
      audio.update(v,0,null,0,{})
    }
    return hits
  }
  const dry=grit()
  assert.ok(dry.length>10&&dry.length<90)
  assert.deepEqual(grit({fps:30}),dry)
  assert.ok(grit({wet:.8,rut:.8}).length<dry.length*.5)
  assert.deepEqual(grit({strikes:[0]}),dry.filter(([i])=>i>=2))
  assert.equal(grit({roadDetail:0}).length,0)
})

test('only a supported leading wheel sends debris under the floor, including in reverse',()=>{
  const forward=car(),fast=car(34),reverse=car(-8)
  launch(forward,{front:false})
  launch(reverse)
  assert.equal(forward.roadContacts.floor.events.length+reverse.roadContacts.floor.events.length,0)
  launch(reverse,{front:false})
  launch(forward)
  launch(fast)
  const [a,b,c]=[forward,fast,reverse].map(v=>v.roadContacts.floor.events[0])
  assert.equal(a.z,-1)
  assert.equal(a.endZ,1)
  assert.equal(c.z,1)
  assert.equal(c.endZ,-1)
  assert.ok(b.duration<a.duration)
  assert.ok(Object.isFrozen(a))
  for(const setup of [{normal:0},{bare:true}]){
    const v=car()
    Object.assign(v.tyres[0],setup)
    launch(v)
    assert.equal(v.roadContacts.floor.events.length,0)
  }
  const parked=car(0)
  parked.tyres[0].speed=24
  launch(parked)
  assert.equal(parked.roadContacts.floor.events.length,0)
})

test('lodged stones follow braking and lateral load, survive checkpoints and release at a bump',()=>{
  const v=car(),floor=v.roadContacts.floor
  launch(v,{seed:.01})
  assert.ok(floor.stone)
  const saved=forkVehicle(v)
  v.elapsed=.9
  floor.step(v,[])
  assert.equal(floor.events.length,1)
  v.ax=-5
  floor.step(v,[])
  const braking=floor.events.at(-1)
  assert.equal(braking.kind,'loose')
  assert.ok(braking.endZ<braking.z)
  assert.ok(braking.catching)
  v.elapsed=3
  v.ax=0
  v.ay=-4.5
  floor.step(v,[])
  const turn=floor.events.at(-1)
  assert.ok(turn.endX>turn.x)
  assert.equal(floor.stone,null)
  const copy=saved.roadContacts.floor
  assert.equal(copy.events.length,1)
  saved.elapsed=2
  saved.bumpCount=1
  saved.knocks[0]={id:1,joint:true,front:true,side:-1,level:.51}
  copy.step(saved,[])
  assert.equal(copy.stone,null)
  assert.equal(copy.events.at(-1).kind,'loose')
  saved.recover(8)
  assert.equal(saved.roadContacts.floor.events.length,0)
})

test('clean tarmac stays quiet, water and loose surfaces produce different paths, scrapes only start once',()=>{
  const v=car(),floor=v.roadContacts.floor
  v.tyres[0].loose=0
  floor.step(v,[])
  assert.equal(floor.events.length,0)
  launch(v,{kind:'water'})
  v.elapsed=1
  v.tyres[0].loose=1
  launch(v,{kind:'water'})
  v.elapsed=2
  launch(v,{kind:'mud'})
  for(const k of [.1,.24,.46,.51,.28]){
    v.elapsed++
    v.condition.grinding=k
    floor.step(v,[])
  }
  assert.deepEqual(floor.events.map(e=>e.kind),['water','wash','mud','scrape'])
})

test('the moving signal crosses the seat rails with constant power and silent endpoints',()=>{
  const e={kind:'stone',x:-1,z:-1,endX:1,endZ:1}
  assert.equal(floorNode(e,0),0)
  assert.equal(floorNode(e,1),5)
  assert.ok(floorPosition(e,.5).z>0)
  const paths=floorCurves(e)
  for(const path of paths){
    assert.equal(path[0],0)
    assert.equal(path.at(-1),0)
  }
  for(let i=2;i<=27;i++){
    const energy=paths.reduce((sum,p)=>sum+p[i]**2,0)
    assert.ok(Math.abs(energy-1)<1e-6)
  }
  assert.ok(paths[0][2]>.93&&paths[5][27]>.93)
  assert.ok(paths[2][13]+paths[3][13]>1.37)
})

test('frame timing, slow motion, seeks, independent debris level and mute act on the whole path',()=>{
  const v=car()
  v.elapsed=.045
  launch(v)
  v.elapsed=.1
  function render(settings={},cam=0){
    const sources=[],paths=[]
    const ctx={
      createGain:()=>({connect(){},gain:{setValueCurveAtTime(curve,at,span){paths.push({curve,at,span})}}}),
      createBufferSource(){
        const src={playbackRate:{},connect:g=>g,start(t){this.at=t},stop(t){this.stopAt=t}}
        sources.push(src)
        return src
      }
    }
    const sampler={pick(key){assert.ok(underbody[key]||traction[key],key);return {duration:.72}}}
    const s={ctx,sampler,space:{floor:Array(6).fill({})},settings,renderTime:4,speed:.5,
      level:1,field:{source:.5,delay:.014}}
    const audio=underbodyMix(s)
    audio.update(v,cam,null,0)
    const n=sources.length
    audio.update(v,cam,null,v.elapsed)
    assert.equal(sources.length,n)
    return {s,audio,sources,paths}
  }
  const {s,sources,paths,audio}=render()
  assert.ok(paths.length>=3&&sources.length>=4)
  assert.ok(Math.abs(paths[0].at-(4+.014+(.045-.1+.024)*2))<1e-8)
  assert.equal(paths[0].span,2*v.roadContacts.floor.events[0].duration)
  for(const settings of [{roadVolume:0},{underbodyVolume:0}])assert.equal(render(settings).sources.length,0)
  const peak=p=>Math.max(...p.flatMap(x=>[...x.curve]))
  assert.ok(Math.abs(peak(render({underbodyVolume:1.5}).paths)/peak(paths)-1.5)<.00001)
  assert.ok(peak(render({},2).paths)<.5*peak(paths))
  s.renderTime=4.08
  audio.update(v,0,null,1.8)
  assert.ok(sources.every(src=>src.stopAt===4.08))
  s.muted=true
  const before=sources.length
  audio.update(v,0,null,0)
  assert.equal(sources.length,before)
})

test('replay seeks restore the same paths and retained stones from a live gravel run',()=>{
  const v=car(),tape=new RallyTape(),saved=new Map()
  const steps=[191,315,515,829,1000]
  for(let tick=1;tick<=1000;tick++){
    tape.advance(v,driverInput(v,23))
    if(steps.includes(tick))saved.set(tick,v.roadContacts.floor.fork())
  }
  assert.ok(v.roadContacts.floor.events.length>2)
  const reader=new TapeReader(tape)
  for(const tick of [1000,191,829,315,515]){
    assert.deepEqual(reader.atTick(tick).roadContacts.floor,saved.get(tick))
  }
})
