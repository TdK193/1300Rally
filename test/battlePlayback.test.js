import test from 'node:test'
import assert from 'node:assert/strict'
import {BattleRace} from '../src/battle/race.js'
import {BattleTape} from '../src/battle/tape.js'
import {BattleReplay} from '../src/battle/playback.js'
import {CircuitMarks} from '../src/battle/marks.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {ChaseClearance} from '../src/chaseClearance.js'
import {ClipFrames,clipPlan} from '../src/clip.js'
import {activeMoment} from '../src/replay.js'

test('two shunts close together each show their own description at the marked step',()=>{
  const peaks=[{tick:120},{tick:211}]
  assert.equal(activeMoment(peaks,30),-1)
  assert.equal(activeMoment(peaks,120),0)
  assert.equal(activeMoment(peaks,211),1)
  assert.equal(activeMoment(peaks,380),-1)
})

function fixture(t){
  const track=battleTracks[1],car=battleCars[0]
  const race=new BattleRace({track,car}),tape=new BattleTape()
  const paths=new CircuitMarks(track)
  for(let i=0;i<850;i++){
    tape.advance(race)
    if(i%4===0)paths.field(race)
  }
  tape.mark(race)
  paths.stamp(5,73,201,101,713)
  const pack={
    race,async prepare(){},detach(){this.race=null},
    bind(view,field){this.race=field;view.chaseHeading=null;paths.clear()}
  }
  const view={world:{paths},car,pack,quality:'medium',budget:{step:2,restart(){}},
    chaseHeading:2.17,chaseClearance:new ChaseClearance(),lastMode:2,
    director(){return {at(){return {mode:2}}}},async setCar(car){this.car=car},async race(){},
    preroll(){paths.clear()},draw(v){
      assert.equal(this.pack.race.player.vehicle,v)
      assert.equal(this.pack.race.player.car,this.car)
      paths.field(this.pack.race)
      this.chaseHeading=.33;this.chaseClearance.reach=.38
    }
  }
  view.chaseClearance.reach=.81
  const ink=paths.capture()
  const replay=new BattleReplay({race,tape,view,pack},{stop(){}},{shake:1},assert.fail,'pause',0,()=>{})
  const doc=globalThis.document
  globalThis.document={body:{classList:{remove(){}}}}
  t.after(()=>{
    paths.dispose()
    if(doc)globalThis.document=doc
    else delete globalThis.document
  })
  replay.pause()
  return {view,paths,replay,race,tape,ink,pack}
}
test('following another driver, exporting a clip and returning restores live tyres, camera and standings',async t=>{
  const {view,replay,race,paths,ink,pack}=fixture(t)
  const original=race.entries.map(e=>[e.distance,e.place,e.contacts,e.vehicle.elapsed])
  replay.goto(440)
  replay.draw(0)
  await replay.follow(3)
  replay.draw(0)
  assert.equal(replay.tick,440)
  assert.equal(view.car,race.entries[3].car)
  assert.equal(view.pack.race.player.index,3)
  const selected=replay.vehicle,now=selected.elapsed,plan=clipPlan(replay.tape,440,5,.5)
  const clip=new ClipFrames(replay,plan)
  for(let i=0;i<plan.frames;i++){
    const frame=clip.draw(i)
    assert.equal(frame.fieldView,view)
    assert.equal(pack.race.entries[0].index,3)
    assert.notEqual(frame.v,selected)
  }
  assert.equal(selected.elapsed,now)
  replay.reader.present(view)
  assert.equal(pack.race.player.vehicle,selected)
  await replay.close()
  assert.equal(view.chaseHeading,2.17)
  assert.equal(view.chaseClearance.reach,.81)
  assert.equal(view.holdChase,true)
  assert.equal(pack.race,race)
  assert.equal(view.car,race.player.car)
  const after=paths.capture()
  assert.ok(after.data.every((byte,i)=>byte===ink.data[i]))
  assert.deepEqual(after.trail,ink.trail)
  assert.equal(after.seconds,ink.seconds)
  assert.deepEqual(race.entries.map(e=>[e.distance,e.place,e.contacts,e.vehicle.elapsed]),original)
})

test('rapid camera switches keep the last requested seat and close safely while changing car',async t=>{
  const {view,replay,race,pack}=fixture(t)
  replay.goto(310)
  replay.draw(0)
  replay.key('KeyE')
  replay.key('KeyE')
  await replay.key('KeyE')
  replay.draw(0)
  assert.equal(replay.tape.seat,3)
  assert.equal(replay.tick,310)
  replay.key('KeyQ')
  await replay.close()
  assert.equal(pack.race,race)
  assert.equal(view.car,race.player.car)
  assert.equal(replay.loading,null)
})
