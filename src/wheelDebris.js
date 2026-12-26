import {Quaternion,Vector3 as V} from 'three'

// A wheel is an axially symmetric body, with its outward spindle along
// local +X. Use angular momentum per kilogram. Most of the mass is in
// the tyre and rim, not at the hub. Lengths are metres, rates rad/s.
const spindle=new V(1,0,0),axle=new V(),offset=new V(),tangent=new V(),omega=new V()
const lever=new V(),response=new V(),relative=new V(),rotation=new Quaternion()
const normal=new V(),support=new V()
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
export const sleepTicks=18

export function looseWheel(radius,half,x,q,velocity,spin,tip){
  const axial=.63*radius*radius,cross=axial*.5+half*half/3
  const shoulder=Math.min(half*.26,radius*.076)
  const momentum=spindle.clone().applyQuaternion(q).multiplyScalar(spin*axial)
  if(tip){
    axle.copy(spindle).applyQuaternion(q)
    // The release kick tips the wheel perpendicular to its own spindle.
    // Only the tyre's spin supplies momentum about the driven axis.
    momentum.addScaledVector(tip,cross).addScaledVector(axle,-cross*axle.dot(tip))
  }
  return {x,q,velocity,momentum,radius,half,shoulder,axial,cross,age:0,rest:0}
}

export function copyWheel(w){
  return {...w,x:w.x.clone(),q:w.q.clone(),velocity:w.velocity.clone(),momentum:w.momentum.clone()}
}

// I⁻¹ in world space, using the single distinct principal axis.
function angular(w,m,out){
  return out.copy(m).multiplyScalar(1/w.cross)
    .addScaledVector(axle,axle.dot(m)*(1/w.axial-1/w.cross))
}
function impulse(w,direction,speed,limit=Infinity){
  lever.crossVectors(offset,direction)
  const amount=Math.min(limit,speed/(1+lever.dot(angular(w,lever,response))))
  w.velocity.addScaledVector(direction,amount)
  w.momentum.addScaledVector(lever,amount)
  return amount
}

// The shoulder is rounded. Resolve against the supporting tread or sidewall
// point continuously, independent of how fast the spokes happen to turn.
function footprint(w,n){
  const tilt=clamp(n.dot(axle),-1,1)
  const across=Math.sqrt(1-tilt*tilt)
  const tread=w.radius-w.shoulder,bead=w.half-w.shoulder
  // Close to flat, the contact patch spreads across the face. Close to
  // vertical, the patch is near the middle of the tread, not at one edge.
  offset.copy(n).addScaledVector(axle,-tilt).multiplyScalar(-tread/Math.max(.052,across))
    .addScaledVector(axle,-bead*clamp(tilt/.076,-1,1)).addScaledVector(n,-w.shoulder)
  return tread*across+bead*Math.abs(tilt)+w.shoulder
}
function bounce(w,n,depth,other,rebound,grip){
  w.x.addScaledVector(n,depth)
  relative.crossVectors(angular(w,w.momentum,omega),offset).add(w.velocity)
  if(other)relative.sub(other)
  const closing=-relative.dot(n)
  if(closing<=0)return 0
  const force=impulse(w,n,closing*(closing>1?1+rebound:1))
  // Re-evaluate the contact after the normal impulse. Static friction
  // transfers road speed to spin, even if the departing brake was locked.
  relative.crossVectors(angular(w,w.momentum,omega),offset).add(w.velocity)
  if(other)relative.sub(other)
  tangent.copy(relative).addScaledVector(n,-relative.dot(n))
  const slip=tangent.length()
  if(slip>1e-5)impulse(w,tangent.divideScalar(-slip),slip,grip*force)
  return force
}

// An impulse from a post, a solid wall or a passing car. The caller supplies
// the outward surface normal and the centre's signed distance from the face.
export function deflectWheel(w,n,distance,other,soft=false){
  axle.copy(spindle).applyQuaternion(w.q)
  const depth=footprint(w,n)-distance
  if(depth<=0)return 0
  const force=bounce(w,n,depth,other,soft?.18:.46,.52)
  if(force>.06)w.rest=0
  return force
}

const centre=new V(),along=new V(),up=new V(),right=new V(),cross=new V()
const closest=new V(),face=new V()
let halfLength,halfHeight,halfDepth,gap,overlap,sweep,entered
function separate(w,n){
  const projection=n.dot(centre)
  const bar=halfLength*Math.abs(n.dot(along))+halfHeight*Math.abs(n.dot(up))+halfDepth*Math.abs(n.dot(right))
  const extent=footprint(w,n)+bar
  const depth=extent-Math.abs(projection)
  if(depth<=0)return true
  // Use the last face crossed in this substep. Choosing only the closest
  // face can feed a fast upright wheel straight down through the road
  // when its shoulder just catches the bottom lip of the beam.
  const delta=n.dot(w.velocity)*sweep,before=projection-delta
  const crossing=Math.abs(before)>extent?(Math.abs(before)-extent)/Math.abs(delta):0
  if(crossing>entered||(!entered&&depth<overlap)){
    const sign=(crossing?before:projection)<0?-1:1
    entered=crossing
    overlap=depth
    gap=sign*projection-bar
    face.copy(n).multiplyScalar(sign)
  }
  return false
}
function clearEdge(w,n){
  cross.crossVectors(axle,n)
  return cross.lengthSq()>1e-8&&separate(w,cross.normalize())
}

// A steel strip is narrow enough for a flat wheel to slide underneath.
// Test both faces, its edges and the spindle. A circumscribed sphere
// would hit far too early edge-on.
export function deflectBar(w,a,b,rise,height,depth,dt){
  centre.addVectors(a,b).multiplyScalar(-.5).add(w.x)
  halfLength=along.subVectors(b,a).length()*.5
  if(halfLength<.001)return 0
  halfHeight=height*.5
  halfDepth=depth*.5
  along.multiplyScalar(.5/halfLength)
  const run=centre.dot(along)
  if(Math.abs(run)>halfLength+w.radius+w.half)return 0
  closest.copy(centre).addScaledVector(along,-clamp(run,-halfLength,halfLength))
  if(closest.lengthSq()>(w.radius+w.half+halfHeight+halfDepth)**2)return 0
  right.crossVectors(along,rise).normalize()
  up.crossVectors(right,along)
  axle.copy(spindle).applyQuaternion(w.q)
  overlap=Infinity
  sweep=dt
  entered=0
  if(separate(w,right)||separate(w,up)||separate(w,along)||separate(w,axle))return 0
  if(clearEdge(w,along)||clearEdge(w,right)||clearEdge(w,up))return 0
  closest.addScaledVector(right,-clamp(right.dot(centre),-halfDepth,halfDepth))
    .addScaledVector(up,-clamp(up.dot(centre),-halfHeight,halfHeight))
  if(closest.lengthSq()>1e-8&&separate(w,closest.normalize()))return 0
  // A corner grazing the curved tread also has a radial separating axis.
  closest.addScaledVector(axle,-closest.dot(axle))
  if(closest.lengthSq()>1e-8&&separate(w,closest.normalize()))return 0
  return deflectWheel(w,face,gap,null)
}

function turn(w,q,dt){
  const {momentum}=w
  axle.copy(spindle).applyQuaternion(q)
  // Exact free precession of an axisymmetric rotor. The old box solver
  // clipped angular speed at 19 rad/s, even for a wheel shed at 100 km/h.
  const length=momentum.length()
  if(length>1e-9){
    const roll=momentum.dot(axle)*(1/w.axial-1/w.cross)
    q.premultiply(rotation.setFromAxisAngle(omega.copy(momentum).divideScalar(length),dt*length/w.cross))
      .multiply(rotation.setFromAxisAngle(spindle,dt*roll)).normalize()
    axle.copy(spindle).applyQuaternion(q)
  }
}

// Evaluate a shutter sample without writing into a live physics state.
export function wheelPose(w,out,time){
  out.position.copy(w.x)
  out.quaternion.copy(w.q)
  if(time&&w.rest<sleepTicks){
    out.position.addScaledVector(w.velocity,time)
    turn(w,out.quaternion,time)
  }
}

export function advanceWheel(w,road,dt){
  const {velocity,x,q,momentum}=w
  w.age+=dt
  if(w.rest>=sleepTicks)return
  const speed=velocity.length()
  velocity.y-=9.81*dt
  velocity.multiplyScalar(1/(1+dt*(.046+.011*speed)))
  x.addScaledVector(velocity,dt)
  turn(w,q,dt)
  momentum.multiplyScalar(1/(1+dt*.058))
  const {ground,deck}=road
  const y=deck?.height(x.x,x.z,x.y)??ground(x.x,x.z)
  if(x.y-y>1.3*w.radius){w.rest=0;return}
  // Locate the tangent under the shoulder, rather than under the axle,
  // especially as the tyre banks across gravel or tips onto its side.
  normal.set(0,1,0)
  footprint(w,normal)
  const gx=x.x+offset.x,gz=x.z+offset.z
  const slab=deck?.height(gx,gz,x.y)
  const floor=slab??ground(gx,gz)
  if(slab==null){
    normal.set(ground(gx-.09,gz)-ground(gx+.09,gz),.18,
      ground(gx,gz-.09)-ground(gx,gz+.09)).normalize()
  }
  const extent=footprint(w,normal)
  support.set(x.x-gx,x.y-floor,x.z-gz)
  const depth=extent-normal.dot(support)
  if(depth<0){w.rest=0;return}
  const loose=road.gravel||road.onRoad===false
  // Rolling resistance is far lower than sidewall scrub. Tip-over
  // dissipates angular speed quite quickly once the rim lies on its side.
  const flat=Math.abs(normal.dot(axle))**4
  const loss=(loose?.46:.19)+flat*2.7
  velocity.multiplyScalar(1/(1+dt*loss))
  momentum.multiplyScalar(1/(1+dt*(loss+.24+flat*2.7)))
  bounce(w,normal,Math.min(depth,.145),null,loose?.22:.42,loose?.62:.87)
  if(flat>.98){
    const same=normal.dot(axle)>0?1:-1
    support.copy(normal).multiplyScalar(same)
    rotation.setFromUnitVectors(axle,support)
    rotation.slerp(identity,Math.exp(-dt*21))
    q.premultiply(rotation).normalize()
    const damp=1-Math.exp(-dt*30)
    momentum.lerp(response.copy(normal).multiplyScalar(momentum.dot(normal)),damp)
  }
  if(velocity.lengthSq()<.012&&angular(w,momentum,omega).lengthSq()<.16){
    w.rest++
    if(w.rest>=sleepTicks){velocity.set(0,0,0);momentum.set(0,0,0)}
  }else w.rest=0
}
const identity=new Quaternion()
