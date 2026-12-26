import test from 'node:test'
import assert from 'node:assert/strict'
import {stages,stagePoint} from '../src/stages.js'
import {Vehicle,stepSize} from '../src/physics.js'
import {cars} from '../src/cars/index.js'
import {localWeather} from '../src/climate.js'
import {contactCourse} from '../src/looseRoad.js'
import {waterSurvey,sampleWater} from '../src/hydrology.js'
import {RallyTape,TapeReader,forkVehicle,ticksPerSecond as hz} from '../src/replay.js'
import {RaceFilm} from '../src/raceFilm.js'
import {coast} from '../src/runOut.js'
import {ClipFrames} from '../src/clip.js'

// Compare the contact patches and the water they launch. Copy all mutable
// samples because a reader advances the same vehicle between frames.
function samples(v){
  return {s:v.s,u:v.u,v:v.v,offset:v.offset,yaw:v.yaw,wetness:v.wetness,
    arch:v.film.arch.slice(),water:v.film.water.slice(),wave:v.film.surges.slice(),
    tyres:v.tyres.map(t=>[t.station,t.across,t.wet,t.water,t.depth,t.freeDepth,t.lift,t.waterDrag])}
}

function surface(track,copy,damage,legacy,stations){
  assert.equal(waterSurvey(copy),waterSurvey(track))
  for(const s of stations)for(const d of [-2.53,-.705,0,1.676,2.52]){
    const p=stagePoint(track,s,d)
    const height=road=>contactCourse({track:road,damage},{s}).ground(p.x,p.z)
    assert.equal(height(copy),height(track))
    for(const wet of [0,.82,1]){
      const before={},now={}
      sampleWater(legacy,s,d,wet,0,before)
      sampleWater(copy,s,d,wet,0,now)
      assert.deepEqual(now,before)
    }
  }
}

for(const track of stages.slice(0,2))test(track.name+' approach, finish and clip seeks use the original wet road at both quality levels',()=>{
  const entry={...track,entryLimit:-80},exit={...track,length:track.length+173}
  const times=[0,24,80,170,294,370,402]
  let damp=0
  for(const wetness of [1,0]){
    const climate={...localWeather(track),wetness,rain:.6*wetness}
    const v=new Vehicle(track,cars[0].dynamics,climate)
    const intro=new RaceFilm('start',v).reader
    // Same 120 Hz inputs as the movie, using the old independent approach
    // survey as a control. Compare both forward playback and rewinds.
    const {tape}=intro
    const chapters=tape.chapters.map(b=>({...b,state:Object.assign(forkVehicle(b.state),{track:entry})}))
    const legacy=new TapeReader({...tape,start:tape.start,chapters})
    for(const t of [...times,511,36,255]){
      const seen=intro.atTick(t)
      assert.deepEqual(samples(seen),samples(legacy.atTick(t)))
      assert.equal(seen.climate,climate)
    }
    if(wetness)surface(track,intro.vehicle.track,v.damage,entry,[-71.3,-28,-12,-.15,0])
    // The right-hand wheel tracks run through water on both exits.
    v.recover(track.length,1.3)
    v.u=25
    v.gear=3
    v.rpm=v.wheelRpm(v.u,3)
    for(const wheel of v.tyres)wheel.speed=v.u
    const source=new RallyTape()
    source.mark(v)
    const reel=source.reel(v),reader=new TapeReader(reel)
    const old=forkVehicle(v),expected=new Map()
    old.track=exit
    let yaw=old.yaw
    for(let i=0;i<=reel.tick;i++){
      if(times.includes(i))expected.set(i,samples(old))
      if(i<reel.tick)yaw=coast(old,stepSize,i/hz,yaw)
    }
    for(const t of [...times,80,402,24,370]){
      const seen=reader.atTick(t)
      assert.deepEqual(samples(seen),expected.get(t))
      if(wetness)damp+=seen.tyres.filter(w=>w.water>0).length
      else assert.ok(seen.tyres.every(w=>w.depth===0&&w.water===0))
    }
    if(wetness)surface(track,reader.vehicle.track,v.damage,exit,[0,.15,26,88,173].map(x=>x+track.length))
    for(const quality of ['high','low']){
      const view={quality,frame:0,draw(){this.frame++},preroll(){}}
      const clip=new ClipFrames({view,tape:reel,index:2,settings:{}},{start:0,step:2,rate:.5})
      for(const t of times)assert.deepEqual(samples(clip.draw(t/2).v),expected.get(t))
      assert.equal(view.frame,times.length+(quality==='high'?3:0))
    }
  }
  assert.ok(damp>0)
})
