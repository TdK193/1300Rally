import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {battleTracks} from '../src/battle/tracks.js'
import {RoadsideProbe} from '../src/world/probe.js'
import {WetMirror} from '../src/world/wetMirror.js'
import {industrialRanges} from '../src/world/industrialRanges.js'
import {build} from './stageWorld.js'

// Each omitted triangle must be completely outside at least one clip
// plane. A centroid test would cut off the corners of long roofs and pipes.
const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
function outside(g,f,first,end){
  const idx=g.index.array,p=g.attributes.position
  for(let i=first;i<end;i+=3){
    a.fromBufferAttribute(p,idx[i])
    b.fromBufferAttribute(p,idx[i+1])
    c.fromBufferAttribute(p,idx[i+2])
    let visible=true
    for(const plane of f.planes){
      if(plane.distanceToPoint(a)<0&&plane.distanceToPoint(b)<0&&plane.distanceToPoint(c)<0){
        visible=false
        break
      }
    }
    if(visible)assert.fail('Omitted a triangle inside the camera frustum')
  }
}

for(const track of battleTracks)test(track.name+' trims industrial batches without losing visible details in any camera',()=>{
  const w=build(track),camera=new T.PerspectiveCamera(54,16/9,.06,1100)
  const cube=new RoadsideProbe().camera,sun=new T.OrthographicCamera(-40,40,40,-40,1,300)
  const mirror=new WetMirror(track)
  cube.coordinateSystem=T.WebGLCoordinateSystem
  cube.updateCoordinateSystem()
  w.group.updateMatrixWorld(true)
  const meshes=w.group.children.filter(o=>/^(Oil lease •|Assembly yard •|Works •|Pumpjack •|Circuit • steelwork)/.test(o.name))
  const f=new T.Frustum(),vp=new T.Matrix4(),instance=new T.Matrix4(),sphere=new T.Sphere()
  const totals={main:[0,0],cube:[0,0],shadow:[0,0],mirror:[0,0]}
  function draw(eye,type){
    const shadow=type==='shadow',pass=shadow?'Shadow':'Render'
    eye.updateMatrixWorld(true)
    f.setFromProjectionMatrix(vp.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse))
    for(const mesh of meshes){
      if(!mesh.layers.test(eye.layers)||(shadow&&!mesh.castShadow)||!f.intersectsObject(mesh))continue
      const g=mesh.geometry,range=g.drawRange,count=mesh.count
      const args=shadow?[{},mesh,camera,eye,g]:[{},null,eye,g]
      const near=g.userData.near??g.index.count
      const compact=type!=='main'&&g.userData.distant
      const first=compact?near:0,last=compact?g.index.count:near
      mesh['onBefore'+pass](...args)
      const start=g.drawRange.start,end=Math.min(g.index.count,start+g.drawRange.count)
      assert.ok(first<=start&&start<=end&&end<=last&&start%3===0&&end%3===0)
      outside(g,f,first,start)
      outside(g,f,end,last)
      for(let i=mesh.count;i<count;i++){
        mesh.getMatrixAt(i,instance)
        assert.ok(!f.intersectsSphere(sphere.copy(g.boundingSphere).applyMatrix4(instance)))
      }
      totals[type][0]+=(last-first)*(count??1)
      totals[type][1]+=(end-start)*(mesh.count??1)
      mesh['onAfter'+pass](...args)
      assert.equal(mesh.count,count)
      assert.equal(g.drawRange,range)
    }
  }
  for(let s=0;s<track.length;s+=96){
    const p=track.sample(s),c=track.sample(s-6.7),ahead=track.sample(s+7)
    camera.position.set(c.x,c.y+2.32,c.z)
    camera.lookAt(ahead.x,ahead.y+.61,ahead.z)
    w.updateCircuit({rainClock:s/25},camera)
    draw(camera,'main')
    cube.position.set(p.x,p.y+1.17,p.z)
    cube.updateMatrixWorld(true)
    for(const eye of cube.children)draw(eye,'cube')
    sun.position.set(p.x-90,p.y+120,p.z+65)
    sun.lookAt(p.x,p.y,p.z)
    draw(sun,'shadow')
    if(mirror.prepare(camera,s))draw(mirror.eye,'mirror')
  }
  for(const [type,[before,after]] of Object.entries(totals)){
    const budget=type==='cube'?.42:type==='shadow'?.5:.66
    assert.ok(after>0&&after<before*budget,type+' submitted '+after+' / '+before+' indices')
  }
})

test('A loose bay stays in view after moving beyond its original cell',()=>{
  const g=new T.BufferGeometry()
  const p=new T.Float32BufferAttribute([-16,-1,0,-15,1,0,-14,-1,0, 15,-1,0,16,1,0,17,-1,0],3)
  g.setAttribute('position',p)
  g.setIndex([3,4,5,0,1,2])
  const mesh=new T.Mesh(g)
  mesh.position.set(1,0,0)
  mesh.updateMatrixWorld()
  industrialRanges(mesh,[{start:0,end:9}])
  const camera=new T.OrthographicCamera(-2,2,2,-2,.1,10)
  camera.position.set(0,0,5)
  camera.updateMatrixWorld()
  function draw(){
    mesh.onBeforeRender({},null,camera,g)
    const count=Math.min(g.drawRange.count,6)
    mesh.onAfterRender({},null,camera,g)
    return count
  }
  assert.equal(draw(),0)
  for(let i=0;i<3;i++)p.setX(i,p.getX(i)+15)
  p.needsUpdate=true
  assert.equal(draw(),3)
  for(let i=0;i<3;i++)p.setX(i,p.getX(i)-15)
  p.needsUpdate=true
  assert.equal(draw(),0)
  g.setDrawRange(3,3)
  assert.equal(draw(),3)
  assert.equal(g.drawRange.start,3)
})
