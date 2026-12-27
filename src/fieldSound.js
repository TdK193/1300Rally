import {clamp} from './stages.js'
import {parts} from './parts.js'

export const now=sound=>sound.renderTime??sound.ctx.currentTime

// The first face slap gives way to shorter corner taps. The bounce number
// lives on the physics event so skipped frames and film seeks keep the take.
function metal(c,bit,index){
  if(bit===parts.bonnet||bit===parts.boot)
    return !index?c.sheetFlex:index%2?c.edgeTap:c.panelSkip
  if(bit===parts.front||bit===parts.back)
    return !index?c.beamRock:index%2?c.bracketHit:c.edgeTap
  return index%2?c.panelSkip:c.bracketHit
}

function playKnock(mix,{b,k,level,pan,delay},rate,t){
  const c=mix.sound.voices.clips
  const pitch=clamp((12/b.mass)**.21,.85,1.31)*(1+.058*Math.sin(k.at*87+(b.bit??b.slot)))
  const layer=(clip,factor,tune,lag=0)=>mix.hit(clip,level*factor,pitch*tune,delay+lag,pan,rate,t)
  const index=k.index??0
  const edge=b.cargo?c.ring:metal(c,b.bit,index)
  switch(k.material){
    case 'steel':
      layer(edge,.48,1.01)
      layer(c.loose,.29,1.04,.004)
      layer(c.ring,.23,1.15,.009)
      break
    case 'wood':case 'post':case 'sign':
      layer(c.clunk,.62,1.24)
      layer(c.snap,.27,.87,.008)
      break
    case 'bale':
      layer(c.earth,.25,1.28)
      layer(edge,.16,.9,.018)
      break
    case 'dirt':case 'earth':
      layer(c.earth,.29,1.28)
      layer(edge,.33,.94,.003)
      layer(index%2?c.grit:c.gravelKick,.27,1.07,.014)
      break
    default:
      layer(edge,.72,1.02)
      layer(c.drop,.22,1.23,.006)
  }
}

// Keep remote sources out of the selected car's direct channel. That channel
// already applies its own distance, Doppler, pan and propagation delay.
export function fieldMix(sound){
  const ctx=sound.ctx,bus=ctx.createGain(),sources=new Map()
  let closed=false,best,last=-Infinity
  bus.connect(sound.vehicleBus)
  if(sound.fieldSend)bus.connect(sound.fieldSend)
  function source(buffer,scheduled=-1){
    const src=ctx.createBufferSource()
    src.buffer=buffer
    sources.set(src,scheduled)
    src.onended=()=>{
      sources.delete(src)
      // Rally has no continuous field motors. A quiet interval between
      // bounces must leave the return connected until the next stop.
      if(closed&&!sources.size)bus.disconnect()
    }
    return src
  }
  const engines=[]
  return {
    sound,bus,source,engines,
    listen(view,mic){
      this.ear=mic?view.cam.position:view.ext.root.position
      this.height=this.ear.y+(mic?0:.786)
      if(mic?.listener){
        const {track,s,yaw}=mic.listener
        const h=track.sample(s).heading+yaw
        this.rightX=Math.cos(h);this.rightZ=Math.sin(h)
      }else{
        const m=view.cam.matrixWorld.elements
        this.rightX=m[0];this.rightZ=m[2]
      }
    },
    // Physics records world-space contact points even if the donor has
    // driven on or retired. Pick the strongest audible impact across the
    // whole field, leaving room for the original shunt and engine.
    panels(v,previous,inside,bodies=v.condition.panels){
      const {elapsed}=v
      if(!bodies||!(elapsed>previous)||elapsed-previous>.23)return
      // Each panel retains its last four hits. Once the part is still,
      // only the newest timestamp needs checking.
      for(const b of bodies)for(let i=(b.knocks?.length??0)-1;i>=0;i--){
        const k=b.knocks[i]
        if(k.at<=previous+1e-8||k.at-last<.082)break
        if(k.at>elapsed+1e-8)continue
        const dx=k.x-this.ear.x,dz=k.z-this.ear.z
        const d=Math.hypot(dx,k.y-this.height,dz)
        if(d>48)continue
        const work=Math.sqrt(b.mass*k.force*k.speed)
        const gain=Math.min(1,(48-d)/16)/(1+(d/7.8)**1.62)
        const mask=clamp((k.at-b.at)/.18,.32,1)*clamp((k.at-last)/.2,.53,1)
        const level=.28*work/(work+13)*gain*mask*(inside?.57:1)
        if(!(level>(best?.level??.009)))continue
        const pan=clamp((dx*this.rightX+dz*this.rightZ)/Math.max(1.35,d),-.91,.91)
        // Offline audio can place the transient between video frames.
        // Live audio can only compensate up to the current context time.
        const lag=d/343-(elapsed-k.at)
        const delay=sound.renderTime==null?Math.max(0,lag):lag
        best={b,k,level,pan,delay}
      }
    },
    playPanels(rate,t){
      if(best){
        if(rate>0)playKnock(this,best,rate,t)
        last=best.k.at
        best=null
      }
    },
    hit(buffer,level,pitch,delay,pan,rate,t){
      level*=sound.settings?.roadVolume??1
      if(!buffer||sound.muted||!sound.level||level<=0)return
      const take=sound.sampler?.replace(buffer,Math.round(1009*pan+3571*pitch+t*120))??buffer
      const start=Math.max(0,t+delay/rate),src=source(take,start),g=ctx.createGain()
      src.playbackRate.value=pitch*rate
      g.gain.value=level
      src.connect(g)
      const side=pan&&ctx.createStereoPanner?.()
      if(side){
        side.pan.value=pan
        g.connect(side).connect(bus)
      }else g.connect(bus)
      src.start(start)
    },
    dispose(t=now(sound)){
      closed=true
      for(const motor of engines)motor.retire(t)
      if(!sources.size)bus.disconnect()
      // Offline rendering hasn't started yet. Disconnecting here would
      // silence the *entire* clip, including frames before the cut.
      bus.gain.setTargetAtTime(0,t,.004)
      // Fade the running sources, but cancel impacts still in flight.
      for(const [src,scheduled] of sources)src.stop(scheduled>=t?t:t+.032)
    }
  }
}
