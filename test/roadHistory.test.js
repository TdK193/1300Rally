import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Group} from 'three'
import {Vehicle,neutralInput,stepSize} from '../src/physics.js'
import {stages} from '../src/stages.js'
import {cars} from '../src/cars/index.js'
import {forkVehicle,RallyTape,TapeReader} from '../src/replay.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {BattleRace} from '../src/battle/race.js'
import {forkBattle} from '../src/battle/fork.js'
import {recordRoad,layout,columns,rows} from '../src/roadHistory.js'
import {RoadPrints} from '../src/world/roadPrints.js'
import {placeCar} from '../src/photography.js'
import {strike} from '../src/damage.js'
import {CrashEffects} from '../src/fragments.js'

const t=stages[2],make=()=>new Vehicle(t,cars[0].dynamics)
const ink=history=>history.pages.flatMap((p,i)=>p?[i,p.stones.length,p.ink.reduce((hash,b)=>Math.imul(hash^b,31),1)]:[])
function cut(v,s=400){
  const half=v.track.width*.5
  for(let i=0;i<78;i++){
    v.elapsed+=stepSize
    for(const tyre of v.tyres){
      const offset=half+.61-Math.max(0,i-26)*.065
      Object.assign(tyre,{station:s+.18*i,across:offset,normal:1,shoulder:Number(offset>=half),
        wet:.87,vx:21,vy:-2.3,speed:14,slip:.42})
    }
    recordRoad(v,stepSize)
  }
}
test('a corner cut leaves material on the road after the last clump lands, and recovery cannot draw a connecting streak',()=>{
  const v=make()
  cut(v)
  const h=v.history
  assert.ok(h.flying.length>0&&h.serial>6)
  assert.ok(h.grit(410,t.width*.5+.61-29*.065)>.3)
  h.land(40)
  assert.equal(h.flying.length,0)
  assert.ok(h.pages.some(a=>a.stones.length>0))
  const before=ink(h)
  v.recover(1100)
  v.advance(neutralInput())
  assert.deepEqual(ink(h),before)
  assert.equal(h.grit(700,0),0)
  assert.equal(make().history.pages.length,0)
})

test('old dirt reduces adhesion on a following pass independently of frame rendering',()=>{
  const a=make(),b=make()
  for(const v of [a,b])v.recover(450)
  for(const t of b.tyres)b.history.dab(t.station,t.across,0,.91,.7)
  for(const v of [a,b])v.advance(neutralInput())
  for(let i=0;i<4;i++)assert.ok(a.tyres[i].grip>b.tyres[i].grip*1.1)
})

test('old road strips are shared until a tyre writes to them and seeking clears future marks from the GPU',()=>{
  for(const track of [...stages,...battleTracks]){
    const {count}=layout(track)
    assert.ok(count<=2048&&rows*columns<=2048)
  }
  const v=make(),prints=new RoadPrints(t)
  v.history.dab(97,.32,.7,.1,.79)
  const index=v.history.pages.findIndex(Boolean)
  const old=forkVehicle(v)
  assert.equal(old.history.pages[index],v.history.pages[index])
  prints.sync(old.history)
  prints.map.onUpdate()
  v.history.dab(97,.32,.9,.82,.39)
  assert.notEqual(old.history.pages[index],v.history.pages[index])
  assert.ok(old.history.grit(97,.32)<.12)
  prints.sync(v.history)
  assert.equal(prints.map.updateRanges.length,1)
  assert.deepEqual(prints.map.image.data.slice(index*rows*columns*4,(index+1)*rows*columns*4),v.history.pages[index].ink)
  prints.sync(make().history)
  assert.ok(prints.map.image.data.every(n=>n===0))
  prints.dispose()
})

test('all six Battle cars share one road including the finish seam but never write into a replay snapshot',()=>{
  const track=battleTracks[0]
  const race=new BattleRace({track,car:battleCars[0]})
  cut(race.entries[3].vehicle,track.length-8)
  const snapshot=forkBattle(race),world=race.player.vehicle.history
  for(const e of race.entries)assert.equal(e.vehicle.history,world)
  for(const e of snapshot.entries)assert.equal(e.vehicle.history,snapshot.player.vehicle.history)
  const saved=ink(snapshot.player.vehicle.history)
  assert.ok(world.pages[0]&&world.pages[world.count-1])
  assert.equal(world.grit(2,4.42),world.grit(2+track.length,4.42))
  world.dab(-.27,.14,1,.95,.8)
  assert.deepEqual(ink(snapshot.player.vehicle.history),saved)
  assert.notDeepEqual(ink(world),saved)
  assert.ok(world.grit(track.length-.27,.14)>.8)
})

test('a gravel replay reconstructs identical old tracks from sparse checkpoints in any seek order',()=>{
  const v=new Vehicle(stages[1],cars[0].dynamics),tape=new RallyTape(),samples=[]
  for(let i=1;i<=873;i++){
    tape.advance(v,{...neutralInput(),gas:.85,hand:i>=720})
    if([334,591,834].includes(i))samples.push({tick:i,expected:ink(v.history)})
  }
  const reader=new TapeReader(tape)
  const before=ink(v.history)
  assert.ok(before.length>10)
  for(const {tick,expected} of samples.reverse())assert.deepEqual(ink(reader.atTick(tick).history),expected)
  assert.deepEqual(ink(v.history),before)
})

test('glass and fragments stay on the ground after sparks expire and after the impact log rotates',()=>{
  const v=make(),car=new Group(),fx=new CrashEffects(new Scene(),{})
  v.recover(72);placeCar(car,v)
  strike(v,{x:.61,y:.51,z:-1.9,delta:14,closing:16,nz:-1,material:'steel'})
  const damaged=forkVehicle(v)
  v.elapsed=90
  fx.update(v,car)
  assert.ok(!fx.sparks.count&&fx.parts.count>0&&fx.lenses.count>0)
  const first=fx.lenses.instanceMatrix.array.slice(0,16)
  for(let i=0;i<14;i++){
    v.elapsed+=.19
    strike(v,{x:.1,y:.3,z:-1.7,delta:.6,closing:1.75,nz:-1,material:'earth'})
  }
  assert.equal(v.condition.events.length,12)
  fx.update(v,car)
  assert.ok(fx.lenses.count)
  assert.deepEqual(fx.lenses.instanceMatrix.array.slice(0,16),first)
  damaged.elapsed=11
  fx.update(damaged,car)
  assert.deepEqual(fx.lenses.instanceMatrix.array.slice(0,16),first)
  fx.update(make(),car)
  assert.equal(fx.parts.count,0)
  fx.dispose()
})
