import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vehicle,neutralInput,stepSize as dt} from '../src/physics.js'
import {stages} from '../src/stages.js'
import {cars} from '../src/cars/index.js'
import {Course,collide} from '../src/scenery.js'
import {RallyTape,TapeReader,forkVehicle} from '../src/replay.js'
import {orientSound,roadSounds} from '../src/contactSound.js'
import {cues} from '../src/soundBank.js'
import {reflections} from '../src/roadsideSound.js'
import {Workshop} from '../src/workshop.js'
import {raceWeather} from '../src/forecast.js'

const car=(track=stages[2])=>new Vehicle(track,cars[0].dynamics,raceWeather(track,true))
const kinds=v=>v.roadContacts.events.map(e=>e.kind)
function roll(v,n){
  for(let i=0;i<n;i++){
    v.elapsed+=dt
    v.roadContacts.step(v,dt)
  }
}
function passage(){
  const v=car()
  v.u=21
  for(const w of v.tyres)Object.assign(w,{vx:21,vy:0,speed:21,normal:1,shoulder:0,loose:0,
    lift:0,freeDepth:0,wash:0,wet:0,water:0,coating:0})
  return v
}

test('tyre load, travel and material, not throttle or RPM, drive each arch',()=>{
  const v=passage()
  const t=v.tyres[2]
  Object.assign(v,{gas:1,rpm:5400,clutch:1})
  roll(v,180)
  assert.deepEqual(kinds(v),[])
  Object.assign(t,{vx:0,speed:0,shoulder:1,loose:1})
  roll(v,90)
  assert.deepEqual(kinds(v),[])
  Object.assign(t,{speed:21,vx:21,normal:0})
  roll(v,30)
  assert.deepEqual(kinds(v),[])
  Object.assign(t,{normal:1,bare:true})
  roll(v,30)
  assert.deepEqual(kinds(v),[])
  t.bare=false
  roll(v,1)
  assert.deepEqual(kinds(v),['stone'])
  assert.equal(v.roadContacts.events[0].side,1)
  assert.equal(v.roadContacts.events[0].front,true)
  Object.assign(v.tyres[1],{loose:.72,wet:.9,shoulder:.63})
  roll(v,1)
  assert.deepEqual(kinds(v),['stone','mud'])
  assert.equal(v.roadContacts.events[1].side,-1)
  assert.equal(v.roadContacts.events[1].front,false)
  // Carry back onto tarmac, then run clean once the tread is empty.
  Object.assign(t,{shoulder:0,loose:0,gritGap:4,coating:.95})
  Object.assign(v.tyres[1],{loose:0,wet:0,shoulder:0})
  roll(v,39)
  assert.deepEqual(kinds(v),['stone','mud','stone'])
  t.coating=0
  roll(v,200)
  assert.equal(v.roadContacts.count,3)
})

test('the first loaded wheel raises one bow wave per side, with a second after leaving the pool',()=>{
  const v=passage(),[fl,rl,fr]=v.tyres
  Object.assign(fl,{wash:.91,freeDepth:1.26})
  roll(v,24)
  assert.equal(v.roadContacts.count,0)
  Object.assign(fl,{wash:.25,freeDepth:3})
  roll(v,3)
  assert.equal(v.roadContacts.count,0)
  Object.assign(fl,{wash:1.04,freeDepth:12})
  roll(v,3)
  assert.deepEqual(kinds(v),['water'])
  assert.ok(v.roadContacts.events[0].force>.81)
  for(const t of [fr,rl])Object.assign(t,{wash:.8,freeDepth:6})
  roll(v,120)
  assert.deepEqual(v.roadContacts.events.map(e=>e.side),[-1,1])
  fr.wash=0
  roll(v,1)
  fr.wash=.72
  roll(v,2)
  fr.wash=0
  roll(v,2)
  assert.equal(v.roadContacts.count,3)
  assert.equal(v.roadContacts.events[2].side,1)
  assert.ok(v.roadContacts.events[2].force<v.roadContacts.events[0].force)
})

test('a joint or one unloaded wheel is quiet, a jump lands each axle separately',()=>{
  const v=passage()
  v.tyres[0].normal=0
  roll(v,30)
  v.tyres[2].normal=0
  roll(v,6)
  for(const w of v.tyres)w.normal=1
  roll(v,1)
  assert.equal(v.roadContacts.count,0)
  for(const w of v.tyres)Object.assign(w,{normal:0,loose:1,shoulder:1,freeDepth:8,wash:1})
  roll(v,36)
  assert.equal(v.roadContacts.count,0)
  v.shake=-3.6
  for(const w of v.tyres)Object.assign(w,{wash:0,loose:0,shoulder:0})
  v.tyres[2].normal=.88
  roll(v,5)
  v.tyres[0].normal=v.tyres[1].normal=v.tyres[3].normal=.7
  roll(v,8)
  const [a,b]=v.roadContacts.events
  assert.deepEqual(kinds(v),['landing','landing'])
  assert.ok(a.front&&!b.front&&a.side===1&&b.side===0)
  assert.ok(Math.abs((b.at-a.at)-5*dt)<1e-10)
  assert.ok(a.force>.8)
})

test('a crown clips each side at body height, without creating or striking a solid prop',()=>{
  const v=passage(),course=new Course(()=>0)
  v.course=course
  v.field={x:0,y:0,z:0,heading:0}
  v.heave=0
  course.brush(0,-.8,1.56,6,2.1,true)
  course.brush(-.6,.6,0,.19,.52,false)
  course.brush(.9,-1.7,.3,1,.43,true)
  course.brush(-1.07,.75,0,.52,.71,false)
  course.brush(.53,-1.94,1.31,1.42,.51,true)
  assert.equal(course.objects.length,0)
  collide(v)
  const [l,r]=v.roadContacts.events
  assert.deepEqual(kinds(v),['leaves','branch'])
  assert.ok(l.side===-1&&!l.front&&r.side===1&&r.front)
  assert.equal(v.u,21)
  assert.equal(v.condition.serial,0)
  for(let i=0;i<80;i++){v.elapsed+=dt;collide(v)}
  assert.equal(v.roadContacts.count,2)
  v.field.z=38
  collide(v)
  assert.deepEqual(v.roadContacts.touch,[null,null])
  v.field.z=0
  v.u=0
  collide(v)
  v.u=21
  collide(v)
  assert.equal(v.roadContacts.count,2)
  v.field.z=38;collide(v)
  v.field.z=0;collide(v)
  assert.equal(v.roadContacts.count,4)
})

test('a checkpoint preserves tyre accumulators, contact variation and the last 16 hits independently',()=>{
  const v=passage()
  for(let i=0;i<20;i++)v.roadContacts.add(i*dt,'stone',i%2?1:-1,true,.83)
  const original=v.roadContacts,copy=forkVehicle(v)
  assert.equal(original.events.length,16)
  assert.equal(original.events[0].at,4*dt)
  copy.roadContacts.waterAt[0]=4
  copy.roadContacts.add(1,'leaves',-1,false,.36)
  assert.equal(original.count,20)
  assert.equal(original.waterAt[0],-1)
  assert.equal(original.events[0].at,4*dt)
  assert.ok(Object.isFrozen(original.events[0]))
  v.recover(7)
  assert.equal(v.roadContacts.count,0)
  assert.ok(v.tyres.every(t=>t.gritRun===0&&t.wave===0))
  const live=car(stages[4]),trace=[],tape=new RallyTape()
  for(let i=0;i<810;i++){
    tape.advance(live,{...neutralInput(),gas:1})
    trace.push(live.roadContacts.fork())
  }
  assert.ok(live.roadContacts.count>=2)
  const reader=new TapeReader(tape)
  for(const tick of [810,367,138,492,615,808,712]){
    const log=reader.atTick(tick).roadContacts
    assert.deepEqual(log,trace[tick-1])
    assert.ok(log.events.every(e=>Number.isFinite(e.force)&&e.seed>=0&&e.seed<1))
  }
})

function mix(v,axis=[1,0,0]){
  const hits=[],field={}
  v.field={heading:0}
  orientSound(field,v,{cam:{matrixWorld:{elements:axis}}})
  const s={level:1,contactClock:0,contactBus:{},field,settings:{},hit(...args){hits.push(args)},
    voices:{clips:Object.fromEntries(Object.keys(cues).map(k=>[k,k]))}}
  return {s,hits}
}

test('a render frame spanning two contacts keeps their spacing, pan and chosen takes across seeks',()=>{
  const v=passage(),{s,hits}=mix(v)
  v.roadContacts.add(.04,'leaves',-1,true,.61)
  v.roadContacts.add(.112,'leaves',1,false,.77)
  v.elapsed=.14
  roadSounds(s,v,0)
  assert.equal(hits.length,2)
  assert.equal(hits[0][3],0)
  assert.ok(Math.abs(hits[1][3]-.072)<1e-9)
  assert.ok(hits[0][4]<0&&hits[1][4]>0)
  assert.ok(hits.every(x=>x[5]===s.contactBus&&x[6]===0))
  roadSounds(s,v,0)
  assert.equal(hits.length,2)
  v.elapsed=0;roadSounds(s,v,0)
  v.elapsed=.14;roadSounds(s,v,0)
  assert.deepEqual(hits.slice(2),hits.slice(0,2))
  const rear=mix(v,[-1,0,0]),side=mix(v,[0,0,-1])
  rear.s.renderTime=12
  for(const o of [rear,side]){
    roadSounds(o.s,v,0)
    assert.ok(o.hits[0][4]>0&&o.hits[1][4]<0)
  }
  assert.ok(Math.abs(rear.hits[0][3]+.10)<1e-9)
  const skip=mix(v)
  v.elapsed=1.2;roadSounds(skip.s,v,0)
  assert.equal(skip.hits.length,0)
})

test('road detail scales new layers independently of suspended mass and the main road fader',()=>{
  const v=passage()
  for(const k of ['stone','mud','water','landing','branch','grit','mist','leaves'])
    v.roadContacts.add(.06,k,1,true,.83)
  v.elapsed=.09
  const full=mix(v),off=mix(v),boost=mix(v)
  off.s.settings.roadDetail=0
  boost.s.settings.roadDetail=1.5
  for(const m of [full,off,boost])roadSounds(m.s,v,0)
  assert.ok(full.hits.length>=12)
  for(const [i,[name,gain,pitch,lag]] of full.hits.entries()){
    assert.ok(name&&gain>0&&pitch>0&&lag>=0)
    const landing=['tyre','clunk','panelSkip'].includes(name)
    assert.equal(off.hits[i][1],landing?gain:0)
    assert.equal(boost.hits[i][1],landing?gain:gain*1.5)
  }
  for(const changed of [{muted:true},{level:0},{settings:{roadVolume:0}}]){
    const {s,hits}=mix(v)
    Object.assign(s,changed);roadSounds(s,v,0)
    Object.assign(s,{muted:false,settings:{},level:1});roadSounds(s,v,0)
    assert.equal(hits.length,0)
  }
})

test('reflections follow real walls and cleared props, with a much softer return from a tree line',()=>{
  const v=passage()
  v.field={x:0,z:0,y:0,heading:0}
  v.course=new Course(()=>0)
  const field={along:0,across:1,echo:1}
  const sample=(inside=false)=>reflections(v,field,inside,false)
  const open=sample()
  const wall=v.course.box({x:-3.7,y:0,z:0},1,15,4,0,'concrete')
  const near=sample()
  assert.ok(near[0]>open[0]+.10&&near[2]>open[2]+.08)
  assert.equal(near[1],open[1])
  assert.ok(sample(true)[0]<near[0])
  field.across=-1
  const rear=sample()
  assert.equal(rear[1],near[0])
  assert.equal(rear[3],near[2])
  field.across=1
  v.cleared.add(wall.id)
  assert.deepEqual(sample(),open)
  for(const x of [3,7,11,16])v.course.post({x,y:0,z:0},.17,8,'tree')
  const forest=sample()
  assert.equal(forest[1],open[1])
  assert.ok(forest[3]>open[3]+.05&&forest[3]<near[2])
  v.course=new Course((x,z)=>Math.max(0,(-x-3)*2))
  const cut=sample()
  assert.ok(cut[0]>open[0]&&cut[2]>cut[3])
  v.field.y=70
  assert.deepEqual(sample(),open)
})

test('fixed mics keep the wall in the same ear, and workshop, gallery and open air have distinct tails',()=>{
  const track=stages.find(t=>t.gallery),v=car(track)
  const field={along:0,across:1,echo:1}
  const sample=mic=>reflections(v,field,false,false,mic)
  const outside=sample()
  v.s=(track.gallery[0]+track.gallery[1])/2
  const gallery=sample()
  assert.ok(gallery[4]>3*outside[4])
  const indoor=reflections(new Workshop(cars[0]).v,field,false,true)
  assert.ok(indoor[0]>outside[0]&&indoor[4]<outside[4])
  const p=track.sample(v.s)
  v.course=new Course(x=>p.y+Math.max(0,(x-p.x-2)*2))
  const mic={listener:{s:v.s,track,offset:0,yaw:-p.heading}}
  const heard=sample(mic)
  assert.ok(heard[3]>heard[2])
  field.across=-1;v.yaw=2.2;v.field={x:p.x-100,y:p.y,z:p.z,heading:v.yaw}
  assert.deepEqual(sample(mic),heard)
})
