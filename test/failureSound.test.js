import test from 'node:test'
import assert from 'node:assert/strict'
import {FailureSound,LoosePanels,failedWheel,knocking} from '../src/failureSound.js'
import {events} from '../src/eventCues.js'
import {Vehicle} from '../src/physics.js'
import {stages} from '../src/stages.js'
import {cars} from '../src/cars/index.js'

function bench(changes={}){
  const v=new Vehicle(stages[0],cars[0].dynamics),hits=[],voices=[]
  v.condition=structuredClone(v.condition)
  Object.assign(v.condition,changes)
  v.gas=1
  const s={renderTime:1,roadBus:'road',frameBus:'frame',space:{block:'block'},
    takes:{knock:events.knock.map((n,i)=>({buffer:{name:'knock',i}}))},sampler:{pick:name=>name},
    hit:(clip,gain,pitch,delay,pan,dest,variation,arch)=>hits.push({clip,dest,arch}),
    loop(buffer,to){const a={buffer,to,gain:{value:0},rate:{value:1}};voices.push(a);return a}}
  const sound=new FailureSound(s)
  const step=(rpm=3000)=>sound.update((p,x)=>{assert.ok(Number.isFinite(x));p.value=x},v,rpm,true)
  return {v,hits,voices,step,power:()=>voices.reduce((sum,a)=>sum+a.gain.value**2,0)}
}

test('a healthy engine never knocks and a dry one knocks once a turn, harder as it wears',()=>{
  const well=bench()
  well.step()
  assert.equal(well.voices.length,0)
  let last=0
  for(const bearings of [.2,.5,.9]){
    const worn=bench({bearings})
    worn.step()
    assert.ok(worn.power()>last);last=worn.power()
    assert.ok(worn.voices.every(a=>a.to==='block'))
  }
  const worn=bench({bearings:.8})
  // The loops hand over with crank speed and keep the same loudness.
  worn.step(1200);const idle=worn.power()
  for(const rpm of [900,1700,2400,3400,4800,6100]){
    worn.step(rpm)
    assert.ok(Math.abs(worn.power()/idle-1)<.001,rpm)
    for(const [i,a] of worn.voices.entries())if(a.gain.value)assert.ok(Math.abs(a.rate.value*[1200,2400,4800][i]-rpm)<1e-6)
  }
  worn.v.gas=0;worn.step(2400)
  assert.ok(worn.power()<idle)
})

test('an engine seizes once at the bulkhead, a shaft and an arm let go at their own wheel',()=>{
  const seized=bench({bearings:.99})
  seized.step()
  seized.v.condition.failure='Engine seized · oil starvation'
  seized.step();seized.step()
  assert.deepEqual(seized.hits,[{clip:'seize',dest:'frame',arch:undefined}])
  assert.equal(seized.power(),0)
  const arm=bench()
  arm.step();arm.v.condition.failure='Collapsed front right suspension';arm.step()
  assert.deepEqual(arm.hits,[{clip:'snap',dest:'road',arch:2}])
  const shaft=bench()
  shaft.v.condition.corners[0].joint=1
  shaft.step();shaft.v.condition.failure='Driveshaft broken';shaft.step()
  assert.equal(shaft.hits[0].arch,0)
  // A car that enters the view already broken stays quiet.
  const towed=bench({failure:'Engine seized · oil starvation',bearings:1})
  towed.step()
  assert.equal(towed.hits.length,0)
  assert.equal(knocking(towed.v.condition),0)
  assert.equal(failedWheel({failure:'Chassis buckled',corners:[]}),undefined)
})

test('the knocks, the seizure and the break come from recordings',()=>{
  assert.equal(events.knock.length,3)
  assert.ok(events.seize.length>=2&&events.snap.length>=2)
})

test('a bonnet with a torn latch slaps at the front, a hanging rear bumper at the back',()=>{
  const v=new Vehicle(stages[0],cars[0].dynamics),hits=[]
  v.condition=structuredClone(v.condition)
  const s={roadBus:'road',takes:{slap:[{}]},sampler:{pick:name=>name},
    hit:(clip,gain,pitch,delay,pan,dest,variation,arch)=>hits.push({clip,gain,arch})}
  const loose=new LoosePanels(),c=v.condition
  const swing=(angle,rate,speed,seconds=1/60)=>{
    for(const x of [speed,-speed*.4,-speed,-speed*.5,speed*.2]){
      v.elapsed+=seconds;c[angle]=.1;c[rate]=x;loose.update(s,v,false)
    }
    return hits.splice(0)
  }
  assert.equal(swing('lid','lidRate',0).length,0)
  assert.equal(swing('lid','lidRate',.03).length,0,'a tremble is silent')
  const soft=swing('lid','lidRate',.15),hard=swing('lid','lidRate',.6)
  assert.deepEqual(soft.map(h=>h.arch),[0,2])
  assert.ok(hard[0].gain>soft[0].gain*2)
  assert.deepEqual(swing('backHang','backRate',.3).map(h=>h.arch),[1,3])
  assert.equal(swing('lid','lidRate',.6,3).length,0,'a jump in a replay is silent')
  assert.ok(events.slap.length>=6)
})
