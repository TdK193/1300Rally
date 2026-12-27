import {assemblyMass} from './mass.js'
import {Vector3 as V,Object3D} from 'three'
import {parts,contactsParts} from './parts.js'
import {placeCar} from './photography.js'
import {panelShape} from './panelShape.js'
import {looseBox,advanceLooseBox,copyBox} from './debris.js'
import {strikePanel,strikeShell} from './panelContact.js'
import {collidePanels} from './panelPairs.js'
import {contactCourse} from './looseRoad.js'

const step=1/120,sleep=18
const deckPiece=bit=>bit===parts.bonnet||bit===parts.boot||bit===parts.wing
const frame=new Object3D(),airflow=new V(),torque=new V()
const foot=new V(),before=new V(),hitNormal=new V()

export function shedPanels(v,k,bits){
  if(!bits||!v.track?.sample)return
  const list=v.condition.panels??=[]
  placeCar(frame,k,v.track)
  while(bits){
    const bit=bits&-bits
    bits&=~bit
    list.push(launch(v,k,bit))
  }
}

function launch(v,k,bit){
  const {centre,half,attitude,contacts}=panelShape(v.spec,k,bit)
  const q=frame.quaternion,x=centre.clone().applyQuaternion(q).add(frame.position)
  const panel=deckPiece(bit),side=bit===parts.left||bit===parts.right
  const force=Math.min(1,.082*k.closing+.032*k.delta)
  const foil=bit===parts.wing
  const hand=(foil?-1:1)*Math.sign(Math.abs(centre.x)>.075?centre.x:k.x||Math.sin(7*k.id))
  const end=Math.sign(centre.z)
  const velocity=k.point?.velocity?new V().copy(k.point.velocity):
    new V((k.v||0)-k.rate*centre.z,0,-(k.u||0)+k.rate*centre.x).applyQuaternion(q)
  // Tangential speed is inherited from the mount. A crushed bracket flicks
  // outwards; the broad lids are caught by airflow and leave much higher.
  // Part of the contact impulse has already gone through the fasteners
  // when they fail. Bleed the closing component first. A glancing scrape
  // should still carry the panel along the road at almost the car's speed.
  if(k.point?.normal)hitNormal.copy(k.point.normal)
  else hitNormal.set(k.nx,k.ny,k.nz).applyQuaternion(q)
  hitNormal.normalize()
  const carried=Math.min(k.delta,Math.max(0,-velocity.dot(hitNormal)))
  velocity.addScaledVector(hitNormal,carried*(foil?.15:panel?.32:.57))
  velocity.multiplyScalar(foil?.78:panel?.92:.97)
  const lateral=(side?2.45:panel?.92:1.04)+force*(foil?2.36:panel?.85:1.72)
  const lift=foil?4.38+3.16*force:panel?3.35+2.42*force:1.44+1.93*force
  const kick=new V(hand*lateral,lift,side?.23*force:end*(1.9+1.94*force))
  velocity.add(kick.applyQuaternion(q))
  // Use the same oriented contact solver and inertia tensor as broken
  // barriers. Integrate with a deterministic step regardless of frame rate.
  const body=looseBox(half.x,half.y,half.z,x,q.clone().multiply(attitude),velocity,new V())
  const omega=foil?new V(-11.3,-4.6*hand,6.1*hand):side?
    new V(2.2,-4.2*hand,-11*hand):new V(end*(panel?6.2:10.1),hand*3.1,-hand*3.54)
  body.momentum.copy(omega).multiplyScalar(.73+.34*force).divide(body.inverseI).applyQuaternion(body.q)
  // The lifted bonnet catches air across its broad face. The pickup's
  // tailgate is upright, so its thin axis is longitudinal instead.
  const normal=panel?(half.y<half.z?new V(0,1,0):new V(0,0,1)):null
  const lever=panel?new V(0,0,0).setY(half.y*.19).setZ(half.z*.19*end):null
  return Object.assign(body,{bit,at:k.at,s:k.s,centre,attitude,contacts,normal,lever,
    radius:half.length(),grounded:false,support:null,
    mass:assemblyMass(v.spec,bit),scrapes:[],knocks:[],onScrape:null,onKnock:null})
}

// No mutable event buffer or closures onto the donor in replay snapshots.
function scrape(x,y,z,slip,normal,force){
  if(this.age-(this.scrapes.at(-1)?.age??-1)<.083)return
  this.scrapes=[...this.scrapes.slice(-4),{x,y,z,age:this.age,slip:slip.clone(),normal:normal.clone(),force}]
}

// Keep the strongest impulse from all the corners touching in a short
// span. A bent edge rattling at rest must not emit 120 hits per second.
function knock(x,y,z,speed,force,material,advance=0){
  if(speed<=1.4||force<.28)return
  const at=this.at+this.age+advance
  const knocks=this.knocks||[],last=knocks.at(-1)
  if(last&&at-last.at<.085){
    if(at-last.at>1e-8||speed*force<=last.speed*last.force)return
    this.knocks=[...knocks.slice(0,-1),{at:last.at,x,y,z,speed,force,material,index:last.index}]
  }else this.knocks=[...knocks.slice(-3),{at,x,y,z,speed,force,material,index:(last?.index??-1)+1}]
}

function advance(body,v,course,dt){
  const {normal,lever}=body
  if(normal&&body.velocity.lengthSq()>3){
    airflow.copy(normal).applyQuaternion(body.q)
    const speed=airflow.dot(body.velocity)
    const force=-.036*speed*Math.abs(speed)
    body.velocity.addScaledVector(airflow,force*dt)
    torque.copy(lever).applyQuaternion(body.q).cross(airflow)
    body.momentum.addScaledVector(torque,force*dt)
  }
  advanceLooseBox(body,course,dt)
  body.s=course.station
}

// The shell and a wall can pinch a freshly torn panel. Neither can
// force it below the road. Only recheck the floor after a correction.
function floor(body,road){
  let depth=0
  for(const p of body.contacts||body.corners){
    foot.copy(p).applyQuaternion(body.q).add(body.x)
    const height=road.deck?.height(foot.x,foot.z,body.x.y)??road.ground(foot.x,foot.z)
    depth=Math.max(depth,height-foot.y)
  }
  body.x.y+=Math.min(.094,depth)
}

export function movePanels(v,dt,field,ownerVisible=true,poses,decisionTime){
  return moveLooseParts(v,dt,v.condition.panels,field,ownerVisible,poses,decisionTime)
}

// Detached cargo uses the same road, barrier, shell and pair solver. Keep
// it in a separate list so it cannot change the path of a scored panel.
export function moveLooseParts(v,dt,list,field,ownerVisible=true,poses,decisionTime){
  let active=false
  if(!field&&ownerVisible)placeCar(frame,v)
  for(const b of list){
    if(v.elapsed-b.at+1e-8<b.age+dt)continue
    b.onScrape=scrape
    b.onKnock=knock
    const support=b.support
    let course
    if(b.rest<sleep){
      course=contactCourse(v,b,v.course?.ground)
      advance(b,v,course,dt)
    }else b.age+=dt
    before.copy(b.x)
    if(field){
      for(const e of field){
        const car=e.vehicle,own=car===v
        if(contactsParts(e,own,decisionTime))strikeShell(b,car,own,dt,poses?.[e.index])
      }
    }else if(ownerVisible)strikeShell(b,v,true,dt,frame)
    if(course||b.rest<sleep){
      course??=contactCourse(v,b,v.course?.ground)
      strikePanel(b,v,course,b.at+b.age,dt)
      if(before.distanceToSquared(b.x)>=.000001)floor(b,course)
      if(b.rest===sleep){
        if(!b.grounded)b.support=support
        b.velocity.set(0,0,0)
        b.momentum.set(0,0,0)
      }
    }
    b.onScrape=b.onKnock=null
    if(b.rest<sleep)active=true
  }
  if(active&&!field)resolvePairs(v,v,dt,list,list)
  return active
}

// Call once for each pair of donors, including each donor with itself.
// The support key is the immutable set of stamped points (also shared
// by replay snapshots), never a reference to another mutable body.
export function resolvePanels(v,w,dt){
  resolvePairs(v,w,dt,v.condition.panels,w.condition.panels)
}
function resolvePairs(v,w,dt,list,other){
  for(let i=0;i<list.length;i++){
    const a=list[i]
    if(!a.age)continue
    for(let j=v===w?i+1:0;j<other.length;j++){
      const b=other[j]
      if(!b.age||a.rest>=sleep&&b.rest>=sleep)continue
      if(a.support===b.contacts&&b.rest<sleep){a.rest=0;a.support=null}
      if(b.support===a.contacts&&a.rest<sleep){b.rest=0;b.support=null}
      if(!collidePanels(a,b,dt,knock,scrape))continue
      if(a.rest<sleep)floor(a,contactCourse(v,a,v.course?.ground))
      if(b.rest<sleep)floor(b,contactCourse(w,b,w.course?.ground))
    }
  }
}

// A long exposure or a still inspection may advance presentation time
// without stepping a vehicle. Project an independent copy up to that
// timestamp. Never push a real car or write sparks into a replay key.
export function panelAt(b,age,v,ground){
  if(age<b.age+step-1e-8||b.rest>=sleep)return b
  const state=copyBox(b),course=contactCourse(v,b,ground)
  state.onScrape=scrape
  while(state.age+step<=Math.min(age+1e-8,b.age+20)&&state.rest<sleep){
    advance(state,v,course,step)
    before.copy(state.x)
    strikePanel(state,v,course,state.at+state.age,step)
    floor(state,course)
  }
  return state
}
