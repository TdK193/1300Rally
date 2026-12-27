import {spatialPoint} from './acoustics.js'
import {hash} from './variation.js'

// Spectators stay on the verge when the camera travels past them.
// Route them around the engine's Doppler filter and through ambience.
export function crowdLevel(camera,point,inside){
  const pos=camera.position,dx=point.x-pos.x,dy=point.y+1.53-pos.y,dz=point.z-pos.z
  const d=Math.max(1,Math.hypot(dx,dy,dz)),right=camera.matrixWorld.elements
  const side=(dx*right[0]+dy*right[1]+dz*right[2])/d
  return {gain:(inside?.4:.76)/(1+(d/14)**1.75),pan:(inside?.67:.89)*side,
    hz:(inside?4900:14700)/(1+d*.034),delay:d/343}
}

export class CrowdSound{
  constructor(){
    this.active=[]
    this.time=0
  }
  clear(){
    for(const a of this.active){
      a.node.stop()
      a.node.disconnect()
    }
    this.active.length=0
  }
  play(sound,cam,point,inside,when,name,pitch,scale,lag=0){
    const c=sound.ctx,original=sound.voices.clips[name]
    const seed=Math.round(point.x*29+point.z*113)
    const clip=original?sound.sampler?.replace(original,seed)??original:sound.sampler?.pick(name,seed)
    if(!clip||this.active.length>=9||!sound.level||sound.muted)return
    const level=crowdLevel(cam,point,inside)
    if(level.gain*scale<.008)return
    const node=c.createBufferSource(),gain=c.createGain(),filter=c.createBiquadFilter()
    node.buffer=clip
    node.playbackRate.value=sound.speed*pitch
    filter.type='lowpass'
    filter.Q.value=.4
    gain.gain.value=level.gain*scale
    filter.frequency.value=level.hz
    const emitter=spatialPoint(sound,sound.weatherBus)
    const pan=!emitter?c.createStereoPanner?.():null
    node.connect(filter).connect(gain)
    if(emitter){
      emitter.world(cam,point.x,point.y+1.53,point.z,when,sound.field?.axis)
      gain.connect(emitter.node)
    }else if(pan){pan.pan.value=level.pan;gain.connect(pan).connect(sound.weatherBus)}
    else gain.connect(sound.weatherBus)
    const begin=when+(level.delay+lag)/sound.speed
    node.start(begin)
    this.active.push({node,filter,gain,pan,emitter,scale,point,until:begin+clip.duration/(pitch*sound.speed)})
  }
  update(sound,v,cam,inside){
    const {elapsed,course,audience}=v
    const now=sound.renderTime??sound.ctx.currentTime
    const reset=this.course!==course||elapsed<this.time||elapsed-this.time>.35
    if(reset){this.clear();this.time=elapsed-.07;this.course=course}
    for(let i=this.active.length-1;i>=0;i--){
      const a=this.active[i]
      if(now>a.until){
        // Offline replay audio can be scheduled ahead of the actual mix.
        // Leave scheduled sources connected for the rest of their buffer.
        this.active.splice(i,1)
        continue
      }
      const level=crowdLevel(cam,a.point,inside)
      a.emitter?.world(cam,a.point.x,a.point.y+1.53,a.point.z,now,sound.field?.axis)
      a.filter.frequency.setTargetAtTime(level.hz,now,.066)
      a.pan?.pan.setTargetAtTime(level.pan,now,.042)
      a.gain.gain.setTargetAtTime(level.gain*a.scale,now,.047)
    }
    if(!audience||!course?.crowd||this.time===elapsed)return
    for(const group of course.crowd.groups){
      const ids=group.ids,lead=audience[ids[0]]
      if(lead.cheerAt>this.time&&lead.cheerAt<=elapsed){
        const index=Math.abs(Math.floor(group.seed+lead.cheerAt*4.1))
        const name=ids.length<=2?'whoop':index%2?'cheers':'applause'
        const source=audience[ids[ids.length>>1]]
        this.play(sound,cam,source,inside,now,name,.91+index%19*.01,Math.min(1,.48+.115*ids.length))
        // Somebody in a larger group has brought a cowbell or a drum, and
        // somebody can whistle. Each stands in their own place beside the road.
        if(ids.length>2)[['whistle',.55,.42],['cowbell',.45,.5],['horn',.16,.46],['ratchet',.24,.42]].forEach(([extra,chance,scale],k)=>{
          const seed=index*7+k*131
          if(hash(seed)>chance)return
          const who=audience[ids[Math.floor(hash(seed+3)*ids.length)]]
          this.play(sound,cam,who,inside,now,extra,.93+.14*hash(seed+5),scale,.06+.55*hash(seed+8))
        })
      }
      for(const i of ids){
        const a=audience[i]
        if(a.shotAt>this.time&&a.shotAt<=elapsed)
          this.play(sound,cam,a,inside,now,'shutter',.93+i%12*.01,.36)
      }
    }
    this.time=elapsed
  }
}
