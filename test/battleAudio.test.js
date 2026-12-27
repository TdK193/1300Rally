import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Sound} from '../src/audio.js'
import {cues} from '../src/soundBank.js'
import {Vehicle,neutralInput} from '../src/physics.js'
import {strike} from '../src/damage.js'
import {stages} from '../src/stages.js'
import {cars} from '../src/cars/index.js'
import {placeCar} from '../src/photography.js'
import {Object3D} from 'three'
import {parts} from '../src/battle/breakage.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {BattleRace} from '../src/battle/race.js'
import {FieldAudio,packLevel} from '../src/battle/sound.js'

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b)
const frequency=30*cues.advance[2]*24000/cues.advance[1]

// Keep the context clock frozen, just like an OfflineAudioContext while
// the clip is still queuing its frames. Inspect the graph as well as time.
function studio(){
  const sound=new Sound(),field=new FieldAudio(),sources=[]
  const param=()=>({value:1,setTargetAtTime(value,time,lag){
    assert.ok(Number.isFinite(value)&&time>=0&&lag>0)
    Object.assign(this,{value,time,lag})
  }})
  function node(){
    return {
      connect(next){this.next=next;return next},
      disconnect(){this.next=null}
    }
  }
  sound.ctx={
    currentTime:47,
    createStereoPanner:()=>({...node(),pan:param()}),
    createBiquadFilter:()=>({...node(),frequency:param(),Q:param()}),
    createGain:()=>({...node(),gain:param()}),
    createBufferSource(){
      const source={...node(),playbackRate:param(),
        start(t,offset=0){this.startAt=t;this.offset=offset},
        stop(t){assert.equal(this.stopAt,undefined);this.stopAt=t}}
      sources.push(source)
      return source
    }
  }
  sound.vehicleBus=node()
  sound.running=true
  sound.voices={drive(){},wipe(){},clips:Object.fromEntries(Object.entries(cues).map(([name,[,n]])=>[name,{name,duration:n/24000}]))}
  const track=battleTracks[0],race=new BattleRace({track,car:battleCars[0]})
  const positions=race.entries.map(({index,vehicle})=>{
    Object.assign(vehicle,{rpm:1400+300*index,u:20,yaw:-track.sample(vehicle.s).heading})
    return {x:index*3,y:0,z:0}
  })
  const view={pack:{},cam:{matrixWorld:{elements:[1,0,0]},position:{x:0,y:.786,z:0}}}
  function present(focus=0,reverse=false){
    const player=race.entries[focus],others=race.entries.filter(e=>e!==player)
    if(reverse)others.reverse()
    view.pack.race={...race,player,entries:[player,...others]}
    view.ext={root:{position:positions[focus]}}
    view.pack.rivals=others.map(e=>({root:{position:positions[e.index]}}))
  }
  present()
  const find=name=>sources.filter(s=>s.buffer.name===name)
  function driver(v,profile,mode=2,rate=1,mic=null){
    if(!sound.bus){
      sound.bus=sound.ctx.createGain()
      sound.cabin=sound.ctx.createBiquadFilter()
      sound.inlet=sound.ctx.createBiquadFilter()
      sound.pipe=sound.ctx.createBiquadFilter()
      sound.running=false
    }
    sound.update(v,profile,mode,mic,rate,view)
  }
  return {sound,field,sources,view,race,positions,present,find,driver}
}

test('switching seats gives the former player a positional voice and keeps event history by seat',()=>{
  const {sound,field,sources,view,race,present,find}=studio()
  field.update(sound,view,false)
  assert.equal(sources.length,15)
  const old=sources.slice()
  present(3)
  field.update(sound,view,false)
  assert.ok(old.every(s=>s.stopAt>47&&s.stopAt<47.05))
  const engines=find('advance').slice(-5)
  for(const [i,seat] of [0,1,2,4,5].entries()){
    near(engines[i].playbackRate.value*frequency,race.entries[seat].vehicle.rpm)
    assert.equal(Math.sign(engines[i].next.next.next.pan.value),Math.sign(seat-3))
  }
  const driver=race.entries[0],c=driver.vehicle.condition
  c.serial++
  c.events=[{glass:true,delta:8}]
  race.entries[3].vehicle.condition.missing=parts.right
  race.time+=.05
  present(3,true)
  field.update(sound,view,true)
  assert.equal(find('advance').length,10)
  assert.equal(find('glass').length,1)
  assert.ok(find('glass')[0].next.next.pan.value<0)
  assert.equal(find('bolt')[0].next.next.pan.value,.77)
  assert.equal(find('ring').length,1)
  // The chosen driver's detailed mixer already voices this car contact.
  c.serial++
  c.events=[{carContact:true,glass:true,delta:8}]
  driver.hitBy={index:3}
  race.time+=.05
  present(3)
  field.update(sound,view,false)
  assert.equal(find('glass').length,1)
  assert.equal(find('bolt').length,1)
})

test('roadside engines, scrape and panel sounds use the tripod and the clip clock at each rate',()=>{
  const {sound,field,sources,view,race,positions,present,find}=studio()
  const track=race.track,s=27,yaw=Math.PI/2-track.sample(s).heading
  const mic={listener:{track,s,yaw},radial:-11,front:.8,pan:-.36,distance:36}
  Object.assign(positions[0],{x:0,z:10})
  Object.assign(positions[4],{x:36,z:0})
  present(4)
  sound.renderTime=0
  field.update(sound,view,false,.5,mic)
  assert.ok(sources.every(src=>src.startAt===0))
  const motor=find('advance')[0],pan=motor.next.next.next.pan
  const doppler=343/(343-20)
  near(motor.playbackRate.value,1400/frequency*.5*doppler)
  near(pan.value,.72)
  view.cam.matrixWorld.elements=[0,0,-1]
  const c=race.entries[0].vehicle.condition
  c.serial++
  c.events=[{delta:7}]
  c.tail.scrape=.6
  c.missing=parts.bonnet
  sound.renderTime=.25
  field.update(sound,view,false,.5,mic)
  assert.equal(pan.time,.25)
  near(pan.value,.72)
  assert.equal(motor.playbackRate.time,.25)
  assert.equal(motor.next.gain.time,.25)
  assert.equal(motor.next.next.frequency.time,.25)
  assert.equal(find('drag')[0].startAt,.25)
  near(find('dent')[0].startAt,.25+10/343/.5)
  near(find('dent')[0].playbackRate.value,.86*doppler*.5)
  near(find('ring')[0].startAt,.25+(10/343+.18)/.5)
  positions[0].z=-10
  sound.renderTime=.28
  field.update(sound,view,false,2,mic)
  near(motor.playbackRate.value,1400/frequency*2*343/(343+20))
  near(pan.value,-.72)
  const bus=motor.next.next.next.next
  field.dispose(1.5)
  assert.equal(bus.gain.time,1.5)
  assert.equal(bus.next,sound.vehicleBus)
  assert.ok(sources.every(src=>src.stopAt>1.5&&src.stopAt<1.55))
  for(const src of sources)src.onended()
  assert.equal(bus.next,null)
})

test('seek and pause discard delayed impacts, restart quietly and never replay old eliminations',()=>{
  const {sound,field,sources,view,race,present,find}=studio()
  delete sound.ctx.createStereoPanner
  race.time=18
  present()
  field.update(sound,view,false)
  const e=race.entries[1],c=e.vehicle.condition
  e.outAt=17
  race.events.push({entry:e})
  race.entries[2].vehicle.condition.missing=parts.left
  present()
  field.update(sound,view,false,.25)
  assert.equal(find('advance')[0].next.gain.value,0)
  assert.equal(find('watch').length,1)
  const ring=find('ring')[0]
  // An old bolt scheduled just inside the fade window must never start.
  const bolt=find('bolt')[0]
  sound.ctx.currentTime=bolt.startAt-.001
  race.time=4
  race.events=[]
  c.serial=5
  c.events=[{delta:8}]
  c.missing=parts.bonnet
  present()
  field.update(sound,view,false)
  assert.equal(bolt.stopAt,sound.ctx.currentTime)
  assert.ok(ring.stopAt<ring.startAt)
  assert.equal(find('dent').length,0)
  assert.equal(find('watch').length,1)
  assert.equal(find('ring').length,1)
  sound.running=false
  field.update(sound,view,false)
  field.dispose()
  assert.ok(sources.every(s=>s.stopAt))
  sound.running=true
  race.time=23
  race.events.push({entry:e})
  present()
  field.update(sound,view,false)
  assert.equal(find('watch').length,1)
  race.winner={index:0}
  race.events.push({entry:race.winner})
  present()
  field.update(sound,view,false)
  assert.equal(find('green').length,1)
})

test('engine and road faders work independently on all five rivals',()=>{
  const {sound,field,view,race,find}=studio()
  sound.settings={engineVolume:0,roadVolume:1}
  for(const {vehicle} of race.entries)vehicle.scrub=.9
  field.update(sound,view,false)
  assert.ok(find('advance').every(src=>src.next.gain.value===0))
  assert.ok(find('pull').every(src=>src.next.gain.value===0))
  assert.ok(find('scrub').every(src=>src.next.gain.value>0))
  sound.settings={engineVolume:1,roadVolume:0}
  const c=race.entries[1].vehicle.condition
  c.missing=parts.bonnet
  c.grinding=1
  field.update(sound,view,false)
  assert.ok(find('advance').every(src=>src.next.gain.value>0))
  assert.ok(find('scrub').every(src=>src.next.gain.value===0))
  assert.equal(find('drag')[0].next.gain.value,0)
  assert.equal(find('ring').length,0)
})

const knock=(at,material,x=2,z=0)=>({at,material,x,y:.786,z,speed:7,force:4})

test('a Rally panel lands where it hit, reverses pan on a glance and fades behind the car',()=>{
  const {sound,view,positions,driver,find}=studio()
  const v=new Vehicle(stages[0],cars[0].dynamics)
  const panel={at:0,bit:parts.front,mass:9,knocks:[]}
  const tick=elapsed=>{
    v.elapsed=elapsed
    driver(v,cars[0].sound)
  }
  tick(0)
  v.condition.missing=panel.bit
  v.condition.panels=[panel]
  tick(.04)
  assert.equal(find('bolt').length,1)
  assert.equal(find('ring').length,0)
  panel.knocks=[knock(.205,'road')]
  tick(.205)
  for(let i=0;i<30;i++)tick(.205)
  assert.equal(find('drop').length,1)
  const hit=find('drop')[0],bus=hit.next.next.next
  assert.ok(hit.next.next.pan.value>0)
  assert.equal(bus.next,sound.vehicleBus)
  // A standalone return must survive a gap with no running sources.
  hit.onended();find('beamRock')[0].onended()
  assert.equal(bus.next,sound.vehicleBus)
  view.cam.matrixWorld.elements[0]=-1
  panel.knocks=[...panel.knocks,knock(.41,'road')]
  tick(.41)
  near(find('drop')[1].next.next.pan.value,-hit.next.next.pan.value)
  positions[0].x=-19
  panel.knocks=[...panel.knocks,knock(.615,'road')]
  tick(.615)
  const far=find('drop')[2]
  assert.ok(far.next.gain.value<hit.next.gain.value*.21)
  positions[0].x=-75
  panel.knocks=[...panel.knocks,knock(.82,'road')]
  tick(.82)
  assert.equal(find('drop').length,3)
  sound.stop()
  assert.equal(far.stopAt,sound.ctx.currentTime)
  assert.ok(far.stopAt<far.startAt)
})

test('bonnet and bumper rebounds keep their own takes after a seek or a missed frame',()=>{
  const takes=['sheetFlex','beamRock','bracketHit','edgeTap','panelSkip','grit','gravelKick']
  function listen(bit,material,from,step){
    const {driver,sources}=studio(),v=new Vehicle(stages[0],cars[0].dynamics)
    const part={bit,at:0,mass:13,knocks:Array.from({length:6},(_,index)=>({
      ...knock(.21+index*.22,material),index
    }))}
    v.condition.panels=[part]
    for(let i=0;from+i*step<1.53;i++){
      v.elapsed=from+i*step
      driver(v,cars[0].sound)
    }
    return sources.filter(s=>takes.includes(s.buffer.name)).map(s=>[s.buffer.name,s.playbackRate.value])
  }
  const road=listen(parts.bonnet,'road',0,1/120)
  assert.deepEqual(road.map(x=>x[0]),['sheetFlex','edgeTap','panelSkip','edgeTap','panelSkip','edgeTap'])
  assert.deepEqual(listen(parts.bonnet,'road',0,1/18),road)
  assert.deepEqual(listen(parts.bonnet,'road',1,1/30),road.slice(-2))
  assert.deepEqual(listen(parts.back,'dirt',0,1/30).slice(0,6).map(x=>x[0]),
    ['beamRock','gravelKick','bracketHit','grit','edgeTap','gravelKick'])
})

test('the loudest loose part wins a pile-up, even after its original driver has retired',()=>{
  const {sound,field,race,view,driver,positions,present,find}=studio()
  positions[0].x=110
  race.entries[0].outAt=0
  const play=elapsed=>{
    for(const e of race.entries)e.vehicle.elapsed=elapsed
    // race.time remains frozen while the cars coast through the outro.
    present(3,true)
    const {vehicle,car}=race.entries[3]
    driver(vehicle,car.sound,2,.43)
    field.update(sound,view,false,.43)
  }
  play(4)
  for(const {index,vehicle} of race.entries){
    const k=knock(4.05,index?'road':'steel',index?21:8)
    vehicle.condition.panels=[{bit:parts.bonnet,at:3,mass:14,knocks:[k]}]
  }
  play(4.05)
  play(4.05)
  assert.equal(find('ring').length,1)
  assert.equal(find('loose').length,1)
  assert.equal(find('drop').length,0)
  const ring=find('ring')[0]
  assert.ok(ring.next.next.pan.value<0)
  assert.ok(ring.next.gain.value+find('loose')[0].next.gain.value<.26)
  assert.ok(ring.playbackRate.value<.57)
  play(1)
  assert.ok(ring.stopAt<ring.startAt)
  play(4.1)
  play(4.2)
  assert.equal(find('ring').length,1)
})

test('tripod debris uses contact time rather than frame time, with its own pan, delay and pitch',()=>{
  let base
  for(const rate of [1,.25,.5,1.5,2]){
    const {sound,driver,view,find}=studio()
    const v=new Vehicle(stages[0],cars[0].dynamics)
    const track=v.track,s=30,yaw=Math.PI/2-track.sample(s).heading
    const mic={listener:{track,s,yaw},radial:52,front:.7,pan:.84,distance:74}
    view.cam.matrixWorld.elements=[0,0,-1]
    sound.renderTime=0
    const age=rate===.25?0:1/120
    v.elapsed=2+age-rate/30
    driver(v,cars[0].sound,2,rate,mic)
    // Exactly on the previous frame is history, even at quarter speed.
    v.condition.panels=[
      {bit:parts.front,at:1,mass:9,knocks:[knock(v.elapsed,'road')]},
      {bit:parts.boot,at:1,mass:10,knocks:[knock(2,'wood',0,-11)]}
    ]
    v.elapsed=2+age
    sound.renderTime=1/30
    driver(v,cars[0].sound,2,rate,mic)
    const hit=find('clunk')[0]
    assert.equal(find('drop').length,0)
    assert.ok(hit.next.next.pan.value<0)
    near(hit.startAt,1/30+(11/343-age)/rate)
    base??=hit.playbackRate.value
    near(hit.playbackRate.value,base*rate)
    assert.equal(find('snap').length,1)
  }
})

test('real detached bumpers and bonnets hit tarmac or soil once per bounce, including after a seek',()=>{
  for(const [stage,cue] of [[stages[0],'drop'],[stages[1],'earth']]){
    const {view,sound,driver,find}=studio()
    const v=new Vehicle(stage,cars[0].dynamics),root=new Object3D()
    view.ext.root=root
    const tick=()=>{
      placeCar(root,v)
      driver(v,cars[0].sound)
    }
    v.recover(45);v.u=12
    tick()
    strike(v,{x:-.55,y:.63,z:-2,nz:1,material:'steel',closing:14,delta:11})
    for(let i=0;i<240;i++){
      v.advance(neutralInput())
      if(i%4===3){tick();tick()}
    }
    const count=find(cue).length
    assert.ok(count>=1&&count<=9)
    sound.stop();tick();tick()
    assert.equal(find(cue).length,count)
    sound.settings={roadVolume:0}
    const b=v.condition.panels[0]
    const {x,y,z}=root.position
    v.elapsed+=.1
    b.knocks=[{...knock(v.elapsed,'steel'),x,y,z}]
    const previous=find('ring').length
    tick()
    assert.equal(find('ring').length,previous)
  }
})

test('rival road layers enter with wheel movement and die away off the ground or at distance',()=>{
  const {sound,field,view,race,find,positions}=studio()
  const rival=race.entries[1].vehicle
  rival.u=0;rival.gravel=.92;rival.puddle=.6
  for(const t of rival.tyres)Object.assign(t,{normal:1,wet:.82,speed:0})
  const step=()=>field.update(sound,view,false)
  step()
  assert.equal(find('spray').length+find('stones').length,0)
  rival.u=22
  for(const t of rival.tyres)Object.assign(t,{wash:.67,speed:22})
  step()
  const gravel=find('stones')[0],spray=find('spray')[0]
  assert.equal(find('spray').length+find('stones').length,2)
  for(const src of [gravel,spray]){
    assert.ok(src.next.gain.value>.02)
    assert.ok(src.next.next.next.pan.value>0)
  }
  for(const t of rival.tyres)t.normal=0
  step()
  for(const src of [gravel,spray])assert.equal(src.next.gain.value,0)
  for(const t of rival.tyres)t.normal=1
  positions[1].x=-19;step()
  assert.ok(spray.next.gain.value>0&&spray.next.next.next.pan.value<0)
  positions[1].x=-35;step()
  for(const src of [gravel,spray])assert.equal(src.next.gain.value,0)
  assert.equal(find('spray').length+find('stones').length,2)
})

test('the loudest rival crossing wins the frame and follows the field clock, aim and faders',()=>{
  const {sound,field,race,view,positions,find,present}=studio()
  const first=race.entries[1].vehicle,second=race.entries[2].vehicle
  positions[1].x=-4
  field.update(sound,view,false)
  const hit=(dt,kind='water')=>{
    race.time+=dt
    for(const entry of race.entries)entry.vehicle.elapsed+=dt
    first.roadContacts.add(first.elapsed,kind,1,true,.79)
    second.roadContacts.add(second.elapsed,'stone',1,true,.91)
    present()
    field.update(sound,view,false,.5)
  }
  hit(.02)
  const wave=find('bowWave')[0]
  assert.ok(wave.next.next.pan.value<0)
  near(wave.startAt,sound.ctx.currentTime+4/(343*.5))
  assert.equal(['sillTap','floorTick','archRing','panKnock'].flatMap(find).length,0)
  field.update(sound,view,false,.5)
  hit(.04)
  assert.equal(find('bowWave').length,1)
  view.cam.matrixWorld.elements[0]=-1
  hit(.06)
  assert.equal(find('bowWave').length,2)
  assert.ok(find('bowWave')[1].next.next.pan.value>0)
  sound.settings={roadDetail:0};hit(.12)
  sound.settings={roadVolume:0};hit(.12)
  sound.settings={};hit(.31)
  sound.muted=true;hit(.1)
  sound.muted=false;hit(.1,'mist')
  assert.equal(find('bowWave').length,2)
  // Incoming mist belongs exclusively to the windscreen of the selected car.
  assert.equal(find('spatter').length,2)
  first.roadContacts.add(first.elapsed,'water',1,true,.86)
  race.time=0;first.elapsed=0
  present()
  field.update(sound,view,true,.5)
  assert.equal(find('bowWave').length,2)
  assert.ok(wave.stopAt!==undefined)
})

test('a rival thrown sideways scrubs on tarmac and ploughs stones on gravel',()=>{
  const {sound,field,view,race,sources}=studio()
  const take=name=>[{buffer:{name,duration:4}}]
  sound.takes={sideRub:take('sideRub'),rockSlide:take('rockSlide')}
  sound.settings={}
  const level=name=>Math.max(0,...sources.filter(s=>s.buffer?.name===name).map(s=>s.next.gain.value))
  const set=(scrub,gravel)=>{for(const {vehicle} of race.entries)Object.assign(vehicle,{scrub,gravel})}
  set(0,0);field.update(sound,view,false)
  assert.equal(level('sideRub'),0)
  set(.9,0);field.update(sound,view,false)
  const dry=level('sideRub')
  assert.ok(dry>0)
  assert.equal(level('rockSlide'),0)
  set(.9,1);field.update(sound,view,false)
  assert.ok(level('sideRub')<dry*.2)
  assert.ok(level('rockSlide')>dry)
  set(0,1);field.update(sound,view,false)
  assert.equal(level('rockSlide'),0)
})

test('a pack of rivals shares its level and one car alongside keeps its own',()=>{
  assert.equal(packLevel(0),1)
  assert.equal(packLevel(.4),1)
  let last=0
  for(let power=.1;power<5;power+=.1){
    const total=Math.sqrt(power)*packLevel(power)
    assert.ok(total>=last,'more cars never sound quieter')
    last=total
  }
  assert.ok(last<Math.sqrt(.42)*1.35)
})
