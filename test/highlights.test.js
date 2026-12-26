import test from 'node:test'
import assert from 'node:assert/strict'
import {Object3D,PerspectiveCamera} from 'three'
import {editHighlights,clipTime,HighlightFilm} from '../src/highlights.js'
import {controlsFooter} from '../src/menus.js'
import {stages} from '../src/stages.js'
import {cars} from '../src/cars/index.js'
import {Vehicle} from '../src/physics.js'
import {RallyTape,ticksPerSecond as hz} from '../src/replay.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {BattleRace} from '../src/battle/race.js'
import {BattleTape} from '../src/battle/tape.js'
import {raceWeather} from '../src/forecast.js'
import {driverInput} from '../tools/pilot.js'
import {placeCar} from '../src/photography.js'
import {crowdInShot} from '../src/director.js'

const peak=(kind,tick,value,seat)=>({kind,tick,value,seat})
test('a waving spectator on the path rejects the shot, without blocking the crane or opposite verge',()=>{
  const crowd={groups:[{homes:[{x:5,y:2,z:5}],ids:[0]}],people:[{flag:true}]}
  const path=[{x:0,y:2.74,z:2},{x:0,y:2.74,z:7}]
  assert.equal(crowdInShot(crowd,{x:8,y:3.1,z:4},path),true)
  assert.equal(crowdInShot(crowd,{x:8,y:9,z:4},path),false)
  assert.equal(crowdInShot(crowd,{x:-8,y:3.1,z:4},path),false)
})
const tape={start:220,resultTick:3200,tick:3600,cuts:[570,1300],moments:{peaks:[
  peak('speed',660,140),peak('speed',1011,119),peak('speed',1700,138),
  peak('slide',20,49),peak('slide',432,18),peak('slide',580,31),
  peak('loss',912,1,1),peak('roll',1141,1),peak('impact',1135,107),
  peak('air',2170,.61),peak('spray',2860,1.3),peak('roll',3230,2)]}}
test('a short reel picks the driver’s best drift, roll and jump without crossing a recovery',()=>{
  const clips=editHighlights(tape)
  assert.deepEqual(clips.map(c=>c.tick),[580,1141,2170])
  assert.equal(clips[0].start,570)
  assert.ok(clips[1].end<1300)
  assert.equal(clips[0].detail,'31°')
  assert.equal(clips[2].detail,'0.61 s')
  assert.ok(clips.at(-1).out<=10)
  assert.deepEqual(editHighlights(tape),clips)
  assert.ok(tape.moments.peaks.every(p=>!('end' in p)))
  const single=editHighlights({...tape,moments:{peaks:tape.moments.peaks.slice(0,6)}})
  assert.deepEqual(single.map(c=>c.kind),['slide'])
})
test('speed ramps land on the recorded peak and both endpoints at any playback frame rate',()=>{
  for(const clip of editHighlights(tape)){
    assert.equal(clipTime(clip,clip.in).tick,clip.start)
    assert.equal(clipTime(clip,clip.out).tick,clip.end)
    assert.deepEqual(clipTime(clip,clip.in+clip.centre),{tick:clip.tick,rate:clip.rate})
    for(const fps of [20,30,60,144]){
      let last=clip.start
      for(let t=clip.in;t<clip.out;t+=1/fps){
        const {rate,tick}=clipTime(clip,t)
        assert.ok(tick>=last&&tick<=last+Math.ceil(hz/fps))
        assert.ok(rate<=1&&rate>=clip.rate)
        last=tick
      }
    }
  }
  const short=editHighlights({...tape,start:3199,retired:true})
  assert.equal(short[0].kind,'retired')
  assert.equal(short[0].tick,3200)
})
test('manual highlights are offered after classification including a retirement but never on a normal pause',()=>{
  for(const page of ['podium','results','pause'])assert.match(controlsFooter(page,true,cars[0],true),/data-act="highlights"/)
  assert.doesNotMatch(controlsFooter('pause',true,cars[0]),/highlights/)
})
function play(reel){
  const film=new HighlightFilm(reel,reel.battle?'podium':'results',2)
  assert.match(film.markup(),/Highlights/)
  const c=new PerspectiveCamera(60,1.78),car=new Object3D(),world={ground:()=>0},field=[],title={}
  const ui={querySelector:s=>s==='.reelTitle'?title:{},style:{setProperty(){}}}
  const audio={stop(){},update(v,s,m,mic,rate){assert.ok(rate<=1&&rate>0)}}
  const view={world,car,pack:{},preroll:(t,tick,reader)=>reader.atTick(tick),draw(v,m,dt,shake,lens){
    assert.ok(dt>=0&&Number.isFinite(v.climate.rain))
    if(reel.battle)assert.equal(this.pack.race.player.vehicle,v)
    if(lens){
      placeCar(car,v)
      lens.place(c,car,v,world)
      assert.ok(Number.isFinite(c.fov)&&lens.mic.distance>2)
    }
    field.push([v.s,v.elapsed,v.climate.rain])
  }}
  for(const clip of film.clips){
    film.render(view,audio,ui,0)
    assert.ok(title.textContent.includes(clip.title))
    film.clock=clip.in+clip.centre
    film.render(view,audio,ui,.016)
    assert.equal(film.tick,clip.tick)
    assert.equal(film.next(),clip===film.clips.at(-1))
  }
  return field
}
test('viewing a stage finish twice leaves the driver, weather and tape unchanged',()=>{
  const t=stages[1],v=new Vehicle(t,cars[1].dynamics,raceWeather(t,true)),tape=new RallyTape()
  v.recover(t.length-126)
  v.u=19
  v.gear=3
  for(const tyre of v.tyres)tyre.speed=v.u
  while(!v.finished&&!v.retired&&tape.tick<1500)tape.advance(v,driverInput(v,23))
  assert.ok(v.finished)
  const before=[v.time,v.s,v.climate.rain,tape.tick,tape.moments.peaks.length]
  const reel=tape.reel(v)
  assert.deepEqual(play(reel),play(reel))
  assert.deepEqual([v.time,v.s,v.climate.rain,tape.tick,tape.moments.peaks.length],before)
})
test('a sealed Battle film restores the actual six-car pack for every camera cut',()=>{
  const t=battleTracks[0],race=new BattleRace({track:t,car:battleCars[0],seed:305,climate:raceWeather(t,true)})
  const tape=new BattleTape()
  for(let i=0;i<8*hz;i++)tape.advance(race)
  tape.finish(race)
  const before=race.entries.map(e=>e.vehicle.s)
  const reel=tape.reel()
  assert.ok(reel.moments.peaks.some(p=>p.seat===0&&p.kind==='speed'))
  assert.deepEqual(play(reel),play(tape.reel()))
  assert.deepEqual(race.entries.map(e=>e.vehicle.s),before)
})
