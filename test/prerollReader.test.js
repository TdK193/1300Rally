import test from 'node:test'
import assert from 'node:assert/strict'
import {RallyRenderer} from '../src/render.js'
import {BattleRace} from '../src/battle/race.js'
import {BattleTape} from '../src/battle/tape.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {ReplaySession} from '../src/replayMenu.js'
import {ClipFrames} from '../src/clip.js'
import {neutralInput} from '../src/physics.js'

test('scrubbing and clip cuts use the final warm-up step as the displayed six-car frame',()=>{
  const race=new BattleRace({track:battleTracks[0],car:battleCars[6],seed:324})
  const tape=new BattleTape(),input={...neutralInput(),gas:1,analog:true}
  for(let i=0;i<710;i++){
    if(i===320){assert.ok(race.recover());tape.mark(race)}
    tape.advance(race,input)
  }
  tape.mark(race)
  const reel=tape.reel(),headers=[],shots=[]
  let last
  const view={budget:{step:0},pack:{},quality:'medium',r:{domElement:{}},
    world:{paths:{clear(){},field(field){last=field.player.vehicle}}},
    spray:{clear(){},update(){},flecks:{uniforms:{drift:{value:{set(){}}}}}},
    preroll:RallyRenderer.prototype.preroll,
    director(){return {at:tick=>({mode:2,shot:tick<320?'grid':'roadside'})}},
    draw(v,mode,dt,shake,shot){
      assert.equal(last,v)
      assert.equal(this.pack.race.player.vehicle,v)
      const tick=Math.round(v.elapsed*120),expected=reel.reader()
      assert.deepEqual(v,expected.atTick(tick))
      assert.deepEqual(this.pack.race.entries,expected.field.entries)
      headers.push(tick);shots.push(shot)
    }}
  const replay=new ReplaySession(reel,view,{stop(){}},{shake:1},assert.fail,'pause',0)
  replay.pause()
  for(const t of [505,234,320,319]){replay.goto(t);replay.draw(0)}
  const clip=new ClipFrames(replay,{start:318,step:4,rate:1})
  clip.draw(0);clip.draw(1)
  assert.deepEqual(headers,[505,234,320,319,318,322])
  assert.deepEqual(shots,['roadside','grid','roadside','grid','grid','roadside'])
  assert.equal(replay.reader.source.tick,319)
  assert.equal(race.tick,710)
})
