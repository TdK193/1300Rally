import test from 'node:test'
import assert from 'node:assert/strict'
import {Knockout,initEntry,fieldSize} from '../src/battle/classification.js'

function grid(){
  return new Knockout(Array.from({length:fieldSize},(_,i)=>initEntry(i,i)),1000)
}
const tick=1/120
function driveTo(race,...distances){
  distances.forEach((s,i)=>race.move(race.entries[i],s-race.entries[i].distance,tick))
  race.decide(tick)
}
test('first crossing starts the race, with no free laps for reversing over the stripe',()=>{
  const r=grid()
  driveTo(r,5,4,3,2,1,-1)
  driveTo(r,4,3,2,1,-1,-5)
  driveTo(r,5,4,3,2,1,1)
  assert.ok(r.entries.every(e=>e.laps===0))
  driveTo(r,1003,996,989,922,910,906)
  driveTo(r,995,999,990,930,920,915)
  driveTo(r,1007,999,992,938,928,919)
  assert.equal(r.entries[0].laps,1)
  assert.equal(r.lap,1)
  assert.equal(r.active,6)
})
test('five cuts, including a stationary last place, leave exactly one winner',()=>{
  const r=grid()
  for(let i=1;i<=5;i++){
    const n=6-i
    driveTo(r,...Array.from({length:n-1},(_,k)=>1000*i+n-k))
    assert.equal(r.active,n+1)
    driveTo(r,...Array.from({length:n},(_,k)=>1000*i+n-k))
    assert.equal(r.active,n)
    assert.equal(r.entries[n].place,n+1)
    assert.equal(r.entries[n].outLap,i)
    assert.equal(r.entries[n].status,'eliminated')
    assert.equal(r.lastLap,5)
  }
  assert.equal(r.winner,r.entries[0])
  assert.equal(r.over,true)
  assert.equal(r.events.length,6)
  assert.deepEqual(r.order.map(e=>e.place),[1,2,3,4,5,6])
})
test('side-by-side finish uses the order inside the tick, independent of array order',()=>{
  const r=grid()
  driveTo(r,1004,1003,1002,1001,999.7,999.98)
  driveTo(r,1004,1003,1002,1001,1000.11,1000.05)
  assert.equal(r.entries[4].status,'eliminated')
  assert.equal(r.entries[5].place,5)
  assert.ok(r.entries[4].bestLap>r.entries[5].bestLap)
})
test('a lapped car cannot hold up an elimination already banked by the leaders',()=>{
  const r=grid()
  driveTo(r,1100,1080,1070,1060,980,810)
  driveTo(r,2010,2008,2006,2004,1002,870)
  assert.equal(r.active,4)
  assert.equal(r.lap,3)
  assert.deepEqual(r.events.map(e=>e.entry.index),[5,4])
})
test('retirements count immediately and shorten the race, including a simultaneous pile-up',()=>{
  const r=grid()
  driveTo(r,1050,1040,1030,990,979,966)
  r.entries[1].retirement='Engine seized'
  r.entries[4].retirement='Wheel lost'
  r.decide(tick)
  assert.deepEqual(r.order.map(e=>e.index),[0,2,3,5,1,4])
  assert.equal(r.lastLap,3)
  assert.equal(r.entries[1].outLap,1)
  assert.equal(r.entries[4].reason,'Wheel lost')
  driveTo(r,1060,1050,1040,1002,990,969)
  assert.equal(r.active,3)
  assert.equal(r.lap,2)
  assert.equal(r.entries[5].place,4)
  r.entries[0].retirement=r.entries[2].retirement='Fire'
  r.decide(tick)
  assert.equal(r.winner,r.entries[3])
  assert.equal(r.winner.place,1)
})
test('if nobody survives, there is no spurious win',()=>{
  const r=grid()
  for(const e of r.entries)e.retirement='No drive'
  r.decide(tick)
  assert.equal(r.winner,null)
  assert.equal(r.over,true)
  assert.deepEqual(r.order.map(e=>e.status),Array(6).fill('retired'))
})
