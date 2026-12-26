import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {CircuitMarks} from '../src/battle/marks.js'
import {relativeSound} from '../src/battle/sound.js'
import {Pack} from '../src/battle/pack.js'
import {BattleRace} from '../src/battle/race.js'
import {shadowUniforms} from '../src/world/vehicleShadows.js'
import {waterLayer} from '../src/world/wetMirror.js'

test('opponents pan with the camera and shift pitch in the listener frame',()=>{
  const moving=(u,v=0)=>({u,v,field:{heading:0}})
  const driver=moving(16)
  const position=(other,x,z,right=1)=>relativeSound(other,driver,x,z,right,0)
  assert.equal(position(moving(16),0,-5).rate,1)
  assert.ok(position(moving(24),0,5).rate>1)
  assert.ok(position(moving(24),0,-5).rate<1)
  assert.ok(position(moving(16),3,0).pan>.8)
  assert.ok(position(moving(16),3,0,-1).pan<-.8)
  assert.ok(position(moving(16,-7),3,0).rate>1)
  assert.equal(position(moving(16),0,100).gain,0)
  assert.ok(position({excursion:{velocity:{x:0,z:-25}}},0,5).rate>1)
  assert.equal(position(moving(12),0,0).pan,0)
})

for(const track of battleTracks)test(track.name+' keeps six independent skid paths through the lap seam and clears them for a restart',()=>{
  const paths=new CircuitMarks(track)
  const {width,height}=paths.map.image
  const race=new BattleRace({track,car:battleCars[0]})
  function drive(elapsed,station){
    for(const {vehicle:v,index} of race.entries){
      v.elapsed=elapsed
      for(const [i,t] of v.tyres.entries())Object.assign(t,{
        normal:i===0?1:0,station,across:index*1.72-4.3,
        vx:24,vy:1,speed:5,loose:.34,wet:.63,water:.72
      })
    }
    paths.field(race)
  }
  const lines=row=>{
    let count=0,last=0
    for(let i=0;i<width;i++){
      const rubber=paths.data[(row*width+i)*4]
      if(rubber&&!last)count++
      last=rubber
    }
    return count
  }
  paths.map.onUpdate()
  drive(1,track.length-.68)
  drive(1.05,.42)
  assert.equal(lines(height-1),6)
  assert.equal(lines(0),6)
  assert.equal(lines(1),6)
  assert.ok(paths.map.updateRanges.length<8)
  for(const {start,count} of paths.map.updateRanges){
    assert.equal(start%(width*4),0)
    assert.equal(count,width*4)
  }
  drive(1.08,track.length*.5)
  assert.equal(lines(height/4),0)
  assert.equal(lines(height/2),0)
  paths.clear()
  assert.equal(lines(height-1),0)
  assert.equal(lines(0),0)
  assert.equal(paths.map.updateRanges.length,0)
  paths.dispose()
})

test('the compact wet mirror car follows the player without doubling the visible field or shedding duplicate panels',async()=>{
  const pack=new Pack()
  const car=battleCars[0]
  const models=battleCars.map(c=>({...c,async rival(){
    const root=new T.Group()
    root.add(new T.Mesh(new T.BoxGeometry()))
    return {root,update(state){this.state=state},setFinish(){},dispose(){}}
  }}))
  const track=battleTracks.find(t=>t.surface!=='gravel')
  const race=new BattleRace({track,car})
  for(const entry of race.entries)entry.car=models[battleCars.indexOf(entry.car)]
  const root=new T.Group()
  root.add(new T.Mesh(new T.BoxGeometry()))
  root.children[0].layers.enable(waterLayer)
  root.position.set(1,2,-3)
  root.rotation.set(.1,.4,.7)
  const view={world:{lamps:shadowUniforms(track),shallows:{}},ext:{root},scene:new T.Scene(),spray:{clear(){}}}
  await pack.prepare(race)
  pack.bind(view,race)
  const wet=pack.reflection(root,true)
  assert.notEqual(wet,root)
  const panel=wet.children[0]
  assert.equal(panel.layers.isEnabled(0),false)
  assert.equal(panel.layers.isEnabled(waterLayer),true)
  assert.equal(root.children[0].layers.isEnabled(waterLayer),false)
  assert.equal(pack.rivals.length,5)
  assert.ok(pack.rivals.every(m=>m.root.children[0].layers.isEnabled(0)))
  assert.deepEqual(wet.quaternion.toArray(),root.quaternion.toArray())
  assert.deepEqual(wet.position.toArray(),root.position.toArray())
  assert.equal(pack.wetCar.state.condition,race.player.vehicle.condition)
  pack.reflection(root,false)
  assert.equal(wet.visible,false)
  pack.detach()
  assert.equal(panel.layers.isEnabled(0),true)
  assert.equal(view.scene.children.length,0)
  pack.dispose()
})
