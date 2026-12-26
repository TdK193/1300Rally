import test from 'node:test'
import assert from 'node:assert/strict'
import {BattleRace} from '../src/battle/race.js'
import {battleCars} from '../src/battle/cars.js'
import {battleTracks} from '../src/battle/tracks.js'
import {recordBattle} from '../src/battle/menu.js'
import {neutralInput,stepSize} from '../src/physics.js'
import {leaveRoad} from '../src/excursion.js'
import {build} from './stageWorld.js'

const park={...neutralInput(),hand:true}
const gas={...neutralInput(),gas:1}
const stopped=Array(6).fill(park)

// Place cars on the final approach to the first cut. From here ordinary
// fixed ticks handle contact, station wrapping, recovery and classification.
function place(e,distance,lane,u=0,yaw=0){
  const v=e.vehicle
  v.recover(distance,lane)
  v.u=u
  v.yaw=yaw
  e.station=v.s
  e.distance=distance
}
function approach(track,course,seed=1){
  const race=new BattleRace({track,course,car:battleCars[0],seed})
  race.time=70
  for(const e of race.entries){
    place(e,track.length-50*e.index,0)
    e.vehicle.elapsed=race.time
  }
  return race
}

for(const track of battleTracks){
  const L=track.length
  test(track.name+' counts the shoulder, but a missed gantry waits behind the line for a safe reset',()=>{
    const {course}=build(track)
    const clean=approach(track,course)
    place(clean.player,L-.05,track.width/2+.24,13)
    clean.step(stopped)
    assert.equal(clean.player.laps,1)
    assert.equal(clean.player.missedGate,false)

    const race=approach(track,course),me=race.player,v=me.vehicle
    place(me,L-.05,track.width/2+6,13)
    for(let i=1;i<=3;i++)place(race.entries[i],L-5,(i-2)*3.9)
    for(let i=0;i<15;i++)race.step(stopped)
    assert.equal(me.missedGate,true)
    assert.ok(v.s<5&&me.distance<L)
    assert.equal(me.laps,0)
    assert.equal(me.bestLap,Infinity)
    place(race.entries[3],L-26,3.9)
    race.step(stopped)
    assert.equal(me.missedGate,false)
    assert.equal(v.s,L-5)
    assert.equal(me.distance,v.s)
    assert.ok(v.offset>3&&me.recoveryUntil>v.elapsed)
    const inputs=[gas,...stopped.slice(1)]
    for(let i=0;i<5/stepSize&&me.laps===0;i++)race.step(inputs)
    assert.equal(me.laps,1)
    assert.ok(me.bestLap>72)
    assert.equal(me.crossings.length,2)
  })
}

test('a rival can take the last safe place while the player is recovering from a missed gate',()=>{
  const race=approach(battleTracks[0]),[me,rival,...safe]=race.entries,L=race.length
  for(const e of safe){
    place(e,L+10*e.index,0)
    e.crossings[++e.laps]=65
  }
  place(me,L-.05,11,12)
  place(rival,L-.5,0,12)
  for(let i=0;i<12;i++)race.step(stopped)
  assert.ok(me.recoveryUntil>me.vehicle.elapsed)
  assert.equal(me.status,'eliminated')
  assert.equal(me.outLap,1)
  assert.equal(me.laps,0)
  assert.equal(rival.laps,1)
  assert.equal(race.recover(),false)
  assert.equal(race.events.length,1)
})

test('a contact retirement over the stripe cannot set a best lap or change results in the outro',()=>{
  const track=battleTracks[0],race=approach(track),[me,target]=race.entries
  const v=me.vehicle,w=target.vehicle
  place(me,race.length-.03,0,41)
  place(target,.08+v.spec.halfLength+w.spec.halfLength,0)
  race.step(stopped)
  assert.ok(v.s<1&&v.condition.failure&&w.condition.failure)
  assert.equal(me.contacts,1)
  assert.equal(me.status,'retired')
  assert.equal(race.active,4)
  assert.equal(me.laps,0)
  assert.equal(recordBattle(race,{}).lap,null)
  const snapshot=()=>[race.time,race.active,race.lap,race.events.length,
    ...race.order.map(e=>[e.index,e.status,e.place,e.distance,e.contacts,e.bestLap])]
  const result=snapshot()
  for(let i=0;i<2/stepSize;i++)race.runOut()
  assert.deepEqual(snapshot(),result)
  assert.equal(race.recover(),false)
})

test('a driver spun backwards after banking a lap is safe from the upcoming cut',()=>{
  const race=approach(battleTracks[0]),me=race.player,L=race.length
  place(me,L-.05,0,13)
  race.step(stopped)
  me.vehicle.u=-7
  place(race.entries[1],L-.1,-3)
  place(race.entries[2],L-.2,3)
  for(let i=0;i<8;i++)race.step(stopped)
  assert.ok(me.distance<L-.2)
  assert.equal(me.laps,1)
  assert.equal(me.place,1)
  assert.equal(race.order[1].laps,0)
})

test('a tumbling car reserves its actual path through a recovery lane rather than its old station',()=>{
  const race=approach(battleTracks[0]),L=race.length
  place(race.player,L-2,9)
  place(race.entries[1],L-2,-4)
  place(race.entries[2],L-2,0)
  const third=race.entries[3],v=third.vehicle
  place(third,L-2,4)
  leaveRoad(v,1)
  v.excursion.location.x=9
  v.excursion.velocity.x=-11
  assert.equal(race.recover(),false)
  v.excursion.velocity.x=3
  assert.equal(race.recover(),true)
  assert.ok(race.player.vehicle.offset>3)
})

test('a blocked six-car Buzău finish unwinds through real reverse gear and still produces a cut',()=>{
  const track=battleTracks[1],{course}=build(track),L=track.length
  const race=approach(track,course,3912)
  race.time=40
  for(const e of race.entries){
    const k=e.index-2
    if(k<0)place(e,L-1,e.index?2.45:-2.45,0,Math.PI/2)
    else place(e,L-19-8*Math.floor(k/2),k%2?1.45:-1.45,17)
    e.vehicle.elapsed=race.time
  }
  let backed=false
  for(let i=0;i<32/stepSize&&race.active===6;i++){
    race.step([park])
    backed||=race.entries.some(e=>e.vehicle.gear<0&&e.vehicle.u<-.5)
  }
  assert.ok(backed)
  assert.equal(race.active,5)
  assert.equal(race.events[0].status,'eliminated')
  assert.equal(race.entries.filter(e=>e.laps===1).length,5)
})
