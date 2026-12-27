import test from 'node:test'
import assert from 'node:assert/strict'
import {carAcoustics} from '../src/acoustics.js'
import {rollingSound} from '../src/tyreSound.js'
import {Vehicle} from '../src/physics.js'
import {stages} from '../src/stages.js'
import {events} from '../src/eventCues.js'
import {cars} from '../src/cars/index.js'

const names=['tread','coarse','gravel','spray','rub','sing','lock','brake','skid','grass','floor','chips','surge','drag',
  'chatter','drum','railScrape','rockScrape','woodScrape','leak']

function ride(changes={},{side=1,surface='steel',cam=0,recorded=true}={}){
  const v=new Vehicle(stages[0],cars[0].dynamics),voices=[]
  v.condition=structuredClone(v.condition)
  Object.assign(v,{u:60/3.6,scrape:.8,hitSide:side,contactSurface:surface},changes)
  const takes=Object.fromEntries(names.filter(n=>recorded||!n.endsWith('Scrape')).map(n=>[n,[{buffer:{name:n,duration:4}}]]))
  const door={door:true},belly={belly:true},vent={vent:true},wheels=['a','b','c','d']
  const s={takes,roadBus:'road',space:{wheels,treads:wheels,dash:'dash',door,belly,vent},
    loop(buffer,to){const a={name:buffer?.name,to,gain:{value:0},rate:{value:1}};voices.push(a);return a}}
  const mix=rollingSound(s,{steam:{name:'steam'},panel:{name:'panel'}},0)
  mix.drive((p,x)=>{assert.ok(Number.isFinite(x));p.value=x},v,cam,null,{source:1,vent:0},1,0)
  const level=n=>voices.filter(a=>a.name===n).reduce((sum,a)=>sum+a.gain.value,0)
  return {level,voice:n=>voices.find(a=>a.name===n),door,belly,vent}
}

test('a guardrail, a rock wall and a fence each scrape the door with their own sound',()=>{
  const list={steel:'railScrape',rock:'rockScrape',stone:'rockScrape',concrete:'rockScrape',
    wood:'woodScrape',timber:'woodScrape',tree:'woodScrape',post:'woodScrape',bale:'woodScrape'}
  for(const [surface,name] of Object.entries(list)){
    const r=ride({},{surface})
    for(const other of ['railScrape','rockScrape','woodScrape'])assert.equal(r.level(other)>0,other===name,surface+' '+other)
    assert.equal(r.voice(name).to,r.door)
    assert.equal(r.level('drag'),0)
  }
  assert.equal(ride({scrape:0}).level('railScrape'),0)
  assert.equal(ride({u:0}).level('railScrape'),0)
})

test('a dragging exhaust stays under the car and an older bank still scrapes',()=>{
  const v=ride({scrape:0,condition:{...structuredClone(new Vehicle(stages[0],cars[0].dynamics).condition),grinding:.7}})
  assert.ok(v.level('drag')>0)
  assert.equal(v.level('railScrape'),0)
  assert.equal(v.voice('drag').to,v.belly)
  assert.equal(v.voice('steam').to,v.vent)
  assert.ok(ride({},{recorded:false}).level('drag')>.2)
})

function bench(){
  const param=()=>({value:0,setTargetAtTime(x){this.value=x}})
  const node=()=>({gain:param(),frequency:param(),Q:param(),connect(to){return to}})
  const panners=[]
  const ctx={createGain:node,createPanner(){
    const p={positionX:param(),positionY:param(),positionZ:param(),connect(to){return to}}
    panners.push(p);return p
  }}
  const s={ctx,settings:{output:'Headphones Pro'},filter:node}
  for(const bus of ['engineBus','roadBus','weatherBus'])s[bus]=node()
  return {space:carAcoustics(s),set:(p,x)=>{p.value=x}}
}

test('the scrape follows the side of the car that is touching',()=>{
  const {space,set}=bench()
  const v=new Vehicle(stages[0],cars[0].dynamics)
  const side=(hit,cam)=>{
    v.hitSide=hit
    space.update(v,cars[0].sound,cam,null,null,0,set,{})
    return space.door.positionX.value
  }
  for(const cam of [0,1,2]){
    assert.ok(side(1,cam)>.1,'right '+cam)
    assert.ok(side(-1,cam)<-.1,'left '+cam)
  }
  // Released from the wall, it fades out where it last touched.
  side(1,0);assert.ok(side(0,0)>.1)
})

test('grinding metal is heard where it touches the road and steam from the radiator',()=>{
  const {space,set}=bench()
  const v=new Vehicle(stages[0],cars[0].dynamics)
  v.condition=structuredClone(v.condition)
  const hear=(scuff,profile={})=>{
    if(scuff)v.condition.scuffs=[{x:9,z:9},scuff]
    space.update(v,profile,0,null,null,0,set,{})
    return {x:space.belly.positionX.value,z:space.belly.positionZ.value,steam:space.vent.positionZ.value}
  }
  const hub=hear({x:-.66,z:-1.22}),pipe=hear({x:-.3,z:2})
  assert.ok(hub.x<0&&hub.z<0,'front left hub is ahead on the left')
  assert.ok(pipe.z>.8,'exhaust is behind')
  // It stays there while the metal bounces clear of the road.
  v.condition.scuffs=[]
  assert.equal(hear().z,pipe.z)
  assert.ok(hear().steam<0&&hear(null,{rearEngine:true}).steam>0)
})

test('air hisses out of a punctured tyre at its own wheel until the tyre is empty',()=>{
  const leaking=(puncture,air)=>{
    const condition=structuredClone(new Vehicle(stages[0],cars[0].dynamics).condition)
    Object.assign(condition.corners[2],{puncture,air})
    return ride({scrape:0,condition})
  }
  assert.equal(leaking(0,1).voice('leak'),undefined)
  assert.equal(events.leak.length,2)
  const hole=leaking(1,.8),pin=leaking(.1,.8),empty=leaking(1,.046)
  assert.equal(hole.voice('leak').to,'c')
  assert.ok(hole.level('leak')>2*pin.level('leak')&&pin.level('leak')>0)
  assert.equal(empty.level('leak'),0)
})
