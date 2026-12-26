import * as T from 'three'
import {exposedBrake,placeBrake,brokenBall,rearBeamPose} from '../exposedBrake.js'
import {stubRadius} from '../../hubs.js'
import {seq,tau,smooth,mix} from '../dacia1300/extSurface.js'
import {lightBatch} from './rivalSkin.js'

// Only needed through an empty arch. Keep the driven shafts, steering
// links, spring and damper in a single packed draw per exposed corner.
function suspension(m,d,front,truck,swing){
  const b=lightBatch(front?'Front suspension':'Rear suspension',m)
  const x=d.track*.5,h=d.wheelRadius
  function damper(a,c,turns){
    const at=t=>a.map((v,i)=>mix(v,c[i],t))
    b.rod(m.slats,a,at(.59),.022)
    b.rod(m.trim,at(.58),c,.011)
    b.rod(m.steel,at(.88),c,.024)
    if(!turns)return
    for(const t of [0,1])b.cyl(m.steel,at(t),.077,.018,'y',10)
    const coil=seq(turns*10).map(t=>{
      const [x,y,z]=at(t),angle=turns*t*tau
      return new T.Vector3(x+.063*Math.cos(angle),y,z+.063*Math.sin(angle))
    })
    b.add(m.steel,new T.TubeGeometry(new T.CatmullRomCurve3(coil),turns*9,.007,4))
  }
  if(front){
    const dx=swing?-.034:0,lift=truck?.079:0
    for(const dir of [-1,1]){
      b.rod(m.steel,[-.099,brokenBall,-.004],[.343+dx-x,.202+lift*.62-h,dir*.177],.022)
      b.rod(m.steel,[-.099,.11,.007],[.35+dx-x,.424+lift*.62-h,dir*.136],.017)
    }
    b.rod(m.trim,[-.103,-.02,.127],[.335+dx-x,.266+lift*.7-h,.129],.01)
    b.rod(m.rubber,[.398+dx-x,.267+lift*.7-h,.129],[.277+dx-x,.266+lift*.7-h,.129],.02)
    damper([-.153,.125,.004],[.443+dx-x,.735+lift-h,0],6)
    if(!swing){
      b.rod(m.steel,[-.092,0,0],[.167-x,.297+lift-h,0],.017)
      const boot=[]
      for(let i=0;i<5;i++){
        const x=-.115-.016*i,r=.044-.004*i
        boot.push(new T.Vector2(r,x),new T.Vector2(r-.01,x-.008))
      }
      b.add(m.seat,new T.LatheGeometry(boot,9).rotateZ(-Math.PI/2))
      b.cyl(m.trim,[-.111,0,0],.045,.009,'x',10)
    }
  }else if(swing){
    b.rod(m.steel,[-.087,0,0],[.133-x,.301-h,0],.036)
    b.rod(m.steel,[-.138,-.023,-.053],[.411-x,.26-h,-.46],.021)
    damper([-.156,.034,0],[.439-x,.607-h,-.022],5)
    damper([-.112,-.019,.038],[.482-x,.581-h,.103])
  }else{
    b.rod(m.slats,[-.087,0,0],[-x,0,0],truck?.047:.036)
    if(truck){
      for(const dir of [-1,1]){
        b.rod(m.steel,[.452-x,-.06,0],[.452-x,.38-h,dir*.64],.03)
        b.rod(m.steel,[.452-x,-.08,0],[.452-x,.316-h,dir*.41],.022)
      }
      b.box(m.trim,[.452-x,-.087,0],[.095,.012,.147])
      damper([.513-x,-.041,-.044],[.422-x,.578-h,-.235])
    }else{
      b.rod(m.steel,[.433-x,-.047,0],[.432-x,.225-h,-.57],.03)
      damper([.454-x,-.034,-.01],[.454-x,.431-h,-.01],4)
      damper([.51-x,-.04,.013],[.494-x,.516-h,.104])
    }
  }
  return b.finish().children[0]
}

// Blending is in the chassis frame. Outer joints inherit the hub's
// steering and collapse, inner mounts stay on the sprung chassis. The
// same vertices serve shadows, distant cars and reflections.
function bindLinks(template,wheel,shell,d,beam){
  const {hub,s,end}=wheel
  const mesh=template.clone()
  mesh.visible=false
  mesh.geometry=template.geometry.clone()
  mesh.position.set(s*d.track*.5,d.wheelRadius,end*d.wheelbase*.5)
  mesh.scale.x=s
  mesh.updateMatrix()
  mesh.matrixAutoUpdate=false
  shell.add(mesh)
  const {position,normal}=mesh.geometry.attributes
  position.setUsage(T.DynamicDrawUsage)
  normal.setUsage(T.DynamicDrawUsage)
  const ref=template.geometry.attributes
  const weight=new Float32Array(position.count)
  let low=Infinity
  for(let i=0;i<weight.length;i++){
    const x=position.getX(i),y=position.getY(i),z=Math.abs(position.getZ(i))
    weight[i]=end<0?smooth((x+.289)/.18)*smooth((.39-y)/.26):
      beam?smooth((.12-y)/.154)*smooth((.46-z)/.33):smooth((x+.46)/.29)*smooth((.19-y)/.2)*smooth((.45-z)/.32)
    if(end<0&&!weight[i])low=Math.min(low,y)
  }
  mesh.geometry.boundingSphere=new T.Sphere(new T.Vector3(),1.1)
  const pose=new T.Matrix4(),last=new T.Matrix4().makeScale(0,0,0)
  const mirror=beam?new T.Matrix4().makeScale(s,1,1):new T.Matrix4().makeScale(1,1,s)
  const rest=new T.Vector3(),target=new T.Vector3(),up=new T.Vector3(),axle=new T.Matrix4()
  return function update(){
    mesh.visible=!wheel.rolling.visible
    if(!mesh.visible)return
    hub.updateMatrix()
    shell.updateMatrix()
    shell.parent.updateMatrix()
    pose.multiplyMatrices(shell.parent.matrix,shell.matrix).multiply(mesh.matrix)
    // At full compression an inboard pivot can buckle up into the pan,
    // but the wishbone should never reach through the road under the hub.
    const e=pose.elements
    up.set(e[1],e[5],e[9])
    const lift=end<0?Math.max(0,hub.position.y-stubRadius-e[13]-low+up.x*.31+Math.abs(up.z)*.18):0
    if(beam)axle.copy(beam.matrix).setPosition(hub.position)
    pose.invert().multiply(beam?axle:hub.matrix).multiply(mirror)
    if(last.equals(pose))return
    last.copy(pose)
    for(let i=0;i<weight.length;i++){
      rest.fromBufferAttribute(ref.position,i)
      target.copy(rest).applyMatrix4(pose).lerp(rest,1-weight[i])
      if(end<0&&rest.y<low+.06)target.addScaledVector(up,lift*(1-weight[i]))
      position.setXYZ(i,target.x,target.y,target.z)
      rest.fromBufferAttribute(ref.normal,i)
      target.copy(rest).transformDirection(pose).lerp(rest,1-weight[i]).normalize()
      normal.setXYZ(i,target.x,target.y,target.z)
    }
    position.needsUpdate=normal.needsUpdate=true
  }
}

export function fitRivalHubs(wheels,shell,entry,m,d){
  const beam=entry.family==='eleven'?null:new T.Object3D()
  const gears=[true,false].map(front=>({
    brake:exposedBrake(entry,front,{lightBatch,m}),
    arms:suspension(m,d,front,entry.family==='pickup',entry.family==='eleven')
  }))
  const mounts=wheels.map(w=>{
    const {brake,arms}=gears[+(w.end>0)]
    const stub=brake.clone()
    stub.scale.z=w.s
    w.hub.add(stub)
    const follow=bindLinks(arms,w,shell,d,w.end>0?beam:null)
    return ()=>{
      placeBrake(stub,w.rolling)
      follow()
    }
  })
  return ()=>{
    if(beam&&(!wheels[1].rolling.visible||!wheels[3].rolling.visible))rearBeamPose(beam,wheels,d.track)
    for(const mount of mounts)mount()
  }
}
