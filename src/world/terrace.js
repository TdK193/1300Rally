import * as T from 'three'
import {canvas,smooth} from './core.js'
import {waterLayer} from './wetMirror.js'
import {receiveLamps} from './lamps.js'

const {sin,cos}=Math
const slices=7,rows=7,width=.87,height=width*2/3
const colours=[0x0d3ca0,0xffd323,0xd0222c]

// Duplicate the stitches at the colour changes. The fabric shares its
// positions there but the blue, yellow and red yarns have hard boundaries.
export function tricolour(){
  const p=[],tint=[],index=[],colour=new T.Color()
  for(let k=0;k<3;k++){
    const start=p.length/3
    for(let i=0;i<=slices;i++)for(let j=0;j<=rows;j++){
      const n=start+i*(rows+1)+j
      p.push(0,0,0)
      const hem=(j===0||j===rows||i===0||i===slices)?.86:1
      colour.setHex(colours[k]).multiplyScalar(hem)
      tint.push(colour.r,colour.g,colour.b)
      if(i<slices&&j<rows)index.push(n,n+rows+1,n+1,n+1,n+rows+1,n+rows+2)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setIndex(index)
  geo.setAttribute('color',new T.Float32BufferAttribute(tint,3))
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3).setUsage(T.DynamicDrawUsage))
  geo.boundingSphere=new T.Sphere(new T.Vector3(.38,.86,0),.91)
  return geo
}

// Integrate the slope one strip at a time instead of stretching a flat
// quad. A stronger breeze lifts the free end. A wet flag hangs lower.
// The pinned edge follows the staff exactly, even during a sprint.
export function fly(geo,phase,wind,rain,running){
  const pos=geo.attributes.position
  const lift=Math.min(1,.12*wind+.52*running+.14*sin(.7*phase))
  const droop=.69-.49*lift+.15*rain
  const span=slices*3,ds=width/span
  for(let j=0;j<=rows;j++){
    const v=j/rows
    let x=.007,y=1.228-height*v,z=0
    for(let i=0;i<=span;i++){
      const u=i/span,n=(i+Math.floor(i/slices))*(rows+1)+j
      if(i<span)pos.setXYZ(n,x,y,z)
      if(i>0&&i%slices===0)pos.setXYZ(n-rows-1,x,y,z)
      const ripple=phase-u*9.15+v*.49+.38*sin(phase*.37+u*5.2-v)
      const deep=sin(ripple)*.42+sin(ripple*1.93+v*.65)*.20+sin(phase*.48)*.24
      const curl=sin(ripple*2.9+v*.31)*u*u*.29
      const dz=(deep+curl)*(.81+.29*lift)-running*.52
      const dy=-droop*(.62+u)+.14*sin(ripple+v)+curl*.39
      const dx=ds/Math.sqrt(1+dy*dy+dz*dz)
      x+=dx;y+=dx*dy;z+=dx*dz
    }
  }
  pos.needsUpdate=true
  geo.computeVertexNormals()
}

function catchlight(){
  return canvas(96,96,ctx=>{
    const tint=ctx.createRadialGradient(48,48,0,48,48,48)
    tint.addColorStop(0,'#fff')
    tint.addColorStop(.095,'#fbfff4')
    tint.addColorStop(.18,'rgba(217,235,255,.52)')
    tint.addColorStop(.5,'rgba(181,219,255,.11)')
    tint.addColorStop(1,'rgba(178,214,255,0)')
    ctx.fillStyle=tint
    ctx.fillRect(0,0,96,96)
  },false)
}

export function crowdProps(w){
  const fabric=new T.MeshStandardMaterial({vertexColors:true,roughness:.89,side:T.DoubleSide,metalness:0})
  fabric.onBeforeCompile=shader=>receiveLamps(shader,w,.9)
  fabric.customProgramCacheKey=()=> 'woven tricolour'
  const stick=new T.CylinderGeometry(.008,.0105,1.47,7).translate(0,.528,0)
  const wood=new T.MeshStandardMaterial({color:0xc2a677,roughness:.62})
  const glint=catchlight()
  const direction=new T.Vector3(),look=new T.Vector3()

  function flag(p){
    const mount=new T.Group(),staff=new T.Mesh(stick,wood),cloth=new T.Mesh(tricolour(),fabric)
    mount.add(staff,cloth)
    mount.name='Romanian supporters’ flag'
    mount.rotation.order='YXZ'
    for(const m of [cloth,staff]){
      m.layers.enable(waterLayer)
      m.castShadow=m.receiveShadow=true
    }
    mount.visible=false
    w.group.add(mount)
    return (visible,rig,a,t,view)=>{
      mount.visible=visible
      if(!visible)return
      const env=w.wake.uniforms
      const phase=t*5.1+p.step*47+.94*env.windPhase.value
      const run=smooth(.14,3.8,a.speed)
      const oscillation=sin(t*4.77+p.step*11)
      mount.position.set(-.008,-.074,.009).applyMatrix4(rig.bones[11].matrixWorld)
      mount.rotation.set(.040+.077*cos(phase*.59)-.46*run,a.yaw-.22+.27*sin(phase*.41),
        -.158-.21*oscillation-.13*run)
      fly(cloth.geometry,phase,env.windForce.value,view.rain,run)
    }
  }
  function cameraFlash(){
    const flash=new T.Sprite(new T.SpriteMaterial({map:glint,blending:T.AdditiveBlending,depthWrite:false,
      transparent:true,color:0xfff8ea,toneMapped:false}))
    flash.name='Photographer flash'
    flash.visible=false
    w.group.add(flash)
    return (visible,rig,a,t,view,eye)=>{
      const age=view.time-a.shotAt
      flash.visible=visible&&age>=0&&age<.135&&!a.route
      if(!flash.visible)return
      const lens=rig.bones[15].matrixWorld
      flash.position.set(0,.097,.045).applyMatrix4(lens)
      direction.set(0,0,1).transformDirection(lens)
      look.subVectors(eye,flash.position).normalize()
      const aim=smooth(.1,.96,look.dot(direction))
      const pulse=1-smooth(.027,.135,age)
      flash.material.opacity=aim*pulse*.92
      flash.scale.setScalar(.24+.78*aim*pulse)
    }
  }
  return p=>p.flag?flag(p):p.role==='camera'?cameraFlash():null
}
