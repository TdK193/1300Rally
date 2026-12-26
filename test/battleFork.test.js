import test from 'node:test'
import assert from 'node:assert/strict'
import {BattleRace} from '../src/battle/race.js'
import {forkBattle} from '../src/battle/fork.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {neutralInput,stepSize} from '../src/physics.js'
import {breakLoose} from '../src/scenery.js'
import {loadRail} from '../src/railDamage.js'
import {leaveRoad} from '../src/excursion.js'
import {strike} from '../src/damage.js'
import {build} from './stageWorld.js'

// Exclude only the bound function and the outside listener.
const state=({hit,onHit,...simulation})=>simulation
function runTo(race,tick){
  const input={...neutralInput(),gas:1,analog:true}
  while(race.tick<tick&&!race.over){
    if(race.tick===320)assert.ok(race.recover())
    input.turn=race.tick<583?0:race.tick<711?.3:-.38
    race.step([input])
  }
  assert.equal(race.tick,tick)
}

for(const track of battleTracks){
  test(track.name+' checkpoints replay a six-car launch, contact, recovery and restart exactly',()=>{
    const race=new BattleRace({track,course:build(track).course,car:battleCars[6],seed:324})
    for(let i=0;i<180;i++)race.stage(1,1/60)
    const hits=[]
    race.onHit=(a,b,speed)=>hits.push([race.tick,a.index,b.index,speed])
    runTo(race,120)
    const start=forkBattle(race)
    runTo(race,240)
    const bumped=forkBattle(race)
    assert.ok(hits.length)
    assert.equal(bumped.player.hitBy,bumped.entries[bumped.player.hitBy.index])
    runTo(race,450)
    const recovery=forkBattle(race)
    assert.ok(recovery.player.recoveryUntil>recovery.time)
    runTo(race,800)
    const count=hits.length
    for(const key of [recovery,start,bumped,start]){
      const read=forkBattle(key)
      assert.equal(read.onHit,undefined)
      assert.equal(read.player,read.entries[0])
      assert.notEqual(read.entries[1].bot,key.entries[1].bot)
      assert.notEqual(read.player.crossings,key.player.crossings)
      assert.notEqual(read.player.vehicle.audience[0],key.player.vehicle.audience[0])
      for(const entry of read.order)assert.equal(entry,read.entries[entry.index])
      const replayed=[]
      if(key===start)read.onHit=(a,b,speed)=>replayed.push([read.tick,a.index,b.index,speed])
      runTo(read,800)
      assert.deepEqual(state(read),state(race))
      if(key===start)assert.deepEqual(replayed,hits)
      assert.equal(hits.length,count)
    }
    assert.equal(start.tick,120)
    assert.equal(start.player.contacts,0)
    assert.equal(start.player.hitBy,undefined)
  })
}

test('a queued recovery waits for a gap independently in each field',()=>{
  const race=new BattleRace({track:battleTracks[0],car:battleCars[0]})
  const player=race.player,v=player.vehicle
  for(const entry of race.entries.slice(1,4)){
    const w=entry.vehicle
    w.recover(v.s,(entry.index-2)*3.9)
    entry.station=w.s
    entry.distance=player.distance
  }
  assert.equal(race.recover(),false)
  const queued=player.waitForGap
  assert.ok(queued>race.time)
  const fork=forkBattle(race),free=fork.entries[1]
  free.vehicle.recover(v.s-40,-3.9)
  free.station=free.vehicle.s
  free.distance-=40
  fork.step([])
  assert.equal(fork.player.waitForGap,0)
  assert.ok(fork.player.recoveryUntil>fork.time)
  assert.equal(player.waitForGap,queued)
  assert.equal(player.recoveryUntil,0)
})

test('the copied field shares its own crowd, damaged rails, moving debris and course clearances',()=>{
  const track=battleTracks[1],course=build(track).course
  const race=new BattleRace({track,course,car:battleCars[0]})
  const [a,b,c]=race.entries.map(e=>e.vehicle)
  const post=course.objects.find(o=>o.mass>0)
  breakLoose(a,post,1,0,0,0,9,.6,8200)
  strike(b,{x:b.tyres[0].arm,y:.32,z:-b.spec.wheelbase*.5,nx:.9,nz:.6,
    closing:37,delta:29,along:3,material:'rock'})
  leaveRoad(c,1)
  const fork=forkBattle(race)
  const [x,y,z]=fork.entries.map(e=>e.vehicle)
  const rail=z.rails[0]
  loadRail(z,rail,(rail[0]+rail[1])*.5,96000,0)
  assert.equal(a.barriers.length,0)
  assert.equal(x.barriers.length,1)
  for(const {vehicle:v} of fork.entries){
    for(const k of ['barriers','audience','debris','cleared']){
      assert.equal(v[k],x[k])
      assert.notEqual(v[k],a[k])
    }
  }
  assert.notEqual(x.debris.get(post.id).x,a.debris.get(post.id).x)
  assert.notEqual(y.condition.shed[0].x,b.condition.shed[0].x)
  assert.notEqual(z.excursion.location,c.excursion.location)
  for(let i=0;i<24;i++)fork.step([])
  assert.ok(x.debris.get(post.id).age>0)
  assert.equal(a.debris.get(post.id).age,0)
  assert.ok(y.condition.shed[0].age>0)
  assert.equal(b.condition.shed[0].age,0)
  assert.ok(b.condition.shed[0].x.distanceTo(y.condition.shed[0].x)>.1)
  loadRail(a,rail,(rail[0]+rail[1])*.5,96000,0)
  for(let i=0;i<24;i++)race.step([])
  assert.deepEqual(state(fork),state(race))
})

test('eliminations, the winner and the outro point to the copied field',()=>{
  const race=new BattleRace({track:battleTracks[0],car:battleCars[1]})
  for(const e of race.entries.slice(2))e.retirement='Gearbox seized'
  race.decide(stepSize)
  const e=race.entries[1]
  e.vehicle.recover(-.03,1)
  e.station=e.distance=e.vehicle.s
  e.vehicle.u=12
  const two=forkBattle(race)
  two.step([])
  assert.equal(two.winner,two.entries[1])
  assert.equal(race.winner,null)
  assert.equal(race.events.length,4)
  assert.deepEqual(e.crossings,[0])
  const outro=forkBattle(two)
  assert.equal(outro.winner,outro.order[0])
  assert.notEqual(outro.winner,two.winner)
  for(const event of outro.events)assert.equal(event.entry,outro.entries[event.entry.index])
  const time=two.winner.vehicle.elapsed
  outro.runOut()
  assert.equal(two.winner.vehicle.elapsed,time)
  two.runOut()
  assert.deepEqual(state(outro),state(two))
})
