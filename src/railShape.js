import {Quaternion,Vector3 as V} from 'three'
import {smooth} from './surface.js'
import {noise} from './noise.js'
import {clamp} from './stages.js'
import {railDeflection} from './railDamage.js'

const up=new V(0,1,0),bend=new Quaternion()
const forwards=new V(),normal=new V()

// Both the renderer and the debris solver use the actual half-bay rows,
// including the dropped terminals and the individual joints between posts.
export function railRow(track,start,end,side,s){
  const t=track.sample(s)
  const drop=1-smooth(0,5.47,Math.min(end-s,s-start))
  const h=.668+.053*(noise(s*.27,side)-.5)-.763*drop
  const edge=side*(track.width*.5+1.24)+side*(drop*.116+.034*noise(s*.461,side))
  const centre=new V(t.x+Math.cos(t.heading)*edge,t.y+(t.bank||0)*edge+h,t.z+Math.sin(t.heading)*edge)
  return {s,t,edge,h,centre}
}

export function railEvent(hit,time,track,ground){
  return hit.open?{hit,a:torn(track,ground,hit,1,time),b:torn(track,ground,hit,-1,time)}:{hit}
}

// The ends of adjacent strips share coordinates at rest but no vertices.
// Rotate each torn half around the first surviving post. A small outwards
// rebound is followed by the weight of the steel pulling it down the bank.
function torn(track,ground,k,sign,time){
  const n=k.seam+sign*k.span,t=track.sample(n)
  const d=k.side*(track.width*.5+1.24)
  const base=new V(t.x+Math.cos(t.heading)*d,t.y+(t.bank||0)*d+.66,t.z+Math.sin(t.heading)*d)
  forwards.set(Math.sin(t.heading),0,-Math.cos(t.heading))
  const across=normal.set(Math.cos(t.heading),0,Math.sin(t.heading)).multiplyScalar(k.side)
  const lip=base.clone().addScaledVector(across,k.span*.83)
  const drop=clamp(base.y-(ground?.(lip.x,lip.z)??t.y)-.23,.42,k.span*.92)
  const elapsed=Math.max(0,time-k.at)
  const angle=(sign>0?1.38:1.55)*(1-Math.exp(-7.3*elapsed)*Math.cos(5.3*elapsed))
  const sag=(Math.asin(drop/k.span)+.028)*smooth(.03,.93,elapsed)+Math.sin(17*elapsed)*.19*Math.exp(-3.2*elapsed)
  const spin=new Quaternion().setFromAxisAngle(up,k.side*sign*angle)
  const tilt=new Quaternion().setFromAxisAngle(forwards,k.side*sag)
  return {base,rotation:spin.premultiply(tilt),age:elapsed}
}

export function foldRail(row,events,time,rot,shift){
  const {s,t,hand,centre:pivot}=row
  let dent=0,broken,best=Infinity
  for(const event of events){
    const {hit:k}=event
    if(time<k.at)continue
    if(k.open){
      const d=Math.abs(s-k.seam)
      if(d<best&&d<k.span-1e-5){
        best=d
        broken=event
      }
    }else{
      const age=time-k.at
      dent=Math.max(dent,railDeflection(k,s)*(1-Math.exp(-14*age)*Math.cos(23*age)))
    }
  }
  if(!broken&&!dent)return false
  shift.set(0,0,0)
  forwards.set(Math.sin(t.heading),0,-Math.cos(t.heading))
  normal.set(Math.cos(t.heading),0,Math.sin(t.heading))
  if(broken){
    const k=broken.hit
    const sign=best<1e-5?hand:Math.sign(s-k.seam)
    const {base,rotation,age}=sign>0?broken.a:broken.b
    shift.copy(pivot).sub(base).applyQuaternion(rotation).add(base).sub(pivot)
    // Twist about the folded rail, carrying the post, its bolts and lens
    // with it. Both endpoints still meet at every intact splice.
    const tip=(1-best/k.span)**2*smooth(0,.41,age)
    const twist=k.side*tip*(.65+.54*sign)
    rot.copy(rotation).multiply(bend.setFromAxisAngle(forwards,twist))
    shift.y+=tip*(.13*sign-.068)
  }else{
    const side=events[0].hit.side
    shift.addScaledVector(normal,dent*side)
    shift.y=-dent*dent*.55
    rot.setFromAxisAngle(forwards,side*dent*1.04)
  }
  return true
}
