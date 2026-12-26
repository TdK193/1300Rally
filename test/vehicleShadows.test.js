import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,Object3D,Quaternion,Vector3,Vector4} from 'three'
import {looseBox} from '../src/debris.js'
import {makeLampRig} from '../src/world/lamps.js'
import {shadeLoose,shadowPose,shadowShape,shadowUniforms} from '../src/world/vehicleShadows.js'
import {looseWheel} from '../src/wheelDebris.js'
import {battleTracks} from '../src/battle/tracks.js'
import {battleCars} from '../src/battle/cars.js'
import {parts} from '../src/battle/breakage.js'
import {localWeather,sunVector} from '../src/climate.js'
import {stages} from '../src/stages.js'

function crest(){
  const root=new Object3D()
  root.position.set(-315,33,81)
  root.rotation.set(.15,1.31,-.13,'YXZ')
  root.updateMatrixWorld()
  return root
}

test('loose wheel shade follows the spindle, excludes future losses and resets after a rematch',()=>{
  const u=shadowUniforms(battleTracks[0]),eye=new Vector3()
  const field=[12,28,8,7,5,21].map(x=>{
    const w=looseWheel(.29,.084,new Vector3(x,.3,0),crest().quaternion,new Vector3(0,0,-12),-41)
    w.at=1
    return {vehicle:{condition:{shed:[w]},elapsed:1}}
  })
  const v=field[0].vehicle
  shadeLoose(u,v,null,eye,-.001)
  assert.equal(u.rollerCount.value,0)
  shadeLoose(u,v,field,eye,.005)
  assert.equal(u.rollerCount.value,4)
  const hubs=u.rollerHub.value,axes=u.rollerAxis.value
  assert.deepEqual(hubs.map(h=>h.x).sort((a,b)=>a-b),[5,7,8,12])
  const i=hubs.findIndex(h=>h.x===12)
  assert.deepEqual(hubs[i].toArray(),[12,.3,-.06,.29])
  assert.equal(axes[i].w,.084)
  const correct=new Vector3(1,0,0).applyQuaternion(crest().quaternion)
  assert.ok(new Vector3().copy(axes[i]).distanceTo(correct)<1e-8)
  assert.equal(v.condition.shed[0].x.z,0)
  shadeLoose(u,v,field,new Vector3(-120,0,0))
  assert.equal(u.rollerCount.value,0)
  shadeLoose(u,v,null,eye)
  assert.equal(u.rollerCount.value,1)
  shadeLoose(u,{condition:{}},null,eye)
  assert.equal(u.rollerCount.value,0)
})

test('a hatch casts on its inclined face and the same shutter pose as the loose steel',()=>{
  const u=shadowUniforms(battleTracks[0]),eye=new Vector3()
  const hinge=new Vector3(1,0,0),at=crest().quaternion,x=new Vector3(5,1.75,2)
  const body=looseBox(.61,.55,.31,x,at,new Vector3(),new Vector3())
  const panel=looseBox(.61,.55,.056,x,at,new Vector3(),new Vector3())
  const centre=new Vector3(0,.067,.041)
  body.contacts=panel.corners.map(p=>p.applyAxisAngle(hinge,Math.PI/6).add(centre))
  body.at=3
  const car={condition:{panels:[body]},elapsed:3}
  shadeLoose(u,car,null,eye,-.01)
  assert.equal(u.sheetCount.value,0)
  const shifted={...body,x:x.clone().addScalar(.32)}
  shadeLoose(u,car,null,eye,.01,[shifted])
  assert.equal(u.sheetCount.value,1)
  const pivot=new Vector3().copy(u.sheetPivot.value[0])
  assert.ok(pivot.distanceTo(centre.applyQuaternion(at).add(shifted.x))<1e-8)
  const pose=new Quaternion().fromArray(u.sheetRotation.value[0].toArray())
  const size=u.sheetExtent.value[0]
  assert.ok(size.distanceTo(new Vector3(.61,.55,.056))<1e-8)
  for(const p of body.contacts){
    const tip=p.clone().applyQuaternion(at).add(shifted.x).sub(pivot).applyQuaternion(pose)
    assert.ok(new Vector3(...tip.toArray().map(Math.abs)).distanceTo(size)<1e-8)
  }
  shadeLoose(u,car,null,eye,.01,[])
  assert.equal(u.sheetCount.value,0)
})

test('a pile-up budgets shadows for nearby metal including debris from eliminated cars',()=>{
  const u=shadowUniforms(battleTracks[1]),eye=new Vector3()
  const field=Array.from({length:6},(_,i)=>{
    const panels=[4,12,24,71,80].map(distance=>{
      const b=looseBox(.65,.072,.59,new Vector3(distance+i,.07,0),new Quaternion(),new Vector3(),new Vector3())
      return {...b,at:.1}
    })
    return {vehicle:{condition:{panels},elapsed:1},status:i?'eliminated':'racing'}
  })
  const car=field[0].vehicle
  shadeLoose(u,car,field,eye)
  assert.equal(u.sheetCount.value,8)
  assert.deepEqual(u.sheetPivot.value.map(a=>a.x).sort((a,b)=>a-b),[4,5,6,7,8,9,12,13])
  shadeLoose(u,car,null,eye)
  assert.equal(u.sheetCount.value,4)
  assert.ok(u.sheetPivot.value[3].w>0&&u.sheetPivot.value[3].w<1)
  shadeLoose(u,{condition:{}},null,eye)
  assert.equal(u.sheetCount.value,0)
})

test('tyre clearance follows the real airborne hubs independently of the body and road',()=>{
  const root=crest()
  const axles=new Matrix4(),body=new Matrix4(),hubs=new Vector4()
  const view={heave:.78,pitch:.092,roll:.031,wheelDrop:[.89,.59,.78,.53]}
  shadowPose(root,view,axles,body,hubs)
  const suspension=new Object3D()
  suspension.position.y=.442+view.heave
  suspension.rotation.set(view.pitch,0,-view.roll)
  const shell=new Object3D()
  shell.position.y=-.442
  root.add(suspension)
  suspension.add(shell)
  for(const z of [-2,0,2]){
    const p=new Vector3(.66,0,z),sample=p.clone().applyMatrix4(root.matrixWorld)
    assert.ok(sample.clone().applyMatrix4(body).distanceTo(shell.worldToLocal(sample.clone()))<1e-8)
    assert.ok(sample.clone().applyMatrix4(body).y<-.55)
    assert.ok(sample.applyMatrix4(axles).distanceTo(p)<1e-8)
  }
  assert.deepEqual(hubs.toArray(),view.wheelDrop)
  shadowPose(root,{condition:{missing:parts.wheels[1]},wheelDrop:[0,.05,.22,-.03]},axles,body,hubs)
  assert.ok(hubs.y>20)
  assert.deepEqual([hubs.x,hubs.z,hubs.w],[0,.22,-.03])
  shadowPose(root,{},axles,body,hubs)
  assert.deepEqual(hubs.toArray(),[0,0,0,0])
})

test('ground lighting follows the sun for every stage and gives each opponent its own suspension',()=>{
  for(const track of [...stages,...battleTracks]){
    const w={track,climate:localWeather(track)},root=crest()
    makeLampRig(w)
    w.fitLighting(battleCars[0],root)
    const u=w.lampUniforms
    w.aimLights(0,root,{heave:1,wheelDrop:[.93,.89,.92,.89]},2,false)
    const sun=new Vector3(...sunVector(track)).normalize()
    assert.ok(sun.distanceTo(new Vector3().copy(u.shadowSun.value))<1e-7)
    assert.equal(u.carOcclusion.value,1)
    w.aimLights(0,root,{cover:1},0)
    assert.ok(u.shadowSun.value.w<.02)
    assert.equal(u.carOcclusion.value,0)
    if(!track.circuit){assert.ok(!u.rivalFrame);continue}
    const boxes=u.rivalShape.value,cabins=u.rivalCabin.value
    for(const [i,index] of [1,3,4,5,7].entries()){
      const d=battleCars[index].dynamics
      shadowShape(d,null,boxes[i],cabins[i],u.rivalContact.value[i])
      shadowPose(root,{heave:i*.1,wheelDrop:Array(4).fill(.1*i)},u.rivalFrame.value[i],u.rivalBody.value[i],u.rivalHubs.value[i])
    }
    assert.ok(cabins[1].y>cabins[0].y&&cabins[4].y<cabins[0].y)
    assert.ok(boxes[3].x<boxes[4].x)
    u.rivalHubs.value.forEach((v,i)=>assert.equal(v.x,.1*i))
    assert.equal(u.hubHeight.value.x,0)
  }
})
