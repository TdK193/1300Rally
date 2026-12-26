import test from 'node:test'
import assert from 'node:assert/strict'
import {BattleRace,lineUp} from '../src/battle/race.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {recordBattle,battleKey,battleMenu,podium} from '../src/battle/menu.js'
import {neutralInput,stepSize} from '../src/physics.js'
import {strike} from '../src/damage.js'
import {build} from './stageWorld.js'

const options={car:battleCars[0],track:battleTracks[0],seed:1234,difficulty:1}

test('each entrant gets a unique opponent roster, a visible launch action and independent local results',()=>{
  const keys=new Set()
  for(const car of battleCars){
    const cars=lineUp(car,options.seed)
    assert.equal(new Set(cars).size,6)
    assert.deepEqual(cars,lineUp(car,options.seed))
    for(const track of battleTracks)for(let difficulty=0;difficulty<3;difficulty++){
      keys.add(battleKey({car,track,difficulty}))
    }
  }
  assert.equal(keys.size,battleCars.length*6)
  const menu=battleMenu(options,{})
  assert.match(menu,/Press <kbd>Enter<\/kbd> to start/)
  assert.equal((menu.match(/data-act="machine:/g)||[]).length,battleCars.length)
  assert.equal(new Set([...menu.matchAll(/preserveAspectRatio="none" aria-hidden="true">(.+?)<\/svg><strong>/g)].map(m=>m[1])).size,battleCars.length)
  assert.match(menu,/Buzău/)
  assert.doesNotMatch(menu,/Berca/i)
})

test('grid starts behind the stripe and does not tick until the start signal',()=>{
  const race=new BattleRace(options)
  for(let i=0;i<360;i++)race.stage(.8,stepSize,3-i*stepSize)
  assert.equal(race.time,0)
  assert.deepEqual(race.order.map(e=>e.distance),[-5,-5,-12,-12,-19,-19])
  assert.equal(race.player.place,5)
  for(const e of race.entries){
    assert.equal(e.vehicle.elapsed,0)
    assert.equal(e.vehicle.s,race.length+e.distance)
  }
  for(let i=0;i<120*6;i++)race.step([neutralInput()])
  assert.equal(race.player.place,6)
  assert.ok(race.player.distance<0)
  assert.ok(race.entries.slice(1).every(e=>e.distance>0&&e.laps===0))
})

test('a blocked reset waits for a gap, gives no progress and preserves battle damage',()=>{
  const race=new BattleRace(options)
  const me=race.player,v=me.vehicle
  strike(v,{x:.43,y:.32,z:-2,nz:1,closing:13,delta:6.5,carContact:true})
  const lost=v.condition.missing
  assert.ok(lost)
  const original=me.distance
  for(const [i,lane] of [-3.9,0,3.9].entries())race.entries[i+1].vehicle.recover(v.s,lane)
  assert.equal(race.recover(),false)
  assert.ok(me.waitForGap>0)
  for(let i=1;i<=3;i++)race.entries[i].vehicle.recover(30+i*12,1)
  race.step([neutralInput()])
  assert.equal(me.waitForGap,0)
  assert.equal(me.distance,original)
  assert.equal(me.recoveryUntil,2)
  assert.equal(race.recover(),false)
  for(let i=0;i<210;i++)race.step([{...neutralInput(),gas:1}])
  assert.equal(me.distance,original)
  assert.equal(v.condition.missing,lost)
  assert.ok(v.elapsed>1.7)
})

test('a rolling failure eliminates a driver immediately, a rematch restores the field',()=>{
  const race=new BattleRace(options),me=race.player
  me.vehicle.u=24
  me.vehicle.condition.failure='Axle failure'
  race.step([neutralInput()])
  assert.equal(me.status,'retired')
  assert.equal(race.active,5)
  assert.equal(race.lastLap,4)
  assert.equal(race.recover(),false)
  const record=recordBattle(race,{})
  assert.deepEqual(record,{best:6,wins:0,runs:1,lap:null})
  assert.match(podium(race,record),/Axle failure/)
  const fresh=new BattleRace(options)
  assert.deepEqual(race.entries.map(e=>e.car.id),fresh.entries.map(e=>e.car.id))
  assert.ok(fresh.entries.every(e=>!e.vehicle.condition.failure&&!e.vehicle.condition.missing))
  assert.notEqual(fresh.player.vehicle.debris,me.vehicle.debris)
})

for(const track of battleTracks)test(track.name+' finishes with a single winner, real scenery and all six seats driven',()=>{
  const {course}=build(track)
  const race=new BattleRace({...options,track,course})
  const dt=stepSize,limit=600/dt
  for(let frame=0;frame<limit&&!race.over;frame++)race.step([])
  const order=race.order
  assert.ok(race.time<600&&race.winner,order.map(e=>e.car.number+' '+e.laps+' '+e.distance).join(', '))
  assert.equal(race.active,1)
  assert.deepEqual(order.map(e=>e.place),[1,2,3,4,5,6])
  assert.equal(race.winner,order[0])
  assert.ok(order[0].laps>=1)
  assert.ok(order.some(e=>e.contacts>0))
  assert.ok(order.slice(1).every(e=>e.status==='retired'||e.status==='eliminated'))
  assert.deepEqual(race.events.map(e=>e.entry),order.slice().reverse())
  assert.equal(race.events.at(-1).status,'winner')
  const cut=race.time
  for(let i=0;i<150;i++){race.step([]);race.runOut()}
  assert.equal(race.time,cut)
  assert.match(podium(race,recordBattle(race,{})),/Final order/)
})
