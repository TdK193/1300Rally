import {Vector3 as V,Quaternion} from 'three'
import {panelOverlap} from './panelContact.js'

const n=new V(),point=new V(),delta=new V(),change=new V()
const inverse=new Quaternion(),moment=new V(),turn=new V(),relative=new V()
const left=new V(),right=new V(),ra=new V(),rb=new V(),slip=new V()
const faceA=[],faceB=[]

// Find the edges facing the other piece. Parallel faces share the load
// across their overlap. A swiping corner applies it at the very tip.
function support(body,side,face,centre){
  let limit=-Infinity
  const points=body.contacts
  for(let i=0;i<points.length;i++){
    const p=(face[i]??=new V()).copy(points[i]).applyQuaternion(body.q)
    limit=Math.max(limit,side*p.dot(n))
  }
  centre.set(0,0,0)
  let count=0
  for(let i=0;i<points.length;i++){
    const p=face[i]
    if(side*p.dot(n)<limit-.012)continue
    centre.add(p)
    face[count++].copy(p)
  }
  centre.divideScalar(count)
  return count
}

function closest(face,count,side){
  let score=-Infinity,tip
  for(let i=0;i<count;i++){
    const d=side*delta.dot(face[i])
    if(d>score){score=d;tip=face[i]}
  }
  return tip
}

// Project the two contact patches towards each other in their common
// tangent plane. Use one world point for both angular impulses.
function witness(a,b){
  const countA=support(a,-1,faceA,left),countB=support(b,1,faceB,right)
  for(let pass=0;pass<6;pass++){
    delta.subVectors(a.x,b.x).add(left).sub(right)
    delta.addScaledVector(n,-delta.dot(n))
    if(delta.lengthSq()<1e-7)break
    const l=closest(faceA,countA,-1),r=closest(faceB,countB,1)
    change.subVectors(l,r).sub(left).add(right)
    change.addScaledVector(n,-change.dot(n))
    const improvement=-delta.dot(change)
    if(improvement<1e-7)break
    const k=Math.min(1,improvement/change.lengthSq())
    left.lerp(l,k)
    right.lerp(r,k)
  }
  point.addVectors(left,right).add(a.x).add(b.x).multiplyScalar(.5)
  ra.subVectors(point,a.x)
  rb.subVectors(point,b.x)
}

function angular(b,m){
  inverse.copy(b.q).conjugate()
  return turn.copy(m).applyQuaternion(inverse).multiply(b.inverseI).applyQuaternion(b.q)
}
function pointSpeed(a,b){
  relative.subVectors(a.velocity,b.velocity)
  relative.add(angular(a,a.momentum).cross(ra))
  relative.sub(angular(b,b.momentum).cross(rb))
}
function compliance(b,r,axis){
  moment.crossVectors(r,axis)
  return (1+moment.dot(angular(b,moment)))/b.mass
}
function impulse(b,r,axis,j){
  b.velocity.addScaledVector(axis,j/b.mass)
  b.momentum.addScaledVector(moment.crossVectors(r,axis),j/b.mass)
}

// A body carries momentum per kg, so use the true masses and the point
// inertia of both pieces. Resting metal supports a gentle landing but a
// hard hit can pick it back up. Resting and distant pairs need no SAT.
export function collidePanels(a,b,dt,onKnock,onScrape){
  const limit=a.radius+b.radius+.007,distance=a.x.distanceToSquared(b.x)
  if(distance>limit*limit){
    const reach=limit+dt*(a.velocity.length()+b.velocity.length())
    if(distance>reach*reach)return false
  }
  const depth=panelOverlap(a,b,dt,n)
  if(!depth)return false
  witness(a,b)
  pointSpeed(a,b)
  const speed=-relative.dot(n)
  const floorA=n.y<-.46&&a.grounded,floorB=n.y>.46&&b.grounded
  // The road reacts to the weight through the base of a stack. Dropping
  // this constraint feeds gravity back into the stack as a rocking torque.
  const fixedA=(a.rest>=18||floorA&&a.rest>0)&&speed<.85
  const fixedB=(b.rest>=18||floorB&&b.rest>0)&&speed<.85
  const share=fixedA?0:fixedB?1:floorA&&!floorB?0:floorB&&!floorA?1:b.mass/(a.mass+b.mass)
  const move=Math.min(depth+.0004,.068+Math.max(0,-n.dot(delta.subVectors(a.velocity,b.velocity))*dt))
  a.x.addScaledVector(n,move*share)
  b.x.addScaledVector(n,move*(share-1))
  if(n.y>.48&&(floorB||fixedB))a.support=b.contacts
  if(n.y<-.48&&(floorA||fixedA))b.support=a.contacts
  if(speed>.85){a.rest=b.rest=0}
  if(speed<=0||fixedA&&fixedB)return true
  const weight=(fixedA?0:compliance(a,ra,n))+(fixedB?0:compliance(b,rb,n))
  const j=speed*(speed>1.3?1.19:1)/weight
  if(!fixedA)impulse(a,ra,n,j)
  if(!fixedB)impulse(b,rb,n,-j)
  // Re-evaluate the slip after the normal impulse, then bound friction
  // by the normal load so a small brush doesn't weld the parts together.
  pointSpeed(a,b)
  slip.copy(relative).addScaledVector(n,-relative.dot(n))
  const slide=slip.length()
  if(slide>.001){
    const axis=change.copy(slip).divideScalar(slide)
    const friction=(fixedA?0:compliance(a,ra,axis))+(fixedB?0:compliance(b,rb,axis))
    const t=Math.min(.37*j,slide/friction)
    if(!fixedA)impulse(a,ra,axis,-t)
    if(!fixedB)impulse(b,rb,axis,t)
  }
  // One clank and one shower of filings at the common contact.
  const owner=a.mass<b.mass?a:b,force=j/owner.mass
  if(speed>1.4)onKnock?.call(owner,point.x,point.y,point.z,speed,force,'steel')
  if(slide>1.3&&force>.35)onScrape?.call(owner,point.x,point.y,point.z,slip,n,force)
  return true
}
