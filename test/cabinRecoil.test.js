import test from 'node:test'
import assert from 'node:assert/strict'
import {responses} from '../src/cabinMotion.js'
import {cabinRecoil} from '../src/cabinRecoil.js'

// The rendered clip starts at vehicle time 0.9 s. Record actual scheduled
// audio times so a one-frame slip cannot hide behind an accurate delay.
const origin=.9
function setup(){
  const hits=[]
  const s={level:1,muted:false,settings:{roadVolume:1},field:{across:1,along:0},
    sampler:{pick:name=>name},roadBus:{},frameBus:{},renderTime:0,
    hit(name,level,pitch,delay=0,pan=0){
      assert.ok(name&&level>0&&Number.isFinite(level)&&pitch>0&&Number.isFinite(pitch))
      assert.ok(Math.abs(pan)<=1)
      hits.push({name,level,pan,at:s.renderTime+delay})
    }}
  const v={elapsed:origin,condition:{serial:0,events:[],grinding:0},recoveredAtStrike:0,
    roadContacts:{count:0,events:[]},knocks:Array(8),bumpCount:0,
    speed:36,odometer:0,hitSide:0,scrape:0,soundSeed:71}
  const recoil=cabinRecoil(s)
  function tick(t,inside=true,mic=null){
    v.elapsed=t
    s.renderTime=t-origin
    recoil.update(v,inside,mic)
  }
  function crash(side=1,at=1){
    v.condition.events.push({id:++v.condition.serial,at,delta:10,stress:1,
      x:side*.6,z:-1,nx:-side,ny:0,nz:0,closing:12,material:'steel'})
  }
  function knock(level){
    v.knocks[0]={id:++v.bumpCount,time:1,side:-1,front:true,level}
  }
  function road(kind,force=1){
    v.roadContacts.events.push({id:++v.roadContacts.count,at:1,kind,
      force,side:1,front:true,seed:.3})
  }
  return {s,v,hits,tick,crash,knock,road,recoil}
}

function render(fps,contact){
  const run=setup()
  for(let i=-fps/10;i<=fps*.7;i++){
    if(i===0)contact(run)
    const time=1+i/fps
    run.tick(time)
    const count=run.hits.length
    run.tick(time)
    assert.equal(run.hits.length,count,'the same physics tick played twice')
  }
  return run.hits
}

function atAge(hits,age){
  const due=1-origin+age
  assert.equal(hits.filter(e=>Math.abs(e.at-due)<1e-8).length,1,`expected one recoil at ${due} s`)
}

test('side impacts reach the cabin at both shock and belt extrema at every frame rate',()=>{
  const {shock,belt}=responses
  for(const fps of [30,60,120])for(const side of [-1,1]){
    const hits=render(fps,run=>run.crash(side))
    for(const age of [shock.peak,belt.peak,shock.rebound,belt.rebound])atAge(hits,age)
    assert.ok(hits.every(e=>e.pan*side>0)&&hits.some(e=>e.pan*side>.5))
    assert.ok(new Set(hits.map(e=>e.pan)).size>1)
  }
})

test('a hard wheel strike and a landing sound at their respective peaks, light knocks stay quiet',()=>{
  for(const fps of [30,60,120]){
    const knock=render(fps,run=>run.knock(1))
    const landing=render(fps,run=>run.road('landing'))
    for(const phase of ['peak','rebound']){
      atAge(knock,responses.kick[phase])
      atAge(landing,responses.landing[phase])
    }
    assert.deepEqual(render(fps,run=>run.knock(.03)),[])
  }
})

test('a deep water entry loads the belt on the landing clock while shallow spray stays quiet',()=>{
  const water=render(30,run=>run.road('water'))
  atAge(water,responses.landing.peak)
  assert.deepEqual(water.map(e=>e.name),['webbing'])
  assert.deepEqual(render(30,run=>run.road('water',.2)),[])
})

test('recovery suppresses the retained crash without suppressing a later impact',()=>{
  const {tick,v,crash,hits}=setup()
  tick(origin)
  crash()
  v.recoveredAtStrike=1
  for(let i=0;i<30;i++)tick(1+i/60)
  assert.deepEqual(hits,[])
  crash(-1,1.5)
  for(let i=0;i<15;i++)tick(1.5+i/60)
  assert.ok(hits.some(e=>e.pan<0))
})

test('reset and replay seeks into a retained impact cannot start a delayed rebound',()=>{
  for(const mode of ['reset','backward','forward']){
    const {tick,crash,hits,recoil}=setup()
    tick(mode==='forward'?.5:origin)
    crash()
    if(mode!=='forward')tick(1)
    if(mode==='reset')recoil.reset()
    if(mode==='backward')for(let i=1;i<=24;i++)tick(1+i/60)
    hits.length=0
    for(let i=0;i<30;i++)tick(1.025+i/60)
    assert.deepEqual(hits,[],mode)
  }
})

test('entering the cabin or restoring audio partway through an impact leaves its tail silent',()=>{
  for(const mode of ['outside','mic','muted','master','road']){
    const {tick,s,crash,hits}=setup()
    s.muted=mode==='muted'
    if(mode==='master')s.level=0
    if(mode==='road')s.settings.roadVolume=0
    const hidden=t=>tick(t,mode!=='outside',mode==='mic'?{}:null)
    hidden(origin)
    crash()
    hidden(1)
    hidden(1.03)
    s.muted=false;s.level=s.settings.roadVolume=1
    for(let i=0;i<30;i++)tick(1.04+i/60)
    assert.deepEqual(hits,[],mode)
  }
})

test('cutting away fades the interior hardware, and cutting back uses a fresh gain',()=>{
  const {s,tick,hits,crash}=setup()
  const buses=[],fades=[]
  s.ctx={createGain(){
    const node={connect(dest){assert.equal(dest,s.frameBus)},
      gain:{setTargetAtTime(...args){fades.push(args)}}}
    buses.push(node)
    return node
  }}
  tick(.98)
  crash()
  tick(1.03)
  assert.equal(hits.length,1)
  tick(1.04,false)
  assert.deepEqual(fades,[[0,1.04-origin,.0035]])
  tick(1.05)
  tick(1.2)
  assert.equal(hits.length,1)
  crash(-1,1.21)
  tick(1.24)
  assert.equal(buses.length,2)
  assert.notEqual(buses[0],buses[1])
})

test('a concurrent wheel hop cannot double the seat hit during restraint travel',()=>{
  const {v,tick,crash,knock,hits}=setup()
  tick(.98)
  crash()
  knock(1)
  v.knocks[0].time=1.05
  for(let i=0;i<16;i++)tick(1+i/60)
  assert.equal(hits.length,4)
  atAge(hits,responses.belt.rebound)
})
