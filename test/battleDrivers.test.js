import test from 'node:test'
import assert from 'node:assert/strict'
import {Vehicle,neutralInput,stepSize as dt} from '../src/physics.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {circuitDelta,shareBattleWorld,resolveContacts,recoverOnTrack} from '../src/battle/contact.js'
import {driveBot} from '../src/battle/drivers.js'
import {loadRail,clearance} from '../src/railDamage.js'
import {breakLoose} from '../src/scenery.js'
import {audience,personalSpace,scatter} from '../src/scatter.js'
import {leaveRoad} from '../src/excursion.js'

const [works,quarry]=battleTracks
function seat(index,s,offset,u,car=battleCars[index],track=works){
  const vehicle=new Vehicle(track,car.dynamics)
  vehicle.recover(s,offset)
  vehicle.u=u
  return {index,vehicle,car,distance:s,status:'racing'}
}
const close=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`)

test('the Rally 4×4 outlaunches the Break by less than two car lengths at low and high start revs',()=>{
  const rally=battleCars.find(c=>c.baseId==='1304-r')
  const estate=battleCars.find(c=>c.baseId==='1300-break')
  for(const track of battleTracks)for(const gas of [.25,.65,1]){
    const launch=car=>{
      const {vehicle:v}=seat(0,-19,-2.4,0,car,track)
      const input={...neutralInput(),gas:1}
      for(let i=0;i<180;i++)v.stage(gas,1/60)
      for(let i=0;i<5/dt;i++)v.advance(input)
      return circuitDelta(track,track.length-19,v.s)
    }
    const gain=launch(rally)-launch(estate)
    const allowance=2*(rally.dynamics.halfLength+estate.dynamics.halfLength)
    assert.ok(gain>0&&gain<allowance,`${track.name}: ${gain} m after 5 s at ${gas} launch throttle`)
  }
})

test('crossing the stripe forwards and backwards keeps the vehicle live, including off-road',()=>{
  for(const track of battleTracks)for(const off of [0,track.width*.5+.6]){
    const {vehicle:v}=seat(0,-.02,off,16,battleCars[0],track)
    const previous=v.s
    v.advance(neutralInput())
    assert.ok(v.s>=0&&v.s<.2)
    assert.ok(circuitDelta(track,previous,v.s)>0)
    assert.equal(v.finished,false)
    assert.equal(!!v.field,!!off)
    assert.ok(v.tyres.every(t=>t.station>=0&&t.station<track.length))
    v.recover(.01,off)
    v.u=-7
    v.advance(neutralInput())
    assert.ok(v.s>track.length-.1&&v.s<track.length)
    assert.ok(circuitDelta(track,.01,v.s)<0)
    assert.equal(v.finished,false)
    assert.deepEqual(v.splits,[])
  }
})

test('cross-stripe ramming transfers momentum into the lighter rival and damages both ends once',()=>{
  const a=seat(0,-2.36,0,24,battleCars[7]),b=seat(1,1.98,0,6,battleCars[5])
  const v=a.vehicle,w=b.vehicle
  // Include all the ejected metal. The grid straight is aligned with -Z.
  const momentum=()=>{
    let forward=0,right=0
    for(const car of [v,w]){
      forward+=car.u*car.spec.mass
      right+=car.v*car.spec.mass
      for(const b of car.condition.panels??[]){
        forward-=b.mass*b.velocity.z
        right+=b.mass*b.velocity.x
      }
    }
    return {forward,right}
  }
  const before=momentum()
  const strikes=[]
  resolveContacts([a,b],dt,(left,right,closing)=>strikes.push([left.index,right.index,closing]))
  const after=momentum()
  close(after.forward,before.forward)
  close(after.right,before.right)
  assert.ok(v.spec.mass<a.car.dynamics.mass&&w.spec.mass<b.car.dynamics.mass)
  assert.ok(w.u-6>24-v.u&&v.u<w.u)
  close(v.rate,0)
  close(w.rate,0)
  assert.equal(v.impactCount,1)
  assert.equal(w.impactCount,1)
  assert.ok(v.condition.events.at(-1).z< -2&&w.condition.events.at(-1).z>1.8)
  assert.ok(v.condition.missing&&w.condition.missing)
  assert.deepEqual(strikes,[[0,1,18]])
  resolveContacts([a,b],dt)
  assert.equal(v.condition.serial,1)
  assert.ok(circuitDelta(works,v.s,w.s)>=v.spec.halfLength+w.spec.halfLength)
})

test('a rear-quarter shove rotates a rival, sends it onto the verge and leaves a retired car alone',()=>{
  const a=seat(0,10,3.8,13),b=seat(1,12.5,5.4,13),retired=seat(2,12.5,5.4,0)
  retired.status='retired'
  a.vehicle.v=9
  resolveContacts([a,b,retired],dt)
  const v=b.vehicle
  assert.ok(v.v>1&&v.rate<-.3)
  assert.equal(retired.vehicle.impactCount,0)
  assert.equal(retired.vehicle.u,0)
  for(let i=0;i<24;i++)v.advance(neutralInput())
  assert.ok(v.field&&v.offset>works.width*.5)
})

test('a tumbling shell passes overhead, then transfers force at ground level',()=>{
  const a=seat(0,8,0,0),b=seat(1,8,1.3,0)
  leaveRoad(b.vehicle,1)
  const f=b.vehicle.excursion
  f.rotation.setFromAxisAngle({x:0,y:0,z:1},Math.PI*.5)
  f.location.set(1.3,3,-8)
  f.velocity.set(-6,-1,0)
  resolveContacts([a,b],dt)
  close(f.velocity.x,-6)
  close(a.vehicle.v,0)
  f.location.y=.78
  resolveContacts([a,b],dt)
  assert.ok(a.vehicle.v< -1&&f.velocity.x> -5)
  assert.ok(f.momentum.length()>0)
})

test('a recovery stays behind the timing line, preserves damage and waits for a safe lane',()=>{
  const a=seat(0,-2,7,0),b=seat(1,-13,4,19),c=seat(2,-2,-4,0),d=seat(3,0,0,1)
  const entries=[a,b,c,d]
  const v=a.vehicle
  v.condition.radiator=.4
  assert.equal(recoverOnTrack(a,entries),false)
  assert.equal(v.offset,7)
  c.status='eliminated'
  assert.equal(recoverOnTrack(a,entries),true)
  close(v.s,works.length-2)
  assert.ok(v.offset< -3)
  close(v.condition.radiator,.4)
  close(a.recoveryUntil,v.elapsed+2)
  assert.equal(recoverOnTrack(a,entries),false)
  b.vehicle.recover(-6,v.offset)
  b.vehicle.u=16
  resolveContacts(entries,dt)
  assert.ok(v.u>0&&a.recoveryUntil<=v.elapsed)
})

test('a following driver can clear a stopped pickup lengthwise or sideways across the lap line',()=>{
  const stopped={...neutralInput(),hand:true}
  for(const track of battleTracks)for(const yaw of [0,Math.PI*.5]){
    const pickup=seat(0,0,0,0,battleCars[7],track)
    pickup.vehicle.yaw=yaw
    const driver=seat(1,-65,0,0,battleCars[0],track)
    const entries=[pickup,driver],v=driver.vehicle
    let hits=0,verge=0
    for(let i=0;i<1200&&driver.distance<6;i++){
      const s=v.s
      v.advance(driveBot(driver,entries,dt))
      pickup.vehicle.advance(stopped)
      resolveContacts(entries,dt,()=>hits++)
      driver.distance+=circuitDelta(track,s,v.s)
      verge=Math.max(verge,Math.abs(v.offset)+v.spec.halfWidth)
    }
    assert.ok(driver.distance>=6&&v.speed>20)
    assert.ok(verge<track.width*.5)
    assert.equal(hits,0)
    assert.ok(!driver.recoveryUntil)
  }
})

test('the 1100 holds a line and can reset in a squeeze between two battling pickups',()=>{
  for(const track of battleTracks)for(const recover of [false,true]){
    const entries=[5,7,6].map((model,index)=>{
      const car=battleCars[model],side=index?(index===1?-1:1):0
      const offset=side*(car.dynamics.halfWidth+battleCars[5].dynamics.halfWidth+.06)
      const e=seat(index,-37+side*.7,offset,14+side*.4,car,track)
      e.difficulty=2
      e.laps=2
      Object.assign(e.vehicle,{gear:2,elapsed:18,v:-side*3.3})
      return e
    })
    const player=entries[0],v=player.vehicle,hits=new Set()
    let restored=false
    for(let i=0;i<120*3.5;i++){
      if(recover&&i>=6&&!restored){
        const s=v.s
        restored=recoverOnTrack(player,entries)
        assert.equal(v.s,s)
        assert.ok(i<120,'clear a lane within one second')
      }
      if(player.recoveryUntil>v.elapsed){
        v.stage(0,dt)
        v.elapsed+=dt
      }else v.advance({...neutralInput(),gas:.36})
      for(const e of entries.slice(1))e.vehicle.advance(driveBot(e,entries,dt))
      resolveContacts(entries,dt,(a,b)=>{if(a===player)hits.add(b.index)})
      assert.ok(Math.abs(v.offset)<(recover?track.width*.5:2))
    }
    assert.equal(hits.size,2)
    assert.equal(restored,recover)
    assert.ok(!v.condition.failure&&v.u>0)
  }
})

test('the field sees the same broken rail and prop, and debris advances once per tick',()=>{
  const a=seat(0,0,0,0),b=seat(1,12,0,0)
  const v=a.vehicle,w=b.vehicle
  const entries=[a,b]
  v.course=w.course={ground:()=>0}
  shareBattleWorld(entries)
  const section=w.rails[0],s=(section[0]+section[1])/2
  loadRail(w,section,s,80000,0)
  assert.equal(clearance(v,section,s),Infinity)
  const post={x:11,z:1,y:0,a:.1,b:.1,h:1,co:1,si:0,heading:0,id:17}
  breakLoose(w,post,1,0,0,0,4,.1,550)
  assert.ok(v.cleared.has(17))
  assert.equal(v.wreckage,w.wreckage)
  v.advance(neutralInput())
  w.advance(neutralInput())
  resolveContacts(entries,dt)
  close(v.debris.get(17).age,dt)
})

test('drafting only reduces air drag for a car tucked into a moving wake',()=>{
  const a=seat(0,7,0,23),b=seat(1,15,0,23),c=seat(2,7,-3.9,23)
  for(let i=0;i<80;i++)resolveContacts([a,b,c],dt)
  assert.ok(a.vehicle.draft>.15&&a.vehicle.draft<.45)
  assert.equal(b.vehicle.draft,0)
  assert.equal(c.vehicle.draft,0)
  assert.equal(a.vehicle.u,23)
  b.status='eliminated'
  for(let i=0;i<90;i++)resolveContacts([a,b,c],dt)
  assert.ok(a.vehicle.draft<.001)
})

test('a spectator caught between two spinning cars clears both safety perimeters',()=>{
  const home={n:0,x:0,y:0,z:0,links:[]}
  const crowd={groups:[{...home,nodes:[home],ids:[0],ox:0,oz:1}],
    people:[{id:0,group:0,home:0,step:.5,yaw:0,late:0,pace:5}]}
  const course={crowd,ground:()=>0}
  const vehicles=[-2.6,2.6].map(x=>({course,audience:audience(crowd),
    excursion:{location:{x,y:0,z:0},velocity:{x:0,z:0}}}))
  scatter(vehicles[0],dt,vehicles)
  const spectator=vehicles[0].audience[0]
  for(const v of vehicles){
    assert.ok(Math.hypot(spectator.x-v.excursion.location.x,spectator.z)>=personalSpace)
  }
})

test('six drivers race both circuits through the tyre solver and trade places without teleporting',()=>{
  for(const track of [works,quarry]){
    const entries=[4,0,1,2,3,5].map((grid,index)=>
      seat(index,-5-7*Math.floor(grid/2),grid%2?2.4:-2.4,0,battleCars[(index+(track===quarry?3:0))%8],track))
    shareBattleWorld(entries)
    let passes=0,braked=false,turned=false
    const order=()=>entries.slice().sort((a,b)=>a.distance-b.distance).map(e=>e.index).join('')
    let previous=order()
    for(let i=0;i<120*105&&entries.some(e=>e.distance<track.length);i++){
      for(const e of entries){
        const v=e.vehicle
        e.from=v.s
        const input=driveBot(e,entries,dt)
        if(input.brake>.28)braked=true
        if(Math.abs(input.turn)>.31)turned=true
        if(e.recoveryUntil>v.elapsed){
          v.stage(0,dt)
          v.elapsed+=dt
        }else v.advance(input)
      }
      resolveContacts(entries,dt)
      for(const e of entries){
        const delta=circuitDelta(track,e.from,e.vehicle.s)
        assert.ok(Math.abs(delta)<.7)
        e.distance+=delta
      }
      if(i%60===0){
        const next=order()
        if(next!==previous&&i>180)passes++
        previous=next
      }
    }
    assert.ok(entries.every(e=>e.distance>=track.length),track.name+' full lap')
    assert.ok(braked&&turned&&passes>1)
  }
})

test('only a grounded car throws grit and water onto the following screen, from the correct side',()=>{
  const a=seat(0,7,0,23),b=seat(1,14,-.38,23)
  const v=a.vehicle,lead=b.vehicle
  const run=n=>{
    for(let i=0;i<n;i++){
      v.elapsed+=dt
      lead.elapsed+=dt
      resolveContacts([a,b],dt)
    }
  }
  lead.gravel=1
  for(const t of lead.tyres)t.normal=0
  run(120)
  assert.ok(v.draft>.09)
  assert.equal(v.wiper.edge,0)
  assert.equal(v.roadContacts.count,0)
  const {nose}=v.film.deposits
  assert.deepEqual(nose,[0,0,0,0])
  for(const t of lead.tyres)Object.assign(t,{wet:0,normal:1})
  run(130)
  assert.ok(v.wiper.edge>.02)
  const grit=v.roadContacts.events
  assert.ok(grit.length>=2)
  assert.ok(grit.every(e=>e.kind==='grit'&&e.side<0&&e.front))
  assert.ok(nose[0]>nose[2]&&nose[2]>0)
  assert.equal(nose[1],0)
  assert.equal(lead.roadContacts.count,0)
  const dusty=nose[0],screen=v.wiper.edge
  lead.gravel=0;lead.puddle=1
  for(const t of lead.tyres)t.wet=.92
  run(150)
  assert.equal(v.roadContacts.events.at(-1).kind,'mist')
  assert.ok(v.wiper.edge<screen&&v.wiper.edge>0)
  assert.ok(nose[0]<dusty)
  assert.ok(nose[1]>nose[3]&&nose[3]>0)
  assert.deepEqual(lead.film.deposits.nose,[0,0,0,0])
  for(const [i,e] of v.roadContacts.events.entries()){
    if(i>0)assert.ok(e.at-v.roadContacts.events[i-1].at>=.28)
  }
  const count=v.roadContacts.count
  b.status='eliminated'
  run(90)
  assert.equal(v.roadContacts.count,count)
  assert.equal(v.roadContacts.screenLoad,0)
})
