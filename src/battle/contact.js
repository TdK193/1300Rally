import {Vector3 as V} from 'three'
import {clamp} from '../stages.js'
import {wrapStation} from '../offroad.js'
import {moveDebris} from '../debris.js'
import {scatter} from '../scatter.js'
import {strike} from '../damage.js'
import {visibleAtCut,onCourse} from '../parts.js'
export {visibleAtCut}

// Signed progress even for a bump backwards over the timing stripe.
export function circuitDelta(track,fromS,toS){
  const ds=toS-fromS
  return ds-track.length*Math.round(ds/track.length)
}

// Scenery uses copy-on-write snapshots for replay. Share the slot holding
// each snapshot so the very next driver sees a missing rail or loose post.
export function shareBattleWorld(entries){
  if(!entries.length)return
  const owner=entries[0].vehicle
  const scene={}
  for(const key of ['barriers','cleared','wreckage'])scene[key]=owner[key]
  for(const {vehicle:v} of entries){
    v.sharedWorld=true
    v.debris=owner.debris
    v.history=owner.history
    v.audience=owner.audience
    for(const key of Object.keys(scene))Object.defineProperty(v,key,{
      enumerable:true,configurable:true,get(){return scene[key]},set(next){scene[key]=next}
    })
  }
}

// The station of a tumbling car is frozen for timing. Reserve the lane it
// actually occupies or is sliding into, not its departure point.
function recoveryObstacle(entry,track,station){
  const w=entry.vehicle,f=w.excursion
  if(f){
    const b=pose(entry),p=track.sample(station)
    const co=Math.cos(p.heading),si=Math.sin(p.heading)
    const dx=b.x-p.x,dz=b.z-p.z
    return {ds:dx*si-dz*co,offset:dx*co+dz*si,radius:span(b,co,si),
      closing:f.velocity.x*si-f.velocity.z*co,across:f.velocity.x*co+f.velocity.z*si}
  }
  const co=Math.cos(w.yaw),si=Math.sin(w.yaw)
  return {ds:circuitDelta(track,station,w.s),offset:w.offset,
    radius:w.spec.halfWidth+Math.abs(si)*w.spec.halfLength,
    closing:w.u*co-w.v*si,across:clamp(w.u*si+w.v*co,-4,4)}
}

// Recover at the current station or the grid row assigned after missing
// the gate. Leave the chassis, engine and tyres in their old state.
export function recoverOnTrack(entry,entries){
  const v=entry.vehicle
  if(v.condition.failure||entry.status!=='racing'||entry.recoveryUntil>v.elapsed)return false
  const side=Math.sign(v.offset)||1,edge=v.track.width*.5-v.spec.halfWidth-.56
  const station=entry.missedGate?wrapStation(v.track,entry.distance):v.excursion?.station??v.s
  const obstacles=entries.filter(e=>e!==entry&&onCourse(e)).map(e=>recoveryObstacle(e,v.track,station))
  for(const lane of [side*edge,-side*edge,0]){
    const blocked=obstacles.some(({ds,offset,radius,closing,across})=>{
      const buffer=radius+v.spec.halfWidth+.42
      // Check the whole interval spent within six metres of the box.
      // A crossing car may pass through a lane between the two endpoints.
      if(Math.abs(closing)<.01&&Math.abs(ds)>6)return false
      const t=Math.abs(closing)<.01?0:-ds/closing
      const reach=6/Math.max(.01,Math.abs(closing))
      const from=Math.max(0,t-reach),to=Math.min(.92,t+reach)
      if(from>to)return false
      const when=Math.abs(across)<.01?from:clamp((lane-offset)/across,from,to)
      return Math.abs(lane-offset-across*when)<buffer
    })
    if(blocked)continue
    v.recover(station,lane)
    entry.station=v.s
    entry.waitForGap=0
    entry.missedGate=false
    entry.recoveryUntil=v.elapsed+2
    entry.bot=null
    return true
  }
  return false
}

// The racing shell is a rectangle at the axle midpoint. Project a rolling
// car onto the ground instead, so a car on its side presents its roof.
function pose(entry,box={}){
  const v=entry.vehicle,p=v.track.sample(v.s),f=v.excursion,c=v.spec
  const heading=v.field?.heading??p.heading+v.yaw
  box.entry=entry;box.v=v;box.inverse=null
  box.a=c.halfWidth;box.b=c.halfLength;box.h=.61;box.m=1/c.mass
  box.heading=p.heading;box.curvature=p.curvature
  box.x=v.field?.x??p.x+v.offset*Math.cos(p.heading)
  box.y=(v.field?.y??p.y+v.offset*p.bank)+v.heave+.53
  box.z=v.field?.z??p.z+v.offset*Math.sin(p.heading)
  box.co=Math.cos(heading);box.si=Math.sin(heading)
  return f?tumblingPose(box,f,c):box
}

function tumblingPose(box,f,c){
  const q=f.rotation
  const centre=new V(0,.53,0).sub(f.centre).applyQuaternion(q).add(f.location)
  const fore=new V(0,0,-1).applyQuaternion(q)
  const angle=Math.atan2(fore.x,-fore.z)
  const co=Math.cos(angle),si=Math.sin(angle)
  box.inverse=q.clone().invert()
  function extent(x,y,z){
    const axis=new V(x,y,z).applyQuaternion(box.inverse)
    return c.halfWidth*Math.abs(axis.x)+.61*Math.abs(axis.y)+c.halfLength*Math.abs(axis.z)
  }
  return Object.assign(box,centre,{co,si,a:extent(co,0,si),b:extent(si,0,-co),h:extent(0,1,0)})
}

function displace(box,dx,dz){
  const {v,heading,curvature}=box
  box.x+=dx;box.z+=dz
  if(v.excursion){
    v.excursion.location.x+=dx
    v.excursion.location.z+=dz
    return
  }
  if(v.field){
    v.field.x+=dx;v.field.z+=dz
  }
  const co=Math.cos(heading),si=Math.sin(heading)
  const ds=(dx*si-dz*co)/Math.max(.7,1-curvature*v.offset)
  v.s=wrapStation(v.track,v.s+ds)
  v.offset+=dx*co+dz*si
  v.yaw-=curvature*ds
}

// Contact velocity and effective mass in the body's principal frame.
// A bumper below the centre of gravity can roll a tall pickup while the
// same strike on the lighter coupé produces a stronger lateral shove.
function patch(box,x,y,z,nx,nz){
  const {v,co,si,inverse}=box,c=v.spec,f=v.excursion
  function local(x,y,z){
    return f?new V(x,y,z).applyQuaternion(inverse):new V(x*co+z*si,y,-x*si+z*co)
  }
  const norm=local(nx,0,nz),tangent=local(-nz,0,nx)
  const panel=local(x-box.x,y-box.y,z-box.z)
  panel.y+=.53
  const centre=f?.centre??new V(0,c.cgHeight,c.cgZ)
  const arm=panel.clone().sub(centre)
  const invI=f?.inverseI??new V(1/c.suspension.pitchInertia,1/c.inertia,1/c.suspension.rollInertia)
  const spin=f?f.momentum.clone().applyQuaternion(inverse).multiply(invI):new V(v.pitchRate,-v.rate,-v.rollRate)
  const speed=f?f.velocity.clone().applyQuaternion(inverse):new V(v.v,v.ride.velocity,-v.u)
  speed.add(spin.cross(arm))
  const rn=new V().crossVectors(arm,norm),rt=new V().crossVectors(arm,tangent)
  const dn=rn.clone().multiply(invI),dt=rt.clone().multiply(invI)
  const point=f||v.field?{x,y,z,normal:{x:nx,y:0,z:nz},outside:true,
    velocity:f?speed.clone().applyQuaternion(f.rotation):
      new V(speed.x*co-speed.z*si,speed.y,speed.z*co+speed.x*si)}:null
  return {panel,norm,tangent,invI,rn,rt,point,
    vn:speed.dot(norm),vt:speed.dot(tangent),nn:dn.dot(rn),nt:dn.dot(rt),tt:dt.dot(rt)}
}

// The contact impulse is solved for the intact pair. At separation each
// flying part takes its own launch momentum instead of the velocity it
// would have had still bolted to the car. Transfer that difference back
// to the remaining shell once, in the same frame used by patch().
function recoil(box,start){
  const {v,co,si}=box,{panels}=v.condition,f=v.excursion
  const x=f?f.velocity.x:v.v*co+v.u*si,z=f?f.velocity.z:v.v*si-v.u*co
  let dx=0,dz=0,dy=0
  for(let i=start;i<panels.length;i++){
    const b=panels[i],share=b.mass/v.spec.mass
    dx+=share*(x-b.velocity.x)
    dz+=share*(z-b.velocity.z)
    if(f)dy+=share*(f.velocity.y-b.velocity.y)
  }
  if(f){
    f.velocity.x+=dx;f.velocity.y+=dy;f.velocity.z+=dz
  }else{
    v.v+=dx*co+dz*si
    v.u+=dx*si-dz*co
  }
}

function impulse(box,r,j,k,closing,along){
  const {v}=box,{norm,panel,point}=r
  const previousPanels=v.condition.panels?.length??0,sideSpeed=v.v
  v.contactSurface='steel'
  v.hitSide=Math.sign(panel.x)
  v.scrape=Math.max(v.scrape,clamp(Math.abs(along)*.044+closing*.021,0,1))
  let event=null
  if(closing>1.16){
    event=strike(v,{x:clamp(panel.x,-v.spec.halfWidth,v.spec.halfWidth),y:panel.y,
      z:clamp(panel.z,-v.spec.halfLength,v.spec.halfLength),
      nx:norm.x,ny:norm.y,nz:norm.z,closing,delta:j*box.m,
      material:'steel',carContact:true,along,point})
    if(event){
      v.impact=Math.max(v.impact,clamp(closing/12,.13,1))
      v.impactCount++
    }
  }
  const dv=norm.multiplyScalar(j*box.m).addScaledVector(r.tangent,k*box.m)
  const torque=r.rn.multiplyScalar(j).addScaledVector(r.rt,k)
  v.v=sideSpeed+dv.x;v.u-=dv.z
  const f=v.excursion
  if(f){
    f.velocity.add(dv.applyQuaternion(f.rotation))
    f.momentum.add(torque.applyQuaternion(f.rotation))
  }else{
    torque.multiply(r.invI)
    v.pitchRate+=clamp(torque.x,-1.9,1.9)
    v.rollRate-=clamp(torque.z,-2.8,2.8)
    v.rate=clamp(v.rate-torque.y,-3.3,3.3)
  }
  if(v.condition.panels?.length>previousPanels)recoil(box,previousPanels)
  // Recovered cars are stationary until the restart, but never anchored.
  if(box.entry.recoveryUntil>v.elapsed)box.entry.recoveryUntil=v.elapsed
  return event
}

function span(b,x,z){
  return b.a*Math.abs(x*b.co+z*b.si)+b.b*Math.abs(x*b.si-z*b.co)
}

function collide(a,b,onHit){
  const dx=a.x-b.x,dz=a.z-b.z
  if(dx*dx+dz*dz>30||Math.abs(a.y-b.y)>a.h+b.h)return false
  // Separating axes are the normals of the two pairs of body panels.
  let depth=Infinity,nx,nz,axis
  for(let n=0;n<4;n++){
    const box=n<2?a:b
    const x=n%2?box.si:box.co,z=n%2?-box.co:box.si
    const d=dx*x+dz*z,overlap=span(a,x,z)+span(b,x,z)-Math.abs(d)
    if(overlap<=0)return false
    if(overlap>=depth)continue
    depth=overlap;axis=n
    nx=d<0?-x:x;nz=d<0?-z:z
  }
  const inverseMass=a.m+b.m
  const ca=span(a,-nz,nx),cb=span(b,-nz,nx)
  const centre=-dx*nz+dz*nx
  const low=Math.max(-cb,centre-ca),high=Math.min(cb,centre+ca)
  // A square shunt loads the middle of the overlapping bumper segment.
  // As the panels diverge the load moves to the clipped leading corner.
  const box=axis<2?b:a,sign=axis<2?1:-1
  const right=nx*box.co+nz*box.si,forward=nx*box.si-nz*box.co
  const corner=(axis<2?0:centre)+sign*(box.a*forward*Math.sign(right)-box.b*right*Math.sign(forward))
  const blend=clamp(Math.min(Math.abs(right),Math.abs(forward))*9,0,1)
  const alongFace=.5*(low+high)*(1-blend)+blend*clamp(corner,low,high)
  const normal=span(b,nx,nz)-depth*.5
  const x=b.x+normal*nx-alongFace*nz,z=b.z+normal*nz+alongFace*nx
  const y=.5*(Math.max(a.y-a.h,b.y-b.h)+Math.min(a.y+a.h,b.y+b.h))
  const ra=patch(a,x,y,z,nx,nz),rb=patch(b,x,y,z,-nx,-nz)
  const closing=-ra.vn-rb.vn,along=ra.vt+rb.vt
  if(closing>.001){
    // Solve the 2x2 effective mass matrix including rotation. Friction
    // saturates during a side swipe rather than welding the cars together.
    const nn=inverseMass+ra.nn+rb.nn
    const tt=inverseMass+ra.tt+rb.tt
    const nt=ra.nt+rb.nt
    const rebound=closing*(1+clamp(.19-.005*closing,.055,.18))
    let j=(rebound*tt+along*nt)/(nn*tt-nt*nt)
    let k=(-along-nt*j)/tt
    if(Math.abs(k)>.32*j){
      const friction=.32*Math.sign(k)
      j=rebound/(nn+nt*friction)
      k=j*friction
    }
    const hitA=impulse(a,ra,j,k,closing,along)
    const hitB=impulse(b,rb,j,k,closing,along)
    if((hitA||hitB)&&a.entry.status==='racing'&&b.entry.status==='racing')onHit?.(a.entry,b.entry,closing)
  }
  const correction=(depth+.0005)/inverseMass
  displace(a,nx*correction*a.m,nz*correction*a.m)
  displace(b,-nx*correction*b.m,-nz*correction*b.m)
  // The next pair in a pile-up may find a lighter chassis.
  a.m=1/a.v.spec.mass;b.m=1/b.v.spec.mass
  return true
}

// Estimate the share of aerodynamic drag lost in the wake of a car
// ahead. The wake spreads and weakens with distance. Three cars in a
// line can tow each other but reductions never stack on the last car.
function slipstream(a,bodies,blend,dt){
  let wake=0,grit=0,mist=0,strongest=0,wet=false,sideHit=0
  if(a.v.u>9&&!a.v.excursion)for(let i=0;i<bodies.length;i++){
    const b=bodies[i]
    if(b===a||b.entry.status!=='racing'||b.v.u<9||b.v.excursion||a.co*b.co+a.si*b.si<.95)continue
    const dx=b.x-a.x,dz=b.z-a.z
    const gap=dx*b.si-dz*b.co-a.b-b.b
    if(gap<-.2||gap>25)continue
    const side=Math.abs(dx*b.co+dz*b.si)
    const overlap=1-side/(a.a+b.a+.019*gap)
    if(overlap<=0)continue
    const intensity=clamp((Math.min(a.v.u,b.v.u)-9)/8,0,1)
    const plume=intensity*overlap*(1-Math.max(0,gap)/25)**2
    wake=Math.max(wake,.44*plume)
    // A crest can lift the leading car clear of a puddle. Keep towing,
    // but no fresh grit or spray reaches the follower from unloaded tyres.
    const l=b.v.tyres[1],r=b.v.tyres[3]
    const left=l.bare?0:clamp(l.normal/.45,0,1),right=r.bare?0:clamp(r.normal/.45,0,1)
    const contact=(left+right)*.5
    const dirt=(.11*b.v.gravel+.15*b.v.shoulder)*contact
    const water=.031*(l.wet*left+r.wet*right)+.38*b.v.puddle*contact
    const hit=plume*(dirt+water)
    grit+=plume*dirt
    mist+=plume*water
    if(hit>0)a.v.film.deposits.plume(clamp((dx*a.co+dz*a.si)/(a.a+b.a),-1,1),plume*dirt,plume*water,dt)
    if(hit>strongest){
      strongest=hit
      sideHit=clamp((dx*a.co+dz*a.si)/(a.a+b.a),-1,1)
      wet=water>dirt
    }
  }
  a.v.draft+=(wake-a.v.draft)*blend
  // The drop sound uses the full plume. Only material carried in the
  // spray soils the screen, and clear spray lifts existing residue.
  if(mist>0)a.v.wiper.rinse(mist*dt)
  if(grit>0)a.v.wiper.deposit(grit*dt)
  a.v.roadContacts.screen(a.v,dt,strongest,sideHit,wet)
}

// Reuse only scratch geometry within a race. Refill in seat order after
// eliminations and keep any points retained by damage events independent.
const frames=new WeakMap()
function frame(entries){
  if(!frames.has(entries))frames.set(entries,{bodies:[],vehicles:[]})
  return frames.get(entries)
}
export function resolveContacts(entries,dt,onHit){
  const {bodies,vehicles}=frame(entries)
  let count=0
  for(const e of entries){
    if(!onCourse(e))continue
    if(e.status==='racing'&&e.vehicle.excursion?.stranded)recoverOnTrack(e,entries)
    bodies[count]=pose(e,bodies[count])
    vehicles[count++]=e.vehicle
  }
  bodies.length=vehicles.length=count
  if(!count)return
  const blend=1-Math.exp(-dt*11)
  for(let i=0;i<count;i++)if(bodies[i].entry.status==='racing')slipstream(bodies[i],bodies,blend,dt)
  solve(bodies,onHit)
  if(vehicles[0].sharedWorld)moveBattleWorld(vehicles,dt)
}

// The field's exit fade is frozen at the instant of the decision.
// Let visible cars finish a shunt without a reset or another scored hit.
export function resolveRunOut(entries,decisionTime){
  const {bodies}=frame(entries)
  let count=0
  for(const e of entries){
    if(!visibleAtCut(e,decisionTime))continue
    bodies[count]=pose(e,bodies[count])
    count++
  }
  bodies.length=count
  solve(bodies)
}
function solve(bodies,onHit){
  // Several passes transmit the shove through a three-wide squeeze.
  for(let pass=0;pass<4;pass++){
    let contacts=0
    for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){
      if(collide(bodies[i],bodies[j],onHit))contacts++
    }
    if(!contacts||bodies.length===2)break
  }
  // An impact can push a stopped car off its mark. Keep the engine
  // failure but let the tyre solver bring the chassis back to a halt.
  for(const {v} of bodies)if(v.retired&&!v.excursion&&v.speed>1.6)v.condition.still=0
}

export function moveBattleWorld(vehicles,dt){
  if(!vehicles.length)return
  for(let i=0;i<vehicles.length;i++)moveDebris(vehicles[i],dt,i===0,i===vehicles.length-1)
  scatter(vehicles[0],dt,vehicles)
}
