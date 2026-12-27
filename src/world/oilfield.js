import * as T from 'three'
import {Details,geometry,color} from './core.js'
import {receiveLamps} from './lamps.js'
import {reflectionLayer} from './probe.js'
import {pumpRanges} from './industrialRanges.js'

const V=T.Vector3
const blue=0x356071,teal=0x466e72,steel=0x413e39,rust=0x85462c,yellow=0xc68426
const shoe=0x908679,black=0x232524
const atSite=p=>(x,y,z)=>new V(p.x+p.u*x-p.v*z,p.y+y,p.z+p.v*x+p.u*z)

// Freestanding derricks rise high enough above the poplars for the driver
// to see the next district from the blind side of each hill.
function derrick(w,p){
  const {details:m}=w,at=atSite(p)
  const base=p.width*.414,levels=9
  const legs=[[-1,-1],[-1,1],[1,1],[1,-1]]
  const pos=(k,i)=>{
    const [u,v]=legs[k%4],r=base+(1.15-base)*(i/levels)
    return at(u*r,i*p.h/levels,v*r)
  }
  for(let k=0;k<4;k++){
    const foot=pos(k,0)
    w.course.post(foot,.398,p.h,'steel')
    m.box(foot,.91,.85,.91,0,shoe)
    m.beam(pos(k,0),pos(k,levels),.295,.295,blue)
    for(let i=0;i<levels;i++){
      const tint=i<levels-3?teal:i%2?0xa64b28:0xd9c899
      m.beam(pos(k,i),pos(k+1,i+1),.115,.131,tint)
      m.beam(pos(k+1,i),pos(k,i+1),.114,.131,tint)
      m.beam(pos(k,i+1),pos(k+1,i+1),.143,.224,blue)
    }
    if(k<2)w.cables?.run([at(0,p.h+.51,0),at((k*2-1)*base,.32,-base)],.044)
  }
  m.box(at(0,.27,0),base*2,.68,base*2,0,teal)
  w.course.box(at(0,0,0),base*2,base*2,.61,0,'steel')
  m.box(at(0,p.h+.71,0),1.71,1.42,2.38,0,steel)
  m.box(at(0,p.h+1.45,0),2.13,.14,2.68,0,rust)
  m.beam(at(0,.42,0),at(0,p.h,0),.217,.226,steel)
  m.box(at(0,p.h*.44,0),.91,2.18,.79,0,yellow)
  for(const [lift,span] of [[p.h,1.77],[p.h*6/9,3.55],[p.h*2/9,5.1]]){
    m.box(at(0,lift+.071,0),span*2,.22,span*2,0,steel)
    for(let i=0;i<4;i++){
      const [x,z]=legs[i],[u,v]=legs[(i+1)%4]
      for(const h of [.61,1.14])m.beam(at(x*span,lift+h,z*span),at(u*span,lift+h,v*span),.071,.066,yellow)
      m.beam(at(x*span,lift,z*span),at(x*span,lift+1.14,z*span),.055,.052,yellow)
    }
  }
}

function pumpBase(w,p){
  const {details:m}=w,at=atSite(p),a=p.bearing
  // Two trestles carry the fulcrum. Leave the space under the arm clear.
  m.box(at(-.18,.134,0),9.47,.38,2.62,a,shoe)
  w.course.box(at(-.18,-.21,0),9.47,2.62,.55,a,'concrete')
  w.course.box(at(-1.38,.26,0),5.87,2.31,1.76,a,'steel')
  w.course.post(at(3.96,.29,0),.33,1.05,'steel')
  m.box(at(-3.06,1.06,0),1.7,1.58,1.36,a,blue)
  m.box(at(-2.87,1.61,0),.58,.42,2.17,a,steel)
  m.box(at(-4.15,.66,0),.82,.74,.98,a,teal)
  for(const k of [-1,1]){
    for(const j of [-1,1]){
      m.beam(at(1.33*k,.29,1.06*j),at(0,4.92,.59*j),.18,.21,blue)
      m.beam(at(1.33*k,.35,1.06*j),at(.68*k,2.67,-.82*j),.082,.088,teal)
    }
    m.box(at(-1.1,.414,k),6.36,.231,.168,a,teal)
    m.box(at(0,2.67,.82*k),1.43,.123,.119,a,steel)
    m.box(at(0,4.8,.59*k),.68,.22,.33,a,black)
    m.beam(at(3.96,1.01,0),at(3.96,1.01,.71*k),.122,.141,teal)
  }
  m.box(at(0,4.93,0),.279,.295,1.74,a,rust)
  m.box(at(3.96,.94,0),.193,1.33,.218,a,blue)
  m.box(at(3.96,1.34,0),.418,.139,.427,a,teal)
}

// Every well turns its crank at its own pace. Its sound heaves with it.
export const strokeAt=(i,time)=>i*2.39+time*(.79+.056*(i%5))

// All wells share the same four moving shapes. Derive the walking beam
// angle from the crank and the intersection of two circles at the rocker
// pin. The pitman links therefore remain the same length at every phase.
export function oilfield(w,sites){
  const wells=sites.filter(p=>p.kind==='pump')
  for(const p of sites)if(p.kind==='rig')derrick(w,p)
  for(const p of wells)pumpBase(w,p)
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  material.onBeforeCompile=shader=>receiveLamps(shader,w)
  function part(name,build){
    const b={pos:[],col:[],idx:[]}
    const m=new Details(w)
    m.bucket=()=>b
    build(m)
    return {name,g:geometry(b.pos,b.idx,b.col)}
  }
  function instances({name,g},count){
    const obj=new T.InstancedMesh(g,material,count)
    obj.instanceMatrix.setUsage(T.DynamicDrawUsage)
    obj.receiveShadow=obj.castShadow=true
    obj.name='Pumpjack • '+name
    obj.layers.enable(reflectionLayer)
    return obj
  }
  const beam=part('walking beam',m=>{
    for(const k of [-1,1]){
      m.box([.372,k*.173,0],7.04,.073,.504,0,teal)
      m.box([-2.87,0,.427*k],.42,.372,.84,0,steel)
      m.box([0,0,.237*k],.74,.643,.104,0,blue)
    }
    // The horsehead runs on a circular sector concentric with the
    // fulcrum. Span the rim in one piece from one cheek to the other.
    const arc=(r,i,z)=>new V(r*Math.cos(i*.051),r*Math.sin(i*.051),z*.273)
    for(let i=-8;i<8;i++){
      const shade=color(yellow,.76+.19*(i%3===0))
      for(const k of [-1,1])m.face(arc(3.96,i,k),arc(3.96,i+1,k),arc(3.18,i+1,k),arc(3.18,i,k),shade)
      for(const r of [3.18,3.96])m.face(arc(r,i,-1),arc(r,i+1,-1),arc(r,i+1,1),arc(r,i,1),r>3.9?rust:steel)
    }
    for(const i of [-8,8])m.face(arc(3.96,i,-1),arc(3.18,i,-1),arc(3.18,i,1),arc(3.96,i,1),steel)
    m.box([.372,0,0],7.04,.356,.173,0,blue)
  })
  const crank=part('counterweights',m=>{
    for(const k of [-1,1]){
      const at=(a,r,z)=>new V(r*Math.cos(a),r*Math.sin(a),z*k)
      m.box([.33,0,.86*k],1.68,.295,.18,0,teal)
      m.box([.991,0,.95*k],.21,.17,.284,0,steel)
      for(let i=0;i<7;i++){
        const a=i*.2-.7,b=a+.2
        for(const z of [.77,.998])m.face(at(a,1.22,z),at(b,1.22,z),at(b,.684,z),at(a,.684,z),yellow)
        for(const r of [.684,1.22])m.face(at(a,r,.77),at(b,r,.77),at(b,r,.998),at(a,r,.998),rust)
      }
      for(const a of [-.7,.7])m.face(at(a,1.22,.77),at(a,.684,.77),at(a,.684,.998),at(a,1.22,.998),rust)
    }
  })
  const pitman=part('pitman arms',m=>{
    for(const k of [-1,1])m.box([0,1.66,1.066*k],.084,3.32,.091,0,steel)
  })
  const rod=part('polished rod',m=>{
    for(const k of [-1,1])m.box([0,2.066,.212*k],.043,4.19,.045,0,black)
    m.box([0,-1.47,0],.066,2.97,.063,0,0xbcb9ac)
    m.box([0,0,0],.226,.141,.624,0,teal)
  })
  // A single instancing bound for the whole field hit every cube face
  // and shadow pass. Keep contiguous banks of wells and the original
  // well numbers, so regrouping never changes a pump's phase.
  const banks=new Map()
  wells.forEach((p,i)=>{
    const key=(p.x<-99?1:0)+(p.z>0?2:0)
    if(!banks.has(key))banks.set(key,{ids:[]})
    banks.get(key).ids.push(i)
  })
  for(const bank of banks.values())bank.parts=[beam,crank,pitman,rod].map(shape=>instances(shape,bank.ids.length))
  const mat=new T.Matrix4(),rotation=new T.Matrix4()
  function move({ids,parts},time){
    const [beam,crank,pitman,rod]=parts
    for(let j=0;j<ids.length;j++){
      const i=ids[j]
      const p=wells[i],u=p.u,v=p.v
      const place=(obj,x,y,a)=>{
        mat.makeRotationY(-p.bearing).multiply(rotation.makeRotationZ(a))
        mat.setPosition(p.x+x*u,p.y+y,p.z+x*v)
        obj.setMatrixAt(j,mat)
      }
      const phase=strokeAt(i,time)
      const x=-2.87+Math.cos(phase),y=-3.32+Math.sin(phase)
      const d=Math.hypot(x,y),length=2.87
      const angle=Math.atan2(-y,-x)-Math.acos((d*d+length*length-3.32**2)/(2*d*length))
      place(beam,0,4.93,angle)
      place(crank,-2.87,1.61,phase)
      place(pitman,x,4.93+y,Math.atan2(x+length*Math.cos(angle),-length*Math.sin(angle)-y))
      place(rod,3.96,2.77+3.96*angle,0)
    }
    for(const o of parts)o.instanceMatrix.needsUpdate=true
  }
  function update(time){
    for(const bank of banks.values())move(bank,time)
  }
  update(0)
  for(const {parts} of banks.values())for(const o of parts){
    o.computeBoundingSphere()
    o.boundingSphere.radius+=3.4
    pumpRanges(o)
    w.put(o,402,true)
  }
  return update
}
