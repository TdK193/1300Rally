import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {stages} from '../src/stages.js'
import {perch} from '../src/drivingViews.js'
import {placeCar} from '../src/photography.js'
import {makeGround} from '../src/world/terrain.js'
import {rangeSampler,mountainSampler} from '../src/world/relief.js'
import {RoadsideProbe} from '../src/world/probe.js'
import {WetMirror} from '../src/world/wetMirror.js'

const pack=id=>readFileSync(new URL('../public/topography/'+id+'.bin',import.meta.url))
const renderer={shadowMap:{type:T.PCFSoftShadowMap}}

function cockpit(track,s,shoulder){
  const c=new T.PerspectiveCamera(58+95*3/130,16/9,.13,4600),car=new T.Object3D()
  placeCar(car,{track,s,offset:0,yaw:0})
  const {origin,rail}=perch('standard')
  c.position.set(...origin)
  if(shoulder){
    c.position.add(new T.Vector3(rail.x,rail.y,rail.z))
    c.fov=rail.fov
  }else c.position.x+=.02
  c.position.applyQuaternion(car.quaternion).add(car.position)
  c.rotation.set(car.rotation.x-(shoulder?rail.pitch:.048),
    car.rotation.y-(shoulder?rail.yaw:0),car.rotation.z,'YXZ')
  c.updateProjectionMatrix()
  c.updateMatrixWorld()
  return c
}

// Trace a specific ray through the original surface, independent of the
// renderer’s angular bins. If the ray goes underground before the sample
// it crosses a nearer front-facing triangle of the continuous terrain.
function occluded(eye,p,ground){
  const dx=p.x-eye.x,dy=p.y-eye.y,dz=p.z-eye.z
  for(const [a,d] of [[eye.x,dx],[eye.z,dz]]){
    const step=Math.sign(d)*48
    for(let x=Math.floor(a/48)*48+(d>0?48:0);Math.abs(x-a)<Math.abs(d);x+=step){
      const t=(x-a)/d
      if(eye.y+t*dy+.1<ground(eye.x+dx*t,eye.z+dz*t))return true
    }
  }
  return false
}

function audit(world,camera){
  const {scene,group,ground}=world
  const vp=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  const frustum=new T.Frustum().setFromProjectionMatrix(vp)
  const meshes=group.children.filter(o=>o.visible&&camera.layers.test(o.layers)&&frustum.intersectsObject(o))
  const a=new T.Vector3(),b=new T.Vector3(),p=new T.Vector3()
  let total=0,kept=0,hidden=0,draws=0
  scene.onBeforeRender(renderer,scene,camera)
  for(const o of meshes){
    const g=o.geometry,idx=g.index.array,pos=g.attributes.position
    const start=o.visible?g.drawRange.start:0,end=o.visible?Math.min(idx.length,start+g.drawRange.count):0
    total+=idx.length/3
    kept+=(end-start)/3
    if(o.visible)draws++
    for(let i=0;i<idx.length;i+=3*43){
      if(i>=start&&i<end)continue
      a.fromBufferAttribute(pos,idx[i]);b.fromBufferAttribute(pos,idx[i+1])
      p.fromBufferAttribute(pos,idx[i+2]).add(a).add(b).multiplyScalar(1/3)
      if(!frustum.containsPoint(p))continue
      assert.ok(occluded(camera.position,p,ground),'missing surface at '+p.toArray())
      hidden++
    }
  }
  scene.onAfterRender(renderer,scene,camera)
  return {total,kept,hidden,submitted:meshes.length,draws}
}

for(const [id,distance] of [['bicaz',220],['apuseni',325]]){
  test(id+' terrain keeps all unoccluded detail across camera motion and restores the original passes',()=>{
    const track=stages.find(t=>t.id===id),scene=new T.Scene(),group=new T.Group()
    const before=scene.onBeforeRender,after=scene.onAfterRender
    const survey=rangeSampler(pack(id).buffer,track.startAltitude)
    survey.land=pack(id+'-land')
    scene.add(group)
    const w={scene,group,survey,track,put:o=>group.add(o)}
    makeGround(w)
    scene.updateMatrixWorld()
    const original=group.children.map(o=>o.geometry.drawRange)
    const unchanged=()=>group.children.forEach((o,i)=>{
      assert.ok(o.visible)
      assert.equal(o.geometry.drawRange,original[i])
    })
    for(const delta of [-.6,0,.6]){
      const eye=cockpit(track,distance+delta,id==='bicaz')
      eye.projectionMatrix.elements[8]+=delta*.002
      const {total,kept,draws,submitted,hidden}=audit(w,eye)
      assert.ok(hidden>2000)
      assert.ok(kept<total*.66)
      assert.ok(draws<submitted*.66)
      unchanged()
    }
    const low=cockpit(track,distance,false)
    low.position.y=w.ground(low.position.x,low.position.z)-1
    low.updateMatrixWorld()
    assert.equal(audit(w,low).hidden,0)
    unchanged()
    // Missing foreground ground must never be treated as an occluder.
    const main=cockpit(track,distance,id==='bicaz')
    const underfoot=group.children.find(o=>{
      const {min,max}=o.geometry.boundingBox,{x,z}=main.position
      return min.x<x&&max.x>x&&min.z<z&&max.z>z
    })
    underfoot.visible=false
    assert.equal(audit(w,main).hidden,0)
    assert.equal(underfoot.visible,false)
    underfoot.visible=true
    unchanged()
    const isolated=main.clone()
    isolated.layers.set(6)
    for(const [camera,pass] of [[isolated,renderer],[new T.OrthographicCamera(),renderer],
      [main,{shadowMap:{type:T.VSMShadowMap}}],[main,{clippingPlanes:[new T.Plane()]}]]){
      scene.onBeforeRender(pass,scene,camera)
      unchanged()
      scene.onAfterRender(pass,scene,camera)
    }
    group.children[0].material.dispose()
    assert.equal(scene.onBeforeRender,before)
    assert.equal(scene.onAfterRender,after)
  })
}

test('Bâlea wet mirror and cube faces omit only fully clipped reflection triangles',()=>{
  const track=stages.find(t=>t.id==='balea'),scene=new T.Scene(),group=new T.Group()
  const survey=rangeSampler(pack('balea').buffer,track.startAltitude)
  survey.land=pack('balea-land')
  survey.incise=mountainSampler(pack('balea-relief').buffer)
  scene.add(group)
  makeGround({scene,group,track,survey,alpine:true,put:o=>group.add(o)})
  scene.updateMatrixWorld()
  const originals=group.children.map(o=>o.geometry.drawRange)
  const probe=new RoadsideProbe(),cube=probe.camera,mirror=new WetMirror(track)
  cube.coordinateSystem=T.WebGLCoordinateSystem
  cube.updateCoordinateSystem()
  for(const eye of cube.children){
    eye.far=4200
    eye.updateProjectionMatrix()
  }
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
  function clipped(plane){
    return plane.distanceToPoint(a)<0&&plane.distanceToPoint(b)<0&&plane.distanceToPoint(c)<0
  }
  function check(eye){
    const vp=new T.Matrix4().multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse)
    const f=new T.Frustum().setFromProjectionMatrix(vp)
    const candidates=group.children.filter(o=>eye.layers.test(o.layers)&&f.intersectsObject(o))
    let total=0,saved=0
    scene.onBeforeRender(renderer,scene,eye)
    for(const o of candidates){
      const {index,attributes,drawRange}=o.geometry
      const start=o.visible?drawRange.start:0,end=o.visible?start+drawRange.count:0
      total+=index.count
      for(let i=0;i<index.count;i+=3){
        if(i>=start&&i<end)continue
        a.fromBufferAttribute(attributes.position,index.array[i])
        b.fromBufferAttribute(attributes.position,index.array[i+1])
        c.fromBufferAttribute(attributes.position,index.array[i+2])
        assert.ok(f.planes.some(clipped),'reflection triangle crosses the viewport')
        saved+=3
      }
    }
    scene.onAfterRender(renderer,scene,eye)
    group.children.forEach((o,i)=>{
      assert.equal(o.geometry.drawRange,originals[i])
      assert.ok(o.visible)
    })
    return {total,saved}
  }
  for(const s of [130,130.65,track.length*.62]){
    const main=cockpit(track,s,false)
    main.projectionMatrix.elements[8]=.11
    assert.ok(mirror.prepare(main,s)>0)
    assert.ok(check(mirror.eye).saved>0)
    cube.position.copy(main.position)
    cube.updateMatrixWorld(true)
    let total=0,saved=0
    for(const eye of cube.children){
      const stats=check(eye)
      total+=stats.total;saved+=stats.saved
    }
    assert.ok(saved>total*.2)
  }
  probe.dispose()
  mirror.dispose()
})
