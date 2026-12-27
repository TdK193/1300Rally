import {responses,impactForce,impactTwist,knockForce} from './cabinMotion.js'
import {impactPosition} from './impactSound.js'
import {hash} from './variation.js'
import {clamp} from './stages.js'

// The first blow belongs to the obstacle and suspension. Inside, listen
// for the separate stops of the shell, trim and occupant's restraint.
// Cross each extremum once, even if a frame spans several physics steps.
export function cabinRecoil(s){
  const {shock,belt,kick,landing}=responses
  let last,entered,interior
  const recent=new Map()
  function fade(){
    // Let an active seat/trim hit die smoothly on a camera cut. Return
    // through a fresh gain so a quick cut back can't reopen that tail.
    if(!interior)return
    interior.gain.setTargetAtTime(0,s.renderTime??s.ctx.currentTime,.0035)
    interior=null
  }
  function output(){
    const body=s.frameBus??s.roadBus
    if(!s.ctx)return body
    if(!interior){
      interior=s.ctx.createGain()
      interior.connect(body)
    }
    return interior
  }
  function reset(){
    fade()
    last=entered=undefined
    recent.clear()
  }
  function update(v,inside,mic){
    const t=v.elapsed,from=last
    if(!inside||mic||s.muted||!s.level||s.settings?.roadVolume===0){
      if(last!=null)reset()
      return
    }
    last=t
    if(from==null||t<from||t-from>.21){
      fade()
      recent.clear()
      entered=t
      return
    }
    if(t===from)return
    const across=s.field?.across??1,along=s.field?.along??0
    function play(at,mode,back,part,name,seed,gain,pan){
      const phase=back?mode.rebound:mode.peak
      const when=at+phase
      if(when<=from||when>t)return
      const prev=recent.get(part)
      // Opposite wheels can load the same piece of trim in one tick.
      if(prev&&when-prev.when<.085&&gain<=prev.gain*1.35)return
      recent.set(part,{when,gain})
      const weight=Math.abs(mode.sample(phase))/mode.sample(mode.peak)
      const pitch=.88+.2*hash(seed+19)-.065*gain
      const delay=s.renderTime!=null?when-t:0
      s.hit(s.sampler.pick(name,seed),gain*weight,pitch,delay,pan,output(),0)
    }
    for(const e of v.condition?.events||[]){
      if(e.id<=v.recoveredAtStrike||e.at<=entered||e.at>t||e.at+belt.rebound<=from)continue
      const force=impactForce(e)
      if(force<.115)continue
      const seed=1177*e.id+Math.round(120*e.at)+(v.soundSeed||0)
      const {pan}=impactPosition(e,s.field)
      const twist=Math.abs(impactTwist(e))
      const weight=force*(e.breakaway?.69:1)
      const side=Math.abs(e.nx)>.54
      play(e.at,shock,false,'shell','bodyFlex',seed,.68*weight,.84*pan)
      if(weight>.24){
        play(e.at,belt,false,'restraint','webbing',seed+1,
          (.36+.13*Math.abs(e.nz))*weight,.31*pan)
        const trim=side&&!e.glass?'glassRun':e.z<-.5?'fascia':'looseLatch'
        play(e.at,shock,true,'trim',trim,seed+2,(.92+.43*twist)*weight,.87*pan)
      }
      if(weight>.41){
        const stop=hash(seed+11)<.34?'buckle':hash(seed+3)<.54?'looseLatch':'seatRail'
        play(e.at,belt,true,'seat',stop,seed+4,1.65*weight,.49*pan)
      }
    }
    for(const k of v.knocks||[]){
      if(!k||k.time<=entered||k.time>t||k.time+kick.rebound<=from)continue
      const load=knockForce(k)
      if(load<.28)continue
      const seed=1453*k.id+Math.round(120*k.time)+(v.soundSeed||0)
      const pan=.61*clamp(across*k.side+along*(k.front?1:-1),-1,1)
      // A seat already braced by a crash can't slap its rail again
      // at every wheel hop while the driver is still moving forward.
      if(v.condition?.events?.some(e=>e.id>v.recoveredAtStrike&&e.at<=k.time&&
        k.time-e.at<belt.rebound+.06&&impactForce(e)>.41))continue
      const part=hash(seed+37)<.64?'seatRail':k.front?'fascia':'looseLatch'
      play(k.time,kick,false,'seat',part,seed,.32*load,pan)
      if(load>.52&&hash(seed+81)<load)
        play(k.time,kick,true,'trim',k.front?'vent':'buckle',seed+1,.49*load,pan)
    }
    for(const e of v.roadContacts?.events||[]){
      if(e.at<=entered||e.at>t||e.at+landing.rebound<=from)continue
      if(e.kind!=='landing'&&e.kind!=='water')continue
      const seed=1531*e.id+Math.round(120*e.at)+(v.soundSeed||0)
      const pan=.64*clamp(across*e.side+along*(e.front?1:-1),-1,1)
      if(e.kind==='water'){
        if(e.force>.61)play(e.at,landing,false,'restraint','webbing',seed,.118*e.force,.42*pan)
      }else if(e.force>.25){
        play(e.at,landing,false,'shell','bodyFlex',seed,.49*e.force,pan)
        if(e.force>.4)play(e.at,landing,true,'trim',e.front?'fascia':'looseLatch',seed+1,.71*e.force,pan)
      }
    }
  }
  return {update,reset}
}
