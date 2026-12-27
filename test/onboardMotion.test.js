import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Quaternion,Vector3} from 'three'
import {Vehicle,neutralInput} from '../src/physics.js'
import {cars} from '../src/cars/index.js'
import {strike} from '../src/damage.js'
import {onboardMotion,moveEye} from '../src/onboardMotion.js'
import {responses,impactForce,impactTwist,knockForce,scrapeForce,scrapeChatter} from '../src/cabinMotion.js'
import {RallyTape,TapeReader} from '../src/replay.js'

const spec=cars[0].dynamics
const straight={width:7,sample:()=>({bank:0,slope:0,curvature:0}),surface:'asphalt',
  length:200,potholes:[],splits:[]}
const vehicle=()=>new Vehicle(straight,spec)
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`)
const still=pose=>Object.values(pose).forEach(n=>near(n,0))

test('shared cabin responses retain the original pulse, first maximum, rebound and cutoff',()=>{
  for(const [name,omega,decay,end] of [
    ['belt',24,8.5,.65],['shock',71,16,.65],['kick',43,13,.4],
    ['rattle',92,23,.4],['landing',34,11,.48]
  ]){
    const response=responses[name]
    const {sample,peak,rebound}=response
    assert.equal(response.end,end)
    assert.equal(sample(-.001),0)
    assert.equal(sample(end+.001),0)
    for(const age of [0,.001,peak,.056,rebound,end]){
      near(sample(age),Math.sin(age*omega)*Math.exp(-age*decay),1e-12)
    }
    assert.ok(peak>0&&peak<Math.PI/(2*omega))
    near(rebound-peak,Math.PI/omega)
    for(const offset of [-.00001,.00001]){
      assert.ok(sample(peak)>sample(peak+offset))
      assert.ok(sample(rebound)<sample(rebound+offset))
    }
  }
})

test('body load, off-centre twist and axle knock strength use the camera scale',()=>{
  near(impactForce({delta:3,stress:.4}),.438)
  assert.equal(impactForce({delta:12,stress:1}),1)
  near(impactTwist({x:.5,z:-1,nx:.6,nz:.8}),-.696)
  for(const nx of [-1,1])assert.equal(impactTwist({x:0,z:2.1,nx,nz:0}),nx)
  near(knockForce({level:.8}),.8)
  near(knockForce({level:.8,joint:true}),.392)
})

test('water and landing share the same contact clock on different axes',()=>{
  const {peak,rebound,end,sample}=responses.landing
  for(const kind of ['water','landing']){
    const v=vehicle()
    v.roadContacts.add(1,kind,-1,true,.54)
    for(const age of [-.02,peak,rebound,end+.01]){
      v.elapsed=1+age
      const {z,y}=onboardMotion(v)
      near(z,kind==='water'?-.007*.54*sample(age):0)
      near(y,kind==='landing'?-.047*.54*sample(age):0)
    }
  }
})

test('scrape chatter follows the odometer while camera direction follows the struck side',()=>{
  const v=vehicle()
  v.odometer=.37
  v.scrape=.25
  v.condition.grinding=.6
  assert.equal(scrapeChatter(v),0)
  v.u=3.4/3.6
  near(scrapeForce(v),.3)
  const chatter=.3*(Math.sin(.37*3.1)+.52*Math.sin(.37*4.9))
  for(const side of [-1,1]){
    v.hitSide=side
    near(scrapeChatter(v),chatter)
    const pose=onboardMotion(v)
    near(pose.x,.004*side*chatter)
    near(pose.pitch,.005*chatter)
    near(pose.roll,.006*side*chatter)
  }
  v.odometer=1.5
  assert.ok(scrapeChatter(v)<0)
})

test('a pothole moves the eye at each axle knock and replay can seek back to both pulses',()=>{
  const v=new Vehicle({...straight,potholes:[{s:10,d:spec.track/2,a:.32,b:.43,depth:.083}]},spec)
  const tape=new RallyTape()
  v.u=14
  v.gear=2
  for(const t of v.tyres)t.speed=v.u
  const frames=[]
  let next=-1
  for(let i=0;i<320;i++){
    const before=v.bumpCount
    tape.advance(v,neutralInput(),{transmission:'manual'})
    if(v.bumpCount!==before)next=i+3
    if(i===next)frames.push([tape.tick,onboardMotion(v)])
  }
  assert.equal(frames.length,2)
  assert.ok(frames[0][1].pitch>.01&&frames[1][1].pitch<-.01)
  for(const [,pose] of frames)assert.ok(pose.y>.011&&pose.roll>.01)
  const reader=new TapeReader(tape)
  for(const [tick,pose] of frames.reverse())assert.deepEqual(onboardMotion(reader.atTick(tick)),pose)
  still(onboardMotion(reader.atTick(0)))
})

test('the impact normal and speed change direct the rebound even after a dead stop',()=>{
  const side=(sign,delta=9)=>{
    const v=vehicle()
    strike(v,{x:sign*.78,z:-1.35,nx:-sign,delta,closing:10})
    v.elapsed=.045
    return v
  }
  const car=side(1),right=onboardMotion(car),left=onboardMotion(side(-1))
  assert.ok(right.x>.025&&right.roll<-.02)
  assert.ok(onboardMotion(side(1,2)).x<right.x*.4)
  for(const key of ['roll','x','yaw'])near(right[key],-left[key])
  car.elapsed=.181
  assert.ok(onboardMotion(car).x<0)
  car.elapsed=.72
  still(onboardMotion(car))
  const front=vehicle()
  strike(front,{x:0,z:-2.1,nz:1,delta:14,closing:15})
  front.elapsed=.041
  const hit=onboardMotion(front)
  assert.ok(hit.z<-.04&&hit.pitch<-.03)
  near(hit.x,0)
  front.recover(30)
  assert.ok(front.condition.events.length)
  still(onboardMotion(front))
})

test('a joint cancels side-to-side shake, a landing compresses and releases the mount',()=>{
  const v=vehicle()
  v.elapsed=.025
  v.knocks=[-1,1].map(side=>({time:0,front:true,side,joint:true,level:.4}))
  const joint=onboardMotion(v)
  near(joint.roll,0)
  near(joint.x,0)
  assert.ok(joint.y>.005&&joint.y<.011)
  v.knocks=[]
  v.roadContacts.add(0,'landing',0,true,.95)
  const landing=onboardMotion(v)
  assert.ok(landing.y<-.019&&landing.pitch<-.016)
  v.elapsed=.15
  assert.ok(onboardMotion(v).y>0)
  v.elapsed=.55
  still(onboardMotion(v))
})

test('both passes receive a matching local jolt at any heading, with zero and shoulder settings respected',()=>{
  const v=vehicle()
  v.knocks=[{time:0,side:1,front:true,level:1}]
  v.elapsed=.03
  const response=onboardMotion(v)
  function offset(heading,shake,shoulder=false){
    const c=new PerspectiveCamera()
    c.rotation.set(-.07,heading,.042,'YXZ')
    const inv=c.quaternion.clone().invert()
    moveEye(c,response,shake,shoulder)
    return {travel:c.position.applyQuaternion(inv),angle:inv.multiply(c.quaternion)}
  }
  const full=offset(0,1),road=offset(2,1),zero=offset(1,0),defaultEye=offset(0,.5)
  near(full.travel.distanceTo(road.travel),0)
  near(full.angle.angleTo(road.angle),0,1e-6)
  near(zero.travel.distanceTo(new Vector3()),0)
  near(zero.angle.angleTo(new Quaternion()),0,1e-6)
  near(defaultEye.travel.length(),.5*full.travel.length())
  const cage=offset(0,1,true)
  assert.ok(cage.travel.length()>0&&cage.travel.length()<full.travel.length())
})
