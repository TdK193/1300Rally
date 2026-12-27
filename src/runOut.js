import {swingDoors} from './doorDamage.js'
import {moveCarrier} from './carrier.js'
import {moveKegs} from './kegLoad.js'
import {moveDebris} from './debris.js'
import {moveShed} from './droppedWheel.js'
import {movePanels} from './droppedPanel.js'
import {clamp} from './stages.js'
import {liaisonLength} from './liaison.js'
import {updateConditions} from './forecast.js'

// Keep the clock for detached parts running on the stopped shell. Battle
// integrates all six sets together, once per tick, including old wrecks.
export function settleWreck(v,dt){
  v.elapsed+=dt
  updateConditions(v)
  v.history.land(v.elapsed)
  v.impact=Math.max(0,v.impact-2.7*dt)
  v.condition.grinding=v.condition.tail.scrape=0
  v.wiper.step(dt,0,v.cover)
  v.film.advance(v,dt,false)
  swingDoors(v,dt)
  if(v.carrier)moveCarrier(v,dt)
  if(v.kegs)moveKegs(v,dt)
  if(v.sharedWorld)return
  moveDebris(v,dt)
  if(v.condition.shed)moveShed(v,dt)
  if(v.condition.panels)movePanels(v,dt)
  // The retired car is held by the brakes even when a panel hits it.
  v.u=v.v=v.rate=0
}

const manual={transmission:'manual',sensitivity:1}
const sat=x=>clamp(x,0,1)
// A private continuation of the last scored tick, shared by the rally
// finish film, replay and exported clips. The 182 m liaison is untimed.
export function coast(v,dt,seconds,previous){
  if(v.retired){settleWreck(v,dt);return v.yaw}
  if(v.finished){
    const road=v.track.measuredRoad??v.track
    v.track={...road,length:road.length+liaisonLength-9,measuredRoad:road}
  }
  const aim=v.track.sample(v.s+clamp(Math.abs(v.u)*.63,3.8,16))
  const yaw=v.yaw,turn=aim.heading-v.track.sample(v.s).heading-yaw
  const error=Math.atan2(Math.sin(turn),Math.cos(turn))
  const steer=clamp(1.76*error-.121*v.offset-.037*v.v-.18*(yaw-previous)*(1/dt),-.68,.68)
  const t=sat((seconds-.38)/(1.12-.38))
  const brake=(.32+.34*sat((v.speed-64)/86))*(t**2*(3-2*t))
  v.advance({turn:steer,gas:0,brake,hand:false,shift:0,analog:true},manual,dt)
  return yaw
}
