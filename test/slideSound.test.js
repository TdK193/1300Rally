import test from 'node:test'
import assert from 'node:assert/strict'
import {slidingPatch,slidingSound} from '../src/slideSound.js'
import {traction} from '../src/tractionCues.js'
import {events as bank3} from '../src/eventCues.js'
import {neutralInput,Vehicle} from '../src/physics.js'
import {stages} from '../src/stages.js'
import {cars} from '../src/cars/index.js'

const tyre=(values={})=>({vx:19,vy:0,speed:19,slipWork:0,normal:1,wet:0,loose:0,shoulder:0,...values})
const sliding={vy:7,slipWork:11000}
const gains=p=>p.rub+p.howl+p.stones+p.mud+p.wet+p.grass

test('sliding comes from real slip at a loaded patch, including a locked wheel',()=>{
  const patch=changes=>slidingPatch(tyre({...sliding,...changes}))
  for(const lifted of [{normal:0},{lift:1},{bare:true},{slipWork:0},{vy:0,angle:.6}]){
    assert.equal(gains(patch(lifted)),0)
  }
  const lateral=patch({}),spin=patch({vy:0,speed:29}),lock=patch({vy:0,speed:0})
  assert.ok(lateral.howl>0&&spin.howl>0&&lock.howl>0)
  assert.equal(lock.locked,1)
  assert.equal(spin.locked,0)
  assert.ok(lock.pitch<lateral.pitch)
  assert.deepEqual(patch({vx:-19,speed:-19,vy:-7}),lateral)
  assert.ok(patch({normal:1.35}).howl>patch({normal:.55}).howl)
})

test('loose rock, compacted ruts, wet gravel, wet tarmac and soft shoulders sound distinct',()=>{
  const patch=changes=>slidingPatch(tyre({...sliding,...changes}))
  const dry=patch({}),wet=patch({wet:1}),grit=patch({loose:1}),mud=patch({loose:1,wet:1})
  const packed=patch({loose:1,bed:{rut:.9}}),grass=patch({loose:1,shoulder:1})
  assert.ok(dry.howl>wet.howl&&wet.wet>wet.howl)
  assert.equal(grit.howl+grit.mud+grit.grass,0)
  assert.ok(grit.stones>packed.stones&&packed.stones>mud.stones)
  assert.ok(mud.mud>mud.stones)
  assert.equal(grass.grass,gains(grass))
  const edge=patch({loose:.5,shoulder:.5})
  assert.ok(edge.howl>0&&edge.grass>0)
})

function fixture(){
  const events=[],voices=[]
  const takes={}
  for(const [key,lengths] of Object.entries({...traction,sideRub:bank3.sideRub,rockSlide:bank3.rockSlide,singing:bank3.singing,rainSlip:bank3.rainSlip,soilSlide:bank3.soilSlide,turfSlide:bank3.turfSlide}))
    takes[key]=lengths.map((n,id)=>({buffer:{key,id,duration:n/32000}}))
  const s={
    level:1,settings:{roadVolume:1},takes,space:{wheels:[0,1,2,3]},
    loop(buffer,arch,start,offset){
      const voice={buffer,arch,offset,rate:{value:1},gain:{value:0}}
      voices.push(voice)
      return voice
    },
    sampler:{pick(key){assert.ok(takes[key],key);return key}},
    hit(name,gain,rate,delay,pan,dest,variation,arch){events.push({name,arch})}
  }
  const mix=slidingSound(s,0)
  const v={elapsed:0,speed:70,s:11,tyres:Array.from({length:4},()=>tyre())}
  const render=(at,rate=1)=>{
    v.elapsed=at
    let writes=0
    mix.update(v,0,null,{source:rate},(param,x)=>{
      assert.ok(Number.isFinite(x))
      param.value=x
      writes++
    })
    return writes
  }
  return {s,v,events,voices,render}
}

test('each arch keeps its own take, level and playback rate and idle voices stop scheduling updates',()=>{
  const {v,voices,render}=fixture()
  for(const key of ['sideRub','singing','rainSlip','rockSlide','soilSlide','turfSlide']){
    const bank=voices.filter(a=>a.buffer.key===key)
    assert.equal(new Set(bank.map(a=>a.buffer.id)).size,(traction[key]??bank3[key]).length)
    for(let i=0;i<2;i++)assert.notEqual(bank[i].buffer.id,bank[i+2].buffer.id)
  }
  assert.equal(render(0),0)
  Object.assign(v.tyres[2],sliding)
  render(.04)
  const active=voices.filter(a=>a.gain.value>0)
  assert.ok(active.length>0&&active.every(a=>a.arch===2))
  const normal=active[0].rate.value
  render(.04,.5)
  assert.equal(active[0].rate.value,normal/2)
  Object.assign(v.tyres[2],tyre())
  assert.ok(render(.09)>0)
  assert.equal(render(.11),0)
  assert.ok(voices.every(a=>!a.gain.value))
})

test('the loaded tyre leads a simultaneous breakaway and a momentary hop does not start another slide',()=>{
  const {v,events,render}=fixture()
  render(0)
  Object.assign(v.tyres[1],sliding,{normal:.8})
  Object.assign(v.tyres[3],sliding,{normal:1.2})
  render(.05)
  assert.deepEqual(events,[{name:'breakaway',arch:3}])
  for(const t of [.1,.2,.3,.4])render(t)
  v.tyres[3].normal=0
  render(.44)
  v.tyres[3].normal=1.2
  render(.48)
  assert.equal(events.length,1)
  for(const i of [1,3])Object.assign(v.tyres[i],tyre())
  for(const t of [.57,.66,.75,.84])render(t)
  assert.deepEqual(events.map(e=>e.name),['breakaway','regain'])
})

test('a seek, a pause and a mute do not retrigger a slide already in progress',()=>{
  const {s,v,events,voices,render}=fixture()
  render(0)
  Object.assign(v.tyres[0],sliding)
  for(const t of [3,3,3.05,1,1.04])render(t)
  for(const off of [()=>{s.muted=true},()=>{s.settings.roadVolume=0},()=>{v.excursion={}}]){
    off()
    render(v.elapsed+.05)
    assert.ok(voices.every(a=>a.gain.value===0))
    s.muted=false;s.settings.roadVolume=1;v.excursion=null
    render(v.elapsed+.05)
  }
  assert.deepEqual(events,[])
})

test('the handbrake in a rolling Dacia locks the rear axle before the front tyres slide',()=>{
  for(const [stage,key] of [[2,'breakaway'],[4,'raking'],[0,'wetCatch'],[1,'sling']]){
    const {v,events,render}=fixture()
    const car=new Vehicle(stages[stage],cars[0].dynamics)
    car.u=21;car.gear=3
    v.tyres=car.tyres
    for(let i=0;i<48;i++){
      car.advance({...neutralInput(),hand:i>=16})
      if(i%4===3)render(car.elapsed)
    }
    assert.equal(events[0]?.name,key)
    assert.equal(events[0].arch%2,1)
  }
})
