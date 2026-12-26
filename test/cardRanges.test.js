import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {treeCard,clipTreeCards} from '../src/world/treeCards.js'

function draw(mesh,camera){
  camera.updateMatrixWorld()
  const args=[{},null,camera,mesh.geometry,mesh.material]
  const full=mesh.count
  mesh.onBeforeRender(...args)
  const count=mesh.count
  mesh.onAfterRender(...args)
  assert.equal(mesh.count,full)
  return count
}

test('distant foliage clips against each camera but fades with the driving eye',()=>{
  const mesh=new T.InstancedMesh(treeCard(true),new T.MeshBasicMaterial(),67)
  const matrix=new T.Matrix4(),env={eye:{value:new T.Vector3()},forestRange:{value:865}}
  for(let i=0;i<mesh.count;i++){
    const z=i<32?-120:i<64?120:-1250
    mesh.setMatrixAt(i,matrix.makeScale(9,17,1).setPosition(i%7,-3,z))
  }
  clipTreeCards(mesh,env)
  const camera=new T.PerspectiveCamera(56,1,.1,1800)
  assert.equal(draw(mesh,camera),32)
  camera.lookAt(0,0,1)
  assert.equal(draw(mesh,camera),64)
  mesh.count=51
  assert.equal(draw(mesh,camera),51)
  mesh.count=67
  camera.position.z=-900
  camera.lookAt(0,0,-1250)
  assert.equal(draw(mesh,camera),0)
  env.eye.value.z=-640
  assert.equal(draw(mesh,camera),67)
  env.eye.value.z=0
  env.forestRange.value=1270
  assert.equal(draw(mesh,camera),67)
  env.forestRange.value*=.76
  assert.equal(draw(mesh,camera),0)
  // An external instance edit makes the cached bounds invalid.
  mesh.setMatrixAt(66,matrix.makeScale(8,12,1).setPosition(0,0,-920))
  mesh.instanceMatrix.needsUpdate=true
  assert.equal(draw(mesh,camera),67)
})

test('a leaning tip crossing the lens edge keeps the last partial row',()=>{
  const camera=new T.OrthographicCamera(-1.3,1.3,1,-1,.1,105)
  for(const layered of [true,false]){
    const mesh=new T.InstancedMesh(treeCard(layered),new T.MeshBasicMaterial(),65)
    const matrix=new T.Matrix4().makeScale(1,20,1).setPosition(-60,0,0)
    for(let i=0;i<64;i++)mesh.setMatrixAt(i,matrix)
    // Both the root and a vertical projection of the tip miss the lens.
    // The highest tip (1.158 for the dwarf pine, 1.287 for the plain card)
    // slopes into the bottom right corner of the frame.
    matrix.set(1,0,-6.4,8.5, 0,20,0,layered?-24:-26.3, 0,0,0,0, 0,0,0,1)
    mesh.setMatrixAt(64,matrix)
    clipTreeCards(mesh,{eye:{value:new T.Vector3()},forestRange:{value:865}})
    camera.position.set(0,0,50)
    assert.equal(draw(mesh,camera),65)
    camera.position.x=30
    assert.equal(draw(mesh,camera),0)
  }
})
