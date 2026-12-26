import {clamp} from './stages.js'

// Closest point on a vertical post or a rotated solid. An airborne
// car can strike a roof, a trunk, or a stack with any part of its hull.
export function sphereContact(o,point,r,normal){
  const dx=point.x-o.x,dz=point.z-o.z
  const x=dx*o.co+dz*o.si,z=dz*o.co-dx*o.si
  const grade=o.deckSlope||0,dy=point.y-o.y+grade*z
  if(dy<-r||dy>o.h+r)return 0
  if(Math.abs(x)>o.a+r||Math.abs(z)>o.b+r)return 0
  let nx=x-clamp(x,-o.a,o.a),nz=z-clamp(z,-o.b,o.b)
  const ny=dy-clamp(dy,0,o.h)
  const distance=Math.hypot(x,z)
  if(o.radius){
    const scale=distance>o.radius?1-o.radius/distance:0
    nx=x*scale;nz=z*scale
  }
  const len=Math.hypot(nx,ny,nz)
  if(len>=r)return 0
  if(len>1e-8){
    if(grade)nz+=grade*ny
    normal.set(nx*o.co-nz*o.si,ny,nz*o.co+nx*o.si).normalize()
    return r-len
  }
  let depth
  if(o.radius){
    depth=o.radius-distance
    if(distance>1e-6)normal.set(x/distance,0,z/distance)
    else normal.set(1,0,0)
  }else if(o.a-Math.abs(x)<o.b-Math.abs(z)){
    depth=o.a-Math.abs(x)
    normal.set(o.co,0,o.si).multiplyScalar(Math.sign(x)||1)
  }else{
    depth=o.b-Math.abs(z)
    normal.set(-o.si,0,o.co).multiplyScalar(Math.sign(z)||1)
  }
  if(Math.min(dy,o.h-dy)<depth){
    depth=Math.min(dy,o.h-dy)
    normal.set(-o.si*grade,1,o.co*grade).normalize().multiplyScalar(dy>o.h*.5?1:-1)
  }
  return depth+r
}
