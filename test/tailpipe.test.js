import test from 'node:test'
import assert from 'node:assert/strict'
import {Object3D,PerspectiveCamera,Scene,Texture,Vector3} from 'three'
import {cars} from '../src/cars/index.js'
import {battleCars} from '../src/battle/cars.js'
import {stages} from '../src/stages.js'
import {localWeather} from '../src/climate.js'
import {Vehicle,neutralInput,stepSize} from '../src/physics.js'
import {powerEvents} from '../src/powerSound.js'
import {Tailpipe,cracks} from '../src/tailpipe.js'
import {Fumes} from '../src/fumes.js'
import {fitExhaust} from '../src/cars/exhaust.js'
import {exhaustLayout} from '../src/exhaustDamage.js'
import {placeCar} from '../src/photography.js'

const rate=32000
// Bangs at the given milliseconds, over the low rumble of a real take.
function recording(times,length=600){
  const pcm=new Float32Array(rate*length/1000)
  for(let i=0;i<pcm.length;i++){
    const t=i/rate*1000
    pcm[i]=.03*Math.sin(i*.012)
    for(const [at,level] of times)if(t>=at)pcm[i]+=level*Math.exp(-(t-at)/9)*Math.sin(i*1.31+at)
  }
  return {sampleRate:rate,getChannelData:()=>pcm}
}
const field={inlet:1,pipe:1,front:0,source:1,across:1,along:0}
function driver(car=cars[0]){
  const v=new Vehicle(stages[2],car.dynamics),pipe=new Tailpipe(),hits=[]
  const s={level:.7,settings:{},field,inlet:{},pipe:{},engineBus:{},space:{shift:{},pipe:{}},tail:pipe,
    sampler:{pick:key=>key},hit:(clip,level,pitch,delay,pan,dest)=>{hits.push({clip,level,delay,dest,at:v.wiper.clock+delay})}}
  const pedal=powerEvents(s)
  const step=(gas,dt=1/60)=>{
    v.gas=gas
    v.wiper.clock+=dt;v.elapsed+=dt
    pipe.step(v,car.sound)
    pedal.update(v,car.sound,2,field)
  }
  v.rpm=4400
  step(0)
  return {v,pipe,hits,s,step}
}

test('each crack in a recording is found at its own peak, and silence still counts once',()=>{
  const list=cracks(recording([[10,.9],[92,.6],[171,.8]]))
  assert.equal(list.length,3)
  for(const [i,at] of [10,92,171].entries())assert.ok(Math.abs(list[i][0]*1000-at)<6,'crack '+i)
  assert.ok(list[1][1]<list[0][1])
  assert.equal(cracks({sampleRate:rate,getChannelData:()=>new Float32Array(900)}).length,1)
  assert.deepEqual(cracks('a clip without samples'),[[0,1]])
})

test('every exhaust pop the mixer plays reaches the pipe at the same moment, and nothing else does',()=>{
  for(const i of [0,1,2,5,7]){
    const {pipe,hits,s,step}=driver(cars[i])
    const fired=[]
    const fire=pipe.fire.bind(pipe)
    pipe.fire=(kind,loud,clip,at,pace)=>{fired.push({kind,loud,at});fire(kind,loud,clip,at,pace)}
    for(let k=0;k<50;k++)step(1)
    for(let k=0;k<50;k++)step(0)
    const heard=hits.filter(h=>h.dest===s.pipe||h.dest===s.space.pipe)
    assert.ok(heard.length>1,cars[i].id)
    assert.deepEqual(fired.map(f=>f.kind),heard.map(h=>h.clip))
    fired.forEach((f,k)=>assert.ok(Math.abs(f.at-heard[k].at)<1e-9))
  }
})

test('muting the game keeps the flames and plays nothing',()=>{
  const {pipe,hits,s,step}=driver(cars[2])
  s.muted=true
  for(let k=0;k<50;k++)step(1)
  let lit=0
  for(let k=0;k<40;k++){step(0);lit=Math.max(lit,...pipe.pops.map(p=>p.age>=0&&p.age<p.life?p.flame:0),0)}
  assert.equal(hits.length,0)
  assert.ok(lit>.3)
})

test('a pop waits for its moment and for late headphones, then kicks the pipe',()=>{
  const {v,pipe,step}=driver()
  for(let k=0;k<90;k++)step(0)
  const calm=Math.abs(pipe.lift)
  pipe.lag=.18
  const at=v.wiper.clock+.03
  pipe.fire('report',1.3,recording([[20,.9]],200),at)
  let first,most=0
  for(let k=0;k<40;k++){
    step(0)
    if(first==null&&pipe.pops.some(p=>p.age>=0))first=v.wiper.clock
    most=Math.max(most,Math.abs(pipe.lift))
  }
  assert.ok(first>=at+.02+.18-.004&&first<at+.02+.18+.022)
  assert.ok(most>calm+.008)
  for(let k=0;k<90;k++)step(0)
  assert.equal(pipe.pops.length,0)
  assert.ok(Math.abs(pipe.lift)<.002)
})

test('the pipe shudders at tickover on every car, within reach of its hangers, and rests when the engine stops',()=>{
  for(const car of [...cars,...battleCars]){
    const v=new Vehicle(stages[2],car.dynamics),pipe=new Tailpipe(),form=exhaustLayout(v.spec)
    const lever=Math.hypot(form.tip[0]-form.hinge[0],form.tip[2]-form.hinge[2])
    let low=1,high=-1
    for(let i=0;i<120;i++){
      v.stage(0,1/60)
      const {lift}=pipe.step(v,car.sound)
      low=Math.min(low,lift*lever);high=Math.max(high,lift*lever)
    }
    assert.ok(high-low>.007&&high-low<.032,car.id+' '+(high-low))
    for(let i=0;i<360;i++){
      for(let k=0;k<2;k++)v.advance({...neutralInput(),gas:i%90<70?1:0,analog:true,turn:Math.max(-1,Math.min(1,-v.yaw*2-v.offset*.3))},{},stepSize)
      const {lift,swing}=pipe.step(v,car.sound)
      assert.ok(Math.abs(lift)<.09&&Math.abs(swing)<.08,car.id)
    }
    v.condition.failure='motor';v.rpm=0;v.gas=0
    for(let i=0;i<150;i++){v.wiper.clock+=1/60;pipe.step(v,car.sound)}
    assert.ok(Math.abs(pipe.pose.lift)<.003,car.id)
  }
})

test('watching the exhaust never changes the drive, and a paused or rewound clock is safe',()=>{
  const run=watch=>{
    const v=new Vehicle(stages[2],cars[2].dynamics),pipe=new Tailpipe()
    for(let i=0;i<600;i++){
      v.advance({...neutralInput(),gas:i%200<150?1:0,analog:true})
      if(watch&&i%2){pipe.step(v,cars[2].sound);pipe.fire('spark',1,null,v.wiper.clock)}
    }
    return [v.s,v.u,v.rpm,v.offset,v.condition.tail.angle]
  }
  assert.deepEqual(run(true),run(false))
  const {v,pipe,step}=driver()
  for(let k=0;k<20;k++)step(1)
  const before={...pipe.pose}
  pipe.step(v,cars[0].sound)
  assert.deepEqual(pipe.pose,before)
  pipe.fire('report',1.2,null,v.wiper.clock+.05)
  v.wiper.clock-=4
  pipe.step(v,cars[0].sound)
  assert.equal(pipe.pops.length,0)
  assert.deepEqual(pipe.pose,{lift:0,swing:0})
})

test('the limiter lights the pipe when the spark returns',()=>{
  const {v,pipe,step}=driver(cars[2])
  v.limiting=true
  for(let k=0;k<4;k++)step(1)
  assert.equal(pipe.pops.length,0)
  v.limiting=false
  step(1);step(1)
  assert.deepEqual(pipe.pops.map(p=>p.kind),['cut'])
})

test('flame, sparks and smoke leave from the drawn mouth, burn out and stay within one draw',()=>{
  const at=new Vector3(),camera=new PerspectiveCamera(45,1.6,.1,500)
  for(const car of cars){
    const v=new Vehicle(stages[2],car.dynamics),pipe=new Tailpipe(),root=new Object3D(),shell=new Object3D()
    root.add(shell)
    const move=fitExhaust(shell,car.livery)
    const scene=new Scene(),fumes=new Fumes(scene,new Texture(),localWeather(stages[2]))
    const frame=()=>{
      v.stage(0,1/60)
      placeCar(root,v)
      move({condition:v.condition,pipe:pipe.step(v,car.sound)})
      root.updateMatrixWorld(true)
      camera.position.copy(root.position).add(at.set(0,2,7))
      fumes.update([{root,outlet:move.outlet,pipe,vehicle:v}],camera,1/60,1280,720,null,'high')
    }
    for(let i=0;i<20;i++)frame()
    pipe.fire('report',1.5,null,v.wiper.clock)
    frame();frame()
    const kinds=[...fumes.look.array].filter((_,i)=>i%4===0).slice(0,fumes.count)
    for(const kind of [0,1,2,3,4])assert.ok(kinds.includes(kind),car.id+' '+kind)
    const mouth=new Vector3().setFromMatrixPosition(move.outlet.mouth.matrixWorld)
    const form=exhaustLayout(v.spec)
    assert.ok(mouth.distanceTo(root.localToWorld(at.set(...form.tip)))<.05,car.id)
    kinds.forEach((kind,i)=>{
      if(kind!==1)return
      at.fromBufferAttribute(fumes.place,i)
      assert.ok(at.distanceTo(mouth)<.62,car.id)
    })
    assert.ok(fumes.place.array.subarray(0,4*fumes.count).every(Number.isFinite))
    for(let i=0;i<30;i++)frame()
    assert.ok(![...fumes.look.array].filter((_,i)=>i%4===0).slice(0,fumes.count).includes(1),car.id)
    fumes.clear()
    assert.equal(fumes.mesh.visible,false)
    fumes.dispose()
    assert.equal(scene.children.length,0)
  }
})
