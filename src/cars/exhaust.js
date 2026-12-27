import {Group,Object3D,Vector3} from 'three'
import {exhaustLayout,sportPoint} from '../exhaustDamage.js'
import {foundry,alloy,iron,bright,baked,casting,galvanised,cavity} from './dacia1300/machining.js'

const tau=Math.PI*2
const steel=alloy(0xb2aba1,.43,.81),tin=alloy(0x87847a,.598,.623)
const oxide=alloy(0x6a4834,.69,.32)

// A hollow, sooted mouth with a turned-over steel lip. The outer edge of
// the lip is the rim that contacts the road, including on the short Sport.
function outlet(b,m,form,length){
  const [x,y,z]=form.tip,r=form.radius
  const tube=m?.pipe||steel,dark=m?.grille||cavity
  const n=m?9:26
  const skin=(mat,a,bottom,radius)=>b.grid(mat,n,1,(u,t)=>
    [x+radius*Math.cos(u*tau),y+radius*Math.sin(u*tau),z+a+(bottom-a)*t])
  skin(tube,-length,-.001,r-.0015)
  skin(dark,0,-.061,r-.004)
  b.cyl(dark,[x,y,z-.061],r-.003,.001,'z',n)
  if(m)return
  b.ring(bright,[x,y,z],r-.002,.002,'z',n)
  b.ring(oxide,[x,y,z-length+.012],r-.001,.0018,'z',n)
  skin(iron,-length+.017,-length+.026,r-.0005)
}

function longitudinal(b,m,form,entry){
  const at=entry?.family==='sport'?sportPoint:p=>p
  const r=form.radius-.01
  b.line(m?.steel||steel,[form.hinge,at([-.39,.297,1.554]),at([-.465,.271,1.605]),
    at([-.478,.257,1.66])],r,12,16)
  // Rolled oval jacket, swaged end caps and the hooks still welded to
  // both bands. The torn upper rubber stays on the boot floor.
  const oval=(mat,z,r,d)=>b.grid(mat,28,1,(u,t)=>at([
    -.478+Math.cos(u*tau)*r,.278+Math.sin(u*tau)*r*.714,z+(t-.5)*d]))
  oval(m?.pipe||steel,1.85,.095,.438)
  for(const z of [1.631,2.069]){
    b.blob(m?.steel||casting,at([-.478,.278,z]),[.096,.069,.015],null,24)
    if(m)continue
    oval(bright,z,.097,.011)
    b.cyl(iron,at([-.478,.257,z]),r+.014,.049,'z',17)
  }
  if(!m){
    for(const z of [1.684,2.015]){
      oval(galvanised,z,.097,.022)
      b.rod(iron,at([-.572,.283,z]),at([-.577,.344,z]),.008)
      b.cyl(steel,at([-.578,.344,z]),.008,.046,'x',9)
      b.bolt(at([-.602,.344,z]),.009,'x',galvanised)
    }
    b.rod(oxide,at([-.558,.241,1.637]),at([-.558,.241,2.063]),.003)
  }
  outlet(b,m,form,form.tip[2]-at([0,0,2.054])[2])
}

function transverse(b,m,form){
  b.cyl(m?.pipe||tin,[0,.3,1.799],.061,.599,'x',22)
  if(!m){
    for(const x of [-.294,-.248,.248,.294]){
      b.ring(iron,[x,.3,1.799],.062,.004,'x',19)
      if(Math.abs(x)<.29)b.rod(iron,[x,.351,1.803],[x,.372,1.762],.009)
    }
    b.cyl(oxide,[-.3,.303,1.796],.031,.016,'x',17)
  }
  b.line(m?.steel||baked,[[-.298,.303,1.796],[-.345,.299,1.8],[-.395,.291,1.844],
    [-.436,.287,1.909],[-.437,.287,1.933]],.024,12,18)
  outlet(b,m,form,.091)
}

function utility(b,m,form){
  b.line(m?.steel||baked,[form.hinge,[-.357,.319,1.742],[-.369,.292,2.148],
    [-.384,.283,2.196],[-.388,.28,2.235]],.024,12,24)
  if(!m){
    b.ring(iron,[-.37,.292,2.145],.026,.004,'z')
    b.rod(iron,[-.377,.312,2.135],[-.424,.367,2.133],.009)
    b.cyl(galvanised,[-.425,.367,2.133],.009,.061,'x',11)
    b.cyl(galvanised,[-.386,.28,2.226],form.radius+.002,.029,'z',20)
  }
  outlet(b,m,form,.115)
}

// A heavy shunt can move the fixed pipe several centimetres towards the
// axle. Connect that displaced socket to the rigid assembly with a ribbed
// flex. The mount follows the very same vertices used for dents and rewind.
function coupling(shell,floor,form){
  const axis=new Vector3(0,0,1),delta=new Vector3(),hinge=new Vector3(...form.hinge)
  const a=floor.geometry.attributes.position
  let socket=0,nearest=Infinity,version=-1
  for(let i=0;i<a.count;i++){
    const d=delta.fromBufferAttribute(a,i).distanceToSquared(hinge)
    if(d<nearest){nearest=d;socket=i}
  }
  const rest=new Vector3().fromBufferAttribute(a,socket)
  const b=foundry('Exhaust bellows')
  b.grid(iron,12,24,(u,t)=>{
    const r=.022+.003*Math.cos(12*tau*t)
    return [r*Math.cos(tau*u),r*Math.sin(tau*u),.128*t]
  })
  const flex=b.finish(.76)
  flex.position.copy(hinge)
  flex.visible=false
  flex.scale.z=.001
  shell.add(flex)
  return ()=>{
    if(version===a.version)return
    version=a.version
    delta.fromBufferAttribute(a,socket).sub(rest)
    const length=delta.length()
    flex.visible=length>.01
    if(!flex.visible)return
    flex.quaternion.setFromUnitVectors(axis,delta.normalize())
    flex.scale.z=length/.128
  }
}

// A single rigid assembly pivots at the flexible joint. Compact cars use
// their existing paint atlas and the same LOD, shadow and fade passes.
export function fitExhaust(shell,entry,{m,lightBatch,floor}={}){
  const form=exhaustLayout(entry)
  const name='Trailing exhaust'
  const b=m?lightBatch(name,m):foundry(name)
  if(m){
    const [x,y,z]=form.hinge
    b.rod(m.steel,form.hinge,[x,y+.108,z-.064],.029)
  }
  if(form.transverse)transverse(b,m,form)
  else if(entry?.family==='pickup')utility(b,m,form)
  else longitudinal(b,m,form,entry)
  const part=m?b.finish():b.finish((x,y)=>.96-.55*Math.max(0,y-.16),-1)
  const pivot=new Group()
  pivot.name='Exhaust flex joint'
  pivot.position.set(...form.hinge)
  part.position.copy(pivot.position).negate()
  // Gas and flame start here, wherever dents, springs and shake put it.
  const mouth=new Object3D()
  mouth.name='Tailpipe mouth'
  mouth.position.set(...form.tip).sub(pivot.position)
  pivot.add(part,mouth)
  shell.add(pivot)
  const connect=floor&&coupling(shell,floor,form)
  function update(view){
    connect?.()
    const tail=view?.condition?.tail
    const drop=tail?.angle||0
    const down=drop+(view?.pipe?.lift||0),across=(tail?.pan||0)+(view?.pipe?.swing||0)
    pivot.rotation.set(form.transverse?0:down,across,form.transverse?down:0,'YXZ')
  }
  update.outlet={mouth,radius:form.radius}
  return update
}
