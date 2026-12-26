import {clamp} from './stages.js'

// Returning from a replay, photo or clip export should put the lens back
// at the same spot even halfway through sliding out from behind a wall.
export function saveChase(view){
  const heading=view.chaseHeading,reach=view.chaseClearance?.reach??1
  const hold=heading!=null&&view.lastMode===2&&!view.lastShot&&!view.wasFalling
  return ()=>{
    view.chaseHeading=heading
    view.holdChase=hold
    if(view.chaseClearance)view.chaseClearance.reach=reach
  }
}

// Camera and car query the same rotating boxes. Clip a sight line against
// each local slab, including sloping bridge decks, in fractions of the arm.
// The extra room at the lens covers the near plane and raised trim.
function enter(o,x,y,z,u,v,w){
  const px=x-o.x,pz=z-o.z
  const side=px*o.co+pz*o.si,along=pz*o.co-px*o.si
  const dx=u*o.co+w*o.si,dz=w*o.co-u*o.si
  const r=o.yard==='cabin'?.36:.24
  let a=0,b=1
  for(let i=0;i<3;i++){
    const p=i===0?side:i===1?along:y-o.y-o.h*.5+(o.deckSlope||0)*along
    const d=i===0?dx:i===1?dz:v+(o.deckSlope||0)*dz
    const extent=(i===0?o.a:i===1?o.b:o.h*.5)+r
    if(Math.abs(d)<1e-8){
      if(Math.abs(p)>extent)return 1
    }else{
      const inv=1/d,mid=-p*inv,width=extent*Math.abs(inv)
      a=Math.max(a,mid-width)
      b=Math.min(b,mid+width)
      if(a>b)return 1
    }
  }
  return a
}

// Below a low rail the camera can simply see over the top. For a solid
// blocking the shot, bring the lens forward and up along the same bearing.
// Never wait for a smoothing spring to clear a wall. Only damp the return.
export class ChaseClearance{
  constructor(){this.reach=1}
  limit(world,v,root,eye){
    const course=world?.course
    if(!course?.near)return 1
    const x=root.x,y=root.y+1.12,z=root.z
    const u=eye.x-x,w=eye.z-z,h=eye.y-y
    // Each course bucket overlaps its neighbours by a car's corner
    // radius. One lookup per four metres covers the whole segment.
    const n=Math.max(1,Math.ceil(Math.hypot(u,w)/4))
    let far=1,previous
    for(let i=0;i<n;i++){
      const t=(i+.5)/n
      const bucket=course.near(x+u*t,z+w*t)
      if(!bucket||bucket===previous)continue
      previous=bucket
      for(const o of bucket){
        if(!o.deckSlope&&o.y+o.h+.24<Math.min(y,eye.y))continue
        if(v.cleared?.has(o.id))continue
        far=Math.min(far,enter(o,x,y,z,u,h,w))
      }
    }
    return far
  }
  place(world,v,root,eye,dt,reset){
    const limit=this.limit(world,v,root,eye)
    this.reach=reset?limit:Math.min(limit,1-(1-this.reach)*Math.exp(-5.3*dt))
    if(this.reach>.9999)this.reach=1
    if(this.reach===1)return 0
    const t=this.reach
    eye.x=root.x+(eye.x-root.x)*t
    eye.z=root.z+(eye.z-root.z)*t
    // The short arm tilts over the roof. Stop below any overhead
    // obstruction rather than accidentally pushing through a bridge.
    const ease=clamp((1-t)*1.48,0,1)
    const close=ease*ease*(3-2*ease)
    const y=eye.y
    eye.y=Math.max(y,root.y+1.84+close*1.72)
    if(this.limit(world,v,root,eye)<.9999)eye.y=root.y+1.12+(y-root.y-1.12)*t
    return close
  }
}
