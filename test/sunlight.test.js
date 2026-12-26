import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {sunVector} from '../src/climate.js'
import {distantShadows} from '../src/world/distantShadows.js'
import {bakeHorizon,bakeRoadShade,shadeHorizon} from '../src/world/horizon.js'
import {bodyLight} from '../src/world/canopy.js'
import {coverTexture,weatherField} from '../src/world/highlands.js'

function projection(){
  const mesh=new T.Mesh(new T.BoxGeometry())
  mesh.castShadow=true
  const caster={mesh,range:400}
  const translucent=mesh.clone()
  translucent.material=mesh.material.clone()
  translucent.material.alphaTest=.2
  const layer=distantShadows({id:'transalpina'},[caster,{mesh:translucent,range:400},{mesh,range:60}])
  const prior={name:'previous'}
  const renderer={
    target:prior,draws:0,getRenderTarget(){return this.target},
    setRenderTarget(t){this.target=t},clearDepth(){},
    render(scene,eye){
      this.draws++
      assert.equal(scene.children.length,1)
      assert.equal(scene.children[0].geometry,mesh.geometry)
      assert.ok(eye.isOrthographicCamera)
      assert.equal(this.target.depthTexture,layer.uniforms.distantDepth.value)
    }
  }
  const pos=new T.Vector3(),vehicle={time:0,wreckage:[],barriers:[],debris:new Map()}
  function draw(q='high'){
    const update=layer.update(renderer,pos,q,{...vehicle})
    assert.equal(renderer.target,prior)
    return update
  }
  return {renderer,pos,vehicle,draw,layer}
}

test('the distant atlas follows a bend smoothly and moves by whole texels on a cache miss',()=>{
  const {draw,pos,layer}=projection()
  const {distantLight,distantCentre}=layer.uniforms
  assert.ok(draw())
  const old=distantLight.value.clone()
  pos.set(6,1,-7)
  assert.ok(!draw())
  assert.deepEqual(old,distantLight.value)
  assert.deepEqual(distantCentre.value,pos.clone().applyMatrix4(old))
  pos.set(11,3,-12)
  assert.ok(draw())
  const delta=new T.Vector3().applyMatrix4(old).sub(new T.Vector3().applyMatrix4(distantLight.value))
  for(const d of [delta.x,delta.y])assert.ok(Math.abs(2048*d-Math.round(2048*d))<1e-8)
  assert.ok(draw('low'))
  assert.ok(!draw('low'))
  layer.dispose()
})

test('bending, loose, landed and rewound scenery refresh shadows only as needed',()=>{
  const {vehicle:v,draw,layer}=projection()
  assert.ok(draw())
  v.barriers=[{at:0}]
  assert.ok(draw())
  v.time=.01
  assert.ok(!draw())
  v.time=.14
  assert.ok(draw())
  v.time=2
  assert.ok(draw())
  v.time=4
  assert.ok(!draw())
  v.wreckage=[{id:14}]
  v.debris.set(14,{})
  assert.ok(draw())
  v.time+=.125
  assert.ok(draw())
  v.debris.clear()
  v.wreckage=[{id:14,landed:true}]
  assert.ok(draw())
  for(let i=0;i<60;i++){
    v.time+=1/60
    assert.ok(!draw())
  }
  v.time=.25
  v.wreckage=[]
  assert.ok(draw())
  v.time=0
  v.barriers=[]
  assert.ok(draw())
  assert.ok(!draw())
  layer.dispose()
})

test('an uphill bank can shadow the road and body without shading the treetops',()=>{
  const track={id:'transalpina',length:600,sample:s=>({x:0,z:-s})}
  const [x,,z]=sunVector(track),d=Math.hypot(x,z)
  const ground=(a,b)=>Math.max(0,22-2*Math.abs((a*x+b*z)/d-32))
  const solar=bakeHorizon({track,ground})
  const at=new T.Vector2()
  assert.ok(solar.sample(0,0,0,at).x>.95)
  assert.equal(solar.sample(0,28,0,at).x,0)
  assert.equal(solar.sample(1e6,-100,1e6,at).x,0)
  const shade=bodyLight({track,solar})
  assert.ok(shade(new T.Vector3(),new T.Vector3()).y>.9)
  assert.equal(shade(new T.Vector3(0,28,0),new T.Vector3()).y,0)
  // The wet gravel road uses all 16 texture units. The baked attribute
  // must give the same shading without another texture binding.
  const geometry=new T.BufferGeometry().setFromPoints([
    new T.Vector3(),new T.Vector3(0,28,0),new T.Vector3(5,2,-7)
  ])
  bakeRoadShade(geometry,solar)
  const {position,roadShade}=geometry.attributes
  for(let i=0;i<position.count;i++){
    const p=new T.Vector3().fromBufferAttribute(position,i)
    const expected=solar.sample(p.x,p.y,p.z,at)
    assert.ok(new T.Vector2().fromBufferAttribute(roadShade,i).distanceTo(expected)<.003)
  }
  const shader={...T.ShaderLib.standard,defines:{ROAD_SHADE:1},uniforms:{}}
  shadeHorizon(shader,{solar})
  assert.match(shader.vertexShader,/valleyShade=roadShade/)
  assert.doesNotMatch(shader.vertexShader,/sampler2D sunHills/)
  geometry.dispose()
  solar.map.dispose()
})

test('packing the alpine noise lattice preserves both terrain channels and repeat boundaries',()=>{
  const land=Uint8Array.from({length:640*640*2},(_,i)=>(i*31)&255)
  const w={alpine:true,survey:{land}}
  const tex=coverTexture(w),noise=weatherField(w).image.data
  assert.equal(coverTexture(w),tex)
  const data=tex.image.data
  for(const x of [0,191,192,193,447,448,639])for(let y=0;y<640;y++){
    const i=640*y+x
    assert.equal(data[4*i],land[2*i])
    assert.equal(data[4*i+1],land[2*i+1])
    assert.equal(data[4*i+2],noise[((y+64)%256)*256+(x+64)%256])
  }
  tex.dispose()
  w.cloudField.dispose()
})
