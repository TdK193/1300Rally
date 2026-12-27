import {battleRim,wheelSpec} from './wheels.js'
import {rivalTyre} from './rivalTyre.js'
import * as T from 'three'
import {inset} from '../../hubs.js'
import {buildBody} from '../dacia1300/extBody.js'
import {rivalCargo} from '../dacia1300/breakCargo.js'
import {buildTrim} from '../dacia1300/extTrim.js'
import {panelWarp} from '../dacia1300/panelWarp.js'
import {shellFor} from '../coachworks/profiles.js'
import {sheet,glazing} from '../coachworks/sheet.js'
import {fittingsFor} from '../coachworks/trim.js'
import {passengerCell} from '../coachworks/cell.js'
import {pressParts} from '../dacia1300/deformation.js'
import {fittings} from '../dacia1300/attachments.js'
import {breakHinge} from '../dacia1300/breakProfile.js'
import {rivalPaint,lightBatch} from './rivalSkin.js'
import {compactPasses} from '../../compactPasses.js'
import {armour} from './kit.js'
import {detachable} from './loose.js'
import {fitRivalEngine} from './rivalEngine.js'
import {fitRivalHubs} from './rivalHubs.js'
import {fitExhaust} from '../exhaust.js'
import {prepareDoors} from '../doors/index.js'
import {seatedLegs} from '../doors/occupants.js'
import {mirrorHead,mirrorFoot} from '../dacia1300/mirrorMount.js'
import {stations,surface,pin,visor} from '../helmet.js'
import {seq,tau} from '../dacia1300/extSurface.js'

function rollingStock(m,d,entry){
  const b=lightBatch(d.raid?'Gravel tyre and eight-spoke rim':wheelSpec(entry).finish,m)
  rivalTyre(b,m)
  battleRim(b,m,entry,true)
  b.form(g=>g.scale(d.tyreWidth/.155,d.wheelRadius/.29,d.wheelRadius/.29))
  return b.finish()
}

// Use the close car's glass, shell and crown contours. A low pitch on
// the passenger side angles the visor toward the open road book.
function helmet(b,m,s,x,y,z){
  const nav=s>0
  const tilt=nav?-.354:-.071,sn=Math.sin(tilt),cs=Math.cos(tilt)
  const at=([u,h,d])=>[x+u,y+(nav?1.145:1.168)+cs*h-sn*d,z+(nav?.018:.049)+sn*h+cs*d]
  b.grid(m.helmet,seq(16,0,tau),stations.map((_,i)=>i),(a,k)=>at(surface(a,k)))
  const arc=seq(9,-1.47,1.47)
  b.grid(m.visor,arc,4,(a,v)=>at(visor(a,v,.004)))
  for(const j of [0,1])b.line(m.rubber,arc.map(a=>at(visor(a,j,.005))),.006)
  for(const side of [-1,1]){
    b.cyl(m.steel,at([side*.122,.004,-.016]),.018,.008,'x',9)
    b.grid(nav?m.slats:m.red,1,[1,3,5,6,7,8,9,10,11,12],(u,t)=>{
      const a=side*(.004+.014*u)
      return at(t===8?[a,.132-a*a*3,0]:pin(a,t<8?t:16-t,t>8))
    })
  }
}

// The driver's forearms follow the rim, the navigator's hands hold a
// folded timing card. Fold the profiles into the same mesh as the cabin.
function crew(b,m,p,s,x,y,z){
  seatedLegs(b,p,s,{cloth:m.pad,boot:m.seat},true)
  const at=(a,h,d)=>[x+a,y+h,z+d]
  if(s<0){
    const rim=[]
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8
      rim.push(at(.187*Math.cos(a),1.016+.164*Math.sin(a),-.195-.09*Math.sin(a)))
    }
    b.line(m.seat,rim,.011,4,16,true)
    b.rod(m.steel,rim[0],rim[8],.011)
    b.cyl(m.seat,at(0,1.016,-.195),.034,.046,'z',8)
  }else{
    b.box(m.seat,at(0,.902,-.198),[.25,.285,.019],0,[-.62,0,0])
    b.box(m.clear,at(0,.911,-.184),[.238,.28,.009],0,[-.62,0,0])
  }
  for(const a of [-1,1]){
    const hand=s<0?.179:.116
    const rows=[
      [.115,.958,-.033,.044],[.173,.945,-.033,.067],[.208,.841,-.03,.059],
      [.212,.795,-.053,.052],[.211,.799,-.09,.051],
      [hand+.017,s<0?.912:.853,-.142,.044],[hand,s<0?.983:.881,-.169,.033]
    ]
    // Transport each elliptical cuff around the bend in the elbow.
    const path=rows.map(([dx,h,d])=>new T.Vector3(...at(a*dx,h,d)))
    const frames=path.map((centre,i)=>{
      const axis=path[Math.min(i+1,path.length-1)].clone().sub(path[Math.max(0,i-1)]).normalize()
      const right=new T.Vector3(1,0,0).addScaledVector(axis,-axis.x).normalize()
      const up=axis.clone().cross(right)
      return {centre,right,up,r:rows[i][3]}
    })
    b.grid(m.pad,7,frames,(t,{centre,right,up,r})=>
      centre.clone().addScaledVector(right,r*Math.cos(2*Math.PI*t)).addScaledVector(up,r*Math.sin(2*Math.PI*t)).toArray())
    b.blob(m.seat,at(a*hand,s<0?.999:.886,s<0?-.183:-.175),[.039,.048,.041])
  }
}

// Preserve the silhouette through the glass. Only the player needs moving
// hands and dials. End the formed floor at the axle stations. The luggage
// well and the engine compartment close off their own ends of the body.
function equipment(b,m,p,d){
  const [,y,z]=p?.driver||[0,0,0]
  const pan=p?.pickup?.315:.244,half=d.wheelbase*.5
  const floor=[[-.516,.044],[-.438,0],[-.129,0],[-.092,.067],[.092,.067],[.129,0],[.438,0],[.516,.044]]
  b.grid(m.slats,floor,9,([x,h],t)=>{
    const z=half*(2*t-1)
    const width=1-(p?.eleven?.31:.21)*T.MathUtils.smoothstep(Math.abs(z),half-.74,half-.407)
    return [x*width,pan+h+.064*(2*t-1)**6,z]
  })
  for(const s of [-1,1]){
    b.box(m.steel,[.321*s,pan,-.015],[.061,.048,d.wheelbase-.13])
    const x=s*(p?.eleven?.321:.353)
    b.blob(m.seat,[x,.871+y,z-.057],[.216,.285,.156])
    helmet(b,m,s,x,y,z)
    b.rod(m.stripe,[x-.113,.819+y,z-.162],[x-.092,1.012+y,z-.102],.024)
    crew(b,m,p,s,x,y,z)
    const mirror=b.doors?.get(s,0)??b
    const base=mirrorFoot(p,s,m.family)
    mirror.blob(m.rubber,base.toArray(),[.019,.027,.046])
    mirrorHead(mirror,m,p,s,base,true)
  }
}

function hinge(part,x,y,z){
  const pin=new T.Group()
  pin.position.set(x,y,z)
  part.position.copy(pin.position).negate()
  pin.add(part)
  return pin
}

export function rivalExterior(entry,d){
  const root=new T.Group(),m=rivalPaint(entry,d.wheelbase*.5),p=shellFor(entry)
  root.name=entry.model+' • '+entry.name+' #'+entry.number
  const body=lightBatch('Rival coachwork',m),skin=lightBatch('Bonnet skin',m)
  const trunk=lightBatch(p?.pickup?'Papuc tailgate':p?.eleven?'Engine cover':m.estate?'Break tailgate':'Boot lid',m)
  const front=lightBatch('Front bumper assembly',m),rear=lightBatch('Rear bumper assembly',m)
  const doors=prepareDoors(body,m,p,lightBatch)
  if(p){
    sheet(body,m,p,skin,trunk)
    glazing(body,m,p)
    fittingsFor(body,m,p,skin,front,rear,trunk,entry)
    passengerCell(body,m,p)
  }else{
    buildBody(body,m,skin,trunk)
    buildTrim(body,m,skin,front,rear,trunk)
  }
  equipment(body,m,p,d)
  const panels=[body,skin,trunk,front,rear].map(b=>b.finish())
  panels.push(...doors.finish())
  const [shell,lid,boot,fore,aft]=panels
  for(const part of panels)part.traverse(panelWarp(p,m.estate))
  const dents=pressParts(panels.flatMap(g=>g.children),1,entry)
  doors.mount(shell)
  const bonnet=hinge(lid,0,p?.bonnet[3]??.776,p?.bonnet[2]??-1.964)
  const hatch=hinge(boot,...(p?[0,p.boot[2],p.boot[1]]:m.estate?breakHinge:[0,.912,1.493]))
  shell.add(fore,aft,hatch,bonnet)
  const kit=armour(entry,p,m,shell,fore,aft,lid,boot,lightBatch)
  const engine=fitRivalEngine(shell,m,p,d)
  const exhaust=fitExhaust(shell,entry,{m,lightBatch})
  const {min,max}=new T.Box3().setFromObject(shell)
  root.userData.shutterBounds=new T.Vector4(Math.max(-min.x,max.x)+.071,
    max.y+.14,min.z-.084,max.z+.084)
  const suspension=new T.Group()
  suspension.name='Sprung chassis'
  suspension.add(shell)
  shell.position.y=-.442
  root.add(suspension)

  const rim=rollingStock(m,d,entry),wheels=[]
  const cargo=m.estate?rivalCargo(shell,lightBatch,m,rim):null
  for(const s of [-1,1])for(const end of [-1,1]){
    const hub=new T.Group(),rolling=rim.clone()
    hub.add(rolling)
    root.add(hub)
    wheels.push({s,end,hub,rolling})
  }
  const moveAxles=fitRivalHubs(wheels,shell,entry,m,d)
  const damage=detachable(root,{fore,aft,lid,boot,kit,wheelNodes:wheels.map(w=>w.rolling)},update,m.scraps)
  const surfaces=new Set(),resources=new Set([m.depth,...m.scraps.values()])
  root.traverse(o=>{
    if(!o.geometry)return
    if(o.castShadow)o.customDepthMaterial=m.depth
    resources.add(o.geometry);resources.add(o.material)
    if(o.material.map)resources.add(o.material.map)
    if(o.geometry.userData.distant!=null){
      surfaces.add(o.geometry)
      compactPasses(o)
    }
  })
  let far=false
  function update(view={},_reflected=false,distance=0){
    const c=view.condition
    // Both thresholds lie past the fitting fade. Keep the shadow caster
    // alive throughout: it is culled against the light, not the chase camera.
    if(far?distance<50:distance>55){
      far=!far
      for(const g of surfaces)g.setDrawRange(far?g.userData.near:0,far?g.userData.distant:g.userData.near)
    }
    m.updateLighting(view,distance)
    const fade=view.exitFade||0
    m.updateGlass(c)
    m.windows.opacity=.43*(1-fade)
    doors.beforeDents(c)
    dents(c)
    doors.update(c)
    engine(view)
    exhaust(view)
    damage.update(view,_reflected,distance)
    fittings(fore,aft,c)
    bonnet.rotation.x=-(c?.lid||0)
    hatch.rotation.x=(p?.pickup?1:-1)*(c?.trunk||0)
    if(cargo)cargo.visible=!boot.visible||hatch.rotation.x<-.008
    suspension.rotation.set(view.pitch||0,0,-(view.roll||0))
    suspension.position.y=.442+(view.heave||0)
    for(let i=0;i<4;i++){
      const {s,end,hub,rolling}=wheels[i]
      const damage=c?.corners?.[i]
      hub.position.set(s*(d.track*.5-inset(damage)),d.wheelRadius+(view.wheelDrop?.[i]||0),
        d.wheelbase*.5*end+(damage?.setback||0))
      hub.rotation.y=(s<0?Math.PI:0)-(view.wheelSteer?.[i]??(end<0?view.steer||0:0))
      const tyre=view.tyres?.[i],phase=view.wheelSpin?.[i]??view.spin??0
      hub.rotation.z=s*(tyre?.camber||tyre?.bent||damage?.bend||0)+.046*(damage?.rim||0)*Math.sin(phase)
      rolling.rotation.x=-s*phase
    }
    moveAxles()
  }
  update()
  return {root,update,outlet:exhaust.outlet,setFinish:m.setFinish,loose:damage.loose,dispose(){
    damage.loose.clear().removeFromParent()
    root.removeFromParent()
    for(const obj of resources)obj.dispose()
    resources.clear()
  }}
}
