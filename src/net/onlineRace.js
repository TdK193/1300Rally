import {Object3D} from 'three'
import {placeCar} from '../photography.js'
import {Vehicle,stepSize,neutralInput} from '../physics.js'
import {settleWreck} from '../runOut.js'
import {updateConditions} from '../forecast.js'
import {driveBot} from '../battle/drivers.js'
import {shareBattleWorld,resolveContacts,circuitDelta,recoverOnTrack,moveBattleWorld,resolveRunOut,visibleAtCut} from '../battle/contact.js'
import {initEntry,Knockout} from '../battle/classification.js'
import {moveBattleParts} from '../battle/race.js'

const coasting=neutralInput()
const shells=Array.from({length:6},()=>new Object3D())

// A shared six-car grid. Seat 0 joins first; the host sends the same car
// list and track to every client. Human seats run on relayed pedal inputs,
// empty seats fall back to the pace driver, so a disconnected peer keeps
// racing on the bot the moment its input stream stops.
export class OnlineRace extends Knockout{
  constructor({cars,track,difficulty=1,seed=1,course=null,climate,localSeat=0,preview=false}){
    const slots=preview?[0,1,2,3,4,5]:[4,0,1,2,3,5]
    const entries=cars.map((car,index)=>{
      const vehicle=new Vehicle(track,car.dynamics,climate,course,car.livery)
      const entry=initEntry(index,slots[index],{car,vehicle,difficulty})
      vehicle.recover(track.length+entry.distance,entry.grid%2?2.4:-2.4)
      entry.station=vehicle.s
      return entry
    })
    super(entries,track.length)
    this.track=track
    this.preview=preview
    this.localSeat=localSeat
    this.player=entries[localSeat]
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
  // Only the local driver's right foot revs during the countdown.
  stage(gas,dt,countdown=null){
    for(const {vehicle:v,index} of this.entries){
      v.countdown=countdown
      v.stage(index===this.localSeat?gas:0,dt)
    }
  }
  recover(entry=this.player){
    const v=entry.vehicle
    if(entry.status!=='racing'||v.condition.failure||entry.recoveryUntil>v.elapsed)return false
    if(!recoverOnTrack(entry,this.entries)){
      entry.waitForGap=this.time+1.25
      return false
    }
    return true
  }
  // Inputs arrive keyed by seat: local pedals, relayed peers, then the bot
  // for anyone whose stream went quiet.
  step(inputs,settings={transmission:'automatic',sensitivity:1}){
    if(this.over)return
    const dt=stepSize,entries=this.entries
    this.tick++
    for(const entry of entries){
      const v=entry.vehicle
      if(entry.status!=='racing'){
        if(this.time-entry.outAt<1.6&&!v.retired)v.advance(coasting,{transmission:'automatic',sensitivity:1},dt)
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
      }else v.advance(input,inputs[entry.index]?settings:{transmission:'automatic',sensitivity:1},dt)
    }
    resolveContacts(entries,dt,this.hit)
    moveBattleParts(entries,dt)
    for(const entry of entries){
      if(entry.status!=='racing')continue
      const v=entry.vehicle
      const delta=circuitDelta(this.track,entry.station,v.s)
      entry.station=v.s
      entry.topSpeed=Math.max(entry.topSpeed,v.speed)
      if(v.condition.failure){
        entry.retirement=v.condition.failure
        continue
      }
      if(entry.missedGate)continue
      const stripe=(entry.laps+1)*this.length
      if(entry.distance+delta>=stripe&&Math.abs(v.offset)>this.track.width*.5+1.66){
        entry.missedGate=true
        entry.distance=stripe-5
      }else this.move(entry,delta,dt)
    }
    this.decide(dt)
  }
  runOut(){
    const vehicles=[]
    for(const e of this.entries){
      const v=e.vehicle
      const visible=visibleAtCut(e,this.time)
      if(v.retired||!visible)settleWreck(v,stepSize)
      else v.advance(coasting,{transmission:'automatic',sensitivity:1},stepSize)
      if(visible)vehicles.push(v)
    }
    moveBattleWorld(vehicles,stepSize)
    resolveRunOut(this.entries,this.time)
    moveBattleParts(this.entries,stepSize,this.time)
  }
}
