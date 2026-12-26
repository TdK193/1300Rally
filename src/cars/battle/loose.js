import * as T from 'three'
import {parts} from '../../parts.js'
import {panelAt} from '../../droppedPanel.js'
import {wheelPose} from '../../wheelDebris.js'
import {waterLayer} from '../../world/wetMirror.js'
import {insideWheel,staysOnHub} from './innerRim.js'
import {innerLid} from './innerLid.js'
import {looseLamps} from '../brokenLamp.js'
import {shedCoat} from '../roadCoat.js'

const plain=new Map()
const wheels=parts.wheels

// Freeze the exact shape at the instant of release, including hinge travel,
// folded sheet and decals. A subsequent hit must not redent a panel that's
// now lying two bends behind the car. Released rims share a separate
// set of buffers so the rival's changing draw range cannot affect them.
function remnant(node,bit,root,scraps,inventory,spec,rims,body,condition,deposits){
  const out=new T.Group(),rolling=wheels.includes(bit)
  out.name='Detached '+(node.name||(rolling?(node.parent.name||'Road')+' wheel':'panel'))
  out.userData.part=bit
  // Compose in the car's frame. Inverting the car's current world matrix
  // after a seek would feed round-off from a *different* position back
  // into the tumbling simulation. Wheel angles are already in the rotor.
  const basis=new T.Matrix4()
  if(rolling)basis.makeScale(node.scale.x,node.scale.y,node.scale.z)
  else for(let parent=node;parent&&parent!==root;parent=parent.parent)basis.premultiply(parent.matrix)
  function copy(o,transform){
    if(o!==node&&inventory.has(o))return
    if(o.isMesh){
      if(rolling&&staysOnHub(o,spec))return
      let mat=scraps.get(o.material)||o.material
      // The spotlight loom tears with the bumper. Do not copy the live
      // emitter into the loose glass or change the donor for a rematch.
      // The tread no longer uses the mounted tyre's contact-patch shader.
      const coated=mat.userData.roadCoat&&deposits
      const own=!!coated||mat===o.material&&(rolling||!!mat.emissive?.getHex()||!!o.geometry.attributes.lampChart)
      if(own){
        mat=coated?shedCoat(mat,deposits):mat.clone()
        if(mat.emissive)mat.emissiveIntensity=0
      }
      const geometry=rolling?insideWheel(o,mat,spec,rims):o.geometry.clone()
      if(!rolling)looseLamps(geometry,mat,condition.lamps)
      if(!rolling&&geometry.userData.near)geometry.setDrawRange(0,geometry.userData.near)
      const mesh=new T.Mesh(geometry,mat)
      mesh.userData.ownMaterial=own
      mesh.userData.ownGeometry=!rolling
      mesh.layers.mask=o.layers.mask
      mesh.layers.enable(waterLayer)
      mesh.castShadow=o.castShadow
      mesh.receiveShadow=o.receiveShadow
      mesh.name=o.name
      mesh.matrixAutoUpdate=false
      mesh.matrix.copy(transform)
      // The visible car may have cached bounds before the panel folded.
      // Its independent shadow and colour frusta now need the crushed shape.
      if(!rolling||!geometry.boundingBox)geometry.computeBoundingBox()
      if(!rolling||!geometry.boundingSphere)geometry.computeBoundingSphere()
      out.add(mesh)
    }
    for(const child of o.children)copy(child,new T.Matrix4().multiplyMatrices(transform,child.matrix))
  }
  copy(node,basis)
  if(rolling)return {out}
  // Centre on the shared simulated pivot, even when the other camera's
  // distant mesh has fewer vertices. Keep the release-time hinge pose.
  const pivot=new T.Matrix4().makeRotationFromQuaternion(body.attitude.clone().conjugate())
    .multiply(new T.Matrix4().makeTranslation(-body.centre.x,-body.centre.y,-body.centre.z))
  for(const child of out.children)child.matrix.premultiply(pivot)
  innerLid(out,node,bit,spec,condition.strikes,pivot.multiply(basis))
  return {out}
}

// The root belongs to the mounted vehicle. The loose group belongs to the
// scene so accelerating, recovering or eliminating a driver cannot drag
// their wreckage with them. Only detached buffers need separate disposal.
export function detachable(root,{fore,aft,lid,boot,kit,wheelNodes},applyView,scraps=plain){
  const sources=new Map([[parts.front,fore],[parts.back,aft],[parts.bonnet,lid],[parts.boot,boot],
    [parts.left,kit.left],[parts.right,kit.right],[parts.wing,kit.foil],
    ...wheels.map((key,i)=>[key,wheelNodes[i]])].filter(([,part])=>part))
  const inventory=new Set(sources.values())
  let mounted,reflected,distance
  const loose=new T.Group(),flights=new Map(),rims=new Map()
  loose.name='Shed race parts'
  loose.scrapes=[]
  loose.panels=[]
  loose.changed=false
  function drop(bit,f){
    loose.changed=true
    f.mesh.out.removeFromParent()
    for(const obj of f.mesh.out.children){
      if(obj.userData.ownGeometry)obj.geometry.dispose()
      if(obj.userData.ownMaterial)obj.material.dispose()
    }
    flights.delete(bit)
    if(wheels.includes(bit)&&!wheels.some(key=>flights.has(key))){
      for(const g of rims.values())g.dispose()
      rims.clear()
    }
  }
  loose.clear=()=>{
    for(const [bit,f] of flights)drop(bit,f)
    loose.scrapes.length=0
    loose.panels.length=0
    return loose
  }
  loose.update=(v,ground,shutter=0)=>{
    loose.changed=false
    loose.scrapes.length=0
    loose.panels.length=0
    const history=v.condition?.releases
    if(!history?.length){
      if(flights.size)loose.clear()
      return
    }
    for(const [bit,f] of flights)if(!history.includes(f.k))drop(bit,f)
    for(const k of history){
      let bits=k.bits,prepared=false,restore
      while(bits){
        const bit=bits&-bits
        bits&=~bit
        if(!sources.has(bit))continue
        const index=wheels.indexOf(bit)
        const rotor=index<0?null:v.condition.shed?.find(w=>w.index===index)
        const panel=index<0?v.condition.panels?.find(b=>b.bit===bit):null
        if(!panel&&!rotor)continue
        const age=v.elapsed+shutter-k.at
        let f=flights.get(bit)
        if(age<0){
          if(f?.mesh.out.visible){
            loose.changed=true
            f.mesh.out.visible=false
          }
          continue
        }
        if(!f){
          if(!prepared){
            // Seeking past a second impact must not apply that second
            // crease to metal already lying beside the road. Use the same
            // deformers and pivots as the mounted car, then restore its pose.
            // Rivals outside the frustum skip their normal update. Apply
            // the actual loss mask before restoring their post-impact pose.
            if(!root.visible)applyView(v.view,false,Infinity)
            if(k.pose){
              const original=mounted||v.view,mirror=reflected,range=distance
              const condition={...v.condition,...k.pose.condition}
              applyView({...v.view,...k.pose,condition})
              restore=()=>applyView(original,mirror,range)
            }
            root.updateWorldMatrix(true,true)
            prepared=true
          }
          const mesh=remnant(sources.get(bit),bit,root,scraps,inventory,v.spec,rims,panel,
            k.pose?.condition??v.condition,k.deposits)
          loose.changed=true
          loose.add(mesh.out)
          f={mesh,k}
          flights.set(bit,f)
        }
        if(rotor){
          const out=f.mesh.out
          if(!out.visible||shutter&&rotor.rest<18||!out.position.equals(rotor.x)||!out.quaternion.equals(rotor.q))loose.changed=true
          f.mesh.out.visible=true
          wheelPose(rotor,f.mesh.out,shutter)
          continue
        }
        const body=panelAt(panel,age,v,ground),out=f.mesh.out
        loose.panels.push(body)
        if(!out.visible||!out.position.equals(body.x)||!out.quaternion.equals(body.q))loose.changed=true
        out.visible=true
        for(let i=body.scrapes.length-1;i>=0;i--){
          const hit=body.scrapes[i],time=age-hit.age
          if(time>.32)break
          if(time>=0)loose.scrapes.push({...hit,time})
        }
        out.position.copy(body.x)
        out.quaternion.copy(body.q)
      }
      if(restore){
        restore()
        root.updateWorldMatrix(true,true)
      }
    }
  }
  function update(view,mirror,range){
    mounted=view
    reflected=mirror
    distance=range
    const c=view.condition
    kit.press(c)
    for(const [bit,part] of sources)part.visible=!(c?.missing&bit)
  }
  return {loose,update}
}
