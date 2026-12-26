import {Object3D,Quaternion,Vector3 as V} from 'three'
import {OrbitShot,placeCar} from '../photography.js'
import {neutralInput,stepSize} from '../physics.js'
import {forkVehicle} from '../replay.js'
import {forkBattle} from './fork.js'
import {visibleAtCut} from './contact.js'
import {liftEye} from '../fieldCamera.js'
import {ChaseClearance} from '../chaseClearance.js'
import {bodyTargets} from '../still.js'
import {freePerch} from './direction.js'
import {clamp,mix} from '../stages.js'

const rad=Math.PI/180
const eased=t=>t*t*(3-2*t)
const outro=3.74,slow=.43
const roof=v=>v.condition.lid>.2||v.condition.trunk>.2?2.16:v.spec.pickup?1.86:1.6

// Scout the field only if another car could reach the lens or strike
// the subject. Check world space, including cars a lap behind.
function nearbyField(race,origin,other){
  if(!race)return null
  for(const entry of race.entries){
    if(entry===race.player||!visibleAtCut(entry,race.time))continue
    const v=entry.vehicle
    placeCar(other,v)
    const reach=14+(race.player.vehicle.speed+v.speed)*outro*slow/3.6
    if(origin.distanceToSquared(other.position)<reach*reach)return forkBattle(race)
  }
  return null
}

// Three overlapping spheres per nearby body catch an overtaking car
// between the subject and a low tracking camera.
function traffic(field,target,other){
  const points=[]
  for(const e of field.entries){
    if(e===field.player||!visibleAtCut(e,field.time))continue
    placeCar(other,e.vehicle)
    if(other.position.distanceToSquared(target)>121)continue
    for(let i=-1;i<=1;i++)points.push(new V(0,.68,i*e.vehicle.spec.halfLength*.59)
      .applyQuaternion(other.quaternion).add(other.position))
  }
  return points
}

function path(root,v,height,still,race){
  const count=still?0:clamp(Math.ceil(12+v.speed*.57),12,96)
  const other=new Object3D(),field=nearbyField(race,root.position,other)
  const copy=field?.player.vehicle??(!still&&!v.retired?forkVehicle(v):null)
  const coast=neutralInput(),automatic={transmission:'automatic',sensitivity:1}
  const car=new Object3D(),keys=[]
  let tick=0
  for(let i=0;i<=count;i++){
    const u=count?i/count:0
    if(i&&copy){
      const end=Math.floor(u*outro*slow/stepSize)
      while(tick<end){
        if(field)field.runOut()
        else copy.advance(coast,automatic)
        tick++
      }
      placeCar(car,copy)
    }
    const pose=i&&copy?car:root,carState=i&&copy?copy:v
    const target=new V(0,height,0).applyQuaternion(pose.quaternion).add(pose.position)
    keys.push({u,target,position:pose.position.clone(),quaternion:pose.quaternion.clone(),height:roof(carState),
      traffic:field?traffic(field,target,other):null,
      outside:!!(carState.field||carState.excursion),side:Math.sign(carState.offset)||1})
  }
  return keys
}

// Orbit in a level world frame. A tumbling shell can spin underneath
// the camera without pitching the operator underground.
function eyeAt(eye,target,u,arc,world){
  const angle=arc.angle+u*arc.turn,el=arc.elevation+u*arc.rise
  const reach=arc.radius*Math.cos(el)
  eye.set(Math.sin(angle)*reach,Math.sin(el)*arc.radius,Math.cos(angle)*reach).add(target)
  liftEye(eye,target,world,.38)
}

// Prefer the original move, then its reverse angle, smaller quarter
// sweeps and finally a short elevated jib over the wreck. Evaluate a
// whole move together to avoid flipping sides mid-shot.
function chooseArc(root,keys,shot,v,world){
  const axis=new V(0,0,1).applyQuaternion(root.quaternion)
  const heading=Math.atan2(axis.x,axis.z),still=shot.result
  const primary=still?[shot.angle,0,12,0]:shot.win?[24,68,6,13]:[-68,-75,6,13]
  // Initial angle, sweep, elevation, rise in degrees, optional arm scale.
  const moves=[primary,[-primary[0],-primary[1],primary[2],primary[3]],
    [-57,32,12,11],[57,-32,12,11],[-131,-30,18,11],[131,30,18,11],
    [-43,16,9,7],[43,-16,9,7],
    [-118,21,16,8,.79],[118,-21,16,8,.79],[-40,23,5,4,.65],[40,-23,5,4,.65],
    [-29,32,32,10,.81],[29,-32,32,10,.81],[-93,-27,34,11,.81],[93,27,34,11,.81],
    [-143,-21,56,10,.77],[143,21,56,10,.77],[-42,20,58,8,.77],[42,-20,58,8,.77]]
  // When the car is about to leave the road, scout a higher view
  // across the verge and an elevated reverse from the racing line.
  const end=keys.at(-1)
  if(!keys[0].outside&&end.outside){
    const s=end.side
    moves.splice(2,0,[90*s,-23*s,46,14],[-120*s,23*s,68,10],[-90*s,23*s,46,14])
  }else moves.push([-120,23,68,10],[120,-23,68,10])
  moves.push([-93,25,71,7,.74],[93,-25,71,7,.74],[0,29,81,3,.8])
  const eye=new V(),axisToEye=new V(),side=new V(),clearance=new ChaseClearance()
  const candidates=[]
  for(const [a,turn,elevation,rise,fraction=1] of moves){
    const arc={angle:heading+a*rad,turn:turn*rad,elevation:elevation*rad,rise:rise*rad,radius:shot.radius*fraction}
    // Sample the padded collision boxes densely enough to catch a
    // passing gantry leg. Keep expensive foliage rays for finalists.
    arc.cost=0
    for(const key of keys){
      eyeAt(eye,key.target,key.u,arc)
      if(world&&(!freePerch(world,eye)||world.ground&&eye.y<world.ground(eye.x,eye.z)+.38))arc.cost+=9000
      else if(clearance.limit(world,v,key.position,eye)<1)arc.cost+=25
      if(key.traffic?.length){
        axisToEye.subVectors(eye,key.target).normalize()
        for(const centre of key.traffic){
          side.subVectors(centre,key.target)
          side.addScaledVector(axisToEye,-clamp(side.dot(axisToEye),0,arc.radius))
          if(side.lengthSq()<.91){arc.cost+=centre.distanceToSquared(eye)<1.32?9000:75;break}
        }
      }
    }
    candidates.push(arc)
  }
  candidates.sort((a,b)=>a.cost-b.cost)
  let best,cost=Infinity,budget=360
  const stride=Math.ceil(keys.length/18)
  const tests=keys.filter((k,i)=>!i||k.outside||(keys.length-1-i)%stride===0).reverse()
  const full=Math.max(4,Math.ceil(tests.length/6))
  arcs:for(const arc of candidates){
    if(arc.cost>=cost)break
    let score=arc.cost
    if(world?.blocked)for(let k=0;k<tests.length&&score<cost;k++){
      // One complete pass is at most 97 pairs plus seven groups of
      // eight. Avoid an unbounded scan even deep inside dense foliage.
      if(budget<10)break arcs
      const key=tests[k],points=key.points??=bodyTargets(key,v.spec)
      eyeAt(eye,key.target,key.u,arc,world)
      budget--
      if(world.blocked(eye,points[0])){score+=70;continue}
      budget--
      if(world.blocked(eye,points[3])){score+=45;continue}
      if(k===tests.length-1||k%full===0)for(let j=1;j<points.length&&score<cost;j++){
        if(j===3)continue
        budget--
        if(world.blocked(eye,points[j]))score+=j<3?3:1
      }
    }
    if(score>=cost)continue
    best=arc;cost=score
    if(!score)break
  }
  return best
}

// Set a single lens for the entire sweep. Account for an open lid,
// the pickup's long overhangs and the title-safe band on narrow screens.
function compose(c,root,v,world,shot){
  const keys=path(root,v,shot.height,shot.result,shot.field)
  shot.field=null
  const arc=chooseArc(root,keys,shot,v,world)
  const inv=new Quaternion(),p=new V(),spec=v.spec
  let width=0,rise=0
  for(const key of keys){
    eyeAt(c.position,key.target,key.u,arc,world)
    c.lookAt(key.target)
    inv.copy(c.quaternion).invert()
    for(let i=0;i<8;i++){
      p.set((i&1?1:-1)*(spec.halfWidth+.092),i&2?key.height:-.05,(i&4?1:-1)*(spec.halfLength+.12))
        .applyQuaternion(key.quaternion).add(key.position).sub(c.position).applyQuaternion(inv)
      width=Math.max(width,Math.abs(p.x)/-p.z)
      rise=Math.max(rise,Math.abs(p.y)/-p.z)
    }
  }
  return {arc,width,rise,position:root.position.clone(),rotation:root.quaternion.clone(),
    aspect:c.aspect,spec:v.spec,angle:shot.angle,height:roof(v)}
}

class BattleLens extends OrbitShot{
  place(c,root,v,world){
    if(this.preview)return super.place(c,root,v,world)
    const old=this.move
    if(!old||this.result&&(old.spec!==v.spec||old.angle!==this.angle||old.aspect!==c.aspect||old.height!==roof(v)||
      !old.position.equals(root.position)||!old.rotation.equals(root.quaternion)))
      this.move=compose(c,root,v,world,this)
    const {arc,width,rise}=this.move
    this.target.set(0,this.height,0).applyQuaternion(root.quaternion).add(root.position)
    eyeAt(c.position,this.target,this.u||0,arc,world)
    c.lookAt(this.target)
    const tall=c.aspect<=1.12
    const horizontal=this.result?(tall?.8:.408):.78,vertical=this.result&&tall?.45:.74
    const unit=Math.max(10.125/Math.max(16,this.focal)*this.radius/arc.radius,width/(horizontal*c.aspect),rise/vertical)
    c.fov=2*Math.atan(unit)/rad
    this.focus=this.depth?c.position.distanceTo(this.target):0
  }
}

export class GridLens extends BattleLens{
  constructor(result=false){
    super()
    // Let the whole grid stay in focus when choosing a car.
    this.depth=false
    this.result=result
    this.preview=!result
    this.age=0
    this.view=this.slide=this.from=0
    this.travel=1
  }
  // Follow the outside of the pole slot so the neighbouring row never
  // passes between the camera and the car. Keep this angle across picks.
  cycle(){
    this.from=this.slide
    this.view=(this.view+1)%3
    this.travel=0
  }
  advance(dt){
    this.age+=dt
    if(this.travel>=1)return
    const duration=.24+.39*Math.abs(this.view-this.from)
    const t=this.travel=Math.min(1,this.travel+dt/duration)
    this.slide=mix(this.from,this.view,eased(t))
  }
  place(c,root,v,world){
    const tall=c.aspect<=1.12
    this.angle=this.result?(v.condition.failure?-145:137):-147+Math.sin(this.age*.21)*5.5
    this.elevation=this.result?12:6.4+Math.sin(this.age*.23)*1.3
    this.height=v.spec.pickup?.89:.72
    this.radius=v.spec.pickup?6.66:6.22
    this.focal=(this.result?30:30.3)*Math.min(1.06,c.aspect/(tall?1.26:1.8))
    if(this.result){
      this.radius*=tall?1.27:1.43
      if(this.focal<16)this.radius*=16/this.focal
    }
    this.frameX=this.result?.473:tall?.55:.728
    this.frameY=this.result?tall?.283:.498:tall?.348:.401
    if(this.slide&&!this.result){
      const front=Math.max(0,1-this.slide),rear=Math.max(0,this.slide-1)
      this.angle=-90+(this.angle+90)*front+(50+Math.sin(this.age*.21)*2.5)*rear
      this.elevation=mix(6,this.elevation,front)+rear*(v.spec.pickup?11:7)
      this.focal*=(22.3+8*front*front+1.6*rear*rear)/30.3
      this.frameX=tall?.5+.05*front-.04*rear:.697+.031*front-.048*rear
      this.frameY-=rear*(tall?.019:.063)
    }
    // Both timing gantries straddle the front of the orbit. Track inside
    // the left upright and compensate the lens to hold apparent scale.
    if(!this.result&&this.angle>-147&&this.angle<-108){
      const t=Math.min((this.angle+147)/8,1,(-108-this.angle)/22)
      const clear=mix(this.radius,5.54,eased(t))
      this.focal*=clear/this.radius
      this.radius=clear
    }
    super.place(c,root,v,world)
    // On narrow screens widen the lens in place. Backing into the
    // scenery would put a fence or a spectator in the shot.
    if(!this.result&&this.focal<16)c.fov=2*Math.atan(10.125/this.focal)/rad
  }
}

// Two continuous, physically placed shots. The first reveals both rows
// ahead and the second travels from a low rear quarter into chase view.
export class BattleFilm{
  constructor(race,start){
    this.race=race
    this.start=start
    this.clock=this.bank=0
    this.shot=start?new OrbitShot():new BattleLens()
    if(!start)this.shot.field=race
    this.shot.aperture=start?.18:.61
    this.length=start?4.25:outro
  }
  render(view,audio,ui,dt){
    const t=this.clock,race=this.race,v=race.player.vehicle
    const a=this.shot,u=clamp(t/this.length,0,1)
    const rate=this.start?1:slow
    if(!this.start)dt=Math.min(.13,dt,this.length-t)
    this.bank+=dt*rate
    while(this.bank>=stepSize){
      if(this.start)race.stage(.13+.62*Math.max(0,Math.sin(t*5)),stepSize)
      else race.runOut()
      this.bank-=stepSize
    }
    const cut=this.start&&t>2.12
    if(!this.start){
      a.win=race.winner===race.player
      a.u=(t+dt)/this.length
      a.height=.64
      a.radius=a.win?7.4:6.33
      a.focal=35
      a.frameX=.56
    }else if(!cut){
      a.pan=-6.98
      a.height=1.1
      a.angle=mix(6,18,2*u)
      a.radius=(15.4-u*2.7)*Math.max(1,1.08/view.aspect)
      a.elevation=mix(36,24,u)
      a.focal=22
      a.frameX=view.aspect<1?.365:.417
    }else{
      a.pan=0
      a.height=.82
      a.angle=39*(1-u)*2
      a.elevation=5+9*u
      a.focal=30
      a.radius=4.2+3.4*u
      a.frameX=.5
    }
    if(this.cut!==cut)view.frame=0
    this.cut=cut
    view.draw(v,2,dt*rate,.39,a,dt)
    audio.update(v,view.car.sound,2,null,rate,view)
    const css=ui.style
    css.setProperty('--card',String(clamp(Math.min((t-.05)*3,(this.length-t)*3),0,1)))
    css.setProperty('--iris',String(clamp(1-5*t,0,1)))
    css.setProperty('--sweep',String(u))
    this.clock+=Math.min(.13,dt)
    return this.clock>=this.length
  }
}
