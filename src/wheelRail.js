import {Vector3 as V,Quaternion} from 'three'
import {clamp} from './stages.js'
import {spanSize} from './railDamage.js'
import {railRow,railEvent,foldRail} from './railShape.js'
import {deflectBar} from './wheelDebris.js'

// Sample the same half-spans as the W-beam mesh. The static coordinates
// are retained only for splices that a wheel actually approaches.
const rows=new WeakMap(),events=[]
const shift=new V(),rotation=new Quaternion()
const a=new V(),b=new V(),top=new V(),base=new V(),rise=new V(),out=new V(),post=new V()
const ends=[new V(),new V()]
function beamEnd(track,section,step,n,hand,time,end,axis){
  let bank=rows.get(section)
  if(!bank){bank=[];rows.set(section,bank)}
  const [start,finish,side]=section
  const row=bank[n]??=railRow(track,start,finish,side,start+n*.5*step)
  row.hand=hand
  const {t}=row
  axis.set(0,1,0)
  out.set(side*Math.cos(t.heading),0,side*Math.sin(t.heading))
  end.copy(row.centre)
  if(events.length&&foldRail(row,events,time,rotation,shift)){
    axis.applyQuaternion(rotation)
    out.applyQuaternion(rotation)
    end.add(shift)
  }
  end.addScaledVector(out,.044)
  if(!(n%2)&&row.h>.12){
    top.copy(end).addScaledVector(out,.189).addScaledVector(axis,.031+(t.bank||0)*side*.233)
    base.copy(top).addScaledVector(axis,-row.h-.23)
    post.copy(out)
    return true
  }
  return false
}

export function strikeRail(v,w,course,dt,deflect=deflectBar,reach=.85,elapsed=v.elapsed){
  const {track,rails,barriers}=v
  const p=course.sample,dx=w.x.x-p.x,dz=w.x.z-p.z,si=Math.sin(p.heading),co=Math.cos(p.heading)
  const offset=dx*co+dz*si,side=Math.sign(offset)
  const across=Math.abs(offset)-track.width*.5-1.24
  if(across<.01-reach||across>(barriers.length?6.55+reach:.02+reach))return
  const s=course.station+(dx*si-dz*co)/clamp(1-(p.curvature||0)*offset,.55,1.55)
  for(const section of rails){
    const [start,end,hand]=section
    if(hand!==side||s<start-.15-reach||s>end+.15+reach)continue
    events.length=0
    let range=reach
    for(const k of barriers){
      if(k.at>elapsed||k.side!==side||k.start!==start||Math.abs(k.station-s)>3*k.span+.15+reach)continue
      events.push(railEvent(k,elapsed,track,v.course?.ground))
      // Torn halves pivot at surviving posts and can reach well beyond
      // the original station. Leave the actual open seam between them.
      if(k.open)range=Math.max(range,1.4*k.span+reach)
    }
    if(across>.7+reach&&range===reach)continue
    const {count,step}=spanSize(start,end)
    const first=Math.max(0,Math.floor((s-range-start)*2/step))
    const last=Math.min(count*2,Math.ceil((s+range-start)*2/step))
    for(let i=first;i<last;i++){
      if(beamEnd(track,section,step,i,1,elapsed,a,ends[0]))
        deflect(w,base,top,post,.123,.142,dt)
      const support=beamEnd(track,section,step,i+1,-1,elapsed,b,ends[1])
      if(support&&i+1===count*2)deflect(w,base,top,post,.123,.142,dt)
      rise.addVectors(ends[0],ends[1])
      deflect(w,a,b,rise,.31,.088,dt)
    }
  }
  events.length=0
}
