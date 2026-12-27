import {clamp} from '../stages.js'
import {perspective} from '../audio.js'
import {rivalContact,rivalSound} from '../contactSound.js'
import {groundSound} from '../surfaceSound.js'
import {fieldMix,now} from '../fieldSound.js'
import {cues} from '../soundBank.js'
import {parts} from './breakage.js'

const sat=x=>clamp(x,0,1)

// Pan in the actual viewing direction, including looking back. Compute
// closing speed in the listener's frame, not from camera orbit motion.
export function relativeSound(rival,player,dx,dz,rightX,rightZ,dy=0){
  const range=Math.hypot(dx,dz,dy),d=Math.max(1.3,range)
  const velocity=v=>{
    if(v.excursion){
      const {x,y=0,z}=v.excursion.velocity
      return x*dx+y*dy+z*dz
    }
    const a=v.field?.heading??v.track.sample(v.s).heading+v.yaw
    const c=Math.cos(a),s=Math.sin(a)
    return (v.u*s+v.v*c)*dx+(v.v*s-v.u*c)*dz
  }
  const closing=clamp(((player?velocity(player):0)-velocity(rival))/d,-76,76)
  const pan=(dx*rightX+dz*rightZ)/d,fade=1-sat((range-44)/30)
  if(!player){
    // The tripod hears every passing car from the very same fixed point.
    const f=perspective({distance:range,radial:closing,pan,front:0})
    return {pan:f.pan,distance:range,rate:f.source,gain:fade*f.gain}
  }
  return {
    pan:clamp(pan*1.1,-.94,.94),
    distance:range,rate:343/(343-closing),
    gain:fade/(1+(range/8.4)**1.56)
  }
}

// Reuse the game's locally mastered combustion and tyre recordings.
// A single fader and low-pass per rival keep five engines underneath the
// player's gearbox and avoid the cost of five full interior audio graphs.
function createVoice(mix,index,start){
  const {sound,bus}=mix
  const context=sound.ctx
  const filter=sound.filter('lowpass',2200,.44)
  const pan=context.createStereoPanner?.()
  if(pan)filter.connect(pan).connect(bus)
  else filter.connect(bus)
  function loop(name,time=start){
    const buffer=sound.voices.clips[name]
    const source=mix.source(buffer),gain=context.createGain()
    gain.gain.value=0
    source.loop=true
    source.connect(gain).connect(filter)
    const turns=cues[name][2]
    // Matching firing phase in the two layers, distinct between cars.
    source.start(time,turns?buffer.duration*(index*.213)/turns:buffer.duration*index*.15)
    return {gain:gain.gain,source,rpm:turns*30/buffer.duration,fresh:true}
  }
  const low=loop('advance'),high=loop('pull'),scrub=loop('scrub')
  let metal,gravel,spray
  return {
    update(e,field,inside,rate,t){
      const v=e.vehicle,c=v.condition
      const {gain,rate:doppler,distance}=field
      const set=(p,x,lag=.037)=>p.setTargetAtTime(x,t,lag)
      const tune=(voice,pitch,lag)=>{
        const param=voice.source.playbackRate
        if(voice.fresh)param.value=rate*doppler*pitch
        else set(param,rate*doppler*pitch,lag)
        voice.fresh=false
      }
      if(pan)set(pan.pan,field.pan,.016)
      const rpm=Math.max(600,v.rpm)
      const cross=sat((rpm-2130)/1780)
      const roll=gain*(inside?.57:1)
      const profile=e.car?.sound
      const induction=profile?.weber?1.18:profile?.sixteenValve?1.13:profile?.twinCarbs?1.07:1
      const rev=roll*(sound.settings?.engineVolume??1)*(.108+.109*v.gas)
        *(1-sat(v.clutch*5)*.51)*(v.spec.pickup?1.13:1)*(1+.47*c.exhaust)*(c.failure?0:1)
      set(filter.frequency,(inside?860:1950)*induction/(1+distance*.029)+320*v.gas)
      tune(low,rpm/low.rpm,.018)
      tune(high,rpm/high.rpm,.018)
      set(low.gain,rev*(1-cross))
      set(high.gain,rev*cross*induction)
      const road=roll*(sound.settings?.roadVolume??1)*groundSound(v)
      const speed=sat(v.speed/110),loose=v.gravel
      let flow=0,wet=0,carried=0
      for(const wheel of v.tyres){
        if(wheel.normal<.08)continue
        flow+=.25*wheel.wash
        wet+=.25*wheel.wet
        carried+=.25*wheel.wet*sat(Math.abs(wheel.speed)/18)
      }
      set(scrub.gain,road*sat(v.speed/40)*sat(v.scrub+v.lockup)*.132*(1-.79*loose)*(1-.45*wet))
      tune(scrub,.86+.26*sat(v.speed/120))
      // Distant rivals need only a motor. Fade the road out in jumps
      // and route the rolling sound through the same positional filter.
      const nearby=road*sat((32-distance)/20)*sat(v.speed/22)
      const sand=nearby*loose*(.074+.11*speed)
      const water=nearby*(.29*flow+.21*v.puddle+.061*carried*speed)
      if(sand>.006)gravel??=loop('stones',t)
      if(gravel){set(gravel.gain,sand);tune(gravel,1)}
      if(water>.006)spray??=loop('spray',t)
      if(spray){set(spray.gain,water,.022);tune(spray,.84+.33*speed)}
      const drag=Math.max(c.tail?.scrape||0,c.grinding||0)
      // Avoid five silent metal loops until a car actually scrapes.
      if(drag>0&&gain>.01)metal??=loop('drag',t)
      if(metal){
        set(metal.gain,roll*(sound.settings?.roadVolume??1)*drag*.235,.022)
        tune(metal,.9+.38*sat(v.speed/105))
      }
    }
  }
}

export class FieldAudio{
  update(sound,view,inside,rate=1,mic=null){
    if(!sound.voices||!sound.running||!view.pack?.race)return this.dispose()
    const {race,rivals}=view.pack
    const t=now(sound),focus=race.player.index,events=race.events?.length??0
    const clock=race.player.vehicle.elapsed
    // A replay can replace the presentation object on every frame. Keep
    // the voice and event cursor by original seat, the mesh by draw slot.
    if(this.mix&&(this.mix.sound!==sound||focus!==this.focus||
      race.time<this.time||race.time-this.time>.45||clock<this.clock||clock-this.clock>.45))this.dispose()
    if(!this.mix){
      this.mix=fieldMix(sound)
      this.lastContact=-Infinity
      this.focus=focus
      this.seats=[]
      for(const {index,vehicle:v} of race.entries){
        // Keep the live racers' firing phases when following a rival.
        const phase=index?index-1:race.entries.length-1
        const voice=index===focus?null:createVoice(this.mix,phase,t)
        this.seats[index]={voice,serial:v.condition.serial,missing:v.condition.missing||0,elapsed:v.elapsed}
      }
      this.events=events
    }
    this.time=race.time
    this.clock=clock
    this.mix.listen(view,mic)
    const {ear:p,rightX,rightZ}=this.mix,clips=sound.voices.clips
    let best
    for(let i=0;i<race.entries.length;i++){
      const entry=race.entries[i]
      const {index,vehicle:v}=entry,c=v.condition
      const old=this.seats[index]
      let pan=0,gain=1,pitch=1,delay=0
      if(old.voice){
        const position=view.pack.rivalModel(index).root.position
        // Use the same height above the chassis origin as PanShot.
        const field=relativeSound(v,mic?null:race.player.vehicle,position.x-p.x,position.z-p.z,
          rightX,rightZ,mic?position.y+.786-p.y:0)
        if(entry.outAt!=null)field.gain*=1-sat((race.time-entry.outAt)/.69)
        old.voice.update(entry,field,inside,rate,t)
        pan=field.pan
        gain=field.gain*(inside?.56:1)
        pitch=field.rate
        delay=field.distance/343
        best=rivalContact(best,v,old.elapsed,this.lastContact,gain,pan,pitch,delay)
        if(c.serial>old.serial&&gain>.02){
          const hit=c.events.at(-1)
          if(hit&&(!hit.carContact||entry.hitBy?.index!==focus)){
            this.mix.hit(hit.glass?clips.glass:clips.dent,gain*.46*sat(hit.delta/6),.86*pitch,delay,pan,rate,t)
          }
        }
      }else if(mic){
        const field=perspective(mic)
        pan=field.pan;gain=field.gain;pitch=field.source;delay=field.delay
      }
      const lost=(c.missing||0)&~old.missing
      if(lost&&gain>.018){
        const side=old.voice||mic?pan:(lost&parts.left?-.77:lost&parts.right?.77:0)
        const lid=lost&(parts.bonnet|parts.boot)
        this.mix.hit(clips.bolt,.56*gain,pitch*(lid?.78:1.13),delay+.027,side,rate,t)
        if(!c.panels?.some(b=>b.knocks&&(lost&b.bit)))
          this.mix.hit(clips.ring,.35*gain,pitch*(lid?.81:1.18),delay+.18,side*.73,rate,t)
      }
      this.mix.panels(v,old.elapsed,inside)
      old.elapsed=v.elapsed
      old.serial=c.serial;old.missing=c.missing||0
    }
    this.mix.playPanels(rate,t)
    if(best){
      rivalSound(this.mix,best,rate,t)
      this.lastContact=best.e.at
    }
    if(events>this.events){
      this.mix.hit(race.winner?.index===focus?clips.green:clips.watch,.59,.9,0,0,rate,t)
    }
    this.events=events
  }
  dispose(at){
    this.mix?.dispose(at)
    this.mix=this.seats=null
  }
}
