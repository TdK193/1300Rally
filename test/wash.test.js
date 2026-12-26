import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vehicle,neutralInput} from '../src/physics.js'
import {stages} from '../src/stages.js'
import {cars} from '../src/cars/index.js'
import {WiperDrive} from '../src/wipers.js'
import {RallyTape,TapeReader} from '../src/replay.js'
import {DropField} from '../src/cars/dacia1300/beads.js'
import {glassUniforms,loadScreen} from '../src/cars/dacia1300/screenSoil.js'
import {BattleRace} from '../src/battle/race.js'
import {BattleTape,BattleReader} from '../src/battle/tape.js'
import {resolveContacts} from '../src/battle/contact.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'

test('washer pre-wets the pane and powers two cycles in Off without changing the saved mode',()=>{
  const w=new WiperDrive(),u=glassUniforms()
  w.cycle();w.cycle();w.deposit(.8)
  assert.ok(w.wash())
  assert.equal(w.wash(),false)
  w.step(.16,14)
  assert.equal(w.turns,0)
  assert.equal(w.cleared,.8)
  w.step(.21,14)
  loadScreen(u,{screen:w,sweep:w.turns,rainClock:w.clock})
  assert.equal(u.glassSoil.value.y,.8)
  assert.ok(u.glassSoil.value.z<.25)
  assert.ok(u.glassPass.value.y<1&&u.glassPass.value.x<.052)
  w.step(4,14)
  assert.equal(w.turns,2)
  assert.equal(w.strokes,4)
  assert.equal(w.mode,2)
  assert.equal(w.running,false)
  assert.equal(w.edge,.8)
  assert.ok(w.cleared<.01)
  assert.equal(w.ahead,w.cleared)
})
test('paired washer jets make beads in dry conditions that the real sweep removes',()=>{
  const field=new DropField(),w=new WiperDrive()
  w.wash()
  const tick=()=>{w.step(.01,16);field.advance(0,w.clock,w.turns,16,0,1,w.washAt)}
  for(let i=0;i<17;i++)tick()
  for(const dir of [-1,1])assert.ok(field.drops.filter(d=>d.radius&&(d.x-.34)*dir>0).length>65)
  for(let i=0;i<182;i++)tick()
  // A few of the beads outside the arcs can roll back down under gravity.
  const remaining=field.drops.filter(d=>d.radius)
  assert.ok(remaining.length>0&&remaining.length<60)
  assert.ok(remaining.filter(d=>[d.left,d.right].some(a=>a>=.051&&a<=1.769)).length<6)
})
test('cutting the wet shoulder dirties the glass and stays in the tape across a wash and a recovery',()=>{
  const v=new Vehicle(stages[0],cars[0].dynamics)
  v.u=22
  for(const t of v.tyres)Object.assign(t,{speed:22,vx:22,normal:1,loose:0,shoulder:0,wet:0})
  v.film.advance(v,1)
  assert.equal(v.wiper.edge,0)
  Object.assign(v.tyres[2],{shoulder:1,loose:1,wet:1})
  v.waterByWheel[2]=1
  v.film.advance(v,1)
  v.recover(65)
  assert.ok(v.wiper.edge>.3)
  const tape=new RallyTape(),states=[]
  for(let i=0;i<420;i++){
    if(i===74)v.wiper.wash()
    tape.advance(v,neutralInput())
    states.push({...v.wiper})
  }
  const reader=new TapeReader(tape)
  for(const tick of [413,112,38,75,215])assert.deepEqual({...reader.atTick(tick).wiper},states[tick-1])
})
test('mud from a car ahead reaches only following glass, including in a Battle tape',()=>{
  const race=new BattleRace({track:battleTracks[0],car:battleCars[0],seed:711})
  const v=race.player.vehicle,other=race.entries.find(x=>x!==race.player).vehicle
  v.recover(36);other.recover(42)
  v.u=other.u=21;v.gravel=other.gravel=1
  resolveContacts(race.entries,1/120)
  assert.ok(v.wiper.cleared>0)
  assert.equal(other.wiper.cleared,0)
  const tape=new BattleTape()
  const states=[]
  for(let i=0;i<230;i++){
    if(i===27)v.wiper.wash()
    tape.advance(race,neutralInput())
    states.push({...v.wiper})
  }
  const reader=new BattleReader(tape)
  for(const tick of [182,8,103,221])assert.deepEqual({...reader.atTick(tick).player.vehicle.wiper},states[tick-1])
})
