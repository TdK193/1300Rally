import {Object3D} from 'three'
import {placeCar} from '../photography.js'
import {Vehicle,stepSize,neutralInput} from '../physics.js'
import {settleWreck} from '../runOut.js'
import {moveShed} from '../droppedWheel.js'
import {movePanels,resolvePanels} from '../droppedPanel.js'
import {localWeather} from '../climate.js'
import {updateConditions} from '../forecast.js'
import {battleCars} from './cars.js'
import {driveBot} from './drivers.js'
import {shareBattleWorld,resolveContacts,circuitDelta,recoverOnTrack,moveBattleWorld,resolveRunOut,visibleAtCut} from './contact.js'
import {fieldSize,frontRow,initEntry,Knockout} from './classification.js'

const automatic={transmission:'automatic',sensitivity:1}
const coasting=neutralInput()

// Loose parts can change the cars' momentum, but don't translate the
// cars. Reuse all six positions for the entire contact pass.
const shells=Array.from({length:fieldSize},()=>new Object3D())
export function moveBattleParts(entries,dt,decisionTime){
  let placed=false,active=false
  for(const {vehicle:v} of entries){
    const {shed,panels}=v.condition
    if(!shed&&!panels)continue
    if(!placed){
      for(const e of entries)placeCar(shells[e.index],e.vehicle)
      placed=true
    }
    if(shed)moveShed(v,dt,entries,true,shells,decisionTime)
    if(panels&&movePanels(v,dt,entries,true,shells,decisionTime))active=true
  }
  if(!active)return
  for(let i=0;i<entries.length;i++){
    const a=entries[i].vehicle
    if(!a.condition.panels)continue
    for(let j=i;j<entries.length;j++){
      const b=entries[j].vehicle
      if(b.condition.panels)resolvePanels(a,b,dt)
    }
  }
}

// Pick without replacement. A rematch keeps the field, a fresh visit to
// the paddock brings different opponents. No randomness in the solver.
export function lineUp(car,seed){
  const pool=battleCars.filter(c=>c!==car)
  const roster=[car]
  while(roster.length<fieldSize){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    roster.push(...pool.splice(Math.floor(seed/4294967296*pool.length),1))
  }
  return roster
}

export class BattleRace extends Knockout{
  constructor({track,car,difficulty=1,seed=1,course=null,climate=localWeather(track),preview=false}){
    const slots=preview?[0,1,2,3,4,5]:[4,0,1,2,3,5]
    const entries=lineUp(car,seed).map((car,index)=>{
      const vehicle=new Vehicle(track,car.dynamics,climate,course,car.livery)
      const entry=initEntry(index,slots[index],{car,vehicle,difficulty})
      vehicle.recover(track.length+entry.distance,entry.grid%2?2.4:-2.4)
      entry.station=vehicle.s
      return entry
    })
    super(entries,track.length)
    this.track=track
    this.preview=preview
    this.player=entries[0]
    this.difficulty=difficulty
    this.tick=0
    this.hit=this.recordHit.bind(this)
    shareBattleWorld(entries)
  }
  recordHit(a,b,speed){
    for(const entry of [a,b]){
      if(this.time-(entry.hitAt??-1)>.38)entry.contacts++
      entry.hitAt=this.time
      entry.hitSpeed=speed
      entry.hitBy=entry===a?b:a
    }
    this.onHit?.(a,b,speed)
  }
  stage(gas,dt,countdown=null){
    for(const {vehicle:v,index} of this.entries){
      v.countdown=countdown
      v.stage(index?.44+.17*Math.sin(v.wiper.clock*(4+index*.8)+index):gas,dt)
    }
  }
  recover(entry=this.player){
    const v=entry.vehicle
    if(entry.status!=='racing'||v.condition.failure||entry.recoveryUntil>v.elapsed)return false
    if(!recoverOnTrack(entry,this.entries)){
      // Another car is about to pass. Hold a *request*, never stop
      // physics or place two bodies on the same piece of road.
      entry.waitForGap=this.time+1.25
      return false
    }
    return true
  }
  // Inputs keyed by seat keep scoring, contacts and the physics clock
  // independent from where each driver's controls come from.
  step(inputs,settings=automatic){
    if(this.over)return
    const dt=stepSize,entries=this.entries
    this.tick++
    for(const entry of entries){
      const v=entry.vehicle
      if(entry.status!=='racing'){
        if(this.time-entry.outAt<1.6&&!v.retired)v.advance(coasting,automatic,dt)
        else settleWreck(v,dt)
        continue
      }
      v.countdown=0
      if(entry.missedGate||entry.waitForGap>this.time)recoverOnTrack(entry,entries)
      const input=inputs[entry.index]??driveBot(entry,entries,dt)
      if(entry.recoveryUntil>v.elapsed&&!v.condition.failure&&!v.excursion){
        v.stage(0,dt)
        v.elapsed+=dt
        updateConditions(v)
      }else v.advance(input,inputs[entry.index]?settings:automatic,dt)
    }
    resolveContacts(entries,dt,this.hit)
    // Eliminated cars still own live wreckage in the shared world.
    moveBattleParts(entries,dt)
    for(const entry of entries){
      if(entry.status!=='racing')continue
      const v=entry.vehicle
      const delta=circuitDelta(this.track,entry.station,v.s)
      entry.station=v.s
      entry.topSpeed=Math.max(entry.topSpeed,v.speed)
      // Check the whole tick, including impacts, before recording a lap.
      if(v.condition.failure){
        entry.retirement=v.condition.failure
        continue
      }
      if(entry.missedGate)continue
      const stripe=(entry.laps+1)*this.length
      // Match the bridge legs in world/circuit.js, including both shoulders.
      // A wide miss returns to the front grid row as soon as traffic clears.
      if(entry.distance+delta>=stripe&&Math.abs(v.offset)>this.track.width*.5+1.66){
        entry.missedGate=true
        entry.distance=stripe+frontRow
      }else this.move(entry,delta,dt)
    }
    this.decide(dt)
  }
  // After the cut keep the visible cars solid. Classification and
  // timing stay frozen even if the winner crashes during the shot.
  runOut(){
    const vehicles=[]
    for(const e of this.entries){
      const v=e.vehicle
      const visible=visibleAtCut(e,this.time)
      if(v.retired||!visible)settleWreck(v,stepSize)
      else v.advance(coasting,automatic,stepSize)
      if(visible)vehicles.push(v)
    }
    moveBattleWorld(vehicles,stepSize)
    resolveRunOut(this.entries,this.time)
    moveBattleParts(this.entries,stepSize,this.time)
  }
}
