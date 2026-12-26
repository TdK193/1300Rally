import test from 'node:test'
import assert from 'node:assert/strict'
import {Object3D} from 'three'
import {Slipstream} from '../src/world/slipstream.js'
import {raceWeather,forecastAt} from '../src/forecast.js'
import {stages} from '../src/stages.js'

test('the verge responds to actual motion including side slip, reverse and rivals, then relaxes',()=>{
  const root=new Object3D(),profile=raceWeather(stages[2]),wake=new Slipstream(profile)
  const v={u:0,v:0,heave:1.04},pose={rainClock:10,time:8},u=wake.uniforms
  root.position.set(13,0,9)
  wake.update(profile,pose,root,v)
  assert.equal(u.wakeCount.value,0)
  v.v=-26
  wake.update(profile,pose,root,v)
  assert.equal(u.wakeCount.value,1)
  assert.deepEqual(u.wakeBody.value[0].toArray().slice(0,3),[13,1.69,9])
  assert.equal(u.wakeFlow.value[0].x,-1)
  assert.ok(u.wakeBody.value[0].w>.97)
  assert.ok(u.wakeFlow.value[0].w>18)
  const pack={race:{entries:[{},...Array.from({length:5},()=>({vehicle:{u:-14,v:0},outAt:null}))],time:20},
    rivals:Array.from({length:5},()=>({root:new Object3D()}))}
  wake.update(profile,pose,root,v,pack)
  assert.equal(u.wakeCount.value,6)
  assert.equal(u.wakeFlow.value[2].y,1)
  pack.race.entries[1].outAt=18
  pack.rivals[1].root.visible=false
  wake.update(profile,pose,root,{u:0,v:0},pack)
  assert.equal(u.wakeCount.value,3)
  wake.update(profile,pose,root)
  assert.equal(u.wakeCount.value,0)
})
test('gust phase is continuous through a varying wind and stable through reverse replay',()=>{
  const plan=raceWeather(stages[2],true),wake=new Slipstream(plan)
  const sample=time=>{
    wake.update(forecastAt(plan,time),{time,rainClock:time+3})
    return wake.uniforms.windPhase.value
  }
  const a=sample(51)
  assert.ok(sample(51.01)-a<.12)
  sample(0)
  assert.equal(sample(51),a)
})
