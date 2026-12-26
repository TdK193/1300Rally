import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V,Quaternion} from 'three'
import {strikePanel,strikeShell} from '../src/panelContact.js'
import {looseBox,copyBox} from '../src/debris.js'
import {loadRail} from '../src/railDamage.js'
import {Course} from '../src/scenery.js'
import {Vehicle,stepSize as dt} from '../src/physics.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {movePanels} from '../src/droppedPanel.js'

const ground=()=>0
const track={id:'balea',width:10,length:500,surface:'asphalt',
  sample:s=>({s,x:0,y:0,z:-s,slope:0,bank:0,heading:0})}
const body=(x,y,z,a,h,b,v)=>Object.assign(looseBox(a,h,b,new V(x,y,z),new Quaternion(),v,new V()),{mass:12})
const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} differs from ${b}`)

test('a fast upright panel cannot cross thin steel in one tick, including on an oblique heading',()=>{
  for(const heading of [0,.43,1.37,-2.62]){
    const course=new Course(ground)
    course.box({x:0,y:0,z:0},4,.052,1,heading,'steel')
    const up=new V(0,1,0),n=new V(0,0,1).applyAxisAngle(up,-heading)
    const b=body(0,.52,0,.62,.18,.022,n.clone().multiplyScalar(-48))
    b.q.setFromAxisAngle(up,-heading)
    b.x.addScaledVector(n,-.21)
    strikePanel(b,{course},null,1,dt)
    close(n.dot(b.x),.0484)
    close(b.velocity.dot(n),48*.24)
    assert.ok(b.momentum.length()<1e-8)
  }
})

test('a level edge passes above a post, misses the round corner and twists on a real glancing blow',()=>{
  const course=new Course(ground)
  course.post({x:0,y:0,z:0},.2,.9,'wood')
  const near=body(.67,.45,.22,.52,.06,.07,new V(-.1,0,-.1))
  const under=body(0,.961,0,.52,.06,.07,new V(0,0,-15))
  const far=body(.59,.45,.20,.52,.06,.07,new V(0,0,-15))
  for(const b of [under,near]){
    const start=copyBox(b)
    strikePanel(b,{course},null,1,dt)
    assert.deepEqual(b,start)
  }
  strikePanel(far,{course},null,1,dt)
  assert.ok(far.velocity.z> -14)
  assert.ok(Math.abs(far.momentum.y)>.22)
})

test('reconstruction tests the fence at impact time, including another car knocking it down later',()=>{
  const course=new Course(ground)
  const o=course.box({x:0,y:0,z:0},4,.1,1,0,'steel')
  const v={course,cleared:new Set([o.id]),wreckage:[{id:o.id,at:1.55}]}
  const b=body(0,.45,.11,.62,.08,.11,new V(0,0,-25)),later=copyBox(b)
  strikePanel(b,v,null,1.5,dt)
  strikePanel(later,v,null,1.6,dt)
  assert.ok(b.velocity.z>0)
  assert.equal(later.velocity.z,-25)
})

test('metal slides up a sloped deck and does not hit its empty underside',()=>{
  const course=new Course(ground)
  const bridge=course.box({x:0,y:1,z:0},5,8,.24,0,'steel')
  bridge.deckSlope=.21
  const b=body(.21,.89,2,.56,.05,.22,new V(0,-17,0))
  const under=body(.21,.37,2,.56,.05,.22,new V(0,0,-12))
  strikePanel(b,{course},null,1,dt)
  strikePanel(under,{course},null,1,dt)
  assert.ok(b.x.y>.89&&b.velocity.y> -17&&b.velocity.z>0)
  assert.equal(under.velocity.z,-12)
})

function rail(side,energy,height,time){
  const n=31.5,v={track,rails:[[3,96,side]],barriers:[],elapsed:.26}
  if(energy)loadRail(v,v.rails[0],n,energy,0)
  const road={station:n,sample:track.sample(n)}
  const b=body(5.58*side,height,-n,.04,.055,.62,new V(54*side,0,0))
  for(let i=0;i<6;i++){
    b.x.addScaledVector(b.velocity,dt)
    strikePanel(b,v,road,time+i*dt,dt)
  }
  return b.velocity.x*side
}

test('a bumper rebounds from both guardrails until the actual splice tears and folds away',()=>{
  for(const side of [-1,1]){
    assert.ok(rail(side,0,.66,1)<0)
    assert.ok(rail(side,48000,.66,.08)<0)
    close(rail(side,48000,.66,1.76),54)
    close(rail(side,0,1.4,1),54)
    close(rail(side,0,.107,1),54)
  }
})

function movingCar(){
  const v=new Vehicle(battleTracks[0],battleCars[0].dynamics)
  v.track=track
  v.s=v.offset=v.yaw=v.heave=v.roll=v.pitch=0
  v.u=22
  return v
}

test('a driver can hit a stationary panel off centre, transferring equal and opposite momentum',()=>{
  for(const side of [-1,1]){
    const v=movingCar()
    const b=body(.41*side,.23,-2.198,.22,.18,.137,new V())
    assert.ok(strikeShell(b,v,false,dt))
    close((22-v.u)*v.spec.mass,-b.velocity.z*b.mass)
    assert.ok(b.velocity.z< -17)
    assert.ok(v.u<22&&v.u>21)
    assert.ok(v.rate*side>0&&v.impact>0)
  }
})

test('only active, solid drivers wake resting panels, even after the donor is eliminated',()=>{
  for(const [status,recoveryUntil] of [['racing',0],['eliminated',0],['racing',1]]){
    const v=movingCar()
    const b=Object.assign(body(.5,.23,-2.198,.22,.18,.137,new V()),{at:0,rest:18,age:1,s:2})
    const donor={track,elapsed:1+dt,condition:{panels:[b]}}
    movePanels(donor,dt,[{vehicle:v,status,recoveryUntil}])
    const solid=status==='racing'&&!recoveryUntil
    assert.equal(b.rest,solid?0:18)
    assert.equal(b.velocity.z< -17,solid)
    assert.equal(v.u===22,!solid)
  }
})
