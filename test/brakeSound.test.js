import test from 'node:test'
import assert from 'node:assert/strict'
import {rollingSound} from '../src/tyreSound.js'
import {Vehicle} from '../src/physics.js'
import {stages} from '../src/stages.js'
import {cars} from '../src/cars/index.js'
import {events} from '../src/eventCues.js'

const names=['tread','coarse','gravel','spray','rub','sing','lock','brake','skid','grass','floor','chips','surge','drag','chatter','drum','pads']

function stop(wheel={},{recorded=true}={}){
  const v=new Vehicle(stages[0],cars[0].dynamics),voices=[]
  v.u=18
  for(const t of v.tyres)Object.assign(t,{speed:18,vx:18,normal:3000,brakeWork:14000,rotor:120,wet:0,spin:0},wheel)
  const takes=Object.fromEntries(names.filter(n=>recorded||n!=='pads').map(n=>[n,[{buffer:{name:n,duration:4}},{buffer:{name:n,duration:4}}]]))
  const s={takes,roadBus:'road',space:{wheels:['fl','rl','fr','rr'],treads:['a','b','c','d'],dash:'dash'},
    loop(buffer,to){const a={name:buffer?.name,to,gain:{value:0},rate:{value:1}};voices.push(a);return a}}
  rollingSound(s,{steam:{name:'steam'},panel:{name:'panel'}},0)
    .drive((p,x)=>{assert.ok(Number.isFinite(x));p.value=x},v,0,null,{source:1,vent:0},1,0)
  return n=>voices.filter(a=>a.name===n)
}
const level=list=>list.reduce((sum,a)=>sum+a.gain.value,0)

test('brake pads rub at each wheel and work hardest in front',()=>{
  const pads=stop()('pads')
  assert.deepEqual(pads.map(a=>a.to),['fl','rl','fr','rr'])
  assert.ok(pads[0].gain.value>pads[1].gain.value*1.3)
  assert.ok(level(pads)>level(stop({brakeWork:3000})('pads'))*2)
  assert.equal(level(stop({brakeWork:0})('pads')),0)
  assert.equal(level(stop({speed:0})('pads')),0,'a locked wheel leaves its pads silent')
})

test('hot discs pulse once a turn and wet ones are quieter',()=>{
  const swing=rotor=>{
    const g=[0,1,2,3,4,5].map(i=>stop({rotor,spin:i*Math.PI/3})('pads')[0].gain.value)
    return Math.max(...g)/Math.min(...g)
  }
  assert.ok(swing(420)>swing(40)+.1)
  assert.ok(level(stop({wet:1})('pads'))<level(stop()('pads'))*.7)
})

test('older sound banks keep their pad recording',()=>{
  const heard=stop({},{recorded:false})
  assert.ok(level(heard('brake'))>0)
  assert.equal(heard('pads').length,0)
  assert.equal(level(stop()('brake')),0,'never both at once')
  assert.equal(events.pads.length,4,'one for each wheel')
})

test('water sprays up into every arch with a take of its own',()=>{
  assert.equal(events.wetArch.length,4)
  const v=new Vehicle(stages[0],cars[0].dynamics),used=[]
  const takes=Object.fromEntries([...names,'wetArch'].map(n=>[n,[0,1,2,3].map(i=>({buffer:{name:n+i,duration:4}}))]))
  rollingSound({takes,roadBus:'road',space:{wheels:['fl','rl','fr','rr'],treads:['a','b','c','d'],dash:'dash'},
    loop(buffer,to){used.push([buffer?.name,to]);return {gain:{value:0},rate:{value:1}}}},{steam:{},panel:{}},0)
  assert.deepEqual(used.filter(([n])=>n?.startsWith('wetArch')).map(([,to])=>to),['a','b','c','d'])
  assert.equal(used.filter(([n])=>n?.startsWith('spray')).length,0,'never both at once')
})

test('a wheel locked on gravel ploughs far louder than one that drifts',()=>{
  const gravel={loose:1,slipWork:9000,brakeWork:0}
  const locked=level(stop({...gravel,speed:0})('skid')),drifting=level(stop({...gravel,speed:18})('skid'))
  assert.ok(drifting>0)
  assert.ok(locked>drifting*2.2,`${locked} ${drifting}`)
  assert.equal(level(stop({...gravel,loose:0,speed:0})('skid')),0,'tarmac has its own lock-up')
})
