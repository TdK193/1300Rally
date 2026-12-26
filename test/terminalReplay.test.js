import test from 'node:test'
import assert from 'node:assert/strict'
import {Object3D,PerspectiveCamera,Vector3} from 'three'
import {Vehicle,neutralInput} from '../src/physics.js'
import {strike} from '../src/damage.js'
import {parts} from '../src/parts.js'
import {cars} from '../src/cars/index.js'
import {stages} from '../src/stages.js'
import {RallyTape,TapeReader,forkVehicle,ticksPerSecond as hz} from '../src/replay.js'
import {ReplaySession,replayScreen} from '../src/replayMenu.js'
import {TyrePaths} from '../src/world/tyrePaths.js'
import {RaceFilm,RetirementRoll} from '../src/raceFilm.js'
import {ClipFrames,clipPlan} from '../src/clip.js'
import {BattleRace} from '../src/battle/race.js'
import {BattleTape} from '../src/battle/tape.js'
import {BattleFilm} from '../src/battle/camera.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {placeCar} from '../src/photography.js'

const idle=neutralInput()

test('returning from a rally replay restores old skid marks in place and the next tyre samples join up',t=>{
  const paths=new TyrePaths(),control=new TyrePaths(),doc=globalThis.document
  const texture=paths.map,data=paths.data,window=paths.uniforms.trackWindow.value
  globalThis.document={body:{classList:{remove(){}}}}
  t.after(()=>{
    if(doc)globalThis.document=doc
    else delete globalThis.document
    paths.dispose();control.dispose()
  })
  const v=new Vehicle(stages[1],cars[0].dynamics),tape=new RallyTape()
  for(let n=0;n<5*hz;n++)tape.advance(v,idle)
  const tyres=v.tyres.map((wheel,i)=>({...wheel,normal:1,vx:15,vy:1,speed:1,across:i<2?-.7:.7,wet:1,water:.7}))
  function draw(s,time){
    for(let i=0;i<4;i++)tyres[i].station=s+(i%2?-1:1)
    for(const road of [paths,control])road.update(s,{tyres,time,speed:54,penalty:5})
  }
  draw(99,0);draw(102,.2);draw(102,5)
  const before=control.capture()
  assert.ok(before.data.some((x,i)=>i%4===2&&x>.1))
  const view={world:{paths},director:()=>({at:()=>({mode:2})}),budget:{restart(){}},
    preroll(){paths.clear()},draw(v){paths.update(v.s,v.view)}}
  const replay=new ReplaySession(tape,view,{stop(){}},{},assert.fail,'pause',0)
  replay.pause()
  replay.goto(22)
  replay.draw(0)
  assert.notDeepEqual(paths.data,before.data)
  replay.close()
  assert.equal(paths.map,texture)
  assert.equal(paths.map.image.data,data)
  assert.equal(paths.uniforms.trackWindow.value,window)
  assert.deepEqual(paths.capture(),before)
  draw(103,5.08)
  assert.deepEqual(paths.capture(),control.capture())
})
function accident(track,finish=false){
  const v=new Vehicle(track,cars[0].dynamics),tape=new RallyTape()
  v.recover(finish?track.length-4.1:42)
  if(finish){
    v.u=15
    for(const t of v.tyres)t.speed=v.u
  }
  const delta=finish?10:22
  strike(v,{x:0,y:.48,z:-1.94,nx:0,nz:1,material:'steel',closing:delta+2,delta})
  for(let n=0;n<800&&!v.retired&&!v.finished;n++)tape.advance(v,idle)
  assert.equal(v.finished,finish)
  assert.equal(v.retired,!finish)
  return {v,tape}
}

test('a fatal shunt on every stage finishes the airborne bonnet and its sounds on a separate clock',()=>{
  for(const track of stages){
    const {v,tape}=accident(track)
    const result=forkVehicle(v),end=tape.tick,trace=tape.trace.slice()
    const reel=tape.reel(v),reader=new TapeReader(reel)
    assert.ok(tape.available<1&&reel.available>3)
    assert.deepEqual(reader.atTick(end),result)
    const bonnet=v=>v.condition.panels.find(b=>b.bit===parts.bonnet)
    const last=reader.atTick(reel.tick)
    assert.ok(bonnet(last).x.distanceTo(bonnet(result).x)>1)
    assert.ok(bonnet(last).knocks.some(k=>k.at>v.elapsed))
    assert.ok(last.wiper.clock>v.wiper.clock+3)
    assert.equal(last.s,v.s)
    assert.equal(last.speed,0)
    const after=forkVehicle(reader.atTick(end+160))
    reader.atTick(end-1)
    assert.deepEqual(reader.atTick(end+160),after)
    assert.equal(tape.tick,end)
    assert.deepEqual(tape.trace,trace)
    assert.deepEqual(v,result)
    assert.deepEqual(new TapeReader(tape).atTick(reel.tick),result)
  }
})

test('the retirement background shares no replay or clip cursor, idles on the last frame and respects mute',()=>{
  const {v,tape}=accident(stages[1])
  const roll=new RetirementRoll(tape,v),replay=new TapeReader(roll.tape)
  assert.match(replayScreen({tape:roll.tape,vehicle:v,tick:tape.tick,moments:[]},1),/title="Retirement"/)
  const end=tape.tick,initial=forkVehicle(v)
  let draws=0,stops=0,sounds=0
  const settings={volume:.7,shake:1},view={car:cars[0],draw(){draws++},preroll(){}}
  const audio={stop(){stops++},update(car,profile,mode,mic,rate,listener){
    sounds++
    assert.equal(car,roll.vehicle)
    assert.equal(rate,.5)
    assert.equal(listener,view)
  }}
  for(let i=0;i<60;i++)roll.render(view,audio,2,settings,1/60)
  assert.equal(sounds,60)
  const frozen=forkVehicle(roll.vehicle)
  assert.deepEqual(replay.atTick(end+hz/2),frozen)
  const plan=clipPlan(roll.tape,end,5,.5)
  const frames=new ClipFrames({view,tape:roll.tape,settings,index:2},plan)
  for(const frame of [0,30,plan.frames-1]){
    const shot=frames.draw(frame)
    assert.deepEqual(shot.v,replay.atTick(plan.start+frame*plan.step))
    assert.notEqual(shot.v,roll.vehicle)
  }
  assert.deepEqual(roll.vehicle,frozen)
  settings.muted=true
  roll.render(view,audio,2,settings,.1)
  settings.muted=false
  settings.volume=0
  roll.render(view,audio,2,settings,.1)
  assert.equal(sounds,60)
  assert.ok(stops)
  roll.finish()
  assert.equal(roll.playing,false)
  const held=draws
  roll.render(view,audio,2,settings,.1)
  assert.equal(draws,held)
  assert.deepEqual(roll.vehicle,replay.atTick(roll.tape.tick))
  const automatic=new RetirementRoll(tape,v)
  settings.volume=.7
  for(let i=0;i<220&&automatic.playing;i++)automatic.render(view,{update(){},stop(){stops++}},2,settings,1/30)
  assert.equal(automatic.playing,false)
  assert.deepEqual(automatic.vehicle,roll.vehicle)
  assert.deepEqual(v,initial)
})

test('the rally movie and replay see identical untimed impacts, and a manual pause gets no extra ticks',()=>{
  for(const track of stages){
    const {v,tape}=accident(track,true)
    const end=tape.tick,result=forkVehicle(v)
    const reel=tape.reel(v),reader=new TapeReader(reel),film=new RaceFilm('finish',v,tape)
    assert.match(replayScreen({tape:reel,vehicle:v,tick:end,moments:[]},0),/title="Finish"/)
    assert.equal(tape.reel(reader.atTick(end-1)),tape)
    for(const seconds of [2.92,4.1,6.6,3.54]){
      const {tick,v:car}=film.sample(seconds)
      assert.deepEqual(reader.atTick(tick),car)
    }
    const last=reader.atTick(reel.tick)
    assert.ok(last.s>track.length)
    assert.ok(last.condition.panels.some(b=>b.knocks.some(k=>k.at>v.elapsed)))
    assert.equal(tape.tick,end)
    assert.deepEqual(v,result)
  }
})

function finishPair(track){
  const race=new BattleRace({track,car:battleCars[0]}),tape=new BattleTape()
  race.time=20
  race.tick=20*hz
  for(const e of race.entries){
    const v=e.vehicle
    v.elapsed=race.time
    v.recover(e.index?6:0)
    if(e.index>1){
      e.status='eliminated'
      e.outAt=16
      continue
    }
    e.station=v.s
    e.distance=e.index?6:track.length-.12
    v.u=e.index?5:21
    for(const t of v.tyres)t.speed=v.u
  }
  race.order=race.entries.slice()
  race.active=2
  tape.advance(race,idle)
  assert.equal(race.winner,race.player)
  return {race,tape}
}

for(const track of battleTracks)test(track.name+' keeps visible cars solid after the flag without changing the order',()=>{
  const {race,tape}=finishPair(track)
  const decision=r=>[r.time,r.tick,r.lap,r.events.length,...r.order.map(e=>[e.place,e.status,e.distance,e.contacts])]
  const result=decision(race),reel=tape.reel(),reader=reel.reader()
  assert.equal(tape.reel(1).tick,reel.tick)
  assert.ok(reel.sample(reel.tick,1))
  assert.equal(reel.sample(reel.tick,2),null)
  const a=new Object3D(),b=new Object3D()
  for(let i=race.tick;i<=reel.tick;i++){
    placeCar(a,reader.atTick(i))
    placeCar(b,reader.field.entries[1].vehicle)
    assert.ok(a.position.distanceTo(b.position)>4)
  }
  const [winner,other,...out]=reader.field.entries
  assert.ok(winner.vehicle.impactCount&&other.vehicle.impactCount)
  for(const e of out)assert.equal(e.vehicle.impactCount,0)
  assert.deepEqual(decision(reader.source),result)
  assert.deepEqual(decision(race),result)
  assert.equal(race.player.vehicle.impactCount,0)
  const hit=reader.atTick(race.tick+60)
  assert.ok(hit.impactCount)
  assert.equal(reader.atTick(race.tick).impactCount,0)
})

test('the finish lens chooses an open side before a passing car fills the frame without firing live callbacks',()=>{
  const {race}=finishPair(battleTracks[0]),[winner,other]=race.entries
  const v=winner.vehicle
  v.recover(30)
  other.vehicle.recover(30,3.8)
  race.onHit=assert.fail
  const film=new BattleFilm(race,false),camera=new PerspectiveCamera(60,16/9,.13,1500)
  const car=new Object3D(),rival=new Object3D()
  const view={car:winner.car,draw(v,m,dt,s,shot){
    placeCar(car,v)
    shot.place(camera,car,v)
  }}
  const audio={update(){}},ui={style:{setProperty(){}}},before=forkVehicle(v)
  film.render(view,audio,ui,0)
  assert.deepEqual(v,before)
  const move=film.shot.move
  for(let i=0;i<90;i++){
    film.render(view,audio,ui,film.length/90)
    assert.equal(film.shot.move,move)
    placeCar(rival,other.vehicle)
    const ray=new Vector3().subVectors(camera.position,film.shot.target).normalize()
    const side=rival.position.clone().add(new Vector3(0,.68,0)).sub(film.shot.target)
    side.addScaledVector(ray,-Math.max(0,side.dot(ray)))
    assert.ok(side.length()>1)
  }
})
