import test from 'node:test'
import assert from 'node:assert/strict'
import {Vehicle,neutralInput,stepSize} from '../src/physics.js'
import {moveAcross} from '../src/offroad.js'
import {solveRide} from '../src/runningGear.js'
import {stubRadius} from '../src/hubs.js'
import {stagePoint} from '../src/stages.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {resolveContacts} from '../src/battle/contact.js'
import {exitTime} from '../src/parts.js'

const car=(track,i=0)=>new Vehicle(track,battleCars[i].dynamics)

test('a fading shell still takes a push without scoring or towing, then leaves the road',()=>{
  for(const status of ['eliminated','retired']){
    const entries=[0,1].map(index=>({index,status:index?status:'racing',outAt:index?1:null,
      recoveryUntil:0,vehicle:car(battleTracks[1])}))
    const [a,b]=entries.map(e=>e.vehicle)
    const hit=()=>assert.fail('an eliminated driver cannot earn a contact')
    a.recover(10);b.recover(17)
    a.elapsed=b.elapsed=1.12;a.u=23;b.u=16
    resolveContacts(entries,stepSize,hit)
    assert.equal(a.draft,0)
    b.recover(13);b.elapsed=a.elapsed=1+exitTime-stepSize
    resolveContacts(entries,stepSize,hit)
    assert.ok(b.u>0)
    a.recover(10);b.recover(13);a.u=23
    a.elapsed=b.elapsed=1+exitTime+stepSize
    resolveContacts(entries,stepSize,hit)
    assert.equal(b.u,0)
    assert.equal(a.u,23)
  }
})

test('circuit samples remain independent when projecting the verge across a lap',()=>{
  for(const track of battleTracks){
    const s=track.length-.125
    const first=track.sample(s),saved={...first}
    const verge=stagePoint(track,s,2,.1)
    assert.notEqual(verge.x,saved.x)
    assert.deepEqual(first,saved)
    const previous=track.sample(s-track.length)
    for(const k of ['x','y','z','slope','bank','curvature'])assert.equal(previous[k],saved[k])
    assert.equal(Math.abs(first.heading-previous.heading),Math.PI*2)
    assert.deepEqual(track.sample(s),saved)
  }
})

test('fresh wheel probes agree with an older checkpoint before, on and after the verge',()=>{
  for(const track of battleTracks){
    const v=car(track),old=car(track)
    for(const w of [v,old]){w.recover(4);w.u=5}
    for(const t of old.tyres){delete t.soil;delete t.soilHeight}
    for(const x of [0,track.width*.5+.45,0]){
      for(const w of [v,old]){
        moveAcross(w,x-w.offset)
        for(let i=0;i<4;i++)w.advance(neutralInput())
      }
      assert.equal(!!v.field,!!x)
      assert.equal(v.tyres.some(t=>t.soil>0),!!x)
      assert.ok(v.tyres.every(t=>Number.isFinite(t.soilHeight)))
      assert.deepEqual(v.wheelDrop,old.wheelDrop)
      assert.deepEqual(v.ride,old.ride)
      for(const k of ['s','offset','u','v','rate','yaw'])assert.equal(v[k],old[k])
    }
    v.recover(0)
    assert.ok(v.tyres.every(t=>t.soil===0&&t.soilHeight===0))
  }
})

test('a changing puncture, bent rim and bare hub alter support on the very next tick',()=>{
  const track=battleTracks[0],v=car(track),reference=car(track),p=track.sample(0)
  const t=v.tyres[0],r=reference.tyres[0]
  // An equal drop in road height under a healthy wheel should produce
  // the same vertical forces as losing radius under a damaged corner.
  for(const spin of [0,.9,2.1,3.8,5.1]){
    t.spin=spin
    t.flat=spin?1:0
    t.rim=spin>.9?.4:0
    t.armLoss=spin>2?.6:0
    t.bare=spin>5
    const loss=t.bare?v.spec.wheelRadius-stubRadius:
      t.flat*(.047+.004*Math.cos(2*spin))+t.rim*.012*(1-Math.cos(spin))+.038*t.armLoss**3
    r.lastRoad=r.road=t.road-loss
    solveRide(v,p,stepSize)
    solveRide(reference,p,stepSize)
    assert.deepEqual(v.wheelDrop,reference.wheelDrop)
    assert.equal(t.vertical,r.vertical)
  }
})

test('a shrinking pack cannot draft or collide with the old occupant of a reused seat',()=>{
  const entries=[0,5,7].map((i,index)=>{
    const vehicle=car(battleTracks[0],i)
    vehicle.recover(8*index)
    vehicle.u=18
    return {vehicle,index,status:'racing'}
  })
  const [a,b,c]=entries
  resolveContacts(entries,stepSize)
  assert.ok(a.vehicle.draft>0)
  b.status='eliminated'
  b.vehicle.recover(1)
  c.vehicle.recover(3.9)
  const hits=[]
  resolveContacts(entries,stepSize,(u,v)=>hits.push([u.index,v.index]))
  assert.deepEqual(hits,[[0,2]])
  assert.equal(b.vehicle.impactCount,0)
  assert.ok(c.vehicle.u>0)
  c.status='retired'
  a.vehicle.recover(0)
  a.vehicle.u=18
  c.vehicle.recover(7)
  c.vehicle.u=17
  resolveContacts(entries,stepSize)
  assert.equal(a.vehicle.draft,0)
})
