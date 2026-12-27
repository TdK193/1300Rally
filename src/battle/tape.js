import {clamp} from '../stages.js'
import {exitTime} from '../parts.js'
import {ticksPerSecond as hz,checkpointIndex,sameControls,sampleLine} from '../replay.js'
import {fieldSize} from './classification.js'
import {forkBattle} from './fork.js'
import {BattleHighlights} from './highlights.js'

const span=2*hz
const perSeat=make=>Array.from({length:fieldSize},make)
function keepLine(e,line,cuts,tick,length){
  const v=e.vehicle
  if(line.at(-1)?.tick===tick)line.pop()
  const previous=line.at(-1)
  // The actual car wraps at the timing beam. The line used by the
  // director must keep going forward through zero, even in reverse.
  const s=v.s+Math.round(((previous?.s??e.distance)-v.s)/length)*length
  const pose={tick,s,offset:v.offset,u:v.u,v:v.v,yaw:v.yaw,penalty:e.recoveryUntil}
  if(v.field){
    const {x,y,z,slope,bank}=v.field
    pose.field={x,y,z,slope,bank}
  }
  line.push(pose)
  if(previous&&previous.penalty!==e.recoveryUntil&&cuts.at(-1)!==tick)cuts.push(tick)
}

// One input stream and one immutable checkpoint per pack. All six cars
// are simulated together when read, including the shared broken scenery.
export class BattleTape{
  constructor(seconds=600){
    this.limit=Math.max(2,seconds)*hz
    this.tick=0
    this.chapters=[]
    this.lines=perSeat(()=>[])
    this.cuts=perSeat(()=>[])
    this.moments=new BattleHighlights()
    this.controls=[null]
  }
  get start(){return this.chapters[0]?.tick??0}
  get available(){return (this.tick-this.start)/hz}
  recordLines(race,force=false){
    for(const entry of race.entries){
      const i=entry.index,line=this.lines[i]
      if(force||this.tick%8===0||line.at(-1)?.penalty!==entry.recoveryUntil)
        keepLine(entry,line,this.cuts[i],this.tick,race.length)
    }
  }
  mark(race){
    if(this.sealed)return
    if(!this.chapters.length)this.moments.prime(race)
    this.tick=race.tick
    if(this.chapters.at(-1)?.tick===this.tick)this.chapters.pop()
    this.chapters.push({tick:this.tick,state:forkBattle(race),inputs:[]})
    this.recordLines(race,true)
    // Keep only whole blocks. Bound key spam as well as very long races.
    const start=this.start
    while(this.chapters.length>1&&(this.tick-this.chapters[1].tick>=this.limit||
        this.chapters.length>Math.ceil(this.limit/span)+16))this.chapters.shift()
    if(this.start!==start){
      for(const line of this.lines)line.splice(0,checkpointIndex(line,this.start))
      this.cuts=this.cuts.map(a=>a.filter(t=>t>=this.start))
      this.moments.trim(this.start)
    }
  }
  advance(race,input,settings={}){
    if(this.sealed||race.over)return
    const v=race.player.vehicle
    let block=this.chapters.at(-1)
    if(!block||race.tick-block.tick>=span||block.state.player.vehicle.lights!==v.lights||
        block.state.player.vehicle.wiper.mode!==v.wiper.mode||block.state.player.vehicle.wiper.washes!==v.wiper.washes){
      this.mark(race)
      block=this.chapters.at(-1)
    }
    const last=block.inputs.at(-1)
    if(!last||last.bot!==!input||input&&(!sameControls(last,input)||
        last.sensitivity!==settings.sensitivity||last.transmission!==settings.transmission)){
      block.inputs.push({...input,bot:!input,tick:race.tick,
        sensitivity:settings.sensitivity,transmission:settings.transmission})
    }
    if(this.controls.length<2)this.controls[0]=input
    race.step(this.controls,settings)
    this.tick=race.tick
    this.recordLines(race)
    this.moments.observe(race)
    if(race.player.status!=='racing')this.finish(race)
  }
  finish(race){
    if(this.sealed)return
    this.mark(race)
    this.sealed=true
    this.chapters.at(-1).coast=true
  }
  // Shoot a short continuation from the instant of the decision on the
  // first viewing. Skipping the live outro never shortens a collision.
  extend(){
    if(!this.sealed||this.extended)return
    this.extended=true
    const copy=forkBattle(this.chapters.at(-1).state)
    for(let i=1;i<=span;i++){
      copy.runOut()
      this.tick++
      if(i%8===0)this.recordLines(copy,true)
    }
  }
  reel(seat=0){
    this.extend()
    return new BattleReel(this,seat)
  }
}

export class BattleReader{
  constructor(tape){
    this.tape=tape
    this.tick=-1
    this.controls=[null]
  }
  atTick(tick){
    const t=this.tape
    if(!t.chapters.length)return null
    tick=clamp(Math.round(tick),t.start,t.tick)
    const b=t.chapters[checkpointIndex(t.chapters,tick)]
    if(b!==this.chapter||this.tick>tick){
      this.chapter=b
      this.tick=b.tick
      this.race=forkBattle(b.state)
      this.index=0
    }
    while(this.tick<tick){
      if(b.coast)this.race.runOut()
      else{
        if(b.inputs[this.index+1]?.tick<=this.tick)this.index++
        const command=b.inputs[this.index]
        this.controls[0]=command.bot?null:command
        this.race.step(this.controls,command)
      }
      this.tick++
    }
    return this.race
  }
}

// A per-driver strip for the standard transport, clip encoder and lens
// scout. Camera order is independent of the order used by the solver.
class BattleReel{
  constructor(tape,seat){
    this.battle=tape
    this.seat=seat
    const race=tape.chapters.at(-1).state
    this.entries=race.entries
    this.decision=tape.sealed?race.time:Infinity
    this.start=tape.start
    const exit=this.entries[seat].outAt
    this.tick=seat&&exit!=null&&this.decision-exit>=exitTime?Math.min(tape.tick,Math.round((exit+1.55)*hz)):tape.tick
    this.available=(this.tick-this.start)/hz
    this.trace=tape.lines[seat]
    this.cuts=tape.cuts[seat].filter(t=>t<this.tick)
    this.moments=tape.moments
    this.chapters=[{state:tape.chapters[0].state.entries[seat].vehicle}]
  }
  sample(tick,seat=this.seat){
    const exit=this.entries[seat].outAt
    if(exit!=null&&seat!==this.seat&&Math.min(tick/hz,this.decision)-exit>=exitTime)return null
    return sampleLine(this.battle.lines[seat],tick)
  }
  reader(){return new SeatReader(this)}
}

class SeatReader{
  constructor(reel){
    this.reel=reel
    this.reader=new BattleReader(reel.battle)
  }
  atTick(tick){
    const {seat}=this.reel,race=this.reader.atTick(Math.min(tick,this.reel.tick))
    if(this.source!==race){
      this.source=race
      const player=race.entries[seat]
      this.field={player,entries:[player,...race.entries.filter(e=>e!==player)],events:race.events}
    }
    this.field.time=race.time
    this.field.winner=race.winner
    return this.field.player.vehicle
  }
  present(view){view.pack.race=this.field}
}
