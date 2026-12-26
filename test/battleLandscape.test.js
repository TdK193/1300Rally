import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {battleTracks} from '../src/battle/tracks.js'
import {Details,point} from '../src/world/core.js'
import {makeRoadside} from '../src/world/roadside.js'
import {makeLampRig} from '../src/world/lamps.js'
import {readStones} from '../src/world/stone.js'
import {makeFlora} from '../src/world/flora.js'
import {detailReach,shrubRange} from '../src/world/woodland.js'
import {setPlantView} from '../src/world/plantVisibility.js'
import {reflectionLayer} from '../src/world/probe.js'
import {waterLayer,WetMirror} from '../src/world/wetMirror.js'
import {build} from './stageWorld.js'

const stones=readStones(readFileSync(new URL('../public/topography/stone.bin',import.meta.url)).buffer)
function landscape(track){
  const w=build(track,false),batches=[],steel=[]
  w.stones=stones
  w.details=new Details(w)
  makeLampRig(w)
  w.put=(mesh,range,always,mirrorRange=Infinity)=>{
    if(mesh.name==='Circuit • steelwork')steel.push({mesh,mirrorRange})
    w.group.add(mesh)
  }
  makeRoadside(w)
  w.put=(mesh,range,always)=>{
    w.group.add(mesh)
    if(mesh.isInstancedMesh)batches.push({mesh,range,always})
  }
  // No rasterisation in Node. Keep the actual terrain, geometry, instance
  // transforms, material hooks and camera updates. Only stub the twig atlas.
  const noop=()=>{},ctx=new Proxy({},{get:(target,name)=>target[name]??noop})
  const document=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  try{makeFlora(w)}finally{
    if(document)globalThis.document=document
    else delete globalThis.document
  }
  return {w,batches,steel,trees:[...w.woodland.beds.values()].flat()}
}

function shader(material){
  const s={...T.ShaderLib[material.isMeshLambertMaterial?'lambert':'basic'],uniforms:{}}
  material.onBeforeCompile(s)
  return s
}

function checkRoots({w,batches,trees}){
  const half=w.track.width/2,p=new T.Vector3(),m=new T.Matrix4(),obj=new T.Object3D()
  const pylons=w.course.objects.filter(o=>o.yard==='pylon')
  const tower=(x,z)=>pylons.some(t=>(t.x-x)**2+(t.z-z)**2<5.2**2)
  const verge=new Uint32Array(16),skyline=new Uint32Array(12),materials=new Map()
  let shrubs=0,ridge=0,tufts=0,ferns=0
  for(const t of trees){
    const near=w.nearest(t.x,t.z)
    assert.ok(near.d>half+1&&t.y<=w.ground(t.x,t.z)&&w.canopy.sample(t.x,t.z)>0)
    assert.ok(t.h<=4||!tower(t.x,t.z))
    if(t.kind===7||t.kind===14)shrubs++
    const model=w.woodland.models[t.kind]
    if(near.d>half+Math.max(t.width,t.depth)*model.aspect+Math.abs(t.lean)*t.h)continue
    obj.position.set(t.x,t.y,t.z)
    obj.rotation.set(0,t.a,t.lean,'YXZ')
    obj.scale.set(t.width,t.h,t.depth)
    obj.updateMatrix()
    for(const part of [model.wood,model.crown]){
      const pos=part.attributes.position
      for(let j=0;j<pos.count;j++){
        p.fromBufferAttribute(pos,j).applyMatrix4(obj.matrix)
        if(p.y>near.y+4.5)continue
        const n=w.nearest(p.x,p.z)
        assert.ok(p.y>n.y+3.68||n.d>half,'branch in driving lane at '+n.s)
      }
    }
  }
  for(const {mesh,range,always} of batches){
    const {material,geometry,boundingSphere}=mesh
    if(!materials.has(material))materials.set(material,shader(material))
    const s=materials.get(material),hill=!!s.uniforms.forestRange
    if(hill){
      assert.ok(always&&material.depthWrite&&mesh.layers.isEnabled(0))
      assert.ok(mesh.layers.isEnabled(reflectionLayer)!==mesh.layers.isEnabled(waterLayer))
      assert.ok(s.uniforms.threshold.value<.1,'permanent cards have no near replacement')
    }else if(!s.uniforms.plantRange)continue // Stones
    else{
      assert.equal(s.uniforms.plantView.value,w.plantView)
      assert.equal(s.uniforms.plantRange.value,range)
      assert.match(s.vertexShader,/stemCover=1.-smoothstep/)
      if(material.alphaTest||material.transparent)assert.match(s.fragmentShader,/diffuseColor.a\*=stemCover/)
    }
    const pos=geometry.attributes.position
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,m)
      p.setFromMatrixPosition(m)
      const {x,y,z}=p,n=w.nearest(x,z),ground=w.ground(x,z)
      // The spatial block cannot be culled before each root's fade ends.
      assert.ok(boundingSphere.containsPoint(p))
      if(hill){
        ridge++
        assert.ok(y<ground&&ground-y<2&&!tower(x,z)&&n.d>=100)
        if(mesh.layers.isEnabled(waterLayer))assert.ok(n.d>260)
        const angle=Math.atan2(z,x+(w.gravel?107:-125))
        skyline[Math.floor((angle+Math.PI)*6/Math.PI)]++
        continue
      }
      if(material.transparent){ // Contact shade below the fronds
        assert.ok(y<=ground+.02&&!material.depthWrite)
        continue
      }
      assert.ok(y<ground&&!w.plots.clear(x,z))
      if(pos.count===12){
        verge[2*Math.floor(n.s*8/w.track.length)+Number(n.lateral>0)]++
        const radius=Math.hypot(m.elements[0],m.elements[2])*(1.067+.032+.021*w.climate.wind)
        assert.ok(n.d-half>radius,'wind can blow grass into the lane')
      }else if(material.alphaMap)ferns++
      else tufts++
      if(n.d>half+2)continue
      for(let j=0;j<pos.count;j++){
        p.fromBufferAttribute(pos,j).applyMatrix4(m)
        if(pos.getY(j)===0)assert.ok(p.y<=w.ground(p.x,p.z)+.001)
        assert.ok(w.nearest(p.x,p.z).d>half)
      }
    }
  }
  assert.ok(ridge>9000&&skyline.every(n=>n>300))
  assert.ok(trees.length>2700&&shrubs>1300)
  assert.ok(verge.every(n=>n>750)&&tufts>4100&&ferns>4500)
}

function checkTravel({w,trees}){
  const camera=new T.PerspectiveCamera(),objects=w.group.children
  const blend=w.group.getObjectByName('Crown transitions')
  const depth=w.group.getObjectByName('Crown depth and sunlight')
  const far=objects.find(o=>o.instanceMatrix===blend.instanceMatrix&&o!==blend&&o!==depth)
  const near=w.woodland.models.map(m=>objects.find(o=>o.geometry===m.wood))
  const {eye,threshold,overlapCount}=shader(far.material).uniforms
  assert.equal(shader(blend.material).uniforms.eye,eye)
  assert.ok(far.material.depthWrite&&!blend.material.depthWrite&&!depth.material.colorWrite)
  assert.equal(far.instanceMatrix.count,trees.length)
  const id=(x,z)=>Math.fround(x)*2048+Math.fround(z)
  const keys=trees.map(t=>id(t.x,t.z))
  const active=new Set(),detailed=new Set()
  function collect(o,set){
    assert.ok(o.count<=o.instanceMatrix.count&&o.visible===(o.count>0))
    const a=o.instanceMatrix.array
    for(let i=0;i<o.count;i++)set.add(id(a[i*16+12],a[i*16+14]))
  }
  // Exercise several consecutive frames on both sides of the lap seam
  // and at regular intervals. 72 km/h at 60 fps reuses a moving batch,
  // 180 km/h at 20 fps jumps over its upload margin every frame.
  for(const quality of ['low','medium','high'])for(const [speed,fps] of [[20,60],[50,20]]){
    for(let s=0;s<w.track.length;s+=45)for(let k=-2;k<=3;k++){
      const p=w.track.sample(s+k*speed/fps)
      camera.position.set(p.x,p.y+1.6,p.z)
      w.updateWoodland(1/fps,camera,quality)
      setPlantView(w,camera,quality)
      assert.ok(eye.value.equals(camera.position)&&w.plantView.x===p.x)
      assert.equal(blend.count,overlapCount.value)
      assert.equal(depth.count,far.count)
      depth.onBeforeRender({},null,camera,depth.geometry,depth.material)
      assert.equal(depth.count,blend.count)
      depth.onAfterRender({},null,camera,depth.geometry,depth.material)
      depth.onBeforeShadow({},depth,camera,camera,depth.geometry,depth.customDepthMaterial)
      assert.equal(depth.count,far.count)
      depth.onAfterShadow({},depth,camera,camera,depth.geometry,depth.customDepthMaterial)
      active.clear();detailed.clear()
      collect(far,active)
      for(const o of near)collect(o,detailed)
      for(let i=0;i<trees.length;i++){
        const t=trees[i],d=(t.x-p.x)**2+(t.z-p.z)**2
        if((t.kind===7||t.kind===14)&&d>shrubRange**2)continue
        assert.ok(active.has(keys[i]),'missing card at '+s)
        if(d<(threshold.value*detailReach(t.h))**2)assert.ok(detailed.has(keys[i]),'missing limbs at '+s)
      }
    }
    const saved=threshold.value
    w.captureTrees(true)
    assert.ok(threshold.value<.1&&far.layers.isEnabled(reflectionLayer)&&blend.layers.isEnabled(reflectionLayer))
    w.captureTrees(false)
    assert.equal(threshold.value,saved)
  }
}

function checkMirror({w,steel,trees}){
  const {track}=w,mirror=new WetMirror(track),eye=new T.PerspectiveCamera(55,16/9,.06,4600)
  const last=new T.Vector3(),vp=new T.Matrix4(),frustum=new T.Frustum()
  function chase(s,d=0,yaw=0){
    const p=track.sample(s),car=point(p,d),h=p.heading+yaw
    const y=d?car.y:track.sample(s-8.26).y
    eye.position.set(car.x-Math.sin(h)*8.26,y+2.932,car.z+Math.cos(h)*8.26)
    eye.lookAt(car.x+Math.sin(h)*3.4,car.y+1.24+p.slope*3.4,car.z-Math.cos(h)*3.4)
    assert.equal(mirror.prepare(eye,s),1)
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(mirror.eye.projectionMatrix,mirror.eye.matrixWorldInverse))
    return eye.position.distanceTo(car)-1.12
  }
  // 180 km/h at 20 fps, including a pass across the timing stripe.
  // The old furniture cutoff took out the reflected stacks in one frame.
  let indices=0,samples=0
  for(let s=0;s<=track.length;s+=2.5){
    chase(s)
    samples++
    if(s)assert.ok(last.distanceTo(mirror.eye.position)<3.1)
    last.copy(mirror.eye.position)
    for(const {mesh,mirrorRange} of steel){
      if(!frustum.intersectsObject(mesh))continue
      const g=mesh.geometry,{center,radius}=g.boundingSphere
      mesh.onBeforeRender(null,null,mirror.eye,g)
      const count=Math.min(g.index.count,g.drawRange.count)
      if(count)assert.ok(eye.position.distanceTo(center)<mirrorRange+radius,'lost a reflected building at '+s)
      indices+=count
      mesh.onAfterRender(null,null,mirror.eye,g)
    }
  }
  assert.ok(indices>0&&indices/(samples*3)<21500)

  // The chase camera clears a hedge between itself and the car. The
  // same hedge is in front of the virtual eye in the puddle.
  const clearance=chase(617.5,-5.4,-.44)
  w.updateWoodland(1/20,eye,'high',2,clearance)
  assert.ok(trees.some(t=>{
    const v=new T.Vector3(t.x,t.y+t.h*.8,t.z)
    return frustum.containsPoint(v)&&-v.applyMatrix4(mirror.eye.matrixWorldInverse).z<clearance-.95
  }))
  const cards=w.group.getObjectByName('Crown transitions')
  const {clearDepth,threshold}=shader(cards.material).uniforms
  assert.equal(clearDepth.value,clearance)
  w.captureTrees(true)
  assert.equal(clearDepth.value,0)
  assert.ok(threshold.value<.1)
  w.captureTrees(false)
  assert.equal(clearDepth.value,clearance)
  mirror.dispose()
}

for(const track of battleTracks)test(track.name+' vegetation stays rooted and present through camera and quality changes',()=>{
  const stage=landscape(track)
  checkRoots(stage)
  checkTravel(stage)
  if(track.id==='brasov')checkMirror(stage)
  stage.w.disposeWoodland()
})
